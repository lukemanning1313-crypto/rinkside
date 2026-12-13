import type { Category, Drill, IceArea, RinkObject, Token } from './types.ts';

// Starting spots a coach would put on the board before drawing a single line.
type P = [number, number];
interface Spec { id: string; name: string; ice: IceArea; category?: Category; us?: P[]; them?: P[]; puck?: P; coach?: P; nets?: [number, number, number][]; piles?: P[]; cones?: P[]; goalie?: boolean; goalieAt?: P[] }

const SPECS: Spec[] = [
  { id: 'lines', name: 'Two lines', ice: 'half', category: 'shooting', us: [[116, 16], [116, 69]], piles: [[110, 20], [110, 65]], puck: [118.5, 17.5], goalie: true },
  { id: '1v1', name: '1-on-1 rush', ice: 'half', category: 'transition', us: [[112, 42.5]], them: [[136, 42.5]], puck: [114.6, 43.5], goalie: true },
  { id: '2v1', name: '2-on-1 rush', ice: 'half', category: 'transition', us: [[112, 24], [112, 61]], them: [[140, 42.5]], puck: [114.6, 25], goalie: true },
  { id: '3v2', name: '3-on-2 rush', ice: 'half', category: 'transition', us: [[112, 17], [108, 42.5], [112, 68]], them: [[137, 32], [137, 53]], puck: [110.6, 43.5], goalie: true },
  { id: 'corner', name: 'Corner battle', ice: 'zone', category: 'puck-skills', us: [[166, 12]], them: [[171, 22]], puck: [181, 13], goalie: true },
  { id: 'breakout', name: 'Breakout', ice: 'zone', category: 'systems', us: [[183, 30], [178, 55], [158, 8], [158, 77], [160, 42.5]], puck: [191, 25], goalie: true },
  { id: 'cross', name: 'Cross-ice game', ice: 'zone', category: 'small-area', us: [[150, 30], [166, 30]], them: [[150, 55], [166, 55]], puck: [158, 42.5], nets: [[158, 6, 270], [158, 79, 90]], goalieAt: [[158, 10], [158, 75]] },
  { id: 'box', name: 'Passing box', ice: 'neutral', category: 'passing', us: [[84, 24], [116, 24], [116, 61], [84, 61]], puck: [86.5, 25] },
];

/** The setups as drills, ready to preview or to start drawing on. */
export function setups(goalies: number): { id: string; name: string; patch: Partial<Drill> }[] {
  return SPECS.map((s) => {
    const tokens: Token[] = [
      ...(s.us ?? []).map(([x, y], i) => ({ id: `p${i + 1}`, kind: 'player' as const, label: String(i + 1), x, y })),
      ...(s.them ?? []).map(([x, y], i) => ({ id: `x${i + 1}`, kind: 'opponent' as const, label: `X${i + 1}`, x, y })),
      ...(s.goalie && goalies > 0 ? [{ id: 'g', kind: 'goalie' as const, label: 'G', x: 185, y: 42.5 }] : []),
      ...(s.goalieAt && goalies > 1 ? s.goalieAt.map(([x, y], i) => ({ id: `g${i + 1}`, kind: 'goalie' as const, label: i ? 'G2' : 'G', x, y })) : []),
    ];
    const objects: RinkObject[] = [
      ...(s.puck ? [{ id: 'pk', kind: 'puck' as const, x: s.puck[0], y: s.puck[1] }] : []),
      ...(s.piles ?? []).map(([x, y], i) => ({ id: `pp${i}`, kind: 'pucks' as const, x, y })),
      ...(s.nets ?? []).map(([x, y, rot], i) => ({ id: `n${i}`, kind: 'net' as const, x, y, rot })),
    ];
    const skaters = (s.us?.length ?? 0) + (s.them?.length ?? 0);
    return {
      id: s.id, name: s.name,
      patch: {
        ice: s.ice, tokens, objects, category: s.category ?? 'puck-skills',
        goalies: tokens.filter((t) => t.kind === 'goalie').length,
        players: { min: skaters, max: Math.max(12, skaters * 3) },
      },
    };
  });
}

/** Nothing drawn, nothing written: safe to throw away. */
export function isUntouched(d: Drill): boolean {
  return d.name === 'New drill' && !d.summary && !d.link && !d.photo && d.lines.length === 0 && d.objects.length === 0 && d.tokens.filter((t) => t.kind !== 'goalie').length === 0 && d.coachingPoints.length === 0;
}
