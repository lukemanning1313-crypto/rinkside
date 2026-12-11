import type { Drill, DrillLine, P } from './types.ts';
import { Sampler, smooth, dist } from './geometry.ts';

// Playback speeds in feet per second of animation (sped up from real life so a drill reads in a few seconds).
export const SPEED: Record<DrillLine['kind'], number> = { skate: 30, carry: 26, backward: 20, pass: 85, shot: 120 };
const MIN_STEP = 0.9;
export const STEP_GAP = 0.35;
const CARRY_OFFSET = 2.4;

export interface State {
  tokens: Record<string, P>;
  pucks: Record<string, P>;
}

interface Anim {
  kind: 'move' | 'carry' | 'puck';
  id: string; // token id for move, puck id for carry/puck
  actor?: string; // for carry
  s: Sampler;
  t0: number;
  t1: number;
}

export interface Timeline {
  total: number;
  steps: { start: number; dur: number }[];
  /** State at the start of each step (index = step), plus one extra for the end. */
  states: State[];
  frameAt(t: number): State;
  issues: string[];
}

const clone = (s: State): State => ({
  tokens: Object.fromEntries(Object.entries(s.tokens).map(([k, v]) => [k, [v[0], v[1]] as P])),
  pucks: Object.fromEntries(Object.entries(s.pucks).map(([k, v]) => [k, [v[0], v[1]] as P])),
});

function nearestPuck(pucks: Record<string, P>, p: P, within: number): string | undefined {
  let best: string | undefined;
  let bd = within;
  for (const [id, q] of Object.entries(pucks)) {
    const d = dist(p, q);
    if (d <= bd) { bd = d; best = id; }
  }
  return best;
}

function apply(state: State, anims: Anim[], local: number) {
  for (const a of anims) {
    if (local < a.t0) continue;
    const u = a.t1 > a.t0 ? Math.min(1, (local - a.t0) / (a.t1 - a.t0)) : 1;
    if (a.kind === 'move') state.tokens[a.id] = a.s.at(u);
    else if (a.kind === 'puck') state.pucks[a.id] = a.s.at(u);
    else if (a.kind === 'carry') {
      const p = a.s.at(u);
      const [dx, dy] = a.s.dir(Math.min(u, 0.999));
      state.pucks[a.id] = [p[0] + dx * CARRY_OFFSET, p[1] + dy * CARRY_OFFSET];
    }
  }
}

export function buildTimeline(drill: Drill): Timeline {
  const issues: string[] = [];
  const nSteps = Math.max(1, drill.steps.length, ...drill.lines.map((l) => l.step + 1));
  const s0: State = { tokens: {}, pucks: {} };
  for (const t of drill.tokens) s0.tokens[t.id] = [t.x, t.y];
  for (const o of drill.objects) if (o.kind === 'puck') s0.pucks[o.id] = [o.x, o.y];

  const states: State[] = [s0];
  const stepAnims: Anim[][] = [];
  const steps: { start: number; dur: number }[] = [];
  let clock = 0;

  for (let i = 0; i < nSteps; i++) {
    const start = states[i];
    const lines = drill.lines.filter((l) => l.step === i).sort((a, b) => (a.delay ?? 0) - (b.delay ?? 0));
    const anims: Anim[] = [];
    for (const l of lines) {
      if (l.pts.length < 2) { issues.push(`line ${l.id}: needs at least 2 points`); continue; }
      const s = new Sampler(smooth(l.pts));
      const t0 = l.delay ?? 0;
      const t1 = t0 + s.total / SPEED[l.kind];
      // Positions as they stand when this line begins (anims already finished by t0 applied).
      const now = clone(start);
      apply(now, anims.filter((a) => a.t1 <= t0 + 1e-6), t0);
      if (l.kind === 'skate' || l.kind === 'carry' || l.kind === 'backward') {
        if (!l.actor || !(l.actor in now.tokens)) { issues.push(`line ${l.id}: ${l.kind} needs an actor that exists`); continue; }
        const at = now.tokens[l.actor];
        if (dist(at, l.pts[0]) > 5) issues.push(`line ${l.id}: starts ${dist(at, l.pts[0]).toFixed(1)} ft from ${l.actor} (at ${at[0].toFixed(0)},${at[1].toFixed(0)} when step ${i + 1} starts)`);
        anims.push({ kind: 'move', id: l.actor, s, t0, t1 });
        if (l.kind === 'carry') {
          const pid = l.puck ?? nearestPuck(now.pucks, at, 7);
          if (!pid) issues.push(`line ${l.id}: carry but no puck within 7 ft of ${l.actor}`);
          else anims.push({ kind: 'carry', id: pid, actor: l.actor, s, t0, t1 });
        }
      } else {
        const pid = l.puck ?? nearestPuck(now.pucks, l.pts[0], 8);
        if (!pid) { issues.push(`line ${l.id}: ${l.kind} but no puck within 8 ft of its start`); continue; }
        if (!(pid in now.pucks)) { issues.push(`line ${l.id}: puck ${pid} does not exist`); continue; }
        anims.push({ kind: 'puck', id: pid, s, t0, t1 });
      }
    }
    anims.sort((a, b) => a.t0 - b.t0);
    const dur = Math.max(MIN_STEP, ...anims.map((a) => a.t1));
    const end = clone(start);
    apply(end, anims, dur);
    states.push(end);
    stepAnims.push(anims);
    steps.push({ start: clock, dur });
    clock += dur + STEP_GAP;
  }
  const total = clock;

  return {
    total,
    steps,
    states,
    issues,
    frameAt(t: number): State {
      if (t <= 0) return clone(states[0]);
      if (t >= total) return clone(states[states.length - 1]);
      let i = steps.length - 1;
      for (let k = 0; k < steps.length; k++) {
        if (t < steps[k].start + steps[k].dur + STEP_GAP) { i = k; break; }
      }
      const st = clone(states[i]);
      apply(st, stepAnims[i], t - steps[i].start);
      return st;
    },
  };
}
