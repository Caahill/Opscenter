import { describe, expect, it } from 'vitest';
import type { TaskView } from './api-types-work';
import { todayIn } from './capacity';
import { dueLabel, groupTasks } from './task-groups';

// Wednesday 10 Dec 2026, 10:00 IST. The week ends Sunday 13 Dec.
const now = new Date('2026-12-10T04:30:00.000Z');
const opts = { timezone: 'Asia/Kolkata', now };

const t = (id: string, extra: Partial<TaskView> = {}): TaskView => ({ id, statusType: 'ACTIVE', priority: 'NORMAL', ...extra });
const ids = (groups: ReturnType<typeof groupTasks>) => groups.map((g) => [g.label, g.tasks.map((x) => x.id)]);

describe('groupTasks', () => {
  it('groups by status in the fixed order, keeps empty groups and collapses closed ones', () => {
    const groups = groupTasks([t('a'), t('b', { statusType: 'NOT_STARTED' }), t('c', { statusType: 'DONE' })], 'status', opts);
    expect(ids(groups)).toEqual([
      ['Not started', ['b']],
      ['Active', ['a']],
      ['Waiting on client', []],
      ['On hold', []],
      ['Done', ['c']],
      ['Stopped', []],
    ]);
    expect(groups.find((g) => g.key === 'DONE')?.collapsed).toBe(true);
    expect(groups.find((g) => g.key === 'ACTIVE')).toMatchObject({ status: 'ACTIVE', collapsed: false });
  });

  it('only shows the statuses asked for', () => {
    expect(groupTasks([t('a')], 'status', { ...opts, statuses: ['ACTIVE', 'ON_HOLD'] }).map((g) => g.key)).toEqual(['ACTIVE', 'ON_HOLD']);
  });

  it('puts due dates in buckets for the viewer time zone', () => {
    const tasks = [
      t('over', { dueDate: '2026-12-09T00:00:00.000Z' }),
      t('today', { dueDate: '2026-12-10T00:00:00.000Z' }),
      t('sun', { dueDate: '2026-12-13T00:00:00.000Z' }),
      t('mon', { dueDate: '2026-12-14T00:00:00.000Z' }),
      t('none', { dueDate: null }),
      t('done', { statusType: 'DONE', dueDate: '2026-12-01T00:00:00.000Z' }),
    ];
    expect(ids(groupTasks(tasks, 'due', opts))).toEqual([
      ['Overdue', ['over']],
      ['Today', ['today']],
      ['Later this week', ['sun']],
      ['After this week', ['mon']],
      ['No due date', ['none']],
      ['Closed', ['done']],
    ]);
  });

  it('uses the local date, not UTC, near midnight', () => {
    // 11 Dec 00:30 IST is still 10 Dec in UTC: a task due 10 Dec is overdue in India.
    const late = new Date('2026-12-10T19:00:00.000Z');
    const groups = groupTasks([t('x', { dueDate: '2026-12-10T00:00:00.000Z' })], 'due', { timezone: 'Asia/Kolkata', now: late });
    expect(groups[0]?.label).toBe('Overdue');
  });

  it('groups owners A to Z with No owner last, keeping list order inside a group', () => {
    const tasks = [
      t('1', { assigneeId: 'u2', assigneeName: 'Sana Member' }),
      t('2', { assigneeId: null }),
      t('3', { assigneeId: 'u1', assigneeName: 'Manoj Member' }),
      t('4', { assigneeId: 'u2', assigneeName: 'Sana Member' }),
    ];
    expect(ids(groupTasks(tasks, 'assignee', opts))).toEqual([
      ['Manoj Member', ['3']],
      ['Sana Member', ['1', '4']],
      ['No owner', ['2']],
    ]);
  });

  it('groups by client, department and priority, dropping empty groups', () => {
    const tasks = [
      t('1', { clientId: 'c2', clientName: 'Example Pty Ltd', department: 'SEO', priority: 'LOW' }),
      t('2', { clientId: 'c1', clientName: 'Demo Co', department: 'WEB_DEV', priority: 'URGENT' }),
    ];
    expect(ids(groupTasks(tasks, 'client', opts))).toEqual([
      ['Demo Co', ['2']],
      ['Example Pty Ltd', ['1']],
    ]);
    expect(ids(groupTasks(tasks, 'department', opts))).toEqual([
      ['Web Development', ['2']],
      ['SEO', ['1']],
    ]);
    expect(ids(groupTasks(tasks, 'priority', opts))).toEqual([
      ['Urgent', ['2']],
      ['Low', ['1']],
    ]);
  });
});

describe('dueLabel', () => {
  const today = '2026-12-10';
  it('says how late or how soon, like Loop', () => {
    expect(dueLabel('2026-12-07T00:00:00.000Z', 'ACTIVE', today)).toEqual({ text: 'Overdue by 3 days', tone: 'overdue' });
    expect(dueLabel('2026-12-09T00:00:00.000Z', 'ACTIVE', today)).toEqual({ text: 'Overdue by 1 day', tone: 'overdue' });
    expect(dueLabel('2026-12-10T00:00:00.000Z', 'NOT_STARTED', today)).toEqual({ text: 'Due today', tone: 'soon' });
    expect(dueLabel('2026-12-11T00:00:00.000Z', 'ACTIVE', today)).toEqual({ text: 'Due tomorrow', tone: 'soon' });
    expect(dueLabel('2026-12-12T00:00:00.000Z', 'ACTIVE', today)).toEqual({ text: 'Due in 2 days', tone: 'soon' });
    expect(dueLabel('2026-12-20T00:00:00.000Z', 'ACTIVE', today)).toEqual({ text: 'Due in 10 days', tone: 'later' });
  });

  it('has no label for closed or undated tasks', () => {
    expect(dueLabel('2026-12-01T00:00:00.000Z', 'DONE', today)).toBeNull();
    expect(dueLabel(null, 'ACTIVE', today)).toBeNull();
  });

  it('works out today in the viewer time zone', () => {
    expect(todayIn('Asia/Kolkata', new Date('2026-12-10T19:00:00.000Z'))).toBe('2026-12-11');
    expect(todayIn('UTC', new Date('2026-12-10T19:00:00.000Z'))).toBe('2026-12-10');
  });
});
