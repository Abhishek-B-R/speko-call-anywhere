import LiveCall from '@/components/LiveCall';

export default async function CallPage({ params }: { params: Promise<{ id: string }> }) {
  return <LiveCall id={(await params).id} />;
}
