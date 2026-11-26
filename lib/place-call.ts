import { eq } from 'drizzle-orm';
import { buildDialParams } from './agent';
import type { Db } from './db';
import { calls } from './db/schema';
import { checkPlace, toE164, type Place } from './eligibility';
import type { Booking, GoalInput } from './goal';
import { isAdmin } from './admin';
import { SpekoApiError } from '@spekoai/sdk';
import { precheckUser, releaseCall, reserveCall, type NewCall } from './limits';

export type CallRequest =
  | { kind: 'question'; placeId: string; goal: string }
  | { kind: 'booking'; placeId: string; goal: string; booking?: Booking }
  | { kind: 'cancel'; parentCallId: string };

export type PlaceCallDeps = {
  db: Db;
  getPlace: (id: string) => Promise<Place | null>;
  checkGoal: (db: Db, userId: string, input: GoalInput) => Promise<{ ok: true; task: string } | { ok: false; reason: string }>;
  dial: (params: ReturnType<typeof buildDialParams>) => Promise<{ sessionId: string }>;
  now?: () => Date;
};

type Result = { status: number; body: Record<string, unknown> };

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null);

/** Validates an untrusted request body. Returns null for anything malformed. */
export function parseCallRequest(body: unknown): CallRequest | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (b.kind === 'cancel') {
    const parentCallId = str(b.parentCallId, 64);
    return parentCallId ? { kind: 'cancel', parentCallId } : null;
  }
  const placeId = str(b.placeId, 300);
  const goal = str(b.goal, 500);
  if (!placeId || !goal) return null;
  if (b.kind === 'question') return { kind: 'question', placeId, goal };
  if (b.kind !== 'booking') return null;
  if (b.booking === undefined) return { kind: 'booking', placeId, goal };
  const bk = b.booking as Record<string, unknown>;
  const name = str(bk?.name, 60);
  const date = str(bk?.date, 20);
  const time = str(bk?.time, 20);
  const partySize = Number(bk?.partySize);
  const rawPhone = bk?.callerPhone === undefined || bk.callerPhone === '' ? undefined : str(bk.callerPhone, 25);
  const callerPhone = rawPhone === undefined ? undefined : rawPhone ? (toE164(rawPhone)?.e164 ?? null) : null;
  if (!name || !date || !time || !Number.isInteger(partySize) || partySize < 1 || partySize > 20 || callerPhone === null) {
    return null;
  }
  return { kind: 'booking', placeId, goal, booking: { name, date, time, partySize, ...(callerPhone && { callerPhone }) } };
}

export async function placeCall(deps: PlaceCallDeps, user: { id: string; email: string }, req: CallRequest): Promise<Result> {
  const { db } = deps;
  const now = deps.now?.() ?? new Date();
  let fields: Omit<NewCall, 'idempotencyKey'>;
  let idempotencyKey: string;

  if (req.kind === 'cancel') {
    const [parent] = await db.select().from(calls).where(eq(calls.id, req.parentCallId));
    if (!parent || parent.userId !== user.id) return { status: 404, body: { reason: 'not_found' } };
    const d = parent.details ?? {};
    fields = {
      ...pick(parent),
      kind: 'cancel',
      parentCallId: parent.id,
      task: `Cancel the booking for ${d.name ?? 'the customer'} on ${d.date ?? 'the booked date'} at ${d.time ?? 'the booked time'} for ${d.partySize ?? 'the booked number of'} people. Apologize for the change.`,
    };
    idempotencyKey = `cancel:${parent.id}`;
  } else {
    idempotencyKey = `${user.id}:${req.placeId}:${now.toISOString().slice(0, 10)}`;
    const [repeat] = await db.select({ id: calls.id }).from(calls).where(eq(calls.idempotencyKey, idempotencyKey));
    if (repeat) return { status: 200, body: { callId: repeat.id } };
    const blocked = await precheckUser(db, { userId: user.id, isAdmin: isAdmin(user.email), now });
    if (blocked) return { status: blocked === 'disabled' ? 503 : 429, body: { reason: blocked } };
    const place = await deps.getPlace(req.placeId);
    if (!place) return { status: 400, body: { reason: 'unknown_place' } };
    const eligible = checkPlace(place);
    if (!eligible.ok) return { status: 400, body: { reason: eligible.reason } };
    const booking = req.kind === 'booking' ? req.booking : undefined;
    const goal = await deps.checkGoal(db, user.id, { kind: req.kind, goal: req.goal, booking, placeName: place.name });
    if (!goal.ok) return { status: 400, body: { reason: goal.reason } };
    fields = {
      userId: user.id,
      placeId: place.id,
      placeName: place.name,
      placePhone: eligible.e164,
      country: eligible.country,
      language: eligible.language,
      kind: req.kind,
      task: goal.task,
      callerPhone: booking?.callerPhone,
    };
  }

  const reserved = await reserveCall(db, { call: { ...fields, idempotencyKey }, isAdmin: isAdmin(user.email), now });
  if (!reserved.ok) {
    const status = reserved.reason === 'disabled' ? 503 : reserved.reason === 'not_cancellable' ? 400 : 429;
    return { status, body: { reason: reserved.reason, ...(reserved.retryAt && { retryAt: reserved.retryAt }) } };
  }
  if (reserved.existing) return { status: 200, body: { callId: reserved.callId } };

  try {
    const { sessionId } = await deps.dial(
      buildDialParams({ to: fields.placePhone, language: fields.language, kind: fields.kind, task: fields.task, placeName: fields.placeName, callId: reserved.callId }),
    );
    await db.update(calls).set({ spekoCallId: sessionId }).where(eq(calls.id, reserved.callId));
  } catch (err) {
    // Only a clear refusal (4xx) means no call exists. A timeout or 5xx may have dialed anyway,
    // so the row keeps its reservation and limits instead of letting the user redial.
    if (err instanceof SpekoApiError && err.status >= 400 && err.status < 500 && err.status !== 408) {
      await releaseCall(db, reserved.callId);
    } else {
      await db
        .update(calls)
        .set({ status: 'ended', outcome: 'no_answer', summaryEn: 'The call could not be confirmed.', endedAt: now })
        .where(eq(calls.id, reserved.callId));
    }
    return { status: 502, body: { reason: 'dial_failed' } };
  }
  return { status: 200, body: { callId: reserved.callId } };
}

const pick = (c: typeof calls.$inferSelect) => ({
  userId: c.userId,
  placeId: c.placeId,
  placeName: c.placeName,
  placePhone: c.placePhone,
  country: c.country,
  language: c.language,
  callerPhone: c.callerPhone ?? undefined,
});
