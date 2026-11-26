import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, eq, lt, ne, sql } from 'drizzle-orm';
import type { Db } from './db';
import { blocklist, calls, type CallDetails, type Outcome } from './db/schema';
import { stripContacts } from './goal';
import { RING_SECONDS, TALK_SECONDS } from './limits';
import { isEnded, refreshCall, type LiveDeps } from './live';

const OUTCOMES = new Set<Outcome>(['booked', 'answered', 'not_available', 'callback', 'needs_phone', 'declined', 'no_answer']);
const NO_CONTACT = new Set(['no_answer', 'not_connected', 'no_response']);
const TRANSCRIPT_DAYS = 30;
const REPORT_WAIT_MS = 10 * 60_000; // finalize without a report if it still hasn't arrived by then
const SWEEP_GRACE_MS = 5 * 60_000;
const MACHINE = /machine|voicemail|ivr|menu|fax/i;

/** Model output is untrusted: keep known fields, typed, short, and free of contacts. It feeds cancel calls. */
export function sanitizeDetails(d: unknown): CallDetails {
  if (!d || typeof d !== 'object') return {};
  const r = d as Record<string, unknown>;
  const text = (v: unknown, max: number) =>
    typeof v === 'string' && v.trim() ? stripContacts(v.trim()).slice(0, max) : undefined;
  const size = Number(r.partySize);
  const out: CallDetails = {
    name: text(r.name, 60),
    date: text(r.date, 20),
    time: text(r.time, 20),
    partySize: Number.isInteger(size) && size >= 1 && size <= 50 ? size : undefined,
    answer: text(r.answer, 300),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as CallDetails;
}

/** Ids a Speko webhook payload carries. shortcut: field names from the docs' prose; confirm on the first delivery. */
export function findCallRef(event: Record<string, unknown>): { spekoCallId?: string; callId?: string } {
  const data = (event.data ?? {}) as Record<string, unknown>;
  const meta = (event.metadata ?? data.metadata ?? {}) as Record<string, unknown>;
  const s = (v: unknown) => (typeof v === 'string' ? v : undefined);
  return {
    spekoCallId: s(event.session_id) ?? s(event.call_id) ?? s(data.session_id) ?? s(data.call_id),
    callId: s(meta.callId),
  };
}

const OUTCOME_PROMPT = `You read the transcript of a phone call an AI assistant made to a business for a customer, and report what happened.

outcome is one of:
- "booked": the booking was confirmed
- "answered": the question was answered
- "not_available": they had no availability or don't offer it
- "callback": they asked the customer to call back later or come in person
- "needs_phone": they would not continue without a phone number
- "declined": they declined to deal with an AI, or ended the call early
- "no_answer": nobody real answered (a voicemail greeting or phone menu counts as no_answer)

optOut is true only if the business said they don't want AI calls.
details holds only facts confirmed in the call: date, time, partySize (number), name, answer (one sentence for a question).
summaryEn: one short sentence in English for the customer.

Answer with JSON only: {"outcome":"...","summaryEn":"...","details":{...},"optOut":false}`;

type Analysis = { outcome: string; summaryEn: string; details: CallDetails; optOut: boolean };

/** Stores the outcome, cost and routes of an ended call. Safe to call any number of times. */
export async function finalizeCall(db: Db, deps: LiveDeps, callId: string, now = new Date()): Promise<void> {
  const [row] = await db.select().from(calls).where(eq(calls.id, callId));
  if (!row || row.status === 'ended' || !row.spekoCallId) return;
  const detail = await deps.getCall(row.spekoCallId);
  if (!isEnded(detail)) return;
  const endedAt = detail.ended_at ? new Date(detail.ended_at) : now;
  // The report carries cost and voicemail; wait for it, but not forever.
  if (!detail.report && now.getTime() - endedAt.getTime() < REPORT_WAIT_MS) return;

  const { turns } = await refreshCall(db, deps, callId);
  const report = detail.report;
  const businessSpoke = turns.some((t) => t.speaker === 'business');
  let analysis: Analysis;
  const machine = report?.voicemail?.detected || MACHINE.test(report?.voicemail?.amd_verdict ?? '');
  if (!businessSpoke || machine || NO_CONTACT.has(report?.contact ?? '')) {
    analysis = { outcome: 'no_answer', summaryEn: 'Nobody picked up.', details: {}, optOut: false };
  } else {
    try {
      analysis = await deps.askJson<Analysis>(
        OUTCOME_PROMPT,
        JSON.stringify({ task: row.task, transcript: turns.map((t) => ({ speaker: t.speaker, text: t.text, en: t.en })) }),
      );
    } catch {
      analysis = { outcome: 'answered', summaryEn: 'The call ended. See the transcript.', details: {}, optOut: false };
    }
  }

  // The models Speko routed to: from the call's pipeline (live call 2026-11-26: user transcript
  // lines carry no provider), else from transcript lines.
  const native = ((detail.pipeline_config as { native?: Record<string, { provider?: string; model?: string }> })?.native ?? {});
  const fromPipeline = (k: string) => (native[k]?.provider ? `${native[k].provider} ${native[k].model ?? ''}`.trim() : undefined);
  const fromEntries = (source: 'agent' | 'user') => {
    const e = detail.transcript.entries.find((x) => x.source === source && x.provider);
    return e ? `${e.provider} ${e.model ?? ''}`.trim() : undefined;
  };
  const routes = Object.fromEntries(
    Object.entries({
      stt: fromPipeline('stt') ?? fromEntries('user'),
      voice: fromPipeline('tts') ?? fromEntries('agent'),
      llm: fromPipeline('llm'),
    }).filter(([, v]) => v),
  ) as Record<string, string>;

  const claimed = await db
    .update(calls)
    .set({
      status: 'ended',
      endedAt,
      outcome: OUTCOMES.has(analysis.outcome as Outcome) ? (analysis.outcome as Outcome) : 'answered',
      summaryEn: String(analysis.summaryEn ?? '').slice(0, 300),
      details: sanitizeDetails(analysis.details),
      routes,
      ...(report?.cost_micro_usd && { costUsd: (Number(report.cost_micro_usd) / 1e6).toFixed(4) }),
    })
    .where(and(eq(calls.id, callId), ne(calls.status, 'ended')))
    .returning({ id: calls.id });
  if (claimed.length && analysis.optOut === true) {
    await db.insert(blocklist).values({ phone: row.placePhone, reason: 'opt_out' }).onConflictDoNothing();
  }
}

/** Finalizes calls that should be over but never got a webhook (or whose dial result is unknown). */
export async function sweepStaleCalls(db: Db, deps: LiveDeps, now = new Date()): Promise<void> {
  const longest = (Math.max(...Object.values(TALK_SECONDS)) + RING_SECONDS) * 1000;
  const cutoff = new Date(now.getTime() - longest - SWEEP_GRACE_MS);
  const stale = await db
    .select({ id: calls.id, spekoCallId: calls.spekoCallId })
    .from(calls)
    .where(and(ne(calls.status, 'ended'), lt(calls.createdAt, cutoff)));
  for (const c of stale) {
    if (c.spekoCallId) await finalizeCall(db, deps, c.id, now).catch(() => {});
    else await db.update(calls).set({ status: 'ended', outcome: 'no_answer', summaryEn: 'The call could not be placed.', endedAt: now }).where(eq(calls.id, c.id));
  }
}

/** Transcripts are kept for 30 days. shortcut: runs from the webhook path, fine at this volume. */
export async function purgeOldTranscripts(db: Db, now = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - TRANSCRIPT_DAYS * 86_400_000);
  await db
    .update(calls)
    .set({ turns: [] })
    .where(and(lt(calls.createdAt, cutoff), sql`jsonb_array_length(${calls.turns}) > 0`));
}

/** Standard Webhooks verification (webhook-id, webhook-timestamp, webhook-signature). */
export function verifyWebhook(secret: string, headers: Headers, body: string, nowSeconds = Date.now() / 1000): boolean {
  const id = headers.get('webhook-id');
  const ts = headers.get('webhook-timestamp');
  const sigs = headers.get('webhook-signature');
  if (!id || !ts || !sigs || !secret) return false;
  if (Math.abs(nowSeconds - Number(ts)) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = Buffer.from(createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64'));
  return sigs.split(' ').some((s) => {
    const given = Buffer.from(s.split(',')[1] ?? '');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
