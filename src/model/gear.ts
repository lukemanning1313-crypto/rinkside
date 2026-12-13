import type { Drill, Plan } from './types.ts';
import { bothEnds } from './fit.ts';
import { drillIds } from './stations.ts';

// Adds up what to bring for a whole practice. Gear moves from one block to the next, so counts take the busiest block.
// Inside a block everything is on the ice at once (stations, or the same drill at both ends), so those add up.
export function planGear(plan: Pick<Plan, 'items' | 'players' | 'ice' | 'goalies'>, byId: (id: string) => Drill | undefined): string[] {
  return gearFor(plan.items.map((i) => drillIds(i).map(byId).filter((d) => !!d).flatMap((d) => (!i.rotate && !i.stations?.length && bothEnds(d, plan.players, plan.ice, plan.goalies) ? [d, d] : [d]))));
}

export function gearFor(blocks: Drill[][]): string[] {
  let cones = 0, smallNets = 0, pucks = false, pinnies = false;
  const other = new Set<string>();
  for (const block of blocks) {
  let blockCones = 0, blockNets = 0;
  for (const d of block) for (const raw of d.equipment) {
    const e = raw.trim();
    const n = Number(/^(\d+)/.exec(e)?.[1] ?? 0);
    if (/cones?\b/i.test(e) && n) blockCones += n;
    else if (/small nets?/i.test(e)) blockNets += n || 1;
    else if (/puck/i.test(e)) pucks = true;
    else if (/pinnie/i.test(e)) pinnies = true;
    else if (/^whistle$|empty net|^no goalie/i.test(e)) continue;
    else if (e) other.add(e.charAt(0).toLowerCase() + e.slice(1));
  }
  cones = Math.max(cones, blockCones);
  smallNets = Math.max(smallNets, blockNets);
  }
  return [
    ...(pucks ? ['pucks'] : []),
    ...(cones ? [`${cones} cone${cones > 1 ? 's' : ''}`] : []),
    ...(smallNets ? [`${smallNets} small net${smallNets > 1 ? 's' : ''}`] : []),
    ...(pinnies ? ['pinnies'] : []),
    ...other,
  ];
}
