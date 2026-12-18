import { describe, expect, it } from 'vitest';
import { buildTimeline, spread } from './timeline';

const st = (id: string, order: number, slaDays: number | null, extra: Partial<{ statusType: string; phase: string }> = {}) => ({
  id,
  name: id,
  order,
  slaDays,
  statusType: extra.statusType ?? 'ACTIVE',
  phase: extra.phase ?? 'SETUP',
});

describe('client timeline', () => {
  it('spreads days by weight and always adds up', () => {
    expect(spread(30, [7, 7, 14])).toEqual([8, 7, 15]);
    for (const [t, w] of [[10, [1, 1, 1]], [30, [2, 5, 0, 3]], [60, [0, 0]], [20, [100, 1]]] as const) {
      expect(spread(t, [...w]).reduce((a, b) => a + b, 0)).toBe(t);
    }
    expect(spread(20, [100, 1])[1]).toBeGreaterThanOrEqual(1);
  });

  it('lays a 21-day plan out week by week and marks the current stage', () => {
    const t = buildTimeline({
      days: 21,
      plan: null,
      start: new Date('2031-03-03T10:00:00Z'),
      stages: [st('SEO', 1, 7), st('Design', 2, 7), st('Development', 3, 7), st('Done', 9, null, { statusType: 'DONE' }), st('Monthly', 5, 30, { phase: 'CYCLE' })],
      currentStageId: 'Design',
      today: new Date('2031-03-12T00:00:00Z'),
    })!;
    expect(t.stages.map((s) => [s.name, s.days, s.start, s.end, s.state])).toEqual([
      ['SEO', 7, '2031-03-03', '2031-03-09', 'DONE'],
      ['Design', 7, '2031-03-10', '2031-03-16', 'CURRENT'],
      ['Development', 7, '2031-03-17', '2031-03-23', 'NEXT'],
    ]);
    expect(t.weeks.map((w) => [w.week, w.stages, w.isThisWeek])).toEqual([
      [1, ['SEO'], false],
      [2, ['Design'], true],
      [3, ['Development'], false],
    ]);
    expect(t).toMatchObject({ days: 21, start: '2031-03-03', end: '2031-03-23', late: false, custom: false });
  });

  it('uses the days the PM set per stage, and flags a stage running late', () => {
    const t = buildTimeline({
      days: 10,
      plan: [
        { stageId: 'A', days: 3 },
        { stageId: 'B', days: 12 },
      ],
      start: new Date('2031-03-01T00:00:00Z'),
      stages: [st('A', 1, 7), st('B', 2, 7)],
      currentStageId: 'A',
      today: new Date('2031-03-05T00:00:00Z'),
    })!;
    expect(t).toMatchObject({ days: 15, custom: true, late: true });
    expect(t.stages[0]).toMatchObject({ late: true, end: '2031-03-03' });
    expect(t.weeks).toHaveLength(3);
    expect(t.weeks[0]!.stages).toEqual(['A', 'B']);
  });

  it('has nothing to show without a length or stages', () => {
    expect(buildTimeline({ days: null, plan: null, start: new Date(), stages: [st('A', 1, 7)], currentStageId: 'A' })).toBeNull();
    expect(buildTimeline({ days: 30, plan: null, start: new Date(), stages: [], currentStageId: 'A' })).toBeNull();
  });
});
