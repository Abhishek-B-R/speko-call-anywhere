'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function ReceiptActions(p: {
  id: string;
  isOwner: boolean;
  canCancel: boolean;
  shareTranscript: boolean;
  placeName: string;
  language: string;
}) {
  const router = useRouter();
  const [note, setNote] = useState('');
  const url = typeof window === 'undefined' ? '' : window.location.href;
  const text = `An AI just called ${p.placeName} for me in ${p.language} while I watched the live translation. Built on @speko_ai`;

  async function cancel() {
    if (!confirm('Place one more call to cancel this booking?')) return;
    const res = await fetch(`/api/calls/${p.id}/cancel`, { method: 'POST' });
    const body = await res.json();
    if (res.ok) router.push(`/call/${body.callId}`);
    else setNote(body.reason === 'closed' ? 'They are closed right now. Try again when they open.' : 'Could not place the cancel call.');
  }

  async function toggleShare() {
    await fetch(`/api/calls/${p.id}/share`, { method: 'POST', body: JSON.stringify({ share: !p.shareTranscript }) });
    router.refresh();
  }

  return (
    <div className="mt-7 flex flex-wrap gap-3">
      <a className="rounded-full bg-accent px-5 py-3 font-semibold text-white" target="_blank" rel="noreferrer"
        href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`}>
        Share on X
      </a>
      <a className="rounded-full border border-line px-5 py-3 font-medium" target="_blank" rel="noreferrer"
        href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`}>
        Share on LinkedIn
      </a>
      {p.isOwner && (
        <button onClick={toggleShare} className="rounded-full border border-line px-5 py-3 font-medium">
          {p.shareTranscript ? 'Hide transcript from others' : 'Show transcript to others'}
        </button>
      )}
      {p.canCancel && (
        <button onClick={cancel} className="rounded-full border border-danger/40 px-5 py-3 font-medium text-danger">
          Cancel this booking
        </button>
      )}
      {note && <p role="alert" className="w-full text-sm font-medium text-danger">{note}</p>}
    </div>
  );
}
