import type { MeView, ProjectView, TaskView, UserView } from '@opshub/shared';
import { Card, Chip, EmptyState, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { api } from '@/lib/api';
import { AddTaskDialog, type PlannerProjectOption } from '../planner/[teamId]/add-task-dialog';
import { TaskRow } from './task-row';

export default async function MyTasksPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: raw } = await searchParams;
  const range = raw === 'today' ? 'today' : 'week';
  const [me, tasks] = await Promise.all([api<MeView>('/me'), api<TaskView[]>(`/me/tasks?range=${range}`)]);
  // "+ Add task" for people who may create tasks (Team Leaders, PMs, Admin): their open projects and
  // the people they can assign. Team Leaders assign within their own team.
  const canCreate = me.permissions.includes('task.create') && me.permissions.includes('project.read') && !me.roles.every((r) => r === 'TEAM_MEMBER');
  const [projects, users] = canCreate
    ? await Promise.all([api<ProjectView[]>('/projects').catch(() => [] as ProjectView[]), api<UserView[]>('/users').catch(() => [] as UserView[])])
    : [[] as ProjectView[], [] as UserView[]];
  const projectOptions: PlannerProjectOption[] = projects
    .filter((p) => p.statusType !== 'DONE' && p.statusType !== 'STOPPED')
    .map((p) => ({ id: p.id, label: `${p.clientName ?? 'Client'} · ${p.packageName ?? p.stageName ?? 'Project'}` }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const leadOnly = me.roles.includes('TEAM_LEADER') && !me.roles.some((r) => r === 'ADMIN' || r === 'PM');
  const assignable = users
    .filter((u) => u.active && (!leadOnly || u.teamId === me.teamId || u.id === me.id))
    .map((u) => ({ userId: u.id, name: u.id === me.id ? `${u.name} (me)` : u.name }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader
        title="My tasks"
        description="Sorted by priority, then due date. Change status or progress right here."
        actions={projectOptions.length ? <AddTaskDialog projects={projectOptions} members={assignable} defaultAssigneeId={me.id} /> : null}
      />
      <div className="mb-4 flex gap-2">
        <Link href="/my-tasks?range=today">
          <Chip tone={range === 'today' ? 'accent' : 'neutral'}>Today</Chip>
        </Link>
        <Link href="/my-tasks?range=week">
          <Chip tone={range === 'week' ? 'accent' : 'neutral'}>This week</Chip>
        </Link>
      </div>
      <Card className="p-0">
        {tasks.length === 0 ? (
          <EmptyState
            title={`Nothing due ${range === 'today' ? 'today' : 'this week'}`}
            hint="Tasks assigned to you show up here, most urgent first. Nice work if you’ve cleared them!"
          />
        ) : (
          <ul className="divide-y divide-surface-alt">
            {tasks.map((t) => (
              <TaskRow key={t.id} task={t} timezone={me.timezone} />
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
