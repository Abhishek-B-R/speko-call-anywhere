import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Call Anywhere',
  description: 'An AI that phones a business abroad in the local language for you, while you watch the live translated transcript.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+JP:wght@400;500&display=swap"
        />
      </head>
      <body className="min-h-dvh bg-page font-sans text-ink antialiased">
        {children}
        <footer className="mx-auto max-w-3xl px-4 py-10 text-sm text-muted">
          Built on <a className="underline hover:text-ink" href="https://speko.com">Speko</a> ·{' '}
          <a className="underline hover:text-ink" href="https://github.com/Abhishek-B-R/speko-call-anywhere">Open source on GitHub</a> ·{' '}
          <a className="underline hover:text-ink" href="/privacy">Privacy</a>
        </footer>
      </body>
    </html>
  );
}
