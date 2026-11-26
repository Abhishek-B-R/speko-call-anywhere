import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import ReceiptActions from '@/components/ReceiptActions';
import { loadReceipt } from '@/lib/load-receipt';
import { OUTCOME_LABEL } from '@/lib/receipt';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const r = await loadReceipt((await params).id, null);
  return {
    title: r ? `${r.outcome ? OUTCOME_LABEL[r.outcome] : 'Call'}: ${r.placeName} · Call Anywhere` : 'Call Anywhere',
    robots: { index: false, follow: false },
  };
}

export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth().catch(() => null);
  const r = await loadReceipt(id, session?.user?.id ?? null);
  if (!r) notFound();
  const mins = r.durationSeconds ? `${Math.floor(r.durationSeconds / 60)}m ${r.durationSeconds % 60}s` : null;
  return (
    <main className="mx-auto max-w-2xl px-4 pt-16">
      <p className="text-sm uppercase tracking-wide text-zinc-500">Receipt</p>
      <h1 className="mt-2 text-3xl font-semibold">
        {r.outcome ? OUTCOME_LABEL[r.outcome] : 'Call ended'}: {r.placeName}
      </h1>
      {r.summaryEn && <p className="mt-3 text-lg text-zinc-300">{r.summaryEn}</p>}
      <dl className="mt-8 grid grid-cols-2 gap-y-2 text-sm">
        <dt className="text-zinc-500">Country</dt>
        <dd>{r.country}</dd>
        <dt className="text-zinc-500">Called in</dt>
        <dd>{r.language}, by AI</dd>
        {mins && (
          <>
            <dt className="text-zinc-500">Duration</dt>
            <dd>{mins}</dd>
          </>
        )}
        {Object.entries(r.details).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-zinc-500">{k === 'partySize' ? 'People' : k[0].toUpperCase() + k.slice(1)}</dt>
            <dd>{String(v)}</dd>
          </div>
        ))}
        {Object.entries(r.routes).map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-zinc-500">{k === 'stt' ? 'Speech-to-text' : 'Voice'} (picked by Speko)</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <ReceiptActions id={r.id} isOwner={r.isOwner} canCancel={r.canCancel} shareTranscript={r.shareTranscript} placeName={r.placeName} language={r.language} />
      {r.turns && r.turns.length > 0 && (
        <ol className="mt-10 space-y-3 border-t border-zinc-800 pt-6">
          {r.turns.map((t) => (
            <li key={t.id} className="grid gap-2 sm:grid-cols-2">
              <p className={t.speaker === 'agent' ? 'text-sky-300' : ''}>{t.text}</p>
              <p className="text-zinc-400">{t.en}</p>
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
