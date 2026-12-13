import type { Drill } from './types.ts';

// Adds up what to bring for a whole practice. Gear is reused between drills, so counts take the biggest need, not the sum.
export function gearFor(drills: Drill[]): string[] {
  let cones = 0, smallNets = 0, pucks = false, pinnies = false;
  const other = new Set<string>();
  for (const d of drills) for (const raw of d.equipment) {
    const e = raw.trim();
    const n = Number(/^(\d+)/.exec(e)?.[1] ?? 0);
    if (/cones?\b/i.test(e) && n) cones = Math.max(cones, n);
    else if (/small nets?/i.test(e)) smallNets = Math.max(smallNets, n || 1);
    else if (/puck/i.test(e)) pucks = true;
    else if (/pinnie/i.test(e)) pinnies = true;
    else if (/^whistle$|empty net|^no goalie/i.test(e)) continue;
    else if (e) other.add(e.charAt(0).toLowerCase() + e.slice(1));
  }
  return [
    ...(pucks ? ['pucks'] : []),
    ...(cones ? [`${cones} cone${cones > 1 ? 's' : ''}`] : []),
    ...(smallNets ? [`${smallNets} small net${smallNets > 1 ? 's' : ''}`] : []),
    ...(pinnies ? ['pinnies'] : []),
    ...other,
  ];
}
