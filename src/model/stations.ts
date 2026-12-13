import { drawnFor } from './solo.ts';
import { placed } from './place.ts';
import type { AgeGroup, Category, Drill, IceArea, PlanFormat, PlanItem } from './types.ts';

// Station practice: split into small groups, run several drills at once, blow the whistle, everybody moves one spot over.

/** Every drill in a block, the main one first. */
export const drillIds = (it: PlanItem): string[] => [it.drillId, ...(it.stations ?? [])];

/** How many stations suit this group on this ice. 1 = stay together. */
export function stationCount(players: number, ice: IceArea): number {
  if (ice === 'zone' || ice === 'neutral') return 1;
  const most = ice === 'full' ? 4 : 2;
  if (players < 8) return 1;
  return Math.max(2, Math.min(most, Math.round(players / 5)));
}

/** Young, big groups do best in stations; everyone else starts as one group. The coach can always switch. */
export function defaultFormat(age: AgeGroup, players: number, ice: IceArea): PlanFormat {
  return (age === '8U' || age === '10U') && players >= 10 && stationCount(players, ice) > 1 ? 'stations' : 'group';
}

export interface Spot { where: string; kind: 'end' | 'middle'; goalies: number }

/** Where each station goes on the ice, the ends first. */
export function spots(n: number, ice: IceArea, goalies = 0): Spot[] {
  const list: Spot[] = ice === 'full'
    ? [
      { where: 'Near end', kind: 'end', goalies: goalies > 0 ? 1 : 0 },
      { where: 'Far end', kind: 'end', goalies: goalies > 1 ? 1 : 0 },
      ...(n > 3
        ? [{ where: 'Middle, bench side', kind: 'middle' as const, goalies: 0 }, { where: 'Middle, far side', kind: 'middle' as const, goalies: 0 }]
        : [{ where: 'Middle', kind: 'middle' as const, goalies: 0 }]),
    ]
    : [
      { where: 'In the zone', kind: 'end', goalies: goalies > 0 ? 1 : 0 },
      { where: 'Outside the blue line', kind: 'middle', goalies: 0 },
    ];
  while (list.length < n) list.push({ where: `Station ${list.length + 1}`, kind: 'middle', goalies: 0 });
  return list.slice(0, n);
}

/** Skaters in each group, biggest first: 22 in 4 → 6, 6, 5, 5. */
export function groupSizes(players: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => Math.floor(players / n) + (i < players % n ? 1 : 0));
}

export function groupsLabel(players: number, n: number): string {
  const s = groupSizes(players, n);
  return s[0] === s[n - 1] ? `${n} groups of ${s[0]}` : `${n} groups: ${s.slice(0, -1).join(', ')} and ${s[n - 1]}`;
}

/** Four stations on a full sheet means two share the middle. */
export const sharedIceNote = (n: number, ice: IceArea): string =>
  ice === 'full' && n > 3 ? 'The two middle stations split the neutral zone, so shorten the lanes.' : ice === 'half' && n > 1 ? 'Keep the outside station between the blue line and the red line.' : '';

/** Minutes a group spends at each station before the whistle. */
export const perStation = (it: PlanItem): number => it.minutes / drillIds(it).length;

export function fmtMin(m: number): string {
  return Number.isInteger(m) ? `${m} min` : `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, '0')} min`;
}

/** Which group is at station `s` during rotation `r` (both from 0). Everyone moves to the next station up. */
export const groupAt = (s: number, r: number, n: number): number => ((s - r) % n + n) % n;

/** What each kind of spot is good for, best first. */
export const SPOT_CATS: Record<Spot['kind'], Category[]> = {
  end: ['shooting', 'small-area', 'defending', 'transition', 'passing', 'puck-skills', 'skating'],
  middle: ['puck-skills', 'skating', 'passing', 'small-area'],
};

/** Small enough to share the sheet with other stations. */
export function fitsSpot(d: Drill, s: Spot): boolean {
  return s.kind === 'end' ? d.ice === 'zone' || d.ice === 'neutral' : d.ice === 'neutral';
}

/**
 * Stretch or squeeze the blocks to fill the ice time, a minute at a time from the longest (or to the shortest),
 * so the shape of the practice holds. A rotation moves by a whole minute at every station or not at all.
 */
export function fitMinutes(items: PlanItem[], target: number): PlanItem[] {
  const out = items.map((i) => ({ ...i }));
  const step = (i: PlanItem) => (i.rotate ? drillIds(i).length : 1);
  let gap = target - out.reduce((a, i) => a + i.minutes, 0);
  while (gap !== 0) {
    const dir = Math.sign(gap);
    const can = out.filter((i) => step(i) <= Math.abs(gap) && (dir > 0 || i.minutes - step(i) >= 3 * step(i)));
    if (!can.length) break;
    // relative to where each block started, so a 5-minute warm-up never becomes 12
    const start = (i: PlanItem) => items.find((x) => x.id === i.id)!.minutes;
    const pick = can.sort((a, b) => (dir > 0 ? a.minutes / start(a) - b.minutes / start(b) || start(b) - start(a) : b.minutes - a.minutes))[0];
    pick.minutes += dir * step(pick);
    gap -= dir * step(pick);
  }
  return out;
}

/** The drill at spot `k` of a block, drawn where this group will run it. */
export function drillIn(plan: { ice: IceArea; players: number }, it: PlanItem, k: number, byId: (id: string) => Drill | undefined): Drill | undefined {
  const ids = drillIds(it);
  return placed(drawnFor(byId(ids[k]), plan.players), plan.ice, !!it.rotate && spots(ids.length, plan.ice)[k]?.kind === 'middle');
}
