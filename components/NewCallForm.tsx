'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { Eligibility, Place } from '@/lib/eligibility';

type Result = Place & { eligibility: Eligibility };

const WHY_NOT: Record<string, string> = {
  no_phone: 'No phone number listed',
  blocked_country: 'US and Canada are not supported',
  unsupported_country: 'Country not supported yet',
  blocked_type: 'We never call this kind of place',
  unsupported_type: 'Only restaurants, cafes, hotels, salons, shops and museums',
  closed: 'Closed right now',
};

const ERRORS: Record<string, string> = {
  user_daily: 'You have used today’s call. Come back tomorrow.',
  user_total: 'You have used all 3 calls. Thanks for trying it!',
  user_same_business: 'You already called this place.',
  business_daily: 'This place has had enough calls today. Try another.',
  blocklisted: 'This place asked not to get AI calls.',
  lines_full: 'Today’s lines are full. Come back tomorrow.',
  disabled: 'Calls are paused right now.',
  dial_failed: 'The call could not be placed. Try again in a minute.',
  bad_request: 'Something in the form is missing.',
};

const SUGGESTIONS = ['Do you have vegetarian options?', 'Are you open on Sunday?', 'How long is the wait right now?'];

export default function NewCallForm() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Result[]>([]);
  const [place, setPlace] = useState<Result | null>(null);
  const [kind, setKind] = useState<'question' | 'booking'>('question');
  const [goal, setGoal] = useState('');
  const [booking, setBooking] = useState({ name: '', date: '', time: '', partySize: 2, callerPhone: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (q.trim().length < 3) return;
    const t = setTimeout(async () => {
      const res = await fetch(`/api/places?q=${encodeURIComponent(q)}`);
      if (res.ok) setResults(await res.json());
    }, 400);
    return () => clearTimeout(t);
  }, [q]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!place || busy) return;
    setBusy(true);
    setError('');
    const res = await fetch('/api/calls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, placeId: place.id, goal, ...(kind === 'booking' && { booking }) }),
    });
    const body = await res.json();
    if (res.ok) return router.push(`/call/${body.callId}`);
    setError(ERRORS[body.reason] ?? body.reason ?? 'Something went wrong.');
    setBusy(false);
  }

  const input = 'w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2';
  return (
    <form onSubmit={submit} className="mt-8 space-y-6">
      <label className="block">
        <span className="text-sm text-zinc-400">Which place?</span>
        <input className={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="ramen shibuya, taqueria roma norte…" />
      </label>
      {!place && results.length > 0 && (
        <ul className="divide-y divide-zinc-800 rounded-lg border border-zinc-800">
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                disabled={!r.eligibility.ok}
                onClick={() => setPlace(r)}
                className="w-full px-3 py-2 text-left enabled:hover:bg-zinc-900 disabled:opacity-50"
              >
                <div className="font-medium">{r.name}</div>
                <div className="text-sm text-zinc-400">
                  {r.address}
                  {!r.eligibility.ok && ` · ${WHY_NOT[r.eligibility.reason]}`}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {place && (
        <p className="rounded-lg border border-zinc-700 px-3 py-2">
          Calling <strong>{place.name}</strong>{' '}
          <button type="button" className="ml-2 text-sm underline" onClick={() => setPlace(null)}>
            change
          </button>
        </p>
      )}
      <fieldset className="flex gap-2">
        {(['question', 'booking'] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className="rounded-full border border-zinc-700 px-4 py-1.5 aria-pressed:bg-white aria-pressed:text-zinc-950"
          >
            {k === 'question' ? 'Ask a question' : 'Make a booking'}
          </button>
        ))}
      </fieldset>
      <label className="block">
        <span className="text-sm text-zinc-400">What should it say? (in English, or your language)</span>
        <textarea className={input} rows={3} maxLength={500} value={goal} onChange={(e) => setGoal(e.target.value)} required />
      </label>
      {kind === 'question' && (
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => setGoal(s)} className="rounded-full bg-zinc-900 px-3 py-1 text-sm">
              {s}
            </button>
          ))}
        </div>
      )}
      {kind === 'booking' && (
        <div className="grid grid-cols-2 gap-3">
          <input className={input} placeholder="Name for the booking" required value={booking.name} onChange={(e) => setBooking({ ...booking, name: e.target.value })} />
          <input className={input} type="number" min={1} max={20} aria-label="Party size" value={booking.partySize} onChange={(e) => setBooking({ ...booking, partySize: Number(e.target.value) })} />
          <input className={input} type="date" aria-label="Date" required value={booking.date} onChange={(e) => setBooking({ ...booking, date: e.target.value })} />
          <input className={input} type="time" aria-label="Time" required value={booking.time} onChange={(e) => setBooking({ ...booking, time: e.target.value })} />
          <input className={`${input} col-span-2`} placeholder="Your phone, only if they insist (optional)" value={booking.callerPhone} onChange={(e) => setBooking({ ...booking, callerPhone: e.target.value })} />
        </div>
      )}
      {error && <p role="alert" className="text-red-400">{error}</p>}
      <button disabled={!place || busy} className="rounded-full bg-white px-6 py-3 font-medium text-zinc-950 disabled:opacity-40">
        {busy ? 'Checking…' : 'Call now'}
      </button>
      <p className="text-sm text-zinc-500">The AI introduces itself as an AI and keeps it under {kind === 'booking' ? 3 : 2} minutes.</p>
    </form>
  );
}
