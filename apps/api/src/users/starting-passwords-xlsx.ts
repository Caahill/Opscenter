// The Admin's one-time list of starting passwords (AUTH_MODE=password). Built in memory and sent
// straight to the browser; nothing here is logged or stored.
import { buildReportXlsx, ReportSheet } from '../worklog/report-xlsx';

const DAY = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

export function startingPasswordsWorkbook(rows: Array<{ name: string; email: string; password: string }>, now = new Date()) {
  const day = DAY.format(now);
  const sheet = new ReportSheet('Starting passwords');
  sheet.line(`Ops Hub starting passwords - ${day}`, 'title');
  sheet.line('Private. Give each person only their own line, then delete this file.', 'sub');
  sheet.line('Each person signs in with their work email and this password, and Ops Hub asks them to pick their own.', 'sub');
  sheet.table(
    `${rows.length} ${rows.length === 1 ? 'person' : 'people'}`,
    [
      { head: 'Name', width: 28 },
      { head: 'Work email', width: 36 },
      { head: 'Starting password', width: 24 },
    ],
    rows.map((r) => [r.name, r.email, r.password]),
  );
  return { bytes: buildReportXlsx([sheet]), name: `Ops Hub starting passwords ${day}.xlsx` };
}
