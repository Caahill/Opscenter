// Rankings > Run slots (PRD 6.4, like SERP Console's): when each team runs its rankings, so the SEO and
// Advanced SEO teams do not run at the same time. Another team's slot shows its time only.
import type { RankingSlotOptionsView, RankingSlotView } from '@opshub/shared';
import { Card, Chip, EmptyState, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@opshub/ui';
import Link from 'next/link';
import { NoAccess } from '@/components/no-access';
import { apiIfAllowed, getMe } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { teamLabel } from '@/features/rankings/parts';
import { StartAllButton } from '@/features/rankings/run-actions';
import { BookSlotButton, RemoveSlotButton } from '@/features/rankings/slot-actions';

const REPEAT: Record<string, string> = { '7': 'Every week', '15': 'Every 15 days' };

function time(iso: string, tz: string) {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(new Date(iso));
}

function State({ s }: { s: RankingSlotView }) {
  if (s.state === 'open') return <Chip tone="success">Open now</Chip>;
  if (s.state === 'over') return <Chip tone="muted">Over</Chip>;
  return <Chip tone="neutral">Upcoming</Chip>;
}

export default async function RankingSlotsPage() {
  const slots = await apiIfAllowed<RankingSlotView[]>('/rankings/slots');
  if (!slots) return <NoAccess title="Run slots" />;
  const me = await getMe();
  const tz = me.timezone || 'Asia/Kolkata';
  const options = me.permissions.includes('rankings.book') ? await apiIfAllowed<RankingSlotOptionsView>('/rankings/slots/options') : null;

  return (
    <div className="grid grid-cols-1 gap-2">
      <Link href="/rankings/runs" className="px-1 text-[14.5px] text-muted hover:text-body">
        ‹ Runs
      </Link>
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-[15px] text-muted">
          Book your team&apos;s time for ranking runs. Everyone gets a reminder when the slot opens. Press Start all then to run every client of the slot again with its last keywords.
        </p>
        {options && options.teams.length ? <BookSlotButton teams={options.teams} /> : null}
      </Card>
      <Card className="p-0">
      {slots.length === 0 ? (
        <EmptyState title="No run slots booked" hint="Book one so the other team knows when you are running." />
      ) : (
        <Table aria-label="Run slots">
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Team</TableHead>
              <TableHead>Repeat</TableHead>
              <TableHead>Clients</TableHead>
              <TableHead>Note</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Action</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {slots.map((s) => {
              const end = new Date(new Date(s.startsAt).getTime() + s.durationMinutes * 60_000).toISOString();
              return (
                <TableRow key={s.id}>
                  <TableCell className="whitespace-nowrap">
                    <span className="block font-medium">{formatDate(s.startsAt, tz)}</span>
                    <span className="block text-[12px] text-muted">
                      {time(s.startsAt, tz)} to {time(end, tz)} ({s.durationMinutes / 60}h)
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{teamLabel(s.department)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted">{s.repeatDays ? REPEAT[String(s.repeatDays)] : 'Once'}</TableCell>
                  <TableCell className="max-w-[260px]">
                    {s.allClients ? (
                      <span>All active clients{s.clientCount !== null ? ` (${s.clientCount})` : ''}</span>
                    ) : s.clients ? (
                      <span title={s.clients.map((c) => c.name).join(', ')}>{s.clients.map((c) => c.name).join(', ') || 'None active'}</span>
                    ) : (
                      <span className="text-muted">{s.clientCount} {s.clientCount === 1 ? 'client' : 'clients'}</span>
                    )}
                  </TableCell>
                  <TableCell className="max-w-[220px] text-muted">
                    {s.own ? s.note || '-' : 'Other team'}
                    {s.createdByName ? <span className="block text-[12px]">Booked by {s.createdByName}</span> : null}
                  </TableCell>
                  <TableCell>
                    <State s={s} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <span className="inline-flex items-center gap-3">
                      {s.own && s.state !== 'over' && me.permissions.includes('rankings.run') ? <StartAllButton slotId={s.id} /> : null}
                      {s.own && me.permissions.includes('rankings.book') ? <RemoveSlotButton id={s.id} /> : null}
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      </Card>
    </div>
  );
}
