import { desc, gte, ne, sql } from 'drizzle-orm';
import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import AdminActions from '@/components/AdminActions';
import { isAdmin } from '@/lib/admin';
import { getDb } from '@/lib/db';
import { blocklist, calls, refusals } from '@/lib/db/schema';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false } };

export default async function Admin() {
  const session = await auth();
  if (!session?.user?.email || !isAdmin(session.user.email)) notFound();
  const db = getDb();
  const dayStart = new Date(new Date().toISOString().slice(0, 10));
  const [live, [{ spent }], latestRefusals, blocked] = await Promise.all([
    db.select().from(calls).where(ne(calls.status, 'ended')).orderBy(desc(calls.createdAt)).limit(50),
    db.select({ spent: sql<string>`coalesce(sum(coalesce(${calls.costUsd}, ${calls.reservedUsd})), 0)` }).from(calls).where(gte(calls.createdAt, dayStart)),
    db.select().from(refusals).orderBy(desc(refusals.createdAt)).limit(50),
    db.select().from(blocklist).orderBy(desc(blocklist.createdAt)),
  ]);
  const cap = Number(process.env.DAILY_SPEND_CAP_USD ?? 20);
  return (
    <main className="mx-auto max-w-4xl space-y-10 px-4 pt-12 text-sm">
      <h1 className="text-2xl font-semibold">Admin</h1>
      <p>
        Today: ${Number(spent).toFixed(2)} of ${cap.toFixed(2)} · Calls enabled:{' '}
        <strong>{process.env.CALLS_ENABLED === 'false' ? 'NO (kill switch on)' : 'yes'}</strong> (flip CALLS_ENABLED in Vercel)
      </p>
      <section>
        <h2 className="mb-2 text-lg font-semibold">Live calls</h2>
        {live.length === 0 && <p className="text-zinc-500">None.</p>}
        <ul className="space-y-2">
          {live.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-4 border-b border-zinc-800 pb-2">
              <span>{c.placeName} · {c.language} · {c.kind} · {c.task}</span>
              <AdminActions action={{ action: 'end', callId: c.id }} label="End" />
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-2 text-lg font-semibold">Blocklist</h2>
        <AdminActions action={{ action: 'block', phone: '' }} label="Block number" withInput />
        <ul className="mt-2 space-y-1">
          {blocked.map((b) => (
            <li key={b.phone} className="flex justify-between">
              <span>{b.phone} · {b.reason}</span>
              <AdminActions action={{ action: 'unblock', phone: b.phone }} label="Unblock" />
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-2 text-lg font-semibold">Refused requests</h2>
        <ul className="space-y-1">
          {latestRefusals.map((r) => (
            <li key={r.id}>
              <span className="text-zinc-500">{r.createdAt.toISOString().slice(0, 16)}</span> “{r.text}” → {r.reason}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
