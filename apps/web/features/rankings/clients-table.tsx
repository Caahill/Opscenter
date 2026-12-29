'use client';
// Rankings > Clients (PRD 6.4, as SERP Console's Clients page): the latest numbers, the report type and
// the buttons per client, with ticks to set the report type of several clients at once.
import type { RankingClientView, RankingReportType, RankingSummaryView } from '@opshub/shared';
import { Button, Checkbox, Chip, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useConfirm } from '@opshub/ui';
import Link from 'next/link';
import { useState } from 'react';
import { send, useAction } from '@/lib/client';
import { PreviousRankingButton } from './baseline-upload';
import { EditRankingClient } from './client-settings';
import { DownloadExcel } from './download-excel';
import { rankDay, ReportChip, teamLabel } from './parts';

/** `settings` is missing for a client with runs but no SEO project any more. */
export type ClientRow = { key: string; clientId: string; clientName: string; department: RankingSummaryView['department']; summary: RankingSummaryView | null; settings: RankingClientView | null };

const TYPES: Array<{ value: RankingReportType; label: string }> = [
  { value: 'STANDARD', label: 'Standard' },
  { value: 'CONSOLIDATED', label: 'Consolidated' },
  { value: 'NOT_CONFIRMED', label: 'Not confirmed' },
];
export const reportType = (c: { consolidated: boolean; reportConfirmed: boolean }): RankingReportType => (!c.reportConfirmed ? 'NOT_CONFIRMED' : c.consolidated ? 'CONSOLIDATED' : 'STANDARD');
const bare = (url: string) => url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');

function TrackingButton({ row }: { row: RankingClientView }) {
  const { run, busy } = useAction();
  const [confirm, dialog] = useConfirm();
  return (
    <>
      <Button
        size="inline"
        variant="link"
        disabled={busy}
        aria-label={`${row.active ? 'Pause' : 'Activate'} ${row.clientName}`}
        onClick={async () => {
          if (row.active && !(await confirm({ title: `Pause ${row.clientName}?`, description: 'It is left out of new runs until you activate it again. Its runs and reports stay.', confirmLabel: 'Pause' }))) return;
          await run(() => send('POST', '/rankings/manage/bulk', { clients: [{ clientId: row.clientId, department: row.department }], set: { active: !row.active } }));
        }}
      >
        {row.active ? 'Pause' : 'Activate'}
      </Button>
      {dialog}
    </>
  );
}

export function ClientsTable({ rows, canEdit, canRun }: { rows: ClientRow[]; canEdit: boolean; canRun: boolean }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [type, setType] = useState<RankingReportType>('STANDARD');
  const { run, busy, error } = useAction();
  const editable = rows.filter((r) => r.settings);
  const chosen = editable.filter((r) => picked.includes(r.key));
  const all = editable.length > 0 && chosen.length === editable.length;

  const apply = async () => {
    const done = await run(() => send('POST', '/rankings/manage/bulk', { clients: chosen.map((r) => ({ clientId: r.clientId, department: r.department })), set: { reportType: type } }));
    if (done) setPicked([]);
  };

  return (
    <div className="grid gap-3">
      {chosen.length ? (
        <div role="group" aria-label="Ticked clients" className="flex flex-wrap items-center gap-2 rounded-md bg-surface-alt px-3 py-2 text-[14px]">
          <span className="font-medium">
            {chosen.length} {chosen.length === 1 ? 'client' : 'clients'} ticked
          </span>
          <NativeSelect aria-label="Report type for the ticked clients" wrapperClassName="w-44" value={type} onChange={(e) => setType(e.target.value as RankingReportType)}>
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </NativeSelect>
          <Button size="sm" disabled={busy} onClick={apply}>
            Set report type
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPicked([])}>
            Clear
          </Button>
          {error ? <span className="text-[13px] text-error">{error}</span> : null}
        </div>
      ) : null}
      <Table aria-label="Rankings">
        <TableHeader>
          <TableRow>
            <TableHead>
              <span className="flex items-center gap-2">
                {canEdit ? <Checkbox checked={all} onCheckedChange={() => setPicked(all ? [] : editable.map((r) => r.key))} aria-label="Tick every client" /> : null}
                Client
              </span>
            </TableHead>
            <TableHead>Last run</TableHead>
            <TableHead className="text-right">Keywords</TableHead>
            <TableHead className="text-right">Top 10</TableHead>
            <TableHead className="text-right">Up</TableHead>
            <TableHead className="text-right">Down</TableHead>
            <TableHead className="text-right">Avg position</TableHead>
            <TableHead>Report type</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ key, clientId, clientName, department, summary: s, settings: c }) => (
            <TableRow key={key}>
              <TableCell>
                <span className="flex items-start gap-2">
                  {canEdit ? (
                    <Checkbox
                      className="mt-1"
                      disabled={!c}
                      checked={picked.includes(key)}
                      onCheckedChange={() => setPicked(picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key])}
                      aria-label={`Tick ${clientName}`}
                    />
                  ) : null}
                  <span>
                    {s ? (
                      <Link href={`/rankings/${clientId}?team=${department}`} className="font-medium hover:text-accent hover:underline">
                        {clientName}
                      </Link>
                    ) : (
                      <span className="font-medium">{clientName}</span>
                    )}
                    <span className="block text-[12px] text-muted">
                      {teamLabel(department)}
                      {c?.website ? ` · ${bare(c.website)}` : ''}
                    </span>
                    {c && !c.website ? <span className="block text-[12px] text-warning">No website, SERP Console runs cannot be matched</span> : null}
                    {c && !c.active ? <Chip tone="muted">Paused</Chip> : null}
                    {c?.notes ? (
                      <span className="block max-w-[220px] truncate text-[12px] text-muted" title={c.notes}>
                        {c.notes}
                      </span>
                    ) : null}
                  </span>
                </span>
              </TableCell>
              {s ? (
                <>
                  <TableCell className="whitespace-nowrap">
                    <Link href={`/rankings/runs/${s.checkId}`} className="hover:text-accent hover:underline">
                      {rankDay(s.checkedOn)}
                    </Link>
                    <span className="mt-1 block">
                      <ReportChip sentAt={s.reportSentAt} />
                    </span>
                  </TableCell>
                  <TableCell className="text-right">{s.keywords}</TableCell>
                  <TableCell className="text-right font-medium">{s.top10}</TableCell>
                  <TableCell className="text-right text-success">{s.improved || '-'}</TableCell>
                  <TableCell className="text-right text-error">{s.declined || '-'}</TableCell>
                  <TableCell className="text-right">{s.averagePosition ?? '-'}</TableCell>
                </>
              ) : (
                <TableCell colSpan={6} className="text-muted">
                  No run yet.{' '}
                  {canRun && c?.active ? (
                    <Link href={`/rankings/new?client=${clientId}&team=${department}`} className="font-medium text-accent hover:underline">
                      Start a run
                    </Link>
                  ) : null}
                </TableCell>
              )}
              <TableCell className="whitespace-nowrap">
                {c ? <Chip tone={c.reportConfirmed ? 'neutral' : 'warning'}>{TYPES.find((t) => t.value === reportType(c))!.label}</Chip> : '-'}
              </TableCell>
              <TableCell>
                <span className="flex flex-col items-end gap-1.5 whitespace-nowrap">
                  <span className="flex items-center gap-1.5">
                    {s ? <DownloadExcel checkId={s.checkId} name={clientName} /> : null}
                    {canEdit && c ? <EditRankingClient row={c} /> : null}
                  </span>
                  {canEdit && c ? (
                    <span className="flex items-center gap-3 text-[13px]">
                      <PreviousRankingButton row={c} />
                      <TrackingButton row={c} />
                    </span>
                  ) : null}
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
