import type { CallDetail, SendCallMessageParams } from '@spekoai/sdk';
import { and, eq, lt, ne, sql } from 'drizzle-orm';
import { LANGUAGE_NAMES } from './countries';
import type { Db } from './db';
import { calls, type CallStatus, type Outcome, type Turn } from './db/schema';
import { TALK_SECONDS } from './limits';

export type LiveDeps = {
  getCall: (spekoCallId: string) => Promise<CallDetail>;
  sendMessage: (spekoCallId: string, params: SendCallMessageParams) => Promise<unknown>;
  askJson: <T>(system: string, user: string) => Promise<T>;
};

export type LiveView = {
  status: CallStatus;
  turns: Turn[];
  elapsedSeconds: number;
  talkLimitSeconds: number;
  outcome: Outcome | null;
  steersLeft: number;
  placeName: string;
  language: string;
};

const MAX_STEERS = 5;
const WRAP_UP_LEAD_SECONDS = 15;
const WRAP_UP =
  'Time is almost up: thank them, say the customer will confirm anything left, and say goodbye now.';
// shortcut: status strings guessed from the SDK's untyped `status`; confirm in the Friday test call.
const ENDED = new Set(['ended', 'completed', 'failed', 'no_answer', 'busy', 'canceled', 'cancelled']);

export const isEnded = (detail: CallDetail) => Boolean(detail.ended_at) || ENDED.has(detail.status);

function mapStatus(detail: CallDetail): CallStatus {
  if (isEnded(detail)) return 'ended';
  return detail.transcript.entries.length > 0 ? 'live' : 'dialing';
}

async function loadOwned(db: Db, callId: string) {
  const [row] = await db.select().from(calls).where(eq(calls.id, callId));
  return row;
}

/**
 * One poll of a live call: merges Speko's transcript into ours, translates new
 * final turns once, and sends the wrap-up instruction near the talk limit.
 * shortcut: wrap-up only fires while someone polls; the hard cap still ends an unwatched call.
 */
export async function refreshCall(db: Db, deps: LiveDeps, callId: string, now = new Date()): Promise<LiveView> {
  const row = await loadOwned(db, callId);
  const talkLimitSeconds = TALK_SECONDS[row.kind];
  const view = (turns: Turn[], status: CallStatus, elapsedSeconds: number): LiveView => ({
    status,
    turns,
    elapsedSeconds,
    talkLimitSeconds,
    outcome: row.outcome,
    steersLeft: MAX_STEERS - row.steerCount,
    placeName: row.placeName,
    language: LANGUAGE_NAMES[row.language] ?? row.language,
  });
  if (row.status === 'ended' || !row.spekoCallId) return view(row.turns, row.status, 0);

  const detail = await deps.getCall(row.spekoCallId);
  const status = mapStatus(detail);
  const old = new Map(row.turns.map((t) => [t.id, t]));
  const turns: Turn[] = detail.transcript.entries
    .filter((e) => e.source !== 'system')
    .map((e) => {
      const final = e.ended_at !== null;
      const prev = old.get(e.id);
      const sameText = prev?.text === e.text && prev.final === final;
      return {
        id: e.id,
        speaker: e.source === 'agent' ? 'agent' : 'business',
        text: e.text,
        en: sameText ? prev.en : null,
        final,
        at: e.started_at,
      };
    });

  const untranslated = turns.filter((t) => t.final && t.en === null);
  if (row.language.startsWith('en')) {
    for (const t of untranslated) t.en = t.text;
  } else if (untranslated.length > 0) {
    try {
      const out = await deps.askJson<Record<string, string>>(
        `Translate each phone-call line from ${LANGUAGE_NAMES[row.language] ?? row.language} to natural English. Answer with JSON only: an object mapping each id to its translation.`,
        JSON.stringify(untranslated.map(({ id, text }) => ({ id, text }))),
      );
      for (const t of untranslated) t.en = typeof out[t.id] === 'string' ? out[t.id] : null;
    } catch {
      // Untranslated lines are retried on the next poll.
    }
  }

  const answeredAt = turns[0] ? new Date(turns[0].at).getTime() : now.getTime();
  const elapsedSeconds = Math.max(0, Math.round((now.getTime() - answeredAt) / 1000));
  if (status === 'live' && !row.wrapUpSent && elapsedSeconds >= talkLimitSeconds - WRAP_UP_LEAD_SECONDS) {
    const claimed = await db
      .update(calls)
      .set({ wrapUpSent: true })
      .where(and(eq(calls.id, callId), eq(calls.wrapUpSent, false)))
      .returning({ id: calls.id });
    if (claimed.length) await deps.sendMessage(row.spekoCallId, { mode: 'instruct', text: WRAP_UP }).catch(() => {});
  }

  // Never write status from this (possibly stale) read once the call has ended: finalizeCall owns 'ended'.
  await db
    .update(calls)
    .set({ turns, ...(status !== 'ended' && { status }) })
    .where(and(eq(calls.id, callId), ne(calls.status, 'ended')));
  return view(turns, status, elapsedSeconds);
}

export async function steerCall(
  db: Db,
  deps: LiveDeps & {
    checkSteer: (db: Db, userId: string, text: string, task: string) => Promise<{ ok: true; instruction: string } | { ok: false; reason: string }>;
  },
  callId: string,
  userId: string,
  text: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const row = await loadOwned(db, callId);
  if (!row || row.userId !== userId || !row.spekoCallId || row.status === 'ended') {
    return { ok: false, reason: 'This call is not live.' };
  }
  const noneLeft = { ok: false as const, reason: 'No steering messages left.' };
  if (row.steerCount >= MAX_STEERS) return noneLeft;
  const checked = await deps.checkSteer(db, userId, text, row.task);
  if (!checked.ok) return checked;
  const claimed = await db
    .update(calls)
    .set({ steerCount: sql`${calls.steerCount} + 1` })
    .where(and(eq(calls.id, callId), lt(calls.steerCount, MAX_STEERS)))
    .returning({ id: calls.id });
  if (!claimed.length) return noneLeft;
  await deps.sendMessage(row.spekoCallId, { mode: 'instruct', text: checked.instruction });
  return { ok: true };
}
