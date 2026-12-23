// HR Recruitment (PRD 8): access, duplicates by mobile, import, stages, interviews, reminders and MIS.
// Invented people only.
import { sendRecruitReminders } from '@opshub/db';
import { addDays, dayDate, DEFAULT_TIMEZONE, todayIn, ymd, type AddCandidateView, type RecruitCandidateView, type RecruitImportView, type RecruitInterviewView, type RecruitListView, type RecruitMisView, type RecruitReminderView, type RecruitSettingsView } from '@opshub/shared';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AS, RUN, startApp, type TestContext } from './helpers';

type Who = keyof typeof AS;
let ctx: TestContext;
const get = async (who: Who, url: string) => ctx.http().get(`/api/v1/recruit/${url}`).set('Cookie', await ctx.cookieFor(AS[who]));
const post = async (who: Who, url: string, body: object = {}) => ctx.http().post(`/api/v1/recruit/${url}`).set('Cookie', await ctx.cookieFor(AS[who])).send(body);
const patch = async (who: Who, url: string, body: object) => ctx.http().patch(`/api/v1/recruit/${url}`).set('Cookie', await ctx.cookieFor(AS[who])).send(body);
const importFile = async (who: Who, url: string, csv: string, payload: object = {}) =>
  ctx.http().post(`/api/v1/recruit/${url}`).set('Cookie', await ctx.cookieFor(AS[who])).field('payload', JSON.stringify(payload)).attach('file', Buffer.from(csv), 'people.csv');

const today = todayIn(DEFAULT_TIMEZONE);
const inDays = (n: number) => ymd(addDays(dayDate(today), n));
// 9 digits from the run's random suffix keep numbers unique across reruns on the same database.
let seq = 0;
const base = 7_000_000_000 + (parseInt(RUN, 16) % 29_000_000) * 100;
const mobile = () => String(base + seq++);

let openingId: string;
let otherOpeningId: string;
let sourceId: string;
let agencyId: string;
const TITLE = `Tester ${RUN}`;

/** A new candidate for the test position; returns the profile. */
async function person(over: object = {}): Promise<RecruitCandidateView> {
  const res = await post('HR', 'candidates', { name: `Cand ${RUN} ${seq}`, phone: mobile(), openingId, sourceId, ...over });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  expect((res.body as AddCandidateView).created).toBe(true);
  return (await get('HR', `candidates/${res.body.candidateId}`)).body as RecruitCandidateView;
}
const ok = (res: { status: number; body: unknown }) => {
  expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
  return (res.body as RecruitCandidateView).applications[0]!;
};
const mis = async (q = `openingId=${openingId}`) => (await get('HR', `mis?${q}`)).body as RecruitMisView;

beforeAll(async () => {
  ctx = await startApp();
  await post('HR', 'openings', { title: TITLE, departmentId: 'rd_web', openSince: today });
  const s = (await post('HR', 'openings', { title: `Writer ${RUN}`, departmentId: 'rd_content' })).body as RecruitSettingsView;
  openingId = s.openings.find((o) => o.title === TITLE)!.id;
  otherOpeningId = s.openings.find((o) => o.title === `Writer ${RUN}`)!.id;
  sourceId = 'rs_naukri';
  const a = (await post('HR', 'sources', { name: `Agency ${RUN}`, kind: 'CONSULTANCY' })).body as RecruitSettingsView;
  agencyId = a.sources.find((x) => x.name === `Agency ${RUN}`)!.id;
});
afterAll(async () => ctx?.close());

describe('access', () => {
  it('HR and Admin only, on every read and write', async () => {
    const p = await person();
    const reads = ['settings', 'applications', 'duplicates', `candidates/${p.id}`, 'interviews', 'reminders', 'mis', 'mis/export'];
    for (const who of ['ADMIN', 'HR'] as const) for (const url of reads) expect((await get(who, url)).status, `${who} ${url}`).toBe(200);
    for (const who of ['PM_OWN', 'PM_OTHER', 'TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS'] as const) {
      for (const url of reads) expect((await get(who, url)).status, `${who} ${url}`).toBe(403);
      expect((await post(who, 'candidates', { name: 'X', phone: mobile(), openingId, sourceId })).status, who).toBe(403);
      expect((await post(who, `applications/${p.applications[0]!.id}/stage`, { stage: 'CONTACTED' })).status, who).toBe(403);
      expect((await patch(who, `candidates/${p.id}`, { name: 'X' })).status, who).toBe(403);
    }
  });

  it('stores mobile and email encrypted, and logs who opened a profile', async () => {
    const phone = mobile();
    const p = await person({ phone, email: 'asha@example.com' });
    expect(p).toMatchObject({ phone: `+91${phone}`, email: 'asha@example.com' });
    const row = await ctx.prisma.candidate.findUniqueOrThrow({ where: { id: p.id } });
    expect(Buffer.from(row.phoneEnc!).toString('latin1')).not.toContain(phone);
    expect(row.phoneHash).not.toContain(phone);
    const hr = await ctx.userId(AS.HR);
    const seen = await ctx.prisma.auditLog.findFirst({ where: { actorId: hr, action: 'VIEW_UNMASKED', entity: 'Candidate', entityId: p.id } });
    expect(seen).not.toBeNull();
    expect(JSON.stringify(seen!.meta)).not.toContain(phone);
  });
});

describe('duplicates', () => {
  it('one person per mobile number, however it is written', async () => {
    const phone = mobile();
    const p = await person({ phone });
    await post('HR', `applications/${p.applications[0]!.id}/calls`, { outcome: 'CONNECTED' });
    for (const written of [`+91 ${phone}`, `0${phone}`, `91${phone.slice(0, 5)} ${phone.slice(5)}`]) {
      const res = (await post('HR', 'candidates', { name: 'Someone Else', phone: written, openingId: otherOpeningId, sourceId })).body as AddCandidateView;
      expect(res).toMatchObject({ created: false, candidateId: p.id, existing: { name: p.name, position: TITLE, source: 'Naukri', stage: 'CONTACTED' } });
      expect(res.existing!.lastContactedAt).not.toBeNull();
    }
    expect(((await get('HR', `candidates/${p.id}`)).body as RecruitCandidateView).name).toBe(p.name);
  });

  it('two people adding the same number at once make one candidate', async () => {
    const body = { name: `Race ${RUN}`, phone: mobile(), openingId, sourceId };
    const both = await Promise.all([post('HR', 'candidates', body), post('ADMIN', 'candidates', body)]);
    expect(both.map((r) => (r.body as AddCandidateView).created).sort()).toEqual([false, true]);
    expect(both[0]!.body.candidateId).toBe(both[1]!.body.candidateId);
  });

  it('a second position is another application, once', async () => {
    const p = await person();
    const res = await post('HR', `candidates/${p.id}/applications`, { openingId: otherOpeningId, sourceId });
    expect((res.body as RecruitCandidateView).applications).toHaveLength(2);
    expect((await post('HR', `candidates/${p.id}/applications`, { openingId: otherOpeningId, sourceId })).status).toBe(409);
  });

  it('a number cannot be changed to one somebody else has', async () => {
    const phone = mobile();
    await person({ phone });
    const p = await person();
    const res = await patch('HR', `candidates/${p.id}`, { phone });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('This candidate already exists.');
    expect(JSON.stringify(res.body)).not.toContain(phone);
  });

  it('lists people with the same name and different numbers', async () => {
    const name = `Twin ${RUN}`;
    await person({ name });
    await person({ name: name.toUpperCase() });
    const rows = (await get('HR', 'duplicates')).body as Array<{ name: string; people: unknown[] }>;
    expect(rows.find((r) => r.name.toLowerCase() === name.toLowerCase())?.people).toHaveLength(2);
  });

  it('refuses a number that is not a mobile', async () => {
    expect((await post('HR', 'candidates', { name: 'X', phone: '12345', openingId, sourceId })).status).toBe(400);
  });
});

describe('calls and stages', () => {
  it('keeps every call and moves the stage on its own', async () => {
    const id = (await person()).applications[0]!.id;
    expect(ok(await post('HR', `applications/${id}/calls`, { outcome: 'NO_ANSWER', nextFollowUpOn: inDays(1) }))).toMatchObject({ stage: 'PENDING_CALL', nextFollowUpOn: inDays(1) });
    const a = ok(await post('HR', `applications/${id}/calls`, { outcome: 'INTERESTED', interest: 'HIGH', notes: 'Can join soon', noticePeriod: '30 days' }));
    expect(a).toMatchObject({ stage: 'CONTACTED', nextFollowUpOn: null });
    expect(a.calls.map((c) => c.outcome)).toEqual(['INTERESTED', 'NO_ANSWER']);
    expect(a.events.some((e) => e.text === 'Pending first call to Contacted')).toBe(true);
    expect((await post('HR', `applications/${id}/calls`, { outcome: 'CALL_BACK' })).status).toBe(400);
  });

  it('asks for a reason to reject, withdraw or hold', async () => {
    const id = (await person()).applications[0]!.id;
    for (const stage of ['REJECTED', 'WITHDRAWN', 'ON_HOLD']) expect((await post('HR', `applications/${id}/stage`, { stage })).status, stage).toBe(400);
    expect(ok(await post('HR', `applications/${id}/stage`, { stage: 'REJECTED', reason: 'Too far' }))).toMatchObject({ stage: 'REJECTED', stageReason: 'Too far' });
    // Closed: nothing moves it by itself, but a person can.
    expect(ok(await patch('HR', `applications/${id}`, { taskGivenOn: today })).stage).toBe('REJECTED');
    expect(ok(await post('HR', `applications/${id}/stage`, { stage: 'CONTACTED' }))).toMatchObject({ stage: 'CONTACTED', stageReason: null });
  });

  it('task, offer and joining dates move it to Joined', async () => {
    const id = (await person()).applications[0]!.id;
    const steps: Array<[object, string]> = [
      [{ taskGivenOn: today }, 'TASK_ASSIGNED'],
      [{ taskSubmittedOn: today }, 'TASK_SUBMITTED'],
      [{ taskFeedback: 'Good' }, 'TASK_EVALUATION'],
      [{ decision: 'SELECTED' }, 'SELECTED'],
      [{ offerGivenOn: today, ctcOffered: '450000' }, 'OFFER_RELEASED'],
      [{ negotiation: 'Asked for more' }, 'NEGOTIATION'],
      [{ offerConfirmedOn: today }, 'OFFER_ACCEPTED'],
      [{ joiningOn: today, agencyCharges: '37500.50' }, 'JOINING_SCHEDULED'],
    ];
    for (const [body, stage] of steps) expect(ok(await patch('HR', `applications/${id}`, body)).stage).toBe(stage);
    const a = ok(await post('HR', `applications/${id}/stage`, { stage: 'JOINED' }));
    expect(a).toMatchObject({ stage: 'JOINED', ctcOffered: '450000.00', agencyCharges: '37500.50', currency: 'INR', decisionTakenOn: today });
  });

  it('the calling list has who to call today, and drops them once called', async () => {
    const p = await person();
    const id = p.applications[0]!.id;
    const calling = async () => ((await get('HR', `applications?view=calling&openingId=${openingId}&q=${encodeURIComponent(p.name)}`)).body as RecruitListView).items.map((i) => i.id);
    expect(await calling()).toContain(id);
    await post('HR', `applications/${id}/calls`, { outcome: 'BUSY' });
    expect(await calling()).not.toContain(id);
    await patch('HR', `applications/${id}`, { nextFollowUpOn: today });
    expect(await calling()).toContain(id);
  });

  it('finds people by name, whole number, last four digits and email', async () => {
    const phone = mobile();
    const p = await person({ phone, email: `find.${RUN}@example.com` });
    for (const q of [p.name, phone, `+91 ${phone}`, phone.slice(-4), `find.${RUN}@example.com`]) {
      const rows = (await get('HR', `applications?openingId=${openingId}&q=${encodeURIComponent(q)}`)).body as RecruitListView;
      expect(rows.items.map((i) => i.candidateId), q).toContain(p.id);
    }
  });
});

describe('interviews', () => {
  it('schedule, reschedule, complete: the stage follows', async () => {
    const id = (await person()).applications[0]!.id;
    const at = `${inDays(2)}T11:00:00+05:30`;
    let a = ok(await post('HR', `applications/${id}/interviews`, { round: 'HR', at, interviewer: 'Hema HR', mode: 'VIDEO' }));
    expect(a.stage).toBe('HR_SCHEDULED');
    const i = a.interviews[0]!;
    expect(((await get('HR', `interviews?from=${inDays(2)}&to=${inDays(2)}`)).body as RecruitInterviewView[]).map((x) => x.id)).toContain(i.id);
    a = ok(await patch('HR', `interviews/${i.id}`, { at: `${inDays(3)}T11:00:00+05:30` }));
    expect(a.interviews[0]!.status).toBe('RESCHEDULED');
    expect((await patch('HR', `interviews/${i.id}`, { result: 'REJECTED' })).status).toBe(400);
    a = ok(await patch('HR', `interviews/${i.id}`, { result: 'SHORTLISTED', feedback: 'Clear answers' }));
    expect(a).toMatchObject({ stage: 'HR_SHORTLISTED', interviews: [{ status: 'COMPLETED', result: 'SHORTLISTED' }] });
    a = ok(await post('HR', `applications/${id}/interviews`, { round: 'TECHNICAL', at, interviewer: 'Tia Lead', mode: 'IN_OFFICE' }));
    expect(a.stage).toBe('TECH_SCHEDULED');
    const tech = a.interviews.find((x) => x.round === 'TECHNICAL')!;
    a = ok(await patch('HR', `interviews/${tech.id}`, { result: 'REJECTED', rejectionReason: 'Not enough practice' }));
    expect(a).toMatchObject({ stage: 'TECH_REJECTED', stageReason: 'Not enough practice' });
    expect((await post('HR', `applications/${id}/interviews`, { round: 'FINAL', at, interviewer: 'X', mode: 'PHONE' })).status).toBe(422);
  });
});

describe('reminders', () => {
  const mine = async (id: string) => ((await get('HR', 'reminders')).body as RecruitReminderView[]).filter((r) => r.applicationId === id);

  it('come from the dates, and can be moved or marked done', async () => {
    const id = (await person()).applications[0]!.id;
    expect(await mine(id)).toMatchObject([{ kind: 'FIRST_CALL', when: 'TODAY' }]);
    await post('HR', `applications/${id}/calls`, { outcome: 'CALL_BACK', nextFollowUpOn: inDays(2) });
    const [follow] = await mine(id);
    expect(follow).toMatchObject({ kind: 'FOLLOW_UP', when: 'UPCOMING', dueOn: inDays(2) });
    await post('HR', 'reminders', { applicationId: id, kind: 'FOLLOW_UP', anchor: follow!.anchor });
    expect(await mine(id)).toEqual([]);

    await post('HR', `applications/${id}/interviews`, { round: 'HR', at: `${inDays(1)}T11:00:00+05:30`, interviewer: 'Hema HR', mode: 'PHONE' });
    const confirm = (await mine(id)).find((r) => r.kind === 'INTERVIEW_CONFIRM')!;
    expect(confirm.when).toBe('TODAY');
    await post('HR', 'reminders', { applicationId: id, kind: confirm.kind, anchor: confirm.anchor, until: inDays(1) });
    expect((await mine(id)).find((r) => r.kind === 'INTERVIEW_CONFIRM')?.when).toBe('UPCOMING');
    expect((await post('HR', 'reminders', { applicationId: id, kind: confirm.kind, anchor: confirm.anchor, until: inDays(-1) })).status).toBe(400);
  });

  it('one notification a day, with counts and no names', async () => {
    const p = await person();
    const hr = await ctx.userId(AS.HR);
    await sendRecruitReminders(ctx.prisma, new Date());
    await sendRecruitReminders(ctx.prisma, new Date());
    const rows = await ctx.prisma.notification.findMany({ where: { userId: hr, dedupeKey: `recruit:${today}` } });
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(p.name);
  });
});

describe('import', () => {
  it('previews, then adds only the new people', async () => {
    const known = mobile();
    await person({ phone: known });
    const [a, b] = [mobile(), mobile()];
    const csv = [
      'Candidate Name,Mobile No,Position,Source,Date,Expected CTC',
      `Imp One ${RUN},${a},${TITLE},Naukari,${today},4.5 LPA`,
      `Imp Two ${RUN},+91 ${b},${TITLE},Naukri,${today},negotiable`,
      `Imp Again ${RUN},0${a},${TITLE},Naukri,${today},`,
      `Imp Known ${RUN},${known},${TITLE},Naukri,${today},`,
      `Imp Bad ${RUN},123,${TITLE},Naukri,${today},`,
      `Imp Nowhere ${RUN},${mobile()},Astronaut,Naukri,${today},`,
    ].join('\n');
    const before = await mis();
    const preview = (await importFile('HR', 'import/preview', csv)).body as RecruitImportView;
    expect(preview).toMatchObject({ rows: 6, fresh: 2, duplicates: 2, invalid: 2, imported: false, mapping: { name: 0, phone: 1, position: 2, source: 3 } });
    expect(preview.problems.map((p) => p.why)).toEqual(['Same mobile number as row 2', 'This candidate already exists.', 'The mobile number is not valid', 'Position "Astronaut" is not in Settings']);
    expect((await mis()).totals.candidates).toBe(before.totals.candidates);

    expect((await importFile('TEAM_MEMBER', 'import', csv)).status).toBe(403);
    expect((await importFile('HR', 'import', csv)).body).toMatchObject({ fresh: 2, imported: true });
    const after = await mis();
    expect(after.totals.candidates - before.totals.candidates).toBe(2);
    expect(after.totals.resumes - before.totals.resumes).toBe(4);
    expect(after.totals.duplicates - before.totals.duplicates).toBe(2);
    // The same file again: nobody new, nothing counted twice.
    expect((await importFile('HR', 'import', csv)).status).toBe(422);
    expect((await mis()).totals.resumes).toBe(after.totals.resumes);

    const rows = (await get('HR', `applications?openingId=${openingId}&q=${encodeURIComponent(`Imp One ${RUN}`)}`)).body as RecruitListView;
    expect(rows.items[0]).toMatchObject({ source: 'Naukri', phone: `+91${a}`, stage: 'RESUME_RECEIVED' });
  });

  it('reads Excel files with numbers stored as numbers', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['Name', 'Contact Number']);
    ws.addRow([`Xls ${RUN}`, Number(mobile())]);
    const res = await ctx
      .http()
      .post('/api/v1/recruit/import')
      .set('Cookie', await ctx.cookieFor(AS.HR))
      .field('payload', JSON.stringify({ openingId, sourceId }))
      .attach('file', Buffer.from(await wb.xlsx.writeBuffer()), 'people.xlsx');
    expect(res.body, JSON.stringify(res.body)).toMatchObject({ fresh: 1, imported: true });
  });
});

describe('files', () => {
  it('HR adds and downloads a resume; others cannot; odd types are refused', async () => {
    const p = await person();
    const up = async (who: Who, name: string) => ctx.http().post(`/api/v1/recruit/candidates/${p.id}/files`).set('Cookie', await ctx.cookieFor(AS[who])).attach('file', Buffer.from('%PDF-1.4 test'), name);
    expect((await up('ACCOUNTS', 'cv.pdf')).status).toBe(403);
    expect((await up('HR', 'cv.html')).status).toBe(400);
    const file = ((await up('HR', 'cv.pdf')).body as RecruitCandidateView).files[0]!;
    expect((await get('HR', `files/${file.id}`)).headers['content-disposition']).toContain('cv.pdf');
    expect((await get('PM_OWN', `files/${file.id}`)).status).toBe(403);
  });
});

describe('MIS', () => {
  it('counts from the records: calls are not interviews, volume is not people', async () => {
    const title = `Mis ${RUN}`;
    const id = ((await post('HR', 'openings', { title, departmentId: 'rd_seo' })).body as RecruitSettingsView).openings.find((o) => o.title === title)!.id;
    const q = `openingId=${id}&from=${today}&to=${inDays(1)}`;
    const add = async (source: string) => (await person({ openingId: id, sourceId: source })).applications[0]!.id;
    const [a, b, c] = [await add(agencyId), await add(sourceId), await add(sourceId)];
    await post('HR', 'intakes', { date: today, sourceId, openingId: id, count: 10 });
    await post('HR', `applications/${a}/calls`, { outcome: 'CONNECTED' });
    await post('HR', `applications/${b}/calls`, { outcome: 'NO_ANSWER' });
    const at = `${inDays(1)}T10:00:00+05:30`;
    const iv = ok(await post('HR', `applications/${a}/interviews`, { round: 'HR', at, interviewer: 'Hema HR', mode: 'PHONE' })).interviews[0]!;
    await patch('HR', `interviews/${iv.id}`, { result: 'SHORTLISTED' });
    // Cancelled interviews are not counted.
    const off = ok(await post('HR', `applications/${b}/interviews`, { round: 'HR', at, interviewer: 'Hema HR', mode: 'PHONE' })).interviews[0]!;
    await patch('HR', `interviews/${off.id}`, { status: 'CANCELLED' });
    await patch('HR', `applications/${a}`, { offerGivenOn: today, offerConfirmedOn: today, joiningOn: today, agencyCharges: '20000' });
    await post('HR', `applications/${a}/stage`, { stage: 'JOINED' });
    await post('HR', `applications/${c}/stage`, { stage: 'REJECTED', reason: 'Too far' });

    const m = await mis(q);
    expect(m.totals).toMatchObject({ resumes: 13, duplicates: 0, candidates: 3, contacted: 1, callsPending: 0, callsReached: 1, callsMissed: 1, hrScheduled: 1, hrCompleted: 1, hrShortlisted: 1, techScheduled: 0, offers: 1, offersAccepted: 1, joined: 1, rejected: 1 });
    expect(m.agencyCharges).toBe('20000.00');
    expect(m.byConsultancy).toEqual([{ label: `Agency ${RUN}`, received: 1, contacted: 1, shortlisted: 1, offered: 1, joined: 1, rejected: 0 }]);
    expect(m.bySource.find((s) => s.label === 'Naukri')).toMatchObject({ received: 2, joined: 0, rejected: 1 });
    expect(m.rejectionReasons).toEqual([{ label: 'Too far', count: 1 }]);
    expect(m.interviewsByInterviewer).toEqual([{ label: 'Hema HR', count: 1 }]);
    expect(m.resumesByDepartment).toEqual([{ label: 'SEO', count: 13 }]);
    // Another period has none of it.
    expect((await mis(`openingId=${id}&from=${inDays(-9)}&to=${inDays(-8)}`)).totals).toMatchObject({ resumes: 0, candidates: 0, callsReached: 0, joined: 0, offers: 0 });

    const x = await ctx.http().get(`/api/v1/recruit/mis/export?${q}`).set('Cookie', await ctx.cookieFor(AS.HR)).buffer().parse((r, cb) => {
      const parts: Buffer[] = [];
      r.on('data', (d: Buffer) => parts.push(d)).on('end', () => cb(null, Buffer.concat(parts)));
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.body as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Recruitment MIS', 'Performance', 'Interviews', 'CV MIS']);
  });
});
