import Link from 'next/link';
import { sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { calls } from '@/lib/db/schema';
import { openNowCountries } from '@/lib/open-now';

export const dynamic = 'force-dynamic';

async function stats(): Promise<{ calls: number; languages: number } | null> {
  try {
    const [row] = await getDb()
      .select({ calls: sql<number>`count(*)::int`, languages: sql<number>`count(distinct ${calls.language})::int` })
      .from(calls)
      .where(sql`${calls.status} = 'ended'`);
    return row;
  } catch {
    return null;
  }
}

export default async function Home() {
  const s = await stats();
  const open = openNowCountries();
  return (
    <main className="mx-auto max-w-2xl px-4 pt-20">
      <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
        Call any business in the world, in their language.
      </h1>
      <p className="mt-5 text-lg text-zinc-300">
        Type what you want in English. An AI phones the place in Japanese, Korean, Spanish, Hindi and more, and you
        watch the conversation live, translated. You get a receipt when it hangs up.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Link href="/call/new" className="rounded-full bg-white px-6 py-3 font-medium text-zinc-950 hover:bg-zinc-200">
          Make a call
        </Link>
        {s && s.calls > 0 && (
          <span className="text-sm text-zinc-400">
            {s.calls} calls placed in {s.languages} languages
          </span>
        )}
      </div>
      {open.length > 0 && (
        <p className="mt-6 text-sm text-zinc-400">Open right now: {open.join(', ')}.</p>
      )}
      <ul className="mt-12 space-y-3 text-zinc-300">
        <li>The AI always says it&apos;s an AI, and businesses can opt out for good.</li>
        <li>Real businesses only, picked from Google Maps. Never a typed number.</li>
        <li>One call a day per person, two to three minutes max.</li>
      </ul>
    </main>
  );
}
