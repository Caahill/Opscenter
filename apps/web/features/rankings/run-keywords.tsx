'use client';
// A run's keywords with SERP Console's filter: All, Completed, Error, retrying and Failed.
import type { RankingKeywordView, RankingQueueRowView, RankingRunDetailView } from '@opshub/shared';
import { Card, Chip, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import { useState } from 'react';
import { pillFilter } from '@/components/pills';
import { KeywordTable } from './keyword-table';

type Option = { key: string; label: string; count: number };

function Pills({ options, value, onChange }: { options: Option[]; value: string; onChange: (k: string) => void }) {
  return (
    <div role="group" aria-label="Show keywords" className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          aria-pressed={value === o.key}
          onClick={() => onChange(o.key)}
          className={pillFilter(value === o.key)}
        >
          {o.label} ({o.count})
        </button>
      ))}
    </div>
  );
}

function FailedTable({ rows }: { rows: RankingRunDetailView['failedRows'] }) {
  return (
    <Card className="p-0">
    <Table aria-label="Keywords not checked">
      <TableHeader>
        <TableRow>
          <TableHead>Keyword</TableHead>
          <TableHead>Location</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Reason</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r, i) => (
          <TableRow key={i}>
            <TableCell className="font-medium">{r.keyword}</TableCell>
            <TableCell className="text-muted">{r.locationName}</TableCell>
            <TableCell>
              <Chip tone="danger">Failed</Chip>
            </TableCell>
            <TableCell className="text-muted">{r.error ?? '-'}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
    </Card>
  );
}

/** A finished run. */
export function RunKeywords({ rows, failed }: { rows: RankingKeywordView[]; failed: RankingRunDetailView['failedRows'] }) {
  const [show, setShow] = useState('all');
  return (
    <div className="grid grid-cols-1 gap-2">
      {failed.length ? (
        <Pills
          value={show}
          onChange={setShow}
          options={[
            { key: 'all', label: 'All', count: rows.length + failed.length },
            { key: 'done', label: 'Completed', count: rows.length },
            { key: 'failed', label: 'Failed', count: failed.length },
          ]}
        />
      ) : null}
      {failed.length && show !== 'done' ? <FailedTable rows={failed} /> : null}
      {show !== 'failed' ? (
        <Card className="p-0">
          <KeywordTable rows={rows} />
        </Card>
      ) : null}
    </div>
  );
}

const group = (r: RankingQueueRowView) => (r.status === 'PENDING' ? (r.attempts ? 'retry' : 'waiting') : r.status === 'DONE' ? 'done' : 'failed');

/** A run in line or being checked. */
export function QueueKeywords({ rows }: { rows: RankingQueueRowView[] }) {
  const [show, setShow] = useState('all');
  const count = (k: string) => rows.filter((r) => group(r) === k).length;
  const shown = rows.filter((r) => show === 'all' || group(r) === show);
  return (
    <div className="grid grid-cols-1 gap-2">
      <Pills
        value={show}
        onChange={setShow}
        options={[
          { key: 'all', label: 'All', count: rows.length },
          { key: 'done', label: 'Completed', count: count('done') },
          { key: 'retry', label: 'Error, retrying', count: count('retry') },
          { key: 'failed', label: 'Failed', count: count('failed') },
        ]}
      />
      <Card className="p-0">
      <Table aria-label="Keywords of this run">
        <TableHeader>
          <TableRow>
            <TableHead>Keyword</TableHead>
            <TableHead>Location</TableHead>
            <TableHead>Language</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Rank</TableHead>
            <TableHead>Ranking page</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {shown.map((r) => (
            <TableRow key={r.rowNumber}>
              <TableCell className="font-medium">{r.keyword}</TableCell>
              <TableCell className="text-muted">{r.locationName}</TableCell>
              <TableCell className="text-muted">{r.languageName}</TableCell>
              <TableCell>
                {r.status === 'DONE' ? <Chip tone="success">Completed</Chip> : r.status === 'FAILED' ? <Chip tone="danger">Failed</Chip> : r.attempts ? <Chip tone="warning">Trying again</Chip> : <Chip tone="neutral">Waiting</Chip>}
                {r.error ? <span className="block text-[12px] text-muted">{r.error}</span> : null}
              </TableCell>
              <TableCell className="text-right">{r.rank ?? '-'}</TableCell>
              <TableCell className="max-w-[280px] truncate text-muted" title={r.rankingUrl ?? undefined}>
                {r.rankingUrl ?? '-'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </Card>
      {shown.length === 0 ? <p className="text-[14px] text-muted">No keywords here.</p> : null}
    </div>
  );
}
