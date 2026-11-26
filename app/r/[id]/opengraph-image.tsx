import { ImageResponse } from 'next/og';
import { loadReceipt } from '@/lib/load-receipt';
import { OUTCOME_LABEL } from '@/lib/receipt';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const r = await loadReceipt((await params).id, null);
  const mins = r?.durationSeconds ? `${Math.floor(r.durationSeconds / 60)}m ${r.durationSeconds % 60}s` : '';
  const line = r?.turns?.find((t) => t.speaker === 'business');
  return new ImageResponse(
    (
      <div style={{ display: 'flex', width: '100%', height: '100%', background: '#F4F5F7', padding: '56px 72px', gap: 56, alignItems: 'center', color: '#14161A', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, flex: 1 }}>
          <div style={{ alignSelf: 'flex-end', background: '#2453D6', color: '#FFFFFF', borderRadius: '26px 26px 8px 26px', padding: '18px 24px', fontSize: 30 }}>
            {r ? `Calling ${r.placeName}…` : 'Calling…'}
          </div>
          <div style={{ alignSelf: 'flex-start', background: '#FFFFFF', borderRadius: '26px 26px 26px 8px', padding: '18px 24px', fontSize: 30 }}>
            {r?.summaryEn ?? 'Call ended.'}
          </div>
          {line?.en && <div style={{ fontSize: 22, color: '#5D6470' }}>{`“${line.en}”`}</div>}
        </div>
        <div style={{ width: 440, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 24, fontWeight: 700, color: '#2453D6' }}>{r?.outcome ? OUTCOME_LABEL[r.outcome] : 'Call'}</div>
          <div style={{ fontSize: 58, fontWeight: 700, lineHeight: 1.04 }}>
            {r ? `An AI called ${r.placeName} for me in ${r.language}.` : 'Call Anywhere'}
          </div>
          <div style={{ fontSize: 24, color: '#5D6470' }}>{r ? `${r.country}${mins ? ` · ${mins}` : ''}` : ''}</div>
          <div style={{ fontSize: 20, color: '#5D6470', marginTop: 12 }}>Call Anywhere · built on Speko</div>
        </div>
      </div>
    ),
    size,
  );
}
