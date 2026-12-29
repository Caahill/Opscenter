import { describe, expect, it } from 'vitest';
import { formatPodTime, freeGaps, istAt, istTimeOf, isPodWeekday, podDayBounds, podNow, podNowText, podWindowProblem, shiftPodDay } from './pods';

// 4 Jan 2027 is a Monday.
const MON = '2027-01-04';
const at = (hhmm: string, day = MON) => istAt(day, hhmm);
const b = (from: string, to: string) => ({ startsAt: at(from), endsAt: at(to) });

describe('India time', () => {
  it('stores UTC and reads back India time', () => {
    expect(at('09:30').toISOString()).toBe('2027-01-04T04:00:00.000Z');
    expect(istTimeOf(new Date('2027-01-04T13:00:00Z'))).toBe('18:30');
    expect(formatPodTime(at('15:00'))).toBe('3:00 PM');
    expect(formatPodTime(at('09:30'))).toBe('9:30 AM');
    expect(formatPodTime(at('12:15'))).toBe('12:15 PM');
  });

  it('opens 09:30 to 18:30, Monday to Friday', () => {
    expect(podDayBounds(MON)).toEqual({ opens: at('09:30'), closes: at('18:30') });
    expect(isPodWeekday(MON)).toBe(true);
    expect(isPodWeekday('2027-01-09')).toBe(false); // Saturday
    expect(isPodWeekday('2027-01-10')).toBe(false); // Sunday
  });

  it('moves by working days, skipping weekends', () => {
    expect(shiftPodDay('2027-01-08', 1)).toBe('2027-01-11'); // Fri -> Mon
    expect(shiftPodDay('2027-01-11', -1)).toBe('2027-01-08'); // Mon -> Fri
    expect(shiftPodDay('2027-01-09', 0)).toBe('2027-01-11'); // Sat -> Mon
    expect(shiftPodDay(MON, 0)).toBe(MON);
  });
});

describe('booking window', () => {
  it('accepts a quarter-hour window inside office hours', () => {
    expect(podWindowProblem(at('09:30'), at('10:30'))).toBeNull();
    expect(podWindowProblem(at('17:30'), at('18:30'))).toBeNull();
  });

  it('refuses outside hours, weekends, odd minutes, backwards and across days', () => {
    expect(podWindowProblem(at('09:00'), at('10:00'))).toMatch(/9:30 AM to 6:30 PM/);
    expect(podWindowProblem(at('18:00'), at('19:00'))).toMatch(/9:30 AM to 6:30 PM/);
    expect(podWindowProblem(at('10:00', '2027-01-09'), at('11:00', '2027-01-09'))).toMatch(/Monday to Friday/);
    expect(podWindowProblem(at('10:10'), at('11:00'))).toMatch(/quarter hour/);
    expect(podWindowProblem(at('11:00'), at('10:00'))).toMatch(/after the start/);
    expect(podWindowProblem(at('11:00'), at('11:00'))).toMatch(/after the start/);
    expect(podWindowProblem(at('17:00'), at('10:00', '2027-01-05'))).toMatch(/same day/);
  });
});

describe('free gaps', () => {
  const opens = at('09:30');
  const closes = at('18:30');
  it('is the whole day when nothing is booked', () => {
    expect(freeGaps([], opens, closes)).toEqual([{ startsAt: opens, endsAt: closes }]);
  });

  it('leaves no gap between back-to-back bookings', () => {
    expect(freeGaps([b('11:00', '12:00'), b('10:00', '11:00')], opens, closes)).toEqual([b('09:30', '10:00'), b('12:00', '18:30')]);
  });

  it('handles bookings at the edges', () => {
    expect(freeGaps([b('09:30', '10:00'), b('18:00', '18:30')], opens, closes)).toEqual([b('10:00', '18:00')]);
  });
});

describe('each space now', () => {
  const { opens, closes } = podDayBounds(MON);
  const day = [b('15:00', '15:30'), b('15:30', '16:00'), b('17:00', '18:30')];

  it('free until the next booking', () => {
    const n = podNow(day, at('11:00'), opens, closes, true);
    expect(n).toEqual({ state: 'FREE', until: at('15:00'), nextFreeAt: null });
    expect(podNowText(n)).toBe('Free until 3:00 PM');
  });

  it('booked until, next free after the back-to-back run', () => {
    const n = podNow(day, at('15:10'), opens, closes, true);
    expect(n).toEqual({ state: 'BOOKED', until: at('15:30'), nextFreeAt: at('16:00') });
    expect(podNowText(n)).toBe('Booked until 3:30 PM, next free at 4:00 PM');
  });

  it('booked to closing time is not free again today', () => {
    expect(podNowText(podNow(day, at('17:15'), opens, closes, true))).toBe('Booked until 6:30 PM, not free again today');
  });

  it('free until closing time when nothing else is booked', () => {
    expect(podNowText(podNow(day, at('16:15'), opens, closes, true))).toBe('Free until 5:00 PM');
    expect(podNowText(podNow([], at('16:15'), opens, closes, true))).toBe('Free until 6:30 PM');
  });

  it('closed before opening, after closing and on holidays', () => {
    expect(podNow(day, at('08:00'), opens, closes, true).state).toBe('CLOSED');
    expect(podNow(day, at('18:30'), opens, closes, true).state).toBe('CLOSED');
    expect(podNow(day, at('11:00'), opens, closes, false).state).toBe('CLOSED');
    expect(podNowText({ state: 'CLOSED', until: null, nextFreeAt: null })).toBe('Closed now');
  });
});
