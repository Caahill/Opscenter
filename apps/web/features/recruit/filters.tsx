'use client';
// Quick filters: every change applies at once and lands in the address.
import { addDays, dayDate, RECRUIT_STAGE_LABELS, RECRUIT_STAGES, ymd, type RecruitSettingsView } from '@opshub/shared';
import { Button, Input, NativeSelect } from '@opshub/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useTransition } from 'react';
import { monthOf } from './period';

type Key = 'openingId' | 'departmentId' | 'sourceId' | 'stage' | 'ownerId';

export function RecruitFilters({ settings, show, period, today, search }: { settings: RecruitSettingsView; show: Key[]; period?: { from: string; to: string }; today?: string; search?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();

  const go = (changes: Record<string, string>) => {
    const q = new URLSearchParams(params);
    q.delete('page');
    for (const [k, v] of Object.entries(changes)) if (v) q.set(k, v);
      else q.delete(k);
    start(() => router.push(`${pathname}?${q}`));
  };
  const options: Record<Key, { all: string; items: Array<{ id: string; name: string }> }> = {
    openingId: { all: 'All positions', items: settings.openings.map((o) => ({ id: o.id, name: o.title })) },
    departmentId: { all: 'All departments', items: settings.departments },
    sourceId: { all: 'All sources', items: settings.sources },
    stage: { all: 'All stages', items: RECRUIT_STAGES.map((s) => ({ id: s, name: RECRUIT_STAGE_LABELS[s] })) },
    ownerId: { all: 'Everyone in HR', items: settings.owners },
  };
  const quick = today
    ? [
        { label: 'Today', from: today, to: today },
        { label: 'Last 7 days', from: ymd(addDays(dayDate(today), -6)), to: today },
        { label: 'This month', ...monthOf(today) },
        { label: 'All time', from: '', to: '' },
      ]
    : [];
  const filtered = [...show, 'q'].some((k) => params.get(k));

  return (
    <div className={`mb-4 flex flex-col gap-2 ${pending ? 'opacity-60' : ''}`} aria-busy={pending}>
      {period ? (
        <div className="flex flex-wrap items-center gap-2">
          {quick.map((x) => {
            const on = x.from === period.from && x.to === period.to;
            return (
              <Button key={x.label} variant={on ? 'primary' : 'tertiary'} size="sm" aria-pressed={on} onClick={() => go({ from: x.from, to: x.to, period: x.from ? '' : 'all' })}>
                {x.label}
              </Button>
            );
          })}
          <Input type="date" aria-label="From" className="w-auto" value={period.from} max={period.to || undefined} onChange={(e) => go({ from: e.target.value, to: period.to, period: e.target.value || period.to ? '' : 'all' })} />
          <span className="text-sm text-muted">to</span>
          <Input type="date" aria-label="To" className="w-auto" value={period.to} min={period.from || undefined} onChange={(e) => go({ from: period.from, to: e.target.value, period: e.target.value || period.from ? '' : 'all' })} />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {search ? (
          <form
            className="w-full sm:w-72"
            onSubmit={(e) => {
              e.preventDefault();
              go({ q: String(new FormData(e.currentTarget).get('q') ?? '').trim() });
            }}
          >
            <Input key={params.get('q') ?? ''} name="q" type="search" defaultValue={params.get('q') ?? ''} placeholder="Name, mobile, last 4 digits or email" aria-label="Search candidates" />
          </form>
        ) : null}
        {show.map((k) => (
          <NativeSelect key={k} wrapperClassName="w-full sm:w-44" aria-label={options[k].all} value={params.get(k) ?? ''} onChange={(e) => go({ [k]: e.target.value })}>
            <option value="">{options[k].all}</option>
            {options[k].items.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </NativeSelect>
        ))}
        {filtered ? (
          <Button variant="ghost" size="sm" onClick={() => go(Object.fromEntries([...show, 'q'].map((k) => [k, ''])))}>
            Clear filters
          </Button>
        ) : null}
      </div>
    </div>
  );
}
