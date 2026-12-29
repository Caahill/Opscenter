'use client';
// Admin only (pods.manage): rename, add or switch off a space. Switching one off keeps its bookings;
// it just takes no new ones.
import { type PodSpaceView } from '@opshub/shared';
import { Button, Card, Input } from '@opshub/ui';
import { useState } from 'react';
import { ErrorLine } from '@/features/recruit/actions';
import { send, useAction } from '@/lib/client';

function SpaceRow({ space }: { space: PodSpaceView }) {
  const [name, setName] = useState(space.name);
  const { run, busy, error } = useAction();
  return (
    <li className="flex flex-col gap-1" data-testid="pod-space">
      <div className="flex items-center gap-2">
        <Input aria-label={`Name of ${space.name}`} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className={space.active ? '' : 'text-muted'} />
        {name.trim() && name.trim() !== space.name ? (
          <Button size="sm" disabled={busy} onClick={() => void run(() => send('PATCH', `/pods/spaces/${space.id}`, { name: name.trim() }))}>
            Save
          </Button>
        ) : null}
        <Button size="sm" variant="tertiary" disabled={busy} onClick={() => void run(() => send('PATCH', `/pods/spaces/${space.id}`, { active: !space.active }))}>
          {space.active ? 'Switch off' : 'Switch on'}
        </Button>
      </div>
      <ErrorLine>{error}</ErrorLine>
    </li>
  );
}

export function SpacesAdmin({ spaces }: { spaces: PodSpaceView[] }) {
  const [name, setName] = useState('');
  const { run, busy, error } = useAction();
  return (
    <Card className="p-4">
      <h2 className="font-semibold">Spaces</h2>
      <p className="mb-3 text-sm text-muted">Only Admin sees this. A switched-off space keeps its bookings but takes no new ones.</p>
      <ul className="flex flex-col gap-2">
        {spaces.map((s) => (
          <SpaceRow key={`${s.id}:${s.name}:${s.active}`} space={s} />
        ))}
      </ul>
      <form
        className="mt-3 flex items-center gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim()) return;
          if (await run(() => send('POST', '/pods/spaces', { name: name.trim() }))) setName('');
        }}
      >
        <Input aria-label="New space name" placeholder="New space, e.g. Pod 3" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" size="sm" disabled={busy || !name.trim()}>
          Add
        </Button>
      </form>
      <ErrorLine>{error}</ErrorLine>
    </Card>
  );
}
