import { adjust } from './adjust.ts';
import type { Drill, Plan, PlanItem, Rating } from './types.ts';
import { today } from './dates.ts';
import { drillIds } from './stations.ts';

// What this coach has run before and how it went. This is the part that gets better every year.
export interface DrillRecord { runs: number; last: string; hits: number; flops: number }
export type History = Map<string, DrillRecord>;

/** A plan counts as run once it's been reviewed or its day has passed, unless it was marked as called off. */
export function wasRun(p: Plan): boolean {
  return !p.cancelled && p.items.length > 0 && (!!p.reviewedAt || p.date < today());
}

/** Over and done: an earlier day, already reviewed, or today once the clock has passed the end. */
export function isOver(p: Plan, now = new Date()): boolean {
  const t = today();
  if (p.date !== t) return p.date < t || !!p.reviewedAt;
  const end = Number(p.start.slice(0, 2)) * 60 + Number(p.start.slice(3)) + p.items.reduce((a, i) => a + i.minutes, 0);
  return !!p.reviewedAt || (p.items.length > 0 && end < now.getHours() * 60 + now.getMinutes());
}

/** Every rating given in a block: one, or one per station. */
export function ratingsOf(it: PlanItem): { id: string; rating: Rating }[] {
  if (it.rotate) return Object.entries(it.stationRatings ?? {}).map(([id, rating]) => ({ id, rating }));
  return it.rating ? [{ id: it.drillId, rating: it.rating }] : [];
}

export function buildHistory(plans: Plan[]): History {
  const h: History = new Map();
  for (const p of plans) {
    if (!wasRun(p)) continue;
    for (const it of p.items) for (const id of drillIds(it)) {
      const r = h.get(id) ?? { runs: 0, last: '', hits: 0, flops: 0 };
      r.runs++;
      if (p.date > r.last) r.last = p.date;
      const rating = it.rotate ? it.stationRatings?.[id] : id === it.drillId ? it.rating : undefined;
      if (rating === 'hit') r.hits++;
      if (rating === 'flop') r.flops++;
      h.set(id, r);
    }
  }
  return h;
}

/** How much auto-build should lean toward (above 1) or away from (below 1) a drill. */
export function ratingWeight(r?: DrillRecord): number {
  if (!r) return 1;
  const net = r.hits - r.flops;
  return net < 0 ? 0.12 / -net : Math.min(2.4, 1 + 0.5 * net);
}

/** They know this one by now: the next way to make it harder. Nothing until it's been run twice, or if it flopped. */
export function stepUp(d: Drill, r?: DrillRecord): string | undefined {
  if (!r || r.runs < 2 || r.flops > r.hits) return undefined;
  const { harder } = adjust(d);
  return harder[Math.min(r.runs - 2, harder.length - 1)];
}
