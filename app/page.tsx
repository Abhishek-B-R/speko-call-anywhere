import Link from 'next/link';
import { sql } from 'drizzle-orm';
import Card from '@/components/Card';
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

const DEMO = [
  { me: true, text: '金曜日の夜7時に2名で予約できますか？', en: 'Could I book a table for 2 on Friday at 7pm?' },
  { me: false, text: '7時ですね、大丈夫です。お待ちしております。', en: "7 o'clock, that's fine. We look forward to seeing you." },
];

export default async function Home() {
  const s = await stats();
  const open = openNowCountries();
  return (
    <main className="mx-auto max-w-3xl px-4 pt-16 sm:pt-24">
      <p className="text-sm font-semibold text-accent">Call Anywhere</p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-6xl">An AI that calls any shop in the world, in their language.</h1>
      <p className="mt-5 text-lg text-muted">
        Type what you want in English. It phones the place in Japanese, Korean, Spanish, Hindi and more, and you watch the
        conversation live, translated. You get a receipt when it hangs up.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <Link href="/call/new" className="rounded-full bg-accent px-7 py-3.5 font-semibold text-white hover:bg-[#1c43ad]">
          Make a call
        </Link>
        <a href="https://github.com/Abhishek-B-R/speko-call-anywhere" className="rounded-full border border-ink/15 px-6 py-3.5 font-semibold hover:bg-bubble">
          View code on GitHub
        </a>
        {/* Hidden while small: a tiny count reads as weak social proof. */}
        {s && s.calls >= 50 && (
          <span className="text-sm text-muted">
            {s.calls} calls placed in {s.languages} {s.languages === 1 ? 'language' : 'languages'}
          </span>
        )}
      </div>
      {open.length > 0 && <p className="mt-5 text-sm text-muted">Open right now: {open.join(', ')}.</p>}

      <Card className="mt-12 p-6">
        <ol className="flex flex-col gap-3" aria-label="Example call">
          {DEMO.map((m) => (
            <li
              key={m.text}
              className={`max-w-[80%] px-4 py-3 ${m.me ? 'self-end rounded-[20px_20px_6px_20px] bg-accent text-white' : 'self-start rounded-[20px_20px_20px_6px] bg-bubble'}`}
            >
              <div className="text-lg">{m.text}</div>
              <div className={`mt-1 text-sm ${m.me ? 'text-accent-soft' : 'text-muted'}`}>{m.en}</div>
            </li>
          ))}
        </ol>
      </Card>

      <ul className="mt-12 grid gap-4 text-muted sm:grid-cols-3">
        <li>
          <strong className="block text-ink">Always says it&apos;s an AI</strong>
          Businesses can opt out for good, on the call.
        </li>
        <li>
          <strong className="block text-ink">Real businesses only</strong>
          Business landlines only. Never a mobile number.
        </li>
        <li>
          <strong className="block text-ink">Short and fair</strong>
          One call a day per person, 2 to 3 minutes max.
        </li>
      </ul>
    </main>
  );
}
