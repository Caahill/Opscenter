'use client';
// Rankings tabs (PRD 6.4), in SERP Console's order without Portfolio, Compare reports and Domain Intelligence.
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  { href: '/rankings', label: 'Overview' },
  { href: '/rankings/runs', label: 'Runs' },
  { href: '/rankings/clients', label: 'Clients' },
];

export function RankingTabs() {
  const path = usePathname();
  const active = (href: string) => (href === '/rankings' ? path === '/rankings' : path.startsWith(href));
  return (
    <nav aria-label="Rankings sections" className="mb-5 flex gap-1 border-b border-border">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={active(t.href) ? 'page' : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-[14px] font-medium ${active(t.href) ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
