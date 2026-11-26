import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { auth } from '@/auth';
import Card from '@/components/Card';
import ReceiptActions from '@/components/ReceiptActions';
import { loadReceipt } from '@/lib/load-receipt';
import { OUTCOME_LABEL } from '@/lib/receipt';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const r = await loadReceipt((await params).id, null);
  return {
    title: r ? `An AI called ${r.placeName} in ${r.language} · Call Anywhere` : 'Call Anywhere',
    robots: { index: false, follow: false },
  };
}

const LABEL: Record<string, string> = { partySize: 'People', name: 'Name', date: 'Date', time: 'Time', answer: 'Answer' };

export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth().catch(() => null);
  const r = await loadReceipt(id, session?.user?.id ?? null);
  if (!r) notFound();
  const mins = r.durationSeconds ? `${Math.floor(r.durationSeconds / 60)}m ${r.durationSeconds % 60}s` : null;
  const facts: [string, string][] = [
    ['Where', `${r.placeName}, ${r.country}`],
    ['Called in', `${r.language}, by AI`],
    ...(mins ? ([['Call', mins]] as [string, string][]) : []),
    ...Object.entries(r.details).map(([k, v]) => [LABEL[k] ?? k, String(v)] as [string, string]),
  ];
  const routes = [r.routes.stt, r.routes.llm, r.routes.voice].filter(Boolean);
  return (
    <main className="mx-auto max-w-3xl px-4 pt-10">
      <Card className="overflow-hidden">
        <div className="p-6 sm:p-8">
          <p className="text-sm font-semibold text-accent">{r.outcome ? OUTCOME_LABEL[r.outcome] : 'Call ended'}</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            An AI called {r.placeName} for me in {r.language}.
          </h1>
          {r.summaryEn && <p className="mt-3 text-lg text-muted">{r.summaryEn}</p>}
          <dl className="mt-6 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2">
            {facts.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          {routes.length > 0 && (
            <p className="mt-5 text-sm text-muted">
              Picked by <span className="font-medium text-ink">Speko</span>: {routes.join(' / ')}
            </p>
          )}
          <ReceiptActions id={r.id} isOwner={r.isOwner} canCancel={r.canCancel} shareTranscript={r.shareTranscript} placeName={r.placeName} language={r.language} />
        </div>
        {r.turns && r.turns.length > 0 && (
          <ol className="flex flex-col gap-3 border-t border-bubble p-6 sm:p-8" aria-label="Call transcript">
            {r.turns.map((t) => {
              const me = t.speaker === 'agent';
              return (
                <li key={t.id} className={`max-w-[80%] px-4 py-3 ${me ? 'self-end rounded-[20px_20px_6px_20px] bg-accent text-white' : 'self-start rounded-[20px_20px_20px_6px] bg-bubble'}`}>
                  <div>{t.text}</div>
                  <div className={`mt-1 text-sm ${me ? 'text-accent-soft' : 'text-muted'}`}>{t.en}</div>
                </li>
              );
            })}
          </ol>
        )}
      </Card>
    </main>
  );
}
