'use client';
import {
  EXTRA_ACCESS,
  EXTRA_ACCESS_LABELS,
  ROLE_LABELS,
  ROLES,
  type ExtraAccess,
  type Role,
  type StartingPasswordView,
  type TeamView,
  type UserView,
} from '@opshub/shared';
import { Button, Card, Chip, Input, Label, NativeSelect, useConfirm } from '@opshub/ui';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { send, useAction } from '@/lib/client';

function RolePicker({ value, onChange }: { value: Role[]; onChange: (roles: Role[]) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {ROLES.map((r) => {
        const on = value.includes(r);
        return (
          <Button
            key={r}
            type="button"
            variant={on ? 'default' : 'outline'}
            size="sm"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== r) : [...value, r])}
            className="rounded-full"
          >
            {ROLE_LABELS[r]}
          </Button>
        );
      })}
    </div>
  );
}

/**
 * AUTH_MODE=password: makes a starting password and shows it once. The person must pick their own
 * at first sign-in. Making a new one also signs them out, so it doubles as "forgot password".
 */
function StartingPassword({ user }: { user: UserView }) {
  const { run, error, busy } = useAction();
  const [shown, setShown] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirm, dialog] = useConfirm();

  async function make() {
    if (
      user.passwordState !== 'none' &&
      !(await confirm({
        title: `New starting password for ${user.name}?`,
        description: 'Their current password stops working and they are signed out everywhere.',
        confirmLabel: 'Make new password',
        destructive: true,
      }))
    ) {
      return;
    }
    const out = await run(() => send<StartingPasswordView>('POST', `/users/${user.id}/password`));
    if (out) {
      setShown(out.password);
      setCopied(false);
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-border bg-canvas p-3">
      {shown ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[14px]">Starting password for {user.name}:</span>
          <code className="rounded bg-surface px-2 py-1 font-mono text-[15px] font-semibold">{shown}</code>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void navigator.clipboard.writeText(shown).then(() => setCopied(true))}
          >
            {copied ? 'Copied' : 'Copy'}
          </Button>
          <Button variant="tertiary" size="sm" onClick={() => setShown(null)}>
            Hide
          </Button>
          <p className="w-full text-[13px] text-muted">
            Send it to {user.name} with their email ({user.email}). It is shown only this once. Ops Hub asks them to pick their own password when they sign in.
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[14px] text-muted">
            {user.passwordState === 'none'
              ? 'No password yet, so this person cannot sign in.'
              : user.passwordState === 'starting'
                ? 'Has a starting password and has not picked their own yet.'
                : 'Has their own password. Make a new starting password if they forgot it.'}
          </span>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void make()}>
            {user.passwordState === 'none' ? 'Make starting password' : 'New starting password'}
          </Button>
        </div>
      )}
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
      {dialog}
    </div>
  );
}

function InviteForm({ teams, passwordAuth }: { teams: TeamView[]; passwordAuth: boolean }) {
  const { run, error, busy } = useAction();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [roles, setRoles] = useState<Role[]>(['TEAM_MEMBER']);
  const [teamId, setTeamId] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => send('POST', '/users', { email, name, roles, teamId: teamId || null }));
    if (ok) {
      setEmail('');
      setName('');
    }
  }

  return (
    <Card className="mb-6">
      <Label>Invite a user</Label>
      {passwordAuth ? (
        <p className="mt-1 text-[13px] text-muted">After inviting, make their starting password with Edit, or for everyone at once under Starting passwords.</p>
      ) : null}
      <form onSubmit={submit} className="mt-3 grid gap-3 md:grid-cols-2">
        <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} required />
        <Input placeholder="Work email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <div className="md:col-span-2">
          <RolePicker value={roles} onChange={setRoles} />
        </div>
        <NativeSelect value={teamId} onChange={(e) => setTeamId(e.target.value)}>
          <option value="">No team</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </NativeSelect>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy || roles.length === 0}>
            Invite
          </Button>
          {error ? <p className="text-[14px] text-error">{error}</p> : null}
        </div>
      </form>
    </Card>
  );
}

function UserRow({ user, teams, isMe, passwordAuth }: { user: UserView; teams: TeamView[]; isMe: boolean; passwordAuth: boolean }) {
  const { run, error, busy } = useAction();
  const [editing, setEditing] = useState(false);
  const [roles, setRoles] = useState<Role[]>(user.roles);
  const [teamId, setTeamId] = useState(user.teamId ?? '');
  const [capacity, setCapacity] = useState(user.weeklyCapacityH);
  const [extra, setExtra] = useState<string[]>(user.extraAccess);
  const [alsoIn, setAlsoIn] = useState<string[]>(user.extraTeamIds);
  const team = teams.find((t) => t.id === user.teamId);
  const otherTeams = teams.filter((t) => user.extraTeamIds.includes(t.id));

  const save = () =>
    run(() =>
      send('PATCH', `/users/${user.id}`, {
        roles,
        teamId: teamId || null,
        extraTeamIds: alsoIn.filter((t) => t !== teamId),
        weeklyCapacityH: Number(capacity),
        extraAccess: extra,
      }),
    ).then(
      (ok) => ok && setEditing(false),
    );

  return (
    <li className={`px-4 py-3 ${user.active ? '' : 'bg-surface'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            {user.name} {isMe ? <span className="font-mono text-[12px] text-muted">(you)</span> : null}
          </p>
          <p className="font-mono text-[12px] text-muted">{user.email}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {user.roles.map((r) => (
            <Chip key={r} tone="accent">
              {ROLE_LABELS[r]}
            </Chip>
          ))}
          {team ? <Chip>{team.name}</Chip> : null}
          {otherTeams.map((t) => (
            <Chip key={t.id} tone="muted">
              Also {t.name}
            </Chip>
          ))}
          <Chip tone="muted">{user.weeklyCapacityH} h/wk</Chip>
          {user.extraAccess.map((a) => (
            <Chip key={a} tone="success">
              {EXTRA_ACCESS_LABELS[a as ExtraAccess] ?? a}
            </Chip>
          ))}
          {user.active ? null : <Chip tone="warning">Deactivated</Chip>}
          {passwordAuth && user.active && user.passwordState === 'none' ? <Chip tone="warning">No password yet</Chip> : null}
          <Button variant="tertiary" onClick={() => setEditing((v) => !v)}>
            {editing ? 'Close' : 'Edit'}
          </Button>
          {isMe ? null : (
            <Button
              variant={user.active ? 'danger' : 'tertiary'}
              disabled={busy}
              onClick={() => run(() => send('PATCH', `/users/${user.id}`, { active: !user.active }))}
            >
              {user.active ? 'Deactivate' : 'Reactivate'}
            </Button>
          )}
        </div>
      </div>
      {editing ? (
        <div className="mt-3 grid gap-3 rounded-lg border border-border bg-canvas p-3 md:grid-cols-[1fr_200px_120px_auto]">
          <RolePicker value={roles} onChange={setRoles} />
          <NativeSelect value={teamId} onChange={(e) => setTeamId(e.target.value)} aria-label="Main team">
            <option value="">No team</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </NativeSelect>
          <Input type="number" min={0} max={80} value={capacity} onChange={(e) => setCapacity(e.target.value)} aria-label="Weekly capacity hours" />
          <Button disabled={busy || roles.length === 0} onClick={save}>
            Save
          </Button>
          {passwordAuth && !isMe && user.active ? (
            <div className="md:col-span-4">
              <StartingPassword user={user} />
            </div>
          ) : null}
          <fieldset className="flex flex-wrap items-center gap-4 md:col-span-4">
            <legend className="sr-only">Also in these teams</legend>
            <span className="text-[13px] text-muted">Also in:</span>
            {teams
              .filter((t) => t.id !== teamId)
              .map((t) => (
                <label key={t.id} className="flex items-center gap-2 text-[14px]">
                  <input
                    type="checkbox"
                    checked={alsoIn.includes(t.id)}
                    onChange={(e) => setAlsoIn((xs) => (e.target.checked ? [...xs, t.id] : xs.filter((x) => x !== t.id)))}
                  />
                  {t.name}
                </label>
              ))}
            <span className="text-[12px] text-muted">Hours count under the main team.</span>
          </fieldset>
          <fieldset className="flex flex-wrap items-center gap-4 md:col-span-4">
            <legend className="sr-only">Extra access</legend>
            <span className="text-[13px] text-muted">Extra access:</span>
            {EXTRA_ACCESS.map((a) => (
              <label key={a} className="flex items-center gap-2 text-[14px]">
                <input
                  type="checkbox"
                  checked={extra.includes(a)}
                  onChange={(e) => setExtra((xs) => (e.target.checked ? [...xs, a] : xs.filter((x) => x !== a)))}
                />
                {EXTRA_ACCESS_LABELS[a]}
              </label>
            ))}
            <span className="text-[13px] text-muted">The SEO and Advanced SEO teams have the Content Tracker already.</span>
          </fieldset>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
    </li>
  );
}

/** Content-Disposition's UTF-8 filename, else the plain one. */
function fileNameOf(header: string | null, fallback: string) {
  const utf = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (utf) return decodeURIComponent(utf);
  return header?.match(/filename="([^"]+)"/i)?.[1] ?? fallback;
}

/**
 * AUTH_MODE=password: starting passwords for everyone who cannot sign in yet, in one Excel file
 * downloaded once. Ops Hub keeps only the hashes, so the file is the only copy.
 */
function StartingPasswordsForAll({ people }: { people: UserView[] }) {
  const router = useRouter();
  const [confirm, dialog] = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const n = people.length;

  async function make() {
    const ok = await confirm({
      title: `Make starting passwords for ${n} ${n === 1 ? 'person' : 'people'}?`,
      description: 'An Excel file with their passwords downloads once. Ops Hub does not keep a copy, so save it, give each person only their own line, then delete the file.',
      confirmLabel: 'Make and download',
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/users/starting-passwords', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ userIds: people.map((p) => p.id) }),
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(err?.error?.message ?? `Request failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileNameOf(res.headers.get('content-disposition'), 'Ops Hub starting passwords.xlsx');
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setDone(n);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  if (!n && done === null) return null;
  return (
    <Card className="mb-6">
      <Label>Starting passwords</Label>
      {n ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="text-[14px] text-muted">
            {n} {n === 1 ? 'person has' : 'people have'} no password yet, so they cannot sign in.
          </span>
          <Button disabled={busy} onClick={() => void make()}>
            {busy ? 'Making passwords…' : `Make starting passwords for all ${n}`}
          </Button>
        </div>
      ) : null}
      {done !== null ? (
        <p className="mt-2 text-[14px]">
          Downloaded starting passwords for {done} {done === 1 ? 'person' : 'people'}. Each one signs in with their work email and picks their own password.
        </p>
      ) : null}
      {error ? <p className="mt-2 text-[14px] text-error">{error}</p> : null}
      {dialog}
    </Card>
  );
}

export function UsersAdmin({ users, teams, meId, passwordAuth }: { users: UserView[]; teams: TeamView[]; meId: string; passwordAuth: boolean }) {
  const noPassword = users.filter((u) => u.active && u.passwordState === 'none' && u.id !== meId);
  return (
    <>
      <InviteForm teams={teams} passwordAuth={passwordAuth} />
      {passwordAuth ? <StartingPasswordsForAll people={noPassword} /> : null}
      <Card className="p-0">
        <ul className="divide-y divide-surface-alt">
          {users.map((u) => (
            <UserRow key={u.id} user={u} teams={teams} isMe={u.id === meId} passwordAuth={passwordAuth} />
          ))}
        </ul>
      </Card>
    </>
  );
}
