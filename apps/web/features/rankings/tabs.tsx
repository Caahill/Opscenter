'use client';
// Rankings tabs (PRD 6.4). New run and Run slots open from Runs; client settings are on Clients.
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS: Array<{ href: string; label: string; needs?: string; also?: string[] }> = [
  { href: '/rankings', label: 'Overview' },
  { href: '/rankings/clients', label: 'Clients' },
  { href: '/rankings/runs', label: 'Runs', also: ['/rankings/new', '/rankings/slots'] },
  { href: '/rankings/reports', label: 'Reports', needs: 'rankings.report' },
  { href: '/rankings/status', label: 'Status', needs: 'rankings.status' },
];
const under = (path: string, href: string) => path === href || path.startsWith(`${href}/`);

export function RankingTabs({ permissions }: { permissions: readonly string[] }) {
  const path = usePathname();
  const found = path === '/rankings' ? '/rankings' : TABS.slice(1).find((t) => [t.href, ...(t.also ?? [])].some((h) => under(path, h)))?.href;
  // One client's page (/rankings/<id>) belongs to Clients.
  const active = found ?? '/rankings/clients';
  return (
    <nav aria-label="Rankings sections" className="mb-5 flex gap-1 overflow-x-auto border-b border-border">
      {TABS.filter((t) => !t.needs || permissions.includes(t.needs)).map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={active === t.href ? 'page' : undefined}
          className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-[14px] font-medium ${active === t.href ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'}`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
