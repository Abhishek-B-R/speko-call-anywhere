'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Card from '@/components/Card';
import type { LiveView } from '@/lib/live';

export default function LiveCall({ id }: { id: string }) {
  const router = useRouter();
  const [view, setView] = useState<LiveView | null>(null);
  const [steer, setSteer] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    let stop = false;
    async function poll() {
      try {
        const res = await fetch(`/api/calls/${id}`);
        if (res.ok) {
          const v: LiveView = await res.json();
          setView(v);
          if (v.status === 'ended' && v.outcome) return router.replace(`/r/${id}`);
        }
      } catch {
        // A dropped request must not stop the loop, or the page sits on "Ringing…" forever.
      }
      if (!stop) setTimeout(poll, 1500);
    }
    poll();
    return () => {
      stop = true;
    };
  }, [id, router]);

  async function sendSteer(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/calls/${id}/steer`, { method: 'POST', body: JSON.stringify({ text: steer }) });
    setNote(res.ok ? 'Sent. The AI will work it in.' : ((await res.json()).reason ?? 'Not sent.'));
    if (res.ok) setSteer('');
  }

  const left = view ? Math.max(0, view.talkLimitSeconds - view.elapsedSeconds) : null;
  const live = view?.status === 'live';
  const ringing = !view || view.status === 'dialing';
  return (
    <main className="mx-auto max-w-3xl px-4 pt-8">
      <Card className="flex flex-col overflow-hidden">
        <header className="flex items-center gap-4 border-b border-bubble px-6 py-5">
          <div className="relative size-12 shrink-0">
            {ringing && <span aria-hidden="true" className="orb-ring absolute inset-0 rounded-full bg-accent/30" />}
            <div aria-hidden="true" className="relative flex size-12 items-center justify-center rounded-full bg-[#FFE7D6] font-bold text-[#B3480F]">
              {view?.placeName.slice(0, 1) ?? '…'}
            </div>
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold">{view?.placeName ?? 'Connecting…'}</h1>
            <p className="text-sm text-muted">
              {ringing ? 'Ringing…' : live ? `Speaking ${view?.language}` : 'Wrapping up…'}
            </p>
          </div>
          {live && left !== null && (
            <span className="rounded-full bg-accent px-3 py-1.5 text-sm font-semibold tabular-nums text-white">
              {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left
            </span>
          )}
        </header>

        <ol className="flex min-h-[360px] flex-col gap-3.5 p-6" aria-live="polite" aria-label="Call transcript">
          {view?.turns.length === 0 && <li className="m-auto text-muted">{ringing ? 'Waiting for them to pick up…' : 'Listening…'}</li>}
          {view?.turns.map((t) => {
            const me = t.speaker === 'agent';
            return (
              <li
                key={t.id}
                className={`max-w-[80%] px-4 py-3 ${me ? 'self-end rounded-[20px_20px_6px_20px] bg-accent text-white' : 'self-start rounded-[20px_20px_20px_6px] bg-bubble'}`}
              >
                <span className="sr-only">{me ? 'AI: ' : 'Them: '}</span>
                <div className="text-lg">{t.text}</div>
                <div className={`mt-1.5 text-sm ${me ? 'text-accent-soft' : 'text-muted'}`}>
                  {t.en ?? (t.final ? 'translating…' : '…')}
                </div>
              </li>
            );
          })}
        </ol>

        {view && view.status !== 'ended' && (
          <form onSubmit={sendSteer} className="flex flex-wrap items-center gap-2.5 border-t border-bubble px-5 py-4">
            <label className="flex min-w-0 flex-[1_1_240px]">
              <span className="sr-only">Add something for the AI, in English</span>
              <input
                className="min-w-0 flex-1 rounded-full border border-line bg-page px-5 py-3 text-base"
                maxLength={200}
                value={steer}
                onChange={(e) => setSteer(e.target.value)}
                placeholder={`Add something, in English (${view.steersLeft} left)`}
                disabled={view.steersLeft <= 0}
              />
            </label>
            <button className="min-h-[46px] rounded-full bg-ink px-5 font-semibold text-white disabled:opacity-40" disabled={!steer.trim() || view.steersLeft <= 0}>
              Send
            </button>
            <button
              type="button"
              aria-label="End call"
              onClick={() => fetch(`/api/calls/${id}/end`, { method: 'POST' })}
              className="flex size-[46px] items-center justify-center rounded-full bg-danger text-white"
            >
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 15c5-5 13-5 18 0l-2 3-4-1v-3c-2-.7-4-.7-6 0v3l-4 1z" />
              </svg>
            </button>
            {note && <p className="w-full px-2 text-sm text-muted">{note}</p>}
          </form>
        )}
      </Card>
    </main>
  );
}
