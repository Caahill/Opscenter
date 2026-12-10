// Team dashboard (PRD 1.5 team dashboard; same as the Dashboard in SySpree's Loop app).
// For a chosen week: work logged in that week, and where assigned tasks stand right now, by team and by
// person. The Weekly report and the "Download week" Excel file come from the same data, so they match.
// Team Leaders see their own team (and themselves); Admin sees everyone (mis.read, like Team MIS).
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@opshub/db';
import { present, type Scope } from '@opshub/policy';
import { DEFAULT_TIMEZONE, addDays, dayDate, lastWorkingDay, mondayOf, todayIn, ymd, type TeamDashQuery } from '@opshub/shared';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { PrismaService } from '../prisma/prisma.service';
import { DashCountsDto, DashPersonDto, DashTaskDto, DashTeamDto, TeamDashDto } from '../work/dtos';
import { longDate } from './mis-xlsx';
import { ReportSheet, buildReportXlsx, type Cell, type Column } from './report-xlsx';
import { WorkLogService } from './worklog.service';

const OPEN = ['NOT_STARTED', 'ACTIVE', 'WAITING_ON_CLIENT', 'ON_HOLD'];
const WAITING = ['WAITING_ON_CLIENT', 'ON_HOLD'];
const STATUS: Record<string, string> = { NOT_STARTED: 'To do', ACTIVE: 'In progress', WAITING_ON_CLIENT: 'Waiting on client', ON_HOLD: 'On hold', DONE: 'Done', STOPPED: 'Stopped' };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const hrs = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;
const teamWord = (name: string) => (/team$/i.test(name.trim()) ? name : `${name} team`);

const TASK_SELECT = {
  id: true,
  title: true,
  statusType: true,
  assigneeId: true,
  teamId: true,
  queuedAt: true,
  createdById: true,
  dueDate: true,
  createdAt: true,
  completedAt: true,
  priority: true,
  project: { select: { client: { select: { companyName: true } } } },
} satisfies Prisma.TaskSelect;
type TaskRow = Prisma.TaskGetPayload<{ select: typeof TASK_SELECT }>;
type LogRows = Awaited<ReturnType<WorkLogService['rows']>>;

interface Counts {
  minutes: number;
  entries: number;
  open: number;
  progress: number;
  waiting: number;
  finished: number;
  overdue: number;
}

@Injectable()
export class TeamDashService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly log: WorkLogService,
  ) {}

  /** Everything the dashboard, the report and the file need, scoped in SQL to the people the viewer may see. */
  private async data(v: AuthedViewer, scopes: Scope[], q: TeamDashQuery) {
    const monday = mondayOf(q.week);
    if (monday !== q.week) throw Errors.validation('week: must be a Monday');
    const start = dayDate(monday);
    const end = addDays(start, 6);
    const inWeek = (d: Date | null) => !!d && d >= start && d < addDays(end, 1);
    const today = todayIn(DEFAULT_TIMEZONE);

    // Everyone the viewer may see (team cards use all of them); the people list follows the filters.
    const everyone = await this.prisma.user.findMany({
      where: await this.log.peopleWhere(v, scopes, {}),
      select: { id: true, name: true, location: true, teamId: true, team: { select: { name: true } } },
      orderBy: { name: 'asc' },
    });
    const ids = everyone.map((u) => u.id);
    const clientWhere: Prisma.TaskWhereInput = q.clientId ? { project: { clientId: q.clientId } } : {};

    const [logs, assigned, given, facts, teams, queued] = await Promise.all([
      this.log.rows({ userId: { in: ids }, date: { gte: start, lte: end }, ...(q.clientId ? { clientId: q.clientId } : {}) }),
      this.prisma.task.findMany({ where: { assigneeId: { in: ids }, ...clientWhere }, select: TASK_SELECT }),
      // Tasks people in scope gave out (to anyone, or to a team queue).
      this.prisma.task.findMany({ where: { createdById: { in: ids }, ...clientWhere }, select: { ...TASK_SELECT, assignee: { select: { teamId: true } } } }),
      this.log.dayFacts(everyone, today, today),
      this.prisma.team.findMany({ where: { id: { in: [...new Set(everyone.map((u) => u.teamId).filter((x): x is string => !!x))] } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      this.prisma.task.groupBy({ by: ['teamId'], where: { assigneeId: null, queuedAt: { not: null }, statusType: { in: ['NOT_STARTED', 'ACTIVE'] }, ...clientWhere }, _count: true }),
    ]);
    const touched = await this.prisma.activityLog.findMany({
      where: { taskId: { in: [...new Set([...assigned, ...given].map((t) => t.id))] }, at: { gte: start, lt: addDays(end, 1) } },
      orderBy: { at: 'asc' },
    });
    const changed = new Map<string, typeof touched>();
    for (const a of touched) changed.set(a.taskId!, [...(changed.get(a.taskId!) ?? []), a]);
    // Tasks that matter for the week: still open, finished, given or changed in it.
    const weekTask = (t: TaskRow) => OPEN.includes(t.statusType) || inWeek(t.completedAt) || inWeek(t.createdAt) || changed.has(t.id);
    const tasks = assigned.filter(weekTask);


    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: [...new Set([...assigned, ...given].flatMap((t) => [t.assigneeId, t.createdById]).concat(touched.map((a) => a.actorId)).filter((x): x is string => !!x))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    const allTeams = new Map((await this.prisma.team.findMany({ select: { id: true, name: true } })).map((t) => [t.id, t.name]));

    return { monday, start, end, today, inWeek, everyone, logs, tasks, given, changed, facts, teams, queued, names, allTeams, weekTask };
  }

  private counts(ls: LogRows, ts: TaskRow[], d: { inWeek: (x: Date | null) => boolean; today: string }): Counts {
    const open = ts.filter((t) => OPEN.includes(t.statusType));
    return {
      minutes: ls.reduce((n, l) => n + l.minutes, 0),
      entries: ls.length,
      open: open.length,
      progress: open.filter((t) => t.statusType === 'ACTIVE').length,
      waiting: open.filter((t) => WAITING.includes(t.statusType)).length,
      finished: ts.filter((t) => t.statusType === 'DONE' && d.inWeek(t.completedAt)).length,
      overdue: open.filter((t) => t.dueDate && ymd(t.dueDate) < d.today).length,
    };
  }

  private updates(t: TaskRow, d: Awaited<ReturnType<TeamDashService['data']>>): string[] {
    return (d.changed.get(t.id) ?? []).flatMap((a) => {
      const day = `${a.at.getUTCDate()} ${MON[a.at.getUTCMonth()]}`;
      const by = a.actorId ? (d.names.get(a.actorId) ?? 'Someone') : 'Ops Hub';
      const to = (a.to ?? {}) as Record<string, unknown>;
      const what: string[] = [];
      if (a.kind === 'TASK_CREATED') what.push(to.assigneeId ? `gave it to ${d.names.get(String(to.assigneeId)) ?? 'someone'}` : 'added it');
      else if (a.kind === 'TEAM_QUEUE') what.push('put it in a team queue');
      else if (a.kind === 'TASK_TAKEN') what.push('took it from the queue');
      else if (a.kind === 'TASK_GIVEN_BACK') what.push('gave it back to the queue');
      else if (a.kind === 'TASK_UPDATED' || a.kind === 'ASSIGNED') {
        if (typeof to.statusType === 'string') what.push(`moved it to ${STATUS[to.statusType] ?? to.statusType}`);
        if (typeof to.assigneeId === 'string') what.push(`handed it to ${d.names.get(to.assigneeId) ?? 'someone'}`);
      }
      return what.length ? [`${day} ${by}: ${what.join(', ')}`] : [];
    });
  }

  private task(t: TaskRow, d: Awaited<ReturnType<TeamDashService['data']>>) {
    const open = OPEN.includes(t.statusType);
    return present(DashTaskDto, {
      id: t.id,
      title: t.title,
      clientName: t.project.client.companyName,
      statusType: t.statusType,
      assigneeName: t.assigneeId ? (d.names.get(t.assigneeId) ?? null) : null,
      queueName: !t.assigneeId && t.teamId ? teamWord(d.allTeams.get(t.teamId) ?? 'A') : null,
      givenByName: t.createdById ? (d.names.get(t.createdById) ?? null) : null,
      dueDate: t.dueDate ? ymd(t.dueDate) : null,
      overdue: open && !!t.dueDate && ymd(t.dueDate) < d.today,
      createdAt: t.createdAt.toISOString(),
      completedAt: t.completedAt ? t.completedAt.toISOString() : null,
      updates: this.updates(t, d),
    });
  }

  /** Tasks this team gave to other teams in the week (open ones too), e.g. SEO to Web. */
  private gaveOut(d: Awaited<ReturnType<TeamDashService['data']>>, teamId: string, byUserId?: string) {
    const members = new Set(d.everyone.filter((u) => u.teamId === teamId).map((u) => u.id));
    return d.given
      .filter((t) => t.createdById && members.has(t.createdById) && (!byUserId || t.createdById === byUserId))
      .filter((t) => (t.assigneeId ? t.assignee?.teamId !== teamId : t.teamId !== teamId))
      .filter((t) => d.weekTask(t));
  }

  async dashboard(v: AuthedViewer, scopes: Scope[], q: TeamDashQuery) {
    const d = await this.data(v, scopes, q);
    const teamOf = new Map(d.everyone.map((u) => [u.id, u.teamId]));
    const people = d.everyone.filter((u) => (!q.teamId || u.teamId === q.teamId) && (!q.userId || u.id === q.userId));
    const ids = new Set(people.map((u) => u.id));
    const logs = d.logs.filter((l) => ids.has(l.userId));
    const tasks = d.tasks.filter((t) => t.assigneeId && ids.has(t.assigneeId));
    const c = (x: Counts) => present(DashCountsDto, x);

    const teams = d.teams.map((t) =>
      present(DashTeamDto, {
        teamId: t.id,
        name: t.name,
        queued: d.queued.find((g) => g.teamId === t.id)?._count ?? 0,
        counts: c(this.counts(d.logs.filter((l) => teamOf.get(l.userId) === t.id), d.tasks.filter((x) => x.assigneeId && teamOf.get(x.assigneeId) === t.id), d)),
      }),
    );

    // Today's log, for the MIS bar on each card.
    const todayLogs = await this.log.rows({ userId: { in: [...ids] }, date: dayDate(d.today) });
    const cards = people.map((u) => {
      const ls = logs.filter((l) => l.userId === u.id).sort((a, b) => b.date.getTime() - a.date.getTime() || b.createdAt.getTime() - a.createdAt.getTime());
      const ts = tasks.filter((t) => t.assigneeId === u.id).sort((a, b) => (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity));
      const open = ts.filter((t) => OPEN.includes(t.statusType));
      const now = open.find((t) => t.statusType === 'ACTIVE') ?? open[0];
      const off = d.facts.get(u.id)?.leave.get(d.today);
      const state = this.log.dayState(d.today, d.today, 0, d.facts.get(u.id));
      return {
        u,
        counts: this.counts(ls, ts, d),
        dto: present(DashPersonDto, {
          userId: u.id,
          name: u.name,
          teamName: u.team?.name ?? null,
          counts: c(this.counts(ls, ts, d)),
          todayMinutes: todayLogs.filter((l) => l.userId === u.id).reduce((n, l) => n + l.minutes, 0),
          todayGoal: state.target,
          onLeave: off === 'leave',
          now: now
            ? { kind: 'task', title: now.title, clientName: now.project.client.companyName, date: null }
            : ls[0]
              ? { kind: 'log', title: ls[0].title, clientName: ls[0].client?.companyName ?? null, date: ymd(ls[0].date) }
              : null,
          tasks: ts.map((t) => this.task(t, d)),
          logs: ls.map((l) => this.log.present(l)),
        }),
      };
    });
    // Overdue first, then most open tasks, then most work logged.
    cards.sort((a, b) => b.counts.overdue - a.counts.overdue || b.counts.open - a.counts.open || b.counts.entries - a.counts.entries || a.u.name.localeCompare(b.u.name));

    return present(TeamDashDto, {
      weekOf: d.monday,
      lastDay: lastWorkingDay(d.monday),
      today: d.today,
      counts: c(this.counts(logs, tasks, d)),
      teams,
      people: cards.map((x) => x.dto),
      gaveOut: q.teamId ? this.gaveOut(d, q.teamId, q.userId).map((t) => this.task(t, d)) : [],
    });
  }

  /** "Download week": Summary, one sheet per team and, with a team or person picked, one per person. */
  async export(v: AuthedViewer, scopes: Scope[], q: TeamDashQuery) {
    const d = await this.data(v, scopes, q);
    const teamOf = new Map(d.everyone.map((u) => [u.id, u.teamId]));
    const people = d.everyone.filter((u) => (!q.teamId || u.teamId === q.teamId) && (!q.userId || u.id === q.userId));
    const ids = new Set(people.map((u) => u.id));
    const logs = d.logs.filter((l) => ids.has(l.userId));
    const tasks = d.tasks.filter((t) => t.assigneeId && ids.has(t.assigneeId));
    const teamIds = [...d.teams.map((t) => t.id), null].filter(
      (t) => (!q.teamId || t === q.teamId) && people.some((u) => u.teamId === t) && (tasks.some((x) => teamOf.get(x.assigneeId!) === t) || logs.some((l) => teamOf.get(l.userId) === t) || (t && this.gaveOut(d, t, q.userId).length)),
    );
    const teamName = (t: string | null) => (t ? (d.allTeams.get(t) ?? 'Team') : 'No team');
    const when = `${longDate(d.monday)} to ${longDate(ymd(d.end))}`;
    const head = (s: ReportSheet, title: string) => s.line(title, 'title').line(`Week: ${when}`, 'sub');

    const countCols: Column[] = [
      { head: 'Hours logged', width: 12 },
      { head: 'Entries', width: 9 },
      { head: 'Open tasks', width: 11 },
      { head: 'In progress', width: 11 },
      { head: 'Waiting', width: 9 },
      { head: 'Done this week', width: 12 },
      { head: 'Overdue', width: 9 },
    ];
    const countCells = (x: Counts): Cell[] => [{ minutes: x.minutes }, x.entries, x.open, x.progress, x.waiting, x.finished, x.overdue];

    const summary = new ReportSheet('Summary');
    head(summary, 'Team report');
    summary.table(
      'By team',
      [{ head: 'Team', width: 24 }, ...countCols],
      [
        ...teamIds.map((t) => [teamName(t), ...countCells(this.counts(logs.filter((l) => teamOf.get(l.userId) === t), tasks.filter((x) => teamOf.get(x.assigneeId!) === t), d))]),
        ['Total', ...countCells(this.counts(logs, tasks, d))],
      ],
    );
    summary.table(
      'By person',
      [{ head: 'Person', width: 24 }, { head: 'Team', width: 18 }, ...countCols],
      people.filter((u) => teamIds.includes(u.teamId)).map((u) => [u.name, u.team?.name ?? '', ...countCells(this.counts(logs.filter((l) => l.userId === u.id), tasks.filter((t) => t.assigneeId === u.id), d))]),
    );

    const taskCols: Column[] = [
      { head: 'Assigned to', width: 18 },
      { head: 'Client', width: 22 },
      { head: 'Task', width: 40 },
      { head: 'Status', width: 16 },
      { head: 'Updates this week', width: 36 },
      { head: 'Assigned by', width: 16 },
      { head: 'Assigned on', width: 12 },
      { head: 'Due date', width: 12 },
      { head: 'Done on', width: 12 },
      { head: 'Overdue', width: 9 },
      { head: 'Priority', width: 10 },
    ];
    const taskRow = (t: TaskRow): Cell[] => {
      const open = OPEN.includes(t.statusType);
      return [
        t.assigneeId ? (d.names.get(t.assigneeId) ?? '') : t.teamId ? `${teamWord(d.allTeams.get(t.teamId) ?? 'A')} queue` : 'Unassigned',
        t.project.client.companyName,
        t.title,
        STATUS[t.statusType] ?? t.statusType,
        this.updates(t, d).join('\n'),
        t.createdById ? (d.names.get(t.createdById) ?? '') : '',
        { date: ymd(t.createdAt) },
        t.dueDate ? { date: ymd(t.dueDate) } : null,
        t.statusType === 'DONE' && t.completedAt ? { date: ymd(t.completedAt) } : null,
        open && t.dueDate && ymd(t.dueDate) < d.today ? 'Yes' : '',
        t.priority.charAt(0) + t.priority.slice(1).toLowerCase(),
      ];
    };
    const logCols: Column[] = [
      { head: 'Date', width: 12 },
      { head: 'Person', width: 18 },
      { head: 'Client', width: 22 },
      { head: 'Work', width: 40 },
      { head: 'Notes', width: 30 },
      { head: 'Activity', width: 20 },
      { head: 'Product', width: 14 },
      { head: 'Status', width: 12 },
      { head: 'Time spent', width: 11 },
      { head: 'No. of activities', width: 10 },
    ];
    const logRows = (ls: LogRows): Cell[][] =>
      [...ls]
        .sort((a, b) => a.date.getTime() - b.date.getTime() || a.user.name.localeCompare(b.user.name))
        .map((l) => [{ date: ymd(l.date) }, l.user.name, l.client?.companyName ?? 'No client', l.title, l.notes ?? '', l.activity?.name ?? '', l.product?.name ?? '', STATUS[l.statusType] ?? l.statusType, { minutes: l.minutes }, l.qty]);

    const sheets = [summary];
    for (const t of teamIds) {
      const label = teamName(t);
      const s = new ReportSheet(label);
      head(s, `${label} · weekly report`);
      s.table(`Tasks given to ${label}`, taskCols, tasks.filter((x) => teamOf.get(x.assigneeId!) === t).map(taskRow));
      if (t) s.table(`Tasks ${label} gave to other teams`, taskCols, this.gaveOut(d, t, q.userId).map(taskRow));
      s.table(`Work logged by ${label}`, logCols, logRows(logs.filter((l) => teamOf.get(l.userId) === t)));
      sheets.push(s);
    }
    if (q.teamId || q.userId) {
      for (const u of people) {
        const ls = logs.filter((l) => l.userId === u.id);
        const ts = tasks.filter((t) => t.assigneeId === u.id);
        const x = this.counts(ls, ts, d);
        const s = new ReportSheet(u.name);
        head(s, `${u.name} · weekly report`);
        s.line(`Time logged: ${hrs(x.minutes)} (${x.entries} ${x.entries === 1 ? 'entry' : 'entries'}) · Open tasks: ${x.open} · In progress: ${x.progress} · Done this week: ${x.finished} · Overdue: ${x.overdue}`, 'bold');
        s.table(`Tasks given to ${u.name}`, taskCols, ts.map(taskRow));
        const gave = d.given.filter((t) => t.createdById === u.id && t.assigneeId !== u.id && d.weekTask(t));
        if (gave.length) s.table(`Tasks ${u.name} gave to others`, taskCols, gave.map(taskRow));
        s.table(`Work logged by ${u.name}`, logCols, logRows(ls));
        sheets.push(s);
      }
    }

    let who = 'Team';
    if (q.userId) who = people[0]?.name ?? 'Team';
    else if (q.teamId) who = teamWord(d.allTeams.get(q.teamId) ?? 'Team').replace(/ team$/, ' Team');
    return { bytes: buildReportXlsx(sheets), name: `${who} report - ${when}.xlsx`.replace(/[\\/:*?"<>|]/g, '') };
  }
}
