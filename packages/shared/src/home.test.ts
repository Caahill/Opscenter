import type { MisDayView } from './api-types-work';
import { describe, expect, it } from 'vitest';
import { homeSentence, homeWeekLog } from './home';

const day = (date: string, minutes: number, target = 480): MisDayView => ({ date, minutes, target, entries: minutes ? 1 : 0, state: 'filled', ownMark: false });

describe('Home facts (PRD 6.2)', () => {
  it('counts only working days before today, and leave does not count against you', () => {
    const w = homeWeekLog([day('2026-12-28', 0), day('2026-12-29', 480), day('2026-12-30', 0), day('2026-12-31', 0, 0)], '2026-12-30');
    expect([w.due, w.filled, w.open.map((d) => d.date)]).toEqual([2, 1, ['2026-12-28']]);
    expect(homeWeekLog([day('2026-12-28', 0, 0)], '2026-12-30').due).toBe(0);
  });
  it('says the day in one sentence', () => {
    expect(homeSentence(2, 2)).toBe('Here is your day. Two days need filling and two tasks are late.');
    expect(homeSentence(0, 1)).toBe('Here is your day. One task is late.');
    expect(homeSentence(0, 0)).toBe('Here is your day. You are up to date.');
  });
});
