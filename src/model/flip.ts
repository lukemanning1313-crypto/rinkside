import type { Drill, P } from './types.ts';

const wings = (s: string) => s.replace(/\b(LW|RW|LD|RD)\b/g, (w) => (w[0] === 'L' ? 'R' : 'L') + w[1]);
const sides = (s: string) => wings(s).replace(/\b(left|right) (spot|dot|side|corner|circle|wall|point|post|net)\b/gi, (_, w: string, n: string) => {
  const to = w.toLowerCase() === 'left' ? 'right' : 'left';
  return `${w[0] === w[0].toUpperCase() ? to[0].toUpperCase() + to.slice(1) : to} ${n}`;
}).replace(/\bfrom the (left|right)\b/g, (_, w: string) => `from the ${w === 'left' ? 'right' : 'left'}`);

/** The same drill off the other wall. Left wing becomes right wing, in the drawing and in the steps. */
export function flipDrill(d: Drill): Drill {
  const y = (v: number) => Math.round((85 - v) * 100) / 100;
  return {
    ...d,
    summary: sides(d.summary),
    coachingPoints: d.coachingPoints.map(sides),
    progressions: d.progressions.map(sides),
    steps: d.steps.map(sides),
    tokens: d.tokens.map((t) => ({ ...t, y: y(t.y), label: wings(t.label) })),
    objects: d.objects.map((o) => ({ ...o, y: y(o.y), ...(o.rot ? { rot: (360 - o.rot) % 360 } : {}) })),
    lines: d.lines.map((l) => ({ ...l, pts: l.pts.map(([a, b]): P => [a, y(b)]) })),
  };
}
