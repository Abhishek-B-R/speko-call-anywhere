'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { LiveView } from '@/lib/live';

export default function LiveCall({ id }: { id: string }) {
  const router = useRouter();
  const [view, setView] = useState<LiveView | null>(null);
  const [steer, setSteer] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    let stop = false;
    async function poll() {
      const res = await fetch(`/api/calls/${id}`);
      if (res.ok) {
        const v: LiveView = await res.json();
        setView(v);
        if (v.status === 'ended' && v.outcome) return router.replace(`/r/${id}`);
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
  return (
    <main className="mx-auto max-w-3xl px-4 pt-12">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {!view || view.status === 'dialing' ? 'Ringing…' : view.status === 'live' ? 'On the call' : 'Wrapping up…'}
        </h1>
        {view?.status === 'live' && left !== null && (
          <span className="tabular-nums text-zinc-400">
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left
          </span>
        )}
      </div>
      <ol className="mt-8 space-y-3" aria-live="polite">
        {view?.turns.map((t) => (
          <li key={t.id} className="grid gap-2 sm:grid-cols-2">
            <p className={t.speaker === 'agent' ? 'text-sky-300' : 'text-zinc-100'}>
              <span className="mr-2 text-xs uppercase text-zinc-500">{t.speaker === 'agent' ? 'AI' : 'Them'}</span>
              {t.text}
            </p>
            <p className="text-zinc-400">{t.en ?? (t.final ? 'translating…' : '…')}</p>
          </li>
        ))}
      </ol>
      {view && view.status !== 'ended' && (
        <div className="mt-10 space-y-3">
          <form onSubmit={sendSteer} className="flex gap-2">
            <input
              className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2"
              maxLength={200}
              value={steer}
              onChange={(e) => setSteer(e.target.value)}
              placeholder={`Add something, in English (${view.steersLeft} left)`}
              disabled={view.steersLeft <= 0}
            />
            <button className="rounded-lg bg-zinc-800 px-4" disabled={!steer.trim() || view.steersLeft <= 0}>
              Send
            </button>
          </form>
          {note && <p className="text-sm text-zinc-400">{note}</p>}
          <button
            onClick={() => fetch(`/api/calls/${id}/end`, { method: 'POST' })}
            className="rounded-full border border-red-500/60 px-4 py-1.5 text-red-300"
          >
            End call
          </button>
        </div>
      )}
    </main>
  );
}
