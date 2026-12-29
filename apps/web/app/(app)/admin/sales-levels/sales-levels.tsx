'use client';
import { SALES_LEVELS, SALES_LEVEL_LABELS, type SalesLevel, type SalesPersonView } from '@opshub/shared';
import { Card, NativeSelect } from '@opshub/ui';
import { send, useAction } from '@/lib/client';

export function SalesLevels({ people }: { people: SalesPersonView[] }) {
  const leads = people.filter((p) => p.level === 'TEAM_LEAD');
  return (
    <div className="grid gap-3">
      <Card className="p-0">
        <ul className="divide-y divide-surface-alt">
          {people.map((p) => (
            <PersonRow key={p.id} person={p} leads={leads} />
          ))}
        </ul>
      </Card>
      <p className="text-[13px] text-muted">Only people in the Pre-Sales team are listed. Add someone under Teams. Admins see everything and need no level.</p>
    </div>
  );
}

function PersonRow({ person: p, leads }: { person: SalesPersonView; leads: SalesPersonView[] }) {
  const { run, busy, error } = useAction();
  const save = (level: SalesLevel, leadId: string | null) => run(() => send('PATCH', `/sales-team/${p.id}`, { level, leadId }));
  return (
    <li className="grid gap-2 px-4 py-3 text-[14px] sm:grid-cols-[1fr_180px_220px] sm:items-center" data-testid="sales-person">
      <div>
        <p className="font-semibold">{p.name}</p>
        {!p.levelSet ? <p className="text-[13px] text-muted">Default level, not set yet</p> : null}
        {error ? <p className="text-[13px] text-error">{error}</p> : null}
      </div>
      <NativeSelect aria-label={`Level for ${p.name}`} disabled={busy} value={p.level} onChange={(e) => save(e.target.value as SalesLevel, null)}>
        {SALES_LEVELS.map((l) => (
          <option key={l} value={l}>
            {SALES_LEVEL_LABELS[l]}
          </option>
        ))}
      </NativeSelect>
      {p.level === 'EXECUTIVE' ? (
        <NativeSelect aria-label={`${p.name} reports to`} disabled={busy} value={p.leadId ?? ''} onChange={(e) => save('EXECUTIVE', e.target.value || null)}>
          <option value="">Reports to nobody yet</option>
          {leads.map((l) => (
            <option key={l.id} value={l.id}>
              Reports to {l.name}
            </option>
          ))}
        </NativeSelect>
      ) : (
        <span className="text-[13px] text-muted">{p.level === 'MANAGEMENT' ? 'Sees all sales' : 'Sees their own team'}</span>
      )}
    </li>
  );
}
