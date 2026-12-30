'use client';
import { DEPARTMENT_LABELS, DEPARTMENTS, ROLE_LABELS, type Department, type TeamView, type UserView } from '@opshub/shared';
import { Button, Card, Chip, Input, Label, NativeSelect, useConfirm } from '@opshub/ui';
import { useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';
import { plural } from '@/lib/format';

function DepartmentSelect({ id, value, onChange }: { id?: string; value: Department; onChange: (d: Department) => void }) {
  return (
    <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value as Department)}>
      {DEPARTMENTS.map((d) => (
        <option key={d} value={d}>
          {DEPARTMENT_LABELS[d]}
        </option>
      ))}
    </NativeSelect>
  );
}

function AddTeam() {
  const { run, error, busy } = useAction();
  const [name, setName] = useState('');
  const [department, setDepartment] = useState<Department>('SEO');

  async function create(e: FormEvent) {
    e.preventDefault();
    if (await run(() => send('POST', '/teams', { name, department }))) setName('');
  }

  return (
    <Card className="mb-6">
      <Label>Add a team</Label>
      <form onSubmit={create} className="mt-3 grid gap-3 md:grid-cols-[1fr_1fr_auto]">
        <Input placeholder="Team name" aria-label="Team name" value={name} onChange={(e) => setName(e.target.value)} required />
        <DepartmentSelect value={department} onChange={setDepartment} />
        <Button type="submit" disabled={busy}>
          Add team
        </Button>
      </form>
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
    </Card>
  );
}

function TeamCard({ team, users, leaders, teams }: { team: TeamView; users: UserView[]; leaders: UserView[]; teams: TeamView[] }) {
  const { run, error, busy } = useAction();
  const [confirm, dialog] = useConfirm();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(team.name);
  const [department, setDepartment] = useState<Department>(team.department);
  const [adding, setAdding] = useState('');

  const inThis = (u: UserView) => u.teamId === team.id || u.extraTeamIds.includes(team.id);
  const members = users.filter(inThis).sort((a, b) => a.name.localeCompare(b.name));
  const others = users.filter((u) => !inThis(u)).sort((a, b) => a.name.localeCompare(b.name));
  const teamName = (id: string | null) => teams.find((t) => t.id === id)?.name;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (await run(() => send('PATCH', `/teams/${team.id}`, { name, department }))) setEditing(false);
  }

  /** No team yet: this becomes their main team. Already in a team: they stay there and join this one too. */
  async function add() {
    const user = users.find((u) => u.id === adding);
    if (!user) return;
    const body = user.teamId ? { extraTeamIds: [...user.extraTeamIds, team.id] } : { teamId: team.id };
    if (await run(() => send('PATCH', `/users/${user.id}`, body))) setAdding('');
  }

  async function remove(user: UserView) {
    const main = user.teamId === team.id;
    // Every team they keep, main team first.
    const rest = [user.teamId, ...user.extraTeamIds]
      .filter((id): id is string => !!id && id !== team.id)
      .map((id) => teamName(id))
      .filter(Boolean);
    const description = !rest.length
      ? 'They stay in Ops Hub with no team until you add them to one.'
      : main
        ? `${team.name} is their main team. They stay in ${rest.join(', ')}. Pick a new main team for them under Users.`
        : `They stay in ${rest.join(', ')}.`;
    if (!(await confirm({ title: `Take ${user.name} out of ${team.name}?`, description, confirmLabel: 'Take out' }))) return;
    await run(() => send('PATCH', `/users/${user.id}`, main ? { teamId: null } : { extraTeamIds: user.extraTeamIds.filter((id) => id !== team.id) }));
  }

  async function del() {
    if (!(await confirm({ title: `Delete ${team.name}?`, description: 'This cannot be undone.', confirmLabel: 'Delete team', destructive: true }))) return;
    await run(() => send('DELETE', `/teams/${team.id}`));
  }

  return (
    <Card>
      {dialog}
      {editing ? (
        <form onSubmit={save} className="grid gap-2">
          <label className="text-[13px] text-muted" htmlFor={`name-${team.id}`}>
            Team name
          </label>
          <Input id={`name-${team.id}`} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
          <label className="text-[13px] text-muted" htmlFor={`dept-${team.id}`}>
            Department
          </label>
          <DepartmentSelect id={`dept-${team.id}`} value={department} onChange={setDepartment} />
          <div className="mt-1 flex gap-2">
            <Button type="submit" size="sm" disabled={busy}>
              Save
            </Button>
            <Button
              type="button"
              size="sm"
              variant="tertiary"
              onClick={() => {
                setEditing(false);
                setName(team.name);
                setDepartment(team.department);
              }}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex items-start justify-between gap-2">
            <p className="font-display text-[18px] font-semibold tracking-[-0.03em]">{team.name}</p>
            <Chip tone="muted">{plural(team.memberCount, 'member')}</Chip>
          </div>
          <p className="mt-1 font-mono text-[12px] text-muted">{DEPARTMENT_LABELS[team.department]}</p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              Edit
            </Button>
            {team.memberCount === 0 ? (
              <Button size="sm" variant="tertiary" disabled={busy} onClick={() => void del()}>
                Delete team
              </Button>
            ) : null}
          </div>
        </>
      )}

      <label className="mt-4 block text-[13px] text-muted" htmlFor={`leader-${team.id}`}>
        Team leader
      </label>
      <NativeSelect
        id={`leader-${team.id}`}
        className="mt-1"
        value={team.leaderId ?? ''}
        onChange={(e) => void run(() => send('PATCH', `/teams/${team.id}`, { leaderId: e.target.value || null }))}>
        <option value="">No leader</option>
        {leaders.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name}
          </option>
        ))}
      </NativeSelect>
      {leaders.length === 0 ? <p className="mt-1 text-[12px] text-muted">Nobody has the Team Leader role yet. Give it under Users, Edit.</p> : null}

      <p className="mt-4 text-[13px] text-muted">Members</p>
      {members.length ? (
        <ul className="mt-1 divide-y divide-border">
          {members.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-2 py-1.5 text-[14px]">
              <span className="min-w-0 truncate">
                {u.name}
                <span className="ml-2 text-[12px] text-muted">
                  {u.roles.map((r) => ROLE_LABELS[r]).join(', ')}
                  {u.teamId !== team.id ? ` · main team ${teamName(u.teamId) ?? 'none'}` : ''}
                </span>
              </span>
              <Button size="sm" variant="tertiary" disabled={busy} onClick={() => void remove(u)} aria-label={`Take ${u.name} out of ${team.name}`}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-[14px] text-muted">No members yet.</p>
      )}

      <div className="mt-3 flex gap-2">
        <NativeSelect aria-label={`Add a member to ${team.name}`} value={adding} onChange={(e) => setAdding(e.target.value)}>
          <option value="">Add a member</option>
          {others.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
              {u.teamId ? ` (also in ${teamName(u.teamId) ?? 'another team'})` : ''}
            </option>
          ))}
        </NativeSelect>
        <Button size="sm" disabled={!adding || busy} onClick={() => void add()}>
          Add
        </Button>
      </div>
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
    </Card>
  );
}

export function TeamsAdmin({ teams, users, leaders }: { teams: TeamView[]; users: UserView[]; leaders: UserView[] }) {
  return (
    <>
      <AddTeam />
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {teams.map((t) => (
          <TeamCard key={t.id} team={t} users={users} leaders={leaders} teams={teams} />
        ))}
      </div>
    </>
  );
}
