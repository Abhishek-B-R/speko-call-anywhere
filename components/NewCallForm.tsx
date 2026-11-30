'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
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
  not_landline: 'That looks like a mobile number. Only business landlines can be called.',
  invalid_number: 'That phone number doesn’t look right. Include the country code, like +81 3 1234 5678.',
  closed: 'It’s outside business hours there right now. Try when they’re open.',
  unsupported_country: 'We can’t call that country yet.',
  blocked_country: 'US and Canada numbers can’t be called.',
  search_down: 'Place search is not working right now. Try again in a minute.',
  just_called: 'You just called this place. Give them a few minutes before calling again.',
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

  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [manual, setManual] = useState<{ name: string; phone: string; confirmed: boolean } | null>(null);
  const manualReady = !!manual && manual.name.trim() !== '' && manual.phone.trim() !== '' && manual.confirmed;
  const target = manual ? (manualReady ? { manual: { name: manual.name, phone: manual.phone }, confirmBusiness: true } : null) : place ? { placeId: place.id } : null;

  // Searches on Enter or the button, never per keystroke (OpenStreetMap's search forbids type-ahead).
  async function search() {
    if (q.trim().length < 3 || searching) return;
    setSearching(true);
    setPlace(null);
    const res = await fetch(`/api/places?q=${encodeURIComponent(q)}`).catch(() => null);
    setSearching(false);
    setSearched(true);
    if (res?.ok) {
      setResults(await res.json());
      setError('');
      return;
    }
    const reason = res ? ((await res.json().catch(() => ({}))) as { reason?: string }).reason : undefined;
    setResults([]);
    setError((reason && ERRORS[reason]) ?? 'Place search is not working right now. Try again in a minute.');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!target || busy) return;
    setBusy(true);
    setError('');
    const res = await fetch('/api/calls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, ...target, goal, ...(kind === 'booking' && { booking }) }),
    });
    const body = await res.json();
    if (res.ok) return router.push(`/call/${body.callId}`);
    setError(ERRORS[body.reason] ?? body.reason ?? 'Something went wrong.');
    setBusy(false);
  }

  const input = 'w-full rounded-2xl border border-line bg-page px-4 py-3 text-base';
  return (
    <form onSubmit={submit} className="mt-8 space-y-6">
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">Which place?</span>
        <span className="flex gap-2">
          <input
            className={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                search();
              }
            }}
            placeholder="ramen shibuya, taqueria roma norte…"
          />
          <button type="button" onClick={search} disabled={q.trim().length < 3 || searching} className="shrink-0 rounded-2xl bg-ink px-5 font-semibold text-white disabled:opacity-40">
            {searching ? 'Searching…' : 'Search'}
          </button>
        </span>
      </label>
      {!place && searched && !searching && results.length === 0 && !error && (
        <p className="text-sm text-muted">No places found. Try the shop name plus the area, like “ichiran shibuya”.</p>
      )}
      {!place && results.length > 0 && (
        <ul className="divide-y divide-bubble overflow-hidden rounded-2xl border border-line">
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                disabled={!r.eligibility.ok}
                onClick={() => setPlace(r)}
                className="w-full px-4 py-3 text-left enabled:hover:bg-page disabled:opacity-60"
              >
                <div className="font-medium">{r.name}</div>
                <div className="text-sm text-muted">
                  {r.address}
                  {!r.eligibility.ok && ` · ${WHY_NOT[r.eligibility.reason]}`}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!manual ? (
        !place && (
          <button type="button" className="text-sm font-medium text-accent underline" onClick={() => setManual({ name: '', phone: '', confirmed: false })}>
            Can&apos;t find it? Enter the number
          </button>
        )
      ) : (
        <div className="space-y-3 rounded-2xl border border-line p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Business name</span>
              <input className={input} maxLength={60} value={manual.name} onChange={(e) => setManual({ ...manual, name: e.target.value })} placeholder="Ichiran Shibuya" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">Their phone number, with country code</span>
              <input className={input} inputMode="tel" maxLength={25} value={manual.phone} onChange={(e) => setManual({ ...manual, phone: e.target.value })} placeholder="+81 3 3463 3667" />
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 size-4" checked={manual.confirmed} onChange={(e) => setManual({ ...manual, confirmed: e.target.checked })} />
            <span>This is the public landline of a business (shop, restaurant, hotel, salon). Personal and mobile numbers are refused.</span>
          </label>
          <button type="button" className="text-sm font-medium text-accent underline" onClick={() => setManual(null)}>
            Back to search
          </button>
        </div>
      )}
      {!manual && place && (
        <p className="flex items-center justify-between gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-ink">
          <span>
            Calling <strong>{place.name}</strong>
          </span>
          <button type="button" className="text-sm font-medium text-accent underline" onClick={() => setPlace(null)}>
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
            className="min-h-[44px] rounded-full border border-line px-5 font-medium aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-white"
          >
            {k === 'question' ? 'Ask a question' : 'Make a booking'}
          </button>
        ))}
      </fieldset>
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">What should it ask for? (English or your language)</span>
        <textarea className={input} rows={3} maxLength={500} value={goal} onChange={(e) => setGoal(e.target.value)} required />
      </label>
      {kind === 'question' && (
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button key={s} type="button" onClick={() => setGoal(s)} className="min-h-[36px] rounded-full bg-bubble px-4 text-sm hover:bg-line">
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
      {error && <p role="alert" className="font-medium text-danger">{error}</p>}
      <button disabled={!target || busy} className="rounded-full bg-accent px-7 py-3.5 font-semibold text-white disabled:opacity-40">
        {busy ? 'Checking…' : 'Call now'}
      </button>
      <p className="text-sm text-muted">The AI introduces itself as an AI and keeps it under {kind === 'booking' ? 3 : 2} minutes.</p>
    </form>
  );
}
