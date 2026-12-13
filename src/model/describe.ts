import type { Drill } from './types.ts';
import { buildTimeline } from './sim.ts';

// Writes a step's caption from what's drawn: "1 passes to 2, X1 skates backward".
type P = [number, number];
const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function describeSteps(d: Drill): string[] {
  const tl = buildTimeline(d);
  const label = (id?: string) => d.tokens.find((t) => t.id === id)?.label ?? '';
  const near = (spots: Record<string, P>, p: P, within: number) => {
    let best = ''; let bd = within;
    for (const [id, q] of Object.entries(spots)) { const x = dist(q, p); if (x < bd) { bd = x; best = id; } }
    return best;
  };
  return d.steps.map((_, i) => {
    const start = tl.states[i].tokens; const end = tl.states[i + 1].tokens;
    const who = new Map<string, string[]>();
    const add = (verb: string, name: string) => who.set(verb, [...(who.get(verb) ?? []), name]);
    const out: string[] = [];
    for (const l of [...d.lines].filter((x) => x.step === i).sort((a, b) => (a.delay ?? 0) - (b.delay ?? 0))) {
      const a = l.pts[0] as P; const z = l.pts[l.pts.length - 1] as P;
      if (l.kind === 'pass') {
        const from = label(near(start, a, 8)); const to = label(near(end, z, 6));
        out.push(from && to && from !== to ? `${from} passes to ${to}` : from ? `${from} passes` : 'Pass');
      } else if (l.kind === 'shot') {
        const from = label(near(start, a, 8)); out.push(from ? `${from} shoots` : 'Shot');
      } else add(l.kind === 'carry' ? 'carry' : l.kind === 'backward' ? 'back' : 'skate', label(l.actor));
    }
    const verbs: Record<string, [string, string]> = { carry: ['skates with the puck', 'skate with the puck'], skate: ['skates', 'skate'], back: ['skates backward', 'skate backward'] };
    const moves = ['carry', 'skate', 'back'].filter((k) => who.has(k)).map((k) => {
      const n = [...new Set(who.get(k)!)].filter(Boolean);
      if (!n.length) return '';
      const list = n.length < 3 ? n.join(' and ') : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
      return `${list} ${verbs[k][n.length > 1 ? 1 : 0]}`;
    }).filter(Boolean);
    const s = [...out, ...moves].join(', ');
    return s.length > 70 ? s.slice(0, 67).replace(/,?\s\S*$/, '') + '…' : s;
  });
}

const PLACEHOLDER = /^Step \d+$/;
/** Keep captions the coach typed; refresh the ones the app wrote. */
export function autoCaption(prev: Drill, next: Drill): Drill {
  if (next.lines === prev.lines && next.steps.length === prev.steps.length && next.tokens === prev.tokens) return next;
  const was = describeSteps(prev); const now = describeSteps(next);
  const ours = new Set(was.filter(Boolean));
  return { ...next, steps: next.steps.map((s, i) => (PLACEHOLDER.test(s) || !s.trim() || ours.has(s) ? now[i] || `Step ${i + 1}` : s)) };
}
