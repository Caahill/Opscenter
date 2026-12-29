'use client';
// The three Accounts pages (PRD 4.11) and the month picker two of them share.
import { Chip, Input } from '@opshub/ui';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';

const TABS = [
  { href: '/accounts', label: 'Outstanding' },
  { href: '/accounts/expenses', label: 'Expenses' },
  { href: '/accounts/reconcile', label: 'Reconcile' },
];

export function AccountsNav() {
  const path = usePathname();
  return (
    <nav className="mb-4 flex flex-wrap gap-2" aria-label="Accounts pages">
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={path === t.href ? 'page' : undefined}>
          <Chip tone={path === t.href ? 'accent' : 'neutral'}>{t.label}</Chip>
        </Link>
      ))}
    </nav>
  );
}

export function MonthPicker({ month }: { month: string }) {
  const path = usePathname();
  const router = useRouter();
  return (
    <Input
      type="month"
      aria-label="Month"
      className="w-44"
      defaultValue={month}
      onChange={(e) => {
        if (/^20\d{2}-\d{2}$/.test(e.target.value)) router.push(`${path}?month=${e.target.value}`);
      }}
    />
  );
}
