import type { Metadata, Viewport } from 'next';
import { Manrope, Space_Grotesk } from 'next/font/google';
import type { ReactNode } from 'react';
import { showDemoLabels } from '@/lib/staging-gate';
import './globals.css';

const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' });
// Big letters: page titles, card titles and large figures. Change the font here and nowhere else.
const display = Space_Grotesk({ subsets: ['latin'], variable: '--font-big', display: 'swap' });

export const metadata: Metadata = {
  title: 'SySpree Ops Hub',
  description: 'Client delivery, inbox, capacity and billing in one place.',
  // Installable on phones, so push works there too (PRD 5.3, PWA push).
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg' },
};

// Read APP_ENV when serving, not at build, so the banner follows the environment it runs in.
export const dynamic = 'force-dynamic';

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#e3e3e7' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} ${display.variable}`}>
      <body>
        {showDemoLabels() ? (
          <div role="note" data-testid="staging-banner" className="bg-error-solid px-4 py-1.5 text-center text-[13px] font-bold text-white">
            Test site. Demo data only: do not enter real client details.
          </div>
        ) : null}
        {children}
      </body>
    </html>
  );
}
