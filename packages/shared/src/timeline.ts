// Client timeline (PRD 1.1, added 18 Dec 2026): the PM picks how long the project should take
// (10, 20, 30, 60 days or any length) and Ops Hub spreads the project's stages over it, week by week.
import { z } from 'zod';

export const TIMELINE_LENGTHS = [10, 20, 30, 60] as const;

export const TimelinePlanInput = z
  .array(z.object({ stageId: z.string().min(1).max(64), days: z.number().int().min(0).max(365) }))
  .max(40);
export type TimelinePlanInput = z.infer<typeof TimelinePlanInput>;

export interface TimelineStageView {
  stageId: string;
  name: string;
  days: number;
  /** First and last day of the stage, YYYY-MM-DD. A stage with 0 days has neither. */
  start: string | null;
  end: string | null;
  state: 'DONE' | 'CURRENT' | 'NEXT';
  /** The current stage ran past its last day. */
  late: boolean;
}

export interface TimelineWeekView {
  week: number;
  start: string;
  end: string;
  stages: string[];
  isThisWeek: boolean;
}

export interface ProjectTimelineView {
  days: number;
  start: string;
  end: string;
  /** True when the PM set days per stage; false when spread from each stage's usual days. */
  custom: boolean;
  stages: TimelineStageView[];
  weeks: TimelineWeekView[];
  late: boolean;
}

export interface TimelineStageInput {
  id: string;
  name: string;
  order: number;
  statusType: string;
  phase: string;
  slaDays: number | null;
}

const DAY = 86_400_000;
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
const startOfDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** Stages a timeline walks through: setup work, not the closing, on-hold or monthly cycle boxes. */
export const timelineStages = <T extends TimelineStageInput>(stages: T[]) =>
  [...stages].filter((s) => s.phase !== 'CYCLE' && !['DONE', 'STOPPED', 'ON_HOLD'].includes(s.statusType)).sort((a, b) => a.order - b.order);

/** Splits `total` days by weight; every stage with weight gets at least 1 day while days last. */
export function spread(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length || total <= 0) return weights.map(() => 0);
  const w = sum > 0 ? weights : weights.map(() => 1);
  const s = sum > 0 ? sum : w.length;
  const raw = w.map((x) => (x / s) * total);
  const out = raw.map((x, i) => (w[i]! > 0 ? Math.max(1, Math.floor(x)) : 0));
  let left = total - out.reduce((a, b) => a + b, 0);
  // Hand out what is left (or take back what is over) by the largest remainder.
  const order = raw.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r);
  for (let k = 0; left !== 0 && k < order.length * 4; k++) {
    const { i } = order[k % order.length]!;
    if (left > 0) {
      out[i]!++;
      left--;
    } else if (out[i]! > 1) {
      out[i]!--;
      left++;
    }
  }
  return out;
}

/**
 * Builds the timeline. With a plan (days per stage) those days are used as they are, and the plan's
 * order is the order the work is done in (the PM can move a stage earlier, 28 Dec 2026); stages missing
 * from the plan follow in pipeline order. Otherwise `days` is spread over the stages by their usual days
 * (slaDays), evenly when none are set. Done, current and next always follow the pipeline position.
 * Returns null when there is nothing to plan (no length and no plan, or no stages).
 */
export function buildTimeline(input: {
  days: number | null;
  plan: TimelinePlanInput | null;
  start: Date;
  stages: TimelineStageInput[];
  currentStageId: string;
  today?: Date;
}): ProjectTimelineView | null {
  const pipeline = timelineStages(input.stages);
  if (!pipeline.length) return null;
  const planned = new Map((input.plan ?? []).map((p) => [p.stageId, p.days]));
  const custom = planned.size > 0;
  const rank = new Map((input.plan ?? []).map((p, i) => [p.stageId, i]));
  const pipelineIdx = new Map(pipeline.map((s, i) => [s.id, i]));
  const stages = custom
    ? [...pipeline].sort((a, b) => (rank.get(a.id) ?? 1e6 + pipelineIdx.get(a.id)!) - (rank.get(b.id) ?? 1e6 + pipelineIdx.get(b.id)!))
    : pipeline;
  if (!custom && !input.days) return null;
  const days = custom ? stages.map((s) => planned.get(s.id) ?? 0) : spread(input.days!, stages.map((s) => s.slaDays ?? 0));
  const total = days.reduce((a, b) => a + b, 0);
  if (total <= 0) return null;

  const start = startOfDay(input.start);
  const today = startOfDay(input.today ?? new Date());
  const currentIdx = pipeline.findIndex((s) => s.id === input.currentStageId);
  let at = start;
  const out: TimelineStageView[] = stages.map((s, i) => {
    const d = days[i]!;
    const from = at;
    at += d * DAY;
    const p = pipelineIdx.get(s.id)!;
    const state = currentIdx < 0 ? 'NEXT' : p < currentIdx ? 'DONE' : p === currentIdx ? 'CURRENT' : 'NEXT';
    return { stageId: s.id, name: s.name, days: d, start: d ? ymd(from) : null, end: d ? ymd(at - DAY) : null, state, late: state === 'CURRENT' && d > 0 && today >= at };
  });
  const end = start + total * DAY;

  const weeks: TimelineWeekView[] = [];
  for (let w = 0; w * 7 < total; w++) {
    const ws = start + w * 7 * DAY;
    const we = Math.min(ws + 7 * DAY, end);
    let cursor = start;
    const names: string[] = [];
    stages.forEach((s, i) => {
      const from = cursor;
      cursor += days[i]! * DAY;
      if (days[i]! > 0 && from < we && cursor > ws) names.push(s.name);
    });
    weeks.push({ week: w + 1, start: ymd(ws), end: ymd(we - DAY), stages: names, isThisWeek: today >= ws && today < we });
  }
  const late = out.some((s) => s.late) || (currentIdx >= 0 && today >= end);
  return { days: total, start: ymd(start), end: ymd(end - DAY), custom, stages: out, weeks, late };
}
