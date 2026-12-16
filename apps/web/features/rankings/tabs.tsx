'use client';
// Rankings tabs (PRD 6.4), in SERP Console's order without Portfolio, Compare reports and Domain Intelligence.
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS: Array<{ href: string; label: string; needs?: string }> = [
  { href: '/rankings', label: 'Overview' },
  { href: '/rankings/runs', label: 'Runs' },
  { href: '/rankings/new', label: 'New run' },
  { href: '/rankings/slots', label: 'Run slots' },
  { href: '/rankings/reports', label: 'Reports', needs: 'rankings.report' },
  { href: '/rankings/clients', label: 'Clients' },
  { href: '/rankings/manage', label: 'Client management' },
  { href: '/rankings/status', label: 'Status', needs: 'rankings.status' },
];

export function RankingTabs({ permissions }: { permissions: readonly string[] }) {
  const path = usePathname();
  const active = (href: string) => (href === '/rankings' ? path === '/rankings' : path.startsWith(href));
  return (
    <nav aria-label="Rankings sections" className="mb-5 flex gap-1 border-b border-border">
      {TABS.filter((t) => !t.needs || permissions.includes(t.needs)).map((t) => (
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
