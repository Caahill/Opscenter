'use client';
import { cn } from '@opshub/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  ['/hr', 'Dashboard'],
  ['/hr/calling', 'Calling list'],
  ['/hr/candidates', 'Candidates'],
  ['/hr/pipeline', 'Pipeline'],
  ['/hr/interviews', 'Interviews'],
  ['/hr/import', 'Import'],
  ['/hr/cv-mis', 'CV MIS'],
  ['/hr/mis', 'Recruitment MIS'],
  ['/hr/settings', 'Settings'],
] as const;

export function RecruitTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Recruitment" className="flex w-full min-w-0 gap-1 relative overflow-x-auto lg:w-auto lg:flex-1 lg:flex-wrap">
      {TABS.map(([href, label]) => {
        const on = href === '/hr' ? path === href : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={on ? 'page' : undefined} className={cn('rounded-md px-3 py-2 text-sm whitespace-nowrap', on ? 'bg-surface-alt font-semibold text-body' : 'text-muted hover:text-body')}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
