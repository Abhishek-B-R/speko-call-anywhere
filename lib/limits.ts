import { and, eq, gte, lt, ne, sql } from 'drizzle-orm';
import { COUNTRIES } from './countries';
import type { Db } from './db';
import { blocklist, calls, type CallKind } from './db/schema';

export const TALK_SECONDS: Record<CallKind, number> = { question: 120, booking: 180, cancel: 120 };
export const RING_SECONDS = 30;
const AGENT_RATE_PER_MIN = 0.09;
const USER_DAILY = 1;
const USER_TOTAL = 3;
const BUSINESS_DAILY = 3;

export type NewCall = {
  userId: string;
  placeId: string;
  placeName: string;
  placePhone: string;
  country: string;
  language: string;
  kind: CallKind;
  parentCallId?: string;
  task: string;
  callerPhone?: string;
  idempotencyKey: string;
};

export type ReserveResult =
  | { ok: true; callId: string; reservedUsd: number; existing: boolean }
  | {
      ok: false;
      reason:
        | 'disabled'
        | 'blocklisted'
        | 'user_daily'
        | 'user_total'
        | 'user_same_business'
        | 'business_daily'
        | 'not_cancellable'
        | 'lines_full';
      retryAt?: string;
    };

/** The most a call can cost: carriers bill whole minutes, ringing included. */
export function worstCaseUsd(kind: CallKind, country: string): number {
  const minutes = Math.ceil((TALK_SECONDS[kind] + RING_SECONDS) / 60);
  return minutes * (COUNTRIES[country].ratePerMin + AGENT_RATE_PER_MIN);
}

const utcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/**
 * Checks every limit and, if the call may go ahead, inserts its row holding the
 * worst-case cost. One advisory lock serializes reservations so parallel requests
 * can't overshoot a limit or the spend cap.
 */
export async function reserveCall(
  db: Db,
  { call, isAdmin, now = new Date() }: { call: NewCall; isAdmin: boolean; now?: Date },
): Promise<ReserveResult> {
  if (process.env.CALLS_ENABLED === 'false') return { ok: false, reason: 'disabled' };

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(4242)`);

    const [existing] = await tx.select().from(calls).where(eq(calls.idempotencyKey, call.idempotencyKey));
    if (existing) return { ok: true, callId: existing.id, reservedUsd: Number(existing.reservedUsd), existing: true };

    const [blocked] = await tx.select().from(blocklist).where(eq(blocklist.phone, call.placePhone));
    if (blocked) return { ok: false, reason: 'blocklisted' };

    const dayStart = utcDay(now);
    const dayEnd = new Date(dayStart.getTime() + 86_400_000);
    const today = and(gte(calls.createdAt, dayStart), lt(calls.createdAt, dayEnd));
    const count = async (where: ReturnType<typeof and>) =>
      (await tx.select({ n: sql<number>`count(*)::int` }).from(calls).where(where))[0].n;

    if (call.kind === 'cancel') {
      const [parent] = call.parentCallId
        ? await tx.select().from(calls).where(eq(calls.id, call.parentCallId))
        : [];
      const alreadyCancelled =
        parent && (await count(and(eq(calls.kind, 'cancel'), eq(calls.parentCallId, parent.id)))) > 0;
      if (!parent || parent.userId !== call.userId || parent.outcome !== 'booked' || alreadyCancelled) {
        return { ok: false, reason: 'not_cancellable' };
      }
    } else {
      const notCancel = ne(calls.kind, 'cancel');
      if (!isAdmin) {
        const mine = and(eq(calls.userId, call.userId), notCancel);
        if ((await count(and(mine, today))) >= USER_DAILY) return { ok: false, reason: 'user_daily' };
        if ((await count(mine)) >= USER_TOTAL) return { ok: false, reason: 'user_total' };
        if ((await count(and(mine, eq(calls.placePhone, call.placePhone)))) > 0) {
          return { ok: false, reason: 'user_same_business' };
        }
      }
      if ((await count(and(eq(calls.placePhone, call.placePhone), notCancel, today))) >= BUSINESS_DAILY) {
        return { ok: false, reason: 'business_daily' };
      }
    }

    const reservedUsd = worstCaseUsd(call.kind, call.country);
    const [{ spent }] = await tx
      .select({ spent: sql<string>`coalesce(sum(coalesce(${calls.costUsd}, ${calls.reservedUsd})), 0)` })
      .from(calls)
      .where(today);
    const cap = Number(process.env.DAILY_SPEND_CAP_USD ?? 20);
    if (Number(spent) + reservedUsd > cap) {
      return { ok: false, reason: 'lines_full', retryAt: dayEnd.toISOString() };
    }

    const [row] = await tx
      .insert(calls)
      .values({ ...call, status: 'dialing', reservedUsd: reservedUsd.toFixed(4), createdAt: now })
      .returning({ id: calls.id });
    return { ok: true, callId: row.id, reservedUsd, existing: false };
  });
}

/**
 * Cheap read-only check run before paid work (Places lookup, model screen) so a user with
 * no calls left can't loop them. reserveCall stays the authority.
 */
export async function precheckUser(
  db: Db,
  { userId, isAdmin, now = new Date() }: { userId: string; isAdmin: boolean; now?: Date },
): Promise<'disabled' | 'user_daily' | 'user_total' | 'lines_full' | null> {
  if (process.env.CALLS_ENABLED === 'false') return 'disabled';
  const dayStart = utcDay(now);
  const today = gte(calls.createdAt, dayStart);
  if (!isAdmin) {
    const mine = and(eq(calls.userId, userId), ne(calls.kind, 'cancel'));
    const [{ day, total }] = await db
      .select({
        day: sql<number>`count(*) filter (where ${calls.createdAt} >= ${dayStart.toISOString()})::int`,
        total: sql<number>`count(*)::int`,
      })
      .from(calls)
      .where(mine);
    if (day >= USER_DAILY) return 'user_daily';
    if (total >= USER_TOTAL) return 'user_total';
  }
  const [{ spent }] = await db
    .select({ spent: sql<string>`coalesce(sum(coalesce(${calls.costUsd}, ${calls.reservedUsd})), 0)` })
    .from(calls)
    .where(today);
  return Number(spent) >= Number(process.env.DAILY_SPEND_CAP_USD ?? 20) ? 'lines_full' : null;
}

export async function settleCall(db: Db, callId: string, costUsd: number): Promise<void> {
  await db.update(calls).set({ costUsd: costUsd.toFixed(4) }).where(eq(calls.id, callId));
}

/** A dial that failed never happened: drop its row so it frees the limits and the cap. */
export async function releaseCall(db: Db, callId: string): Promise<void> {
  await db.delete(calls).where(eq(calls.id, callId));
}
