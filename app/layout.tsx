import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'DealMemory — Persistent Sales Memory Powered by Hindsight',
  description:
    'B2B Deal-Cycle Objection & Win-Pattern Agent with longitudinal Hindsight memory and Groq inference.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased selection:bg-emerald-500/25 selection:text-emerald-100">
        {children}
      </body>
    </html>
  );
}
