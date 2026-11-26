import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Call Anywhere',
  description: 'An AI that phones a business abroad in the local language for you, while you watch the live translated transcript.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-zinc-950 text-zinc-100 antialiased">
        {children}
        <footer className="mx-auto max-w-2xl px-4 py-10 text-sm text-zinc-500">
          Built on <a className="underline" href="https://speko.com">Speko</a> ·{' '}
          <a className="underline" href="/privacy">Privacy</a>
        </footer>
      </body>
    </html>
  );
}
