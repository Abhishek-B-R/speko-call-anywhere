import { eq } from 'drizzle-orm';
import { buildDialParams } from './agent';
import type { Db } from './db';
import { calls } from './db/schema';
import { checkPlace, checkTypedNumber, toE164, type Place } from './eligibility';
import type { Booking, GoalInput } from './goal';
import { isAdmin } from './admin';
import { SpekoApiError } from '@spekoai/sdk';
import { precheckUser, releaseCall, reserveCall, type NewCall } from './limits';

/** A place from search, or a business landline the user typed (with the name they gave it). */
type Target = { placeId: string; manual?: never } | { manual: { name: string; phone: string }; placeId?: never };

export type CallRequest =
  | ({ kind: 'question'; goal: string } & Target)
  | ({ kind: 'booking'; goal: string; booking?: Booking } & Target)
  | { kind: 'cancel'; parentCallId: string };

// Typed business names are user text: they are stored and shown on the receipt, never put in the agent prompt.
const TYPED_PLACE_NAME = 'the business';
const agentPlaceName = (placeId: string, placeName: string) => (placeId.startsWith('manual:') ? TYPED_PLACE_NAME : placeName);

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
  const goal = str(b.goal, 500);
  const placeId = str(b.placeId, 300);
  const m = (b.manual ?? {}) as Record<string, unknown>;
  const manual = { name: str(m.name, 60), phone: str(m.phone, 25) };
  const target: Target | null = placeId
    ? { placeId }
    : b.confirmBusiness === true && manual.name && manual.phone
      ? { manual: { name: manual.name, phone: manual.phone } }
      : null;
  if (!target || !goal) return null;
  if (b.kind === 'question') return { kind: 'question', goal, ...target };
  if (b.kind !== 'booking') return null;
  if (b.booking === undefined) return { kind: 'booking', goal, ...target };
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
  return { kind: 'booking', goal, ...target, booking: { name, date, time, partySize, ...(callerPhone && { callerPhone }) } };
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
    // A typed number is checked first: no network, and it gives the stable id the idempotency key needs.
    const typed = req.manual ? checkTypedNumber(req.manual.phone, now) : null;
    if (typed && !typed.ok) return { status: 400, body: { reason: typed.reason } };
    const targetId = typed?.ok ? `manual:${typed.e164}` : req.placeId!;
    // A 10-minute window: catches double clicks without making a later call reopen an old one.
    idempotencyKey = `${user.id}:${targetId}:${Math.floor(now.getTime() / 600_000)}`;
    const [repeat] = await db
      .select({ id: calls.id, status: calls.status })
      .from(calls)
      .where(eq(calls.idempotencyKey, idempotencyKey));
    if (repeat) {
      return repeat.status === 'ended'
        ? { status: 429, body: { reason: 'just_called' } }
        : { status: 200, body: { callId: repeat.id } };
    }
    const blocked = await precheckUser(db, { userId: user.id, isAdmin: isAdmin(user.email), now });
    if (blocked) return { status: blocked === 'disabled' ? 503 : 429, body: { reason: blocked } };
    const booking = req.kind === 'booking' ? req.booking : undefined;
    // The place lookup and the request screen don't depend on each other: run them together.
    const [place, goal] = await Promise.all([
      typed?.ok ? { id: targetId, name: req.manual!.name } : deps.getPlace(targetId),
      deps.checkGoal(db, user.id, { kind: req.kind, goal: req.goal, booking, placeName: TYPED_PLACE_NAME }),
    ]);
    if (!place) return { status: 400, body: { reason: 'unknown_place' } };
    const eligible = typed?.ok ? typed : checkPlace(place as Place);
    if (!eligible.ok) return { status: 400, body: { reason: eligible.reason } };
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
      buildDialParams({ to: fields.placePhone, language: fields.language, kind: fields.kind, task: fields.task, placeName: agentPlaceName(fields.placeId, fields.placeName), callId: reserved.callId }),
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
