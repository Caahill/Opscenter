import { describe, expect, it } from 'vitest';
import { reportStatus, validReportDay } from './reports';

describe('client report reminders', () => {
  it('weekly: the next Monday, today when today is the day', () => {
    // 12 Mar 2031 is a Wednesday.
    expect(reportStatus('WEEKLY', 1, '2031-03-12', null)).toMatchObject({ due: '2031-03-17', daysLeft: 5 });
    expect(reportStatus('WEEKLY', 3, '2031-03-12', null)).toMatchObject({ due: '2031-03-12', daysLeft: 0 });
  });

  it('marked sent moves it to the next period; a missed one is reported', () => {
    expect(reportStatus('WEEKLY', 3, '2031-03-12', '2031-03-12')).toMatchObject({ due: '2031-03-19', daysLeft: 7, missed: null });
    expect(reportStatus('WEEKLY', 3, '2031-03-11', '2031-03-12')).toMatchObject({ due: '2031-03-19' });
    expect(reportStatus('WEEKLY', 1, '2031-03-12', null).missed).toBe('2031-03-10');
    expect(reportStatus('WEEKLY', 1, '2031-03-12', '2031-03-10').missed).toBeNull();
  });

  it('monthly: day of month, the last day in short months', () => {
    expect(reportStatus('MONTHLY', 5, '2031-03-12', null)).toMatchObject({ due: '2031-04-05', missed: '2031-03-05' });
    expect(reportStatus('MONTHLY', 31, '2031-02-10', null).due).toBe('2031-02-28');
    expect(reportStatus('MONTHLY', 31, '2031-02-28', '2031-02-28').due).toBe('2031-03-31');
    expect(reportStatus('MONTHLY', 1, '2031-03-01', null)).toMatchObject({ due: '2031-03-01', daysLeft: 0 });
  });

  it('checks the day for the frequency', () => {
    expect(validReportDay('WEEKLY', 7)).toBe(true);
    expect(validReportDay('WEEKLY', 8)).toBe(false);
    expect(validReportDay('MONTHLY', 31)).toBe(true);
    expect(validReportDay('MONTHLY', 0)).toBe(false);
  });
});
