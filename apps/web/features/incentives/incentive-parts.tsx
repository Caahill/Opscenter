'use client';
// Sales incentives (PRD 4.10): the list with pay out, the % per service, and the card on an invoice request.
import { DEPARTMENT_LABELS, INCENTIVE_STATE_LABELS, IncentivePercent, type IncentiveRateView, type IncentiveState, type IncentiveView, type SalesPersonView } from '@opshub/shared';
import { Button, Card, Chip, Input, Label, NativeSelect, useConfirm } from '@opshub/ui';
import Link from 'next/link';
import { useState } from 'react';
import { send, useAction } from '@/lib/client';
import { formatDate, formatMoney, plural } from '@/lib/format';

const TONE: Record<IncentiveState, 'warning' | 'accent' | 'success'> = { EXPECTED: 'warning', READY: 'accent', PAID_OUT: 'success' };
const StateChip = ({ state }: { state: IncentiveState }) => <Chip tone={TONE[state]}>{INCENTIVE_STATE_LABELS[state]}</Chip>;
/** "5" or "7.5"; empty is allowed and means none. */
const validPercent = (v: string) => v.trim() === '' || IncentivePercent.safeParse(v).success;

const howMuch = (r: IncentiveView) => (r.percent === null || r.amount === null ? 'No % set' : `${r.percent}% of ${formatMoney(r.base, r.currency)}`);

export function IncentiveList({ rows, canPay }: { rows: IncentiveView[]; canPay: boolean }) {
  const { run, busy, error } = useAction();
  const [confirm, dialog] = useConfirm();
  const [ticked, setTicked] = useState<string[]>([]);
  const payable = rows.filter((r) => canPay && r.state === 'READY' && r.amount !== null);
  // Only what is still payable after a refresh.
  const picked = payable.filter((r) => ticked.includes(r.id));
  return (
    <div className="grid gap-3">
      {payable.length ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            disabled={busy || !picked.length}
            onClick={async () => {
              const ok = await confirm({ title: `Mark ${plural(picked.length, 'incentive')} paid out?`, description: 'This only records it. Pay the sales person the usual way.', confirmLabel: 'Mark paid out' });
              if (ok && (await run(() => send('POST', '/incentives/pay-out', { ids: picked.map((r) => r.id), paidOut: true })))) setTicked([]);
            }}
          >
            Mark paid out{picked.length ? ` (${picked.length})` : ''}
          </Button>
          <Button variant="tertiary" onClick={() => setTicked(picked.length === payable.length ? [] : payable.map((r) => r.id))}>
            {picked.length === payable.length ? 'Untick all' : 'Tick all ready'}
          </Button>
        </div>
      ) : null}
      {error ? (
        <p className="text-[14px] text-error" role="alert">
          {error}
        </p>
      ) : null}
      <Card className="p-0">
        <ul className="divide-y divide-surface-alt">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[14px]" data-testid="incentive-row">
              {payable.includes(r) ? (
                <input
                  type="checkbox"
                  aria-label={`Pick ${r.clientName} for ${r.userName}`}
                  checked={ticked.includes(r.id)}
                  onChange={(e) => setTicked(e.target.checked ? [...ticked, r.id] : ticked.filter((x) => x !== r.id))}
                />
              ) : null}
              <div className="min-w-0 flex-1">
                {r.canOpen ? (
                  <Link href={`/billing/${r.billingRequestId}`} className="font-semibold hover:text-link">
                    {r.clientName} · {DEPARTMENT_LABELS[r.department]}
                  </Link>
                ) : (
                  <span className="font-semibold">
                    {r.clientName} · {DEPARTMENT_LABELS[r.department]}
                  </span>
                )}
                <p className="text-[13px] text-muted">
                  {r.userName} · {howMuch(r)}
                  {r.paidOutAt ? ` · paid out ${formatDate(r.paidOutAt)}` : r.clientPaidAt ? ` · client paid ${formatDate(r.clientPaidAt)}` : ''}
                </p>
              </div>
              <span className="font-semibold">{r.amount === null ? '' : formatMoney(r.amount, r.currency)}</span>
              <StateChip state={r.state} />
              {canPay && r.state === 'PAID_OUT' ? (
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => void run(() => send('POST', '/incentives/pay-out', { ids: [r.id], paidOut: false }))}>
                  Undo
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>
      {dialog}
    </div>
  );
}

export function RateList({ rates }: { rates: IncentiveRateView[] }) {
  return (
    <Card className="p-0">
      <ul className="divide-y divide-surface-alt">
        {rates.map((r) => (
          <RateRow key={r.department} rate={r} />
        ))}
      </ul>
    </Card>
  );
}

function RateRow({ rate }: { rate: IncentiveRateView }) {
  const { run, busy, error } = useAction();
  const name = DEPARTMENT_LABELS[rate.department];
  const [value, setValue] = useState(rate.percent ?? '');
  const ok = validPercent(value);
  const changed = value.trim() !== (rate.percent ?? '');
  return (
    <li className="px-4 py-3 text-[14px]" data-testid="rate-row">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (ok && changed) void run(() => send('PUT', `/incentive-rates/${rate.department}`, { percent: value.trim() || null }));
        }}
      >
        <span className="min-w-40 flex-1 font-semibold">{name}</span>
        <Input className="w-24" aria-label={`% for ${name}`} inputMode="decimal" placeholder="None" value={value} onChange={(e) => setValue(e.target.value)} />
        <span className="text-muted">%</span>
        <Button type="submit" variant="tertiary" disabled={busy || !ok || !changed}>
          Save
        </Button>
      </form>
      {!ok ? <p className="mt-1 text-[13px] text-error">Use a number above 0 and up to 100, like 5 or 7.5.</p> : null}
      {error ? <p className="mt-1 text-[13px] text-error">{error}</p> : null}
    </li>
  );
}

/** On an invoice request: what the sales person earns; Admin (who gets `people`) can correct it. */
export function RequestIncentive({ requestId, incentive, people, cancelled }: { requestId: string; incentive: IncentiveView | null; people: SalesPersonView[] | null; cancelled: boolean }) {
  const { run, busy, error } = useAction();
  const [editing, setEditing] = useState(false);
  const [userId, setUserId] = useState('');
  const [percent, setPercent] = useState('');
  const canEdit = people !== null && !cancelled && incentive?.state !== 'PAID_OUT';
  if (!incentive && !canEdit) return null;
  // Someone who left the sales team stays pickable on their own incentive.
  const options = [...(people ?? []).map((p) => ({ id: p.id, name: p.name }))];
  if (incentive && !options.some((p) => p.id === incentive.userId)) options.push({ id: incentive.userId, name: incentive.userName ?? 'Sales person' });
  const ok = validPercent(percent);
  return (
    <Card data-testid="request-incentive">
      <Label>Sales incentive</Label>
      {incentive ? (
        <div className="mt-2 grid gap-1 text-[14px]">
          <p>
            <span className="font-semibold">{incentive.userName}</span>
            {incentive.amount !== null ? <span className="font-semibold"> · {formatMoney(incentive.amount, incentive.currency)}</span> : null}
          </p>
          <p className="text-[13px] text-muted">{howMuch(incentive)}</p>
          {cancelled ? <p className="text-[13px] text-muted">Not earned: the request is cancelled.</p> : <span><StateChip state={incentive.state} /></span>}
        </div>
      ) : (
        <p className="mt-2 text-[14px] text-muted">Nobody earns an incentive on this one.</p>
      )}
      {canEdit && !editing ? (
        <Button
          className="mt-3"
          variant="tertiary"
          onClick={() => {
            setUserId(incentive?.userId ?? '');
            setPercent(incentive?.percent ?? '');
            setEditing(true);
          }}
        >
          Change incentive
        </Button>
      ) : null}
      {canEdit && editing ? (
        <form
          className="mt-3 grid gap-2"
          aria-label="Change incentive"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run(() => send('PUT', `/billing-requests/${requestId}/incentive`, { userId: userId || null, percent: userId ? percent.trim() || null : null }))) setEditing(false);
          }}
        >
          <NativeSelect aria-label="Sales person" value={userId} onChange={(e) => setUserId(e.target.value)}>
            <option value="">Nobody</option>
            {options.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
          {userId ? <Input aria-label="Incentive %" inputMode="decimal" placeholder="%, e.g. 5" value={percent} onChange={(e) => setPercent(e.target.value)} /> : null}
          {!ok ? <p className="text-[13px] text-error">Use a number above 0 and up to 100, like 5 or 7.5.</p> : null}
          <div className="flex gap-2">
            <Button type="submit" variant="tertiary" disabled={busy || !ok}>
              Save
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
              Back
            </Button>
          </div>
        </form>
      ) : null}
      {error ? (
        <p className="mt-2 text-[14px] text-error" role="alert">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
