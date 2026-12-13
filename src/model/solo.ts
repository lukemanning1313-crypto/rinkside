import type { Drill, P } from './types.ts';

// A private lesson: one skater and a coach. Plenty of skating and puck drills are one player working alone, drawn twice
// because lines take turns. For one skater the drawing keeps the first player and drops the rest.

const ALONE = new Set([
  'puck-figure-8-cones', 'sk-wu-puck-touches', 'sk-figure-8-crossovers', 'sk-edge-lanes', 'sk-tight-turn-zigzag', 'sk-pivot-lanes',
  'sk-stop-start-ladder', 'sk-backward-circles-pivot', 'sk-puck-tire-turns', 'sk-puck-lane-handles', 'sk-puck-escape-turn',
  'at-shoot-wrist-spots', 'at-shoot-corner-one-timer', 'at-shoot-in-stride', 'adv-skate-linear-mohawk',
  'sk-push-and-glide', 'sk-make-some-snow', 'sk-reverse-gear', 'wu-boards-to-boards', 'cd-clear-the-pond',
]);

/** Skaters it takes, counting that one player can do it alone. */
export const fewest = (d: Drill): number => (d.source !== 'custom' && ALONE.has(d.id) ? 1 : d.players.min);

const far = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const made = new WeakMap<Drill, Drill>();

export function solo(d: Drill): Drill {
  const had = made.get(d);
  if (had) return had;
  const skaters = d.tokens.filter((t) => t.kind === 'player' || t.kind === 'opponent');
  const gone = new Set(skaters.slice(1).map((t) => t.id));
  // where everyone is by the time a step is done, to tell whose pass or shot it is
  const at = new Map<string, P>(d.tokens.map((t) => [t.id, [t.x, t.y]]));
  const lines = d.steps.flatMap((_, step) => {
    const mine = d.lines.filter((l) => l.step === step);
    const before = new Map(at);
    for (const l of mine) if (l.actor) at.set(l.actor, l.pts[l.pts.length - 1]);
    return mine.filter((l) => {
      if (l.actor) return !gone.has(l.actor);
      const near = [...at].map(([id, p]) => ({ id, d: Math.min(far(p, l.pts[0]), far(before.get(id)!, l.pts[0])) })).sort((a, b) => a.d - b.d)[0];
      return !gone.has(near.id);
    });
  });
  const steps = d.steps.map((_, i) => i).filter((i) => lines.some((l) => l.step === i));
  const spare = new Set(d.objects.filter((o) => o.kind === 'puck' && d.category !== 'cooldown')
    .filter((o) => gone.has(d.tokens.map((t) => ({ id: t.id, d: far([t.x, t.y], [o.x, o.y]) })).sort((a, b) => a.d - b.d)[0].id)).map((o) => o.id));
  const out: Drill = {
    ...d,
    players: { min: 1, max: d.players.max },
    steps: steps.map((i) => d.steps[i].replace(/; next player goes$/, '').replace(/, one side then the other$/, '')),
    tokens: d.tokens.filter((t) => !gone.has(t.id)),
    objects: d.objects.filter((o) => !spare.has(o.id)),
    lines: lines.map((l) => ({ ...l, step: steps.indexOf(l.step) })),
  };
  made.set(d, out);
  return out;
}

/** The drill drawn for who's there. */
export const drawnFor = <T extends Drill | undefined>(d: T, players: number): T => (d && players === 1 && fewest(d) === 1 && d.players.min > 1 ? solo(d) as T : d);
