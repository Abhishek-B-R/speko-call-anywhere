import { ImageResponse } from 'next/og';
import { loadReceipt } from '@/lib/load-receipt';
import { OUTCOME_LABEL } from '@/lib/receipt';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const r = await loadReceipt((await params).id, null);
  const mins = r?.durationSeconds ? `${Math.floor(r.durationSeconds / 60)}m ${r.durationSeconds % 60}s` : '';
  return new ImageResponse(
    (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: '100%', height: '100%', padding: 72, background: '#09090b', color: '#fafafa', fontSize: 40 }}>
        <div style={{ fontSize: 28, color: '#a1a1aa' }}>CALL ANYWHERE · RECEIPT</div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 76, fontWeight: 700 }}>{r?.outcome ? OUTCOME_LABEL[r.outcome] : 'Call'}</div>
          <div style={{ marginTop: 12 }}>{r ? `${r.placeName}, ${r.country}` : ''}</div>
          <div style={{ marginTop: 12, color: '#a1a1aa' }}>{r ? `Called in ${r.language} by AI ${mins ? `· ${mins}` : ''}` : ''}</div>
        </div>
        <div style={{ fontSize: 28, color: '#a1a1aa' }}>Built on Speko</div>
      </div>
    ),
    size,
  );
}
