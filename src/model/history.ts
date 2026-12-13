import type { Plan } from './types.ts';
import { today } from './dates.ts';

// What this coach has run before and how it went. This is the part that gets better every year.
export interface DrillRecord { runs: number; last: string; hits: number; flops: number }
export type History = Map<string, DrillRecord>;

/** A plan counts as run once it's been reviewed or its day has passed, unless it was marked as called off. */
export function wasRun(p: Plan): boolean {
  return !p.cancelled && p.items.length > 0 && (!!p.reviewedAt || p.date < today());
}

export function buildHistory(plans: Plan[]): History {
  const h: History = new Map();
  for (const p of plans) {
    if (!wasRun(p)) continue;
    for (const it of p.items) for (const id of [it.drillId, ...(it.stations ?? [])]) {
      const r = h.get(id) ?? { runs: 0, last: '', hits: 0, flops: 0 };
      r.runs++;
      if (p.date > r.last) r.last = p.date;
      if (id === it.drillId && it.rating === 'hit') r.hits++;
      if (id === it.drillId && it.rating === 'flop') r.flops++;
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
