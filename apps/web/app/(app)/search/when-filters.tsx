'use client';
// The "When" row on Search mail, with More filters opening the channel and dates under it. The fields
// belong to the search form above, so they go along with the next search even while closed.
import { CHANNELS } from '@opshub/shared';
import { Button, Card, FieldLabel, Input, NativeSelect } from '@opshub/ui';
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/icons';
import { pillFilter } from '@/components/pills';

export function WhenFilters({ formId, ranges, channel, whatsapp, from, to, startOpen }: { formId: string; ranges: Array<{ label: string; href: string; on: boolean }>; channel: string; whatsapp: boolean; from: string; to: string; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <Card className="px-[22px] py-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[15.5px] font-semibold">When</span>
        {ranges.map((r) => (
          <Link key={r.label} href={r.href} aria-current={r.on ? 'true' : undefined} className={pillFilter(r.on)}>
            {r.label}
          </Link>
        ))}
        <Button variant="outline" size="default" className="sm:ml-auto" aria-expanded={open} aria-controls="search-more" onClick={() => setOpen(!open)}>
          <Icon name="sliders" size={16} /> More filters
        </Button>
      </div>
      <div id="search-more" className={open ? 'mt-4 grid items-end gap-3 border-t border-border pt-4 sm:grid-cols-[180px_180px_180px_auto] sm:justify-start' : 'hidden'}>
        {whatsapp ? (
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="search-channel">Channel</FieldLabel>
            <NativeSelect id="search-channel" form={formId} name="channel" defaultValue={channel} aria-label="Channel">
              <option value="">Any channel</option>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {c === 'EMAIL' ? 'Email' : 'WhatsApp'}
                </option>
              ))}
            </NativeSelect>
          </div>
        ) : null}
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="search-from">From</FieldLabel>
          <Input id="search-from" form={formId} type="date" name="from" defaultValue={from} aria-label="From date" />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="search-to">To</FieldLabel>
          <Input id="search-to" form={formId} type="date" name="to" defaultValue={to} aria-label="To date" />
        </div>
        <Button type="submit" form={formId}>
          Apply
        </Button>
      </div>
    </Card>
  );
}
