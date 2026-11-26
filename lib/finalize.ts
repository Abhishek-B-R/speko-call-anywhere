import { createHmac, timingSafeEqual } from 'node:crypto';
import { and, eq, lt, ne, sql } from 'drizzle-orm';
import type { Db } from './db';
import { blocklist, calls, type CallDetails, type Outcome } from './db/schema';
import { isEnded, refreshCall, type LiveDeps } from './live';

const OUTCOMES = new Set<Outcome>(['booked', 'answered', 'not_available', 'callback', 'needs_phone', 'declined', 'no_answer']);
const NO_CONTACT = new Set(['no_answer', 'not_connected', 'no_response']);
const TRANSCRIPT_DAYS = 30;

const OUTCOME_PROMPT = `You read the transcript of a phone call an AI assistant made to a business for a customer, and report what happened.

outcome is one of:
- "booked": the booking was confirmed
- "answered": the question was answered
- "not_available": they had no availability or don't offer it
- "callback": they asked the customer to call back later or come in person
- "needs_phone": they would not continue without a phone number
- "declined": they declined to deal with an AI, or ended the call early
- "no_answer": nobody real answered

optOut is true only if the business said they don't want AI calls.
details holds only facts confirmed in the call: date, time, partySize (number), name, answer (one sentence for a question).
summaryEn: one short sentence in English for the customer.

Answer with JSON only: {"outcome":"...","summaryEn":"...","details":{...},"optOut":false}`;

type Analysis = { outcome: string; summaryEn: string; details: CallDetails; optOut: boolean };

/** Stores the outcome, cost and routes of an ended call. Safe to call any number of times. */
export async function finalizeCall(db: Db, deps: LiveDeps, callId: string): Promise<void> {
  const [row] = await db.select().from(calls).where(eq(calls.id, callId));
  if (!row || row.status === 'ended' || !row.spekoCallId) return;
  const detail = await deps.getCall(row.spekoCallId);
  if (!isEnded(detail)) return;

  const { turns } = await refreshCall(db, deps, callId);
  const report = detail.report;
  const businessSpoke = turns.some((t) => t.speaker === 'business');
  let analysis: Analysis;
  if (!businessSpoke || report?.voicemail?.detected || NO_CONTACT.has(report?.contact ?? '')) {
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

  const routeOf = (speaker: 'agent' | 'business') => {
    const e = detail.transcript.entries.find((x) => (speaker === 'agent' ? x.source === 'agent' : x.source === 'user') && x.provider);
    return e ? `${e.provider} ${e.model ?? ''}`.trim() : undefined;
  };
  const routes = Object.fromEntries(
    Object.entries({ stt: routeOf('business'), voice: routeOf('agent') }).filter(([, v]) => v),
  ) as Record<string, string>;

  const claimed = await db
    .update(calls)
    .set({
      status: 'ended',
      endedAt: detail.ended_at ? new Date(detail.ended_at) : new Date(),
      outcome: OUTCOMES.has(analysis.outcome as Outcome) ? (analysis.outcome as Outcome) : 'answered',
      summaryEn: String(analysis.summaryEn ?? '').slice(0, 300),
      details: analysis.details && typeof analysis.details === 'object' ? analysis.details : {},
      routes,
      ...(report?.cost_micro_usd && { costUsd: (Number(report.cost_micro_usd) / 1e6).toFixed(4) }),
    })
    .where(and(eq(calls.id, callId), ne(calls.status, 'ended')))
    .returning({ id: calls.id });
  if (claimed.length && analysis.optOut === true) {
    await db.insert(blocklist).values({ phone: row.placePhone, reason: 'opt_out' }).onConflictDoNothing();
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
