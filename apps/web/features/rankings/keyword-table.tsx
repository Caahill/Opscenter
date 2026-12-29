// A run's keywords: now, at the run before and at the baseline (PRD 6.4).
import type { RankingKeywordView } from '@opshub/shared';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import { Change, pos } from './parts';

export function KeywordTable({ rows }: { rows: RankingKeywordView[] }) {
  // Runs copied from SERP Console come without locations.
  const places = rows.some((k) => k.locationName);
  return (
    <Table aria-label="Keywords">
      <TableHeader>
        <TableRow>
          <TableHead>Keyword</TableHead>
          {places ? <TableHead>Location</TableHead> : null}
          {places ? <TableHead>Language</TableHead> : null}
          <TableHead className="text-right">Now</TableHead>
          <TableHead className="text-right">Before</TableHead>
          <TableHead>Change</TableHead>
          <TableHead className="text-right">Baseline</TableHead>
          <TableHead>Since baseline</TableHead>
          <TableHead>Ranking page</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((k) => (
          <TableRow key={k.keyword}>
            <TableCell className="font-medium">{k.keyword}</TableCell>
            {places ? <TableCell className="text-muted">{k.locationName ?? '-'}</TableCell> : null}
            {places ? <TableCell className="text-muted">{k.languageName ?? '-'}</TableCell> : null}
            <TableCell className="text-right font-medium">{pos(k.position)}</TableCell>
            <TableCell className="text-right text-muted">{pos(k.previousPosition)}</TableCell>
            <TableCell>
              <Change now={k.position} before={k.previousPosition} />
            </TableCell>
            <TableCell className="text-right text-muted">{pos(k.baselinePosition)}</TableCell>
            <TableCell>
              <Change now={k.position} before={k.baselinePosition} fresh="none" />
            </TableCell>
            <TableCell className="max-w-[260px] truncate text-[13px] text-muted">
              {k.rankingUrl ? (
                <a href={k.rankingUrl} target="_blank" rel="noreferrer" className="hover:text-accent hover:underline">
                  {k.rankingUrl.replace(/^https?:\/\//, '')}
                </a>
              ) : (
                '-'
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
