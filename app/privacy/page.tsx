import Card from '@/components/Card';

export const metadata = { title: 'Privacy · Call Anywhere' };

export default function Privacy() {
  return (
    <main className="mx-auto max-w-3xl px-4 pt-16">
      <Card className="space-y-4 p-8 text-muted">
        <h1 className="text-3xl font-bold text-ink">Privacy</h1>
        <p>Call Anywhere places short phone calls to businesses for a signed-in customer. Every call starts by saying it is an AI assistant and that the call is transcribed.</p>
        <h2 className="pt-2 text-xl font-semibold text-ink">What we keep</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>Your Google name and email, to limit calls to one a day per person.</li>
          <li>The business you called (from Google Maps), your request, the outcome, and the cost.</li>
          <li>The text transcript of the call. Transcripts are deleted after 30 days. Audio is not recorded.</li>
          <li>A phone number you typed for a booking is only read out on that call and never shown on the receipt.</li>
        </ul>
        <h2 className="pt-2 text-xl font-semibold text-ink">For businesses</h2>
        <p>If you&apos;d rather not get calls from this AI, say so on the call. The number is then blocked for good, and the AI ends the call.</p>
        <p>Calls run on Speko&apos;s voice platform. Receipts are not indexed by search engines.</p>
      </Card>
    </main>
  );
}
