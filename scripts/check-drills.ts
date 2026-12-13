// Checks every drill in the bank: format, rink bounds, and that the animation actually lines up
// (skaters start where they stand, passes and shots start at a puck). Run: npm run check-drills [file-filter]
import { buildTimeline } from '../src/model/sim.ts';
import { insideRink, insideView } from '../src/model/rink.ts';
import { AGE_GROUPS, CATEGORIES, MOVE_KINDS } from '../src/model/types.ts';
import type { Drill } from '../src/model/types.ts';

const only = process.argv[2];
// With a batch name, load just that file (so one writer's half-finished file can't break another's check).
const mod = await import(only ? `../src/data/drills/${only}.ts` : '../src/data/drills/index.ts');
const drillBank: Drill[] = only ? (Object.values(mod).find(Array.isArray) as Drill[]) : mod.drillBank;
const ids = new Set<string>();
let bad = 0;

function check(d: Drill): string[] {
  const e: string[] = [];
  if (!/^[a-z0-9-]+$/.test(d.id)) e.push('id must be lowercase-with-dashes');
  if (ids.has(d.id)) e.push('duplicate drill id');
  ids.add(d.id);
  if (!d.name || d.name.length > 40) e.push('name missing or over 40 chars');
  if (!d.summary || d.summary.length > 260) e.push('summary missing or over 260 chars');
  if (!CATEGORIES.some((c) => c.id === d.category)) e.push(`bad category ${d.category}`);
  if (!d.ages.length || d.ages.some((a) => !AGE_GROUPS.includes(a))) e.push('ages empty or invalid');
  if (!['intro', 'core', 'advanced'].includes(d.level)) e.push('bad level');
  if (d.minutes < 3 || d.minutes > 25) e.push('minutes should be 3..25');
  if (d.players.min < 1 || d.players.min > d.players.max) e.push('players min/max wrong');
  const drawn = d.tokens.filter((t) => t.kind === 'player' || t.kind === 'opponent').length;
  const skating = new Set(d.lines.filter((l) => l.actor).map((l) => l.actor)).size;
  // a coach with that many players has to be able to run what's drawn (big-group drills may also draw waiting lines)
  if (d.players.min < 8 ? drawn > Math.max(4, d.players.min) : skating > d.players.min) e.push(`players.min is ${d.players.min} but ${drawn} skaters are drawn (${skating} skating)`);
  if (d.coachingPoints.length < 2 || d.coachingPoints.length > 5) e.push('2..5 coaching points');
  if (!d.steps.length) e.push('needs at least one step label');
  if (d.objects.some((o) => o.kind === 'puck' || o.kind === 'pucks') && !d.equipment.some((x) => /puck/i.test(x))) e.push('draws pucks but does not list them');
  if (d.category === 'small-area' && !d.game) e.push('small-area games need game rules');
  if (d.category === 'small-area' && d.game && !d.game.twist) e.push('small-area games need a twist');
  if (d.game?.twist && d.game.twist.length > 220) e.push('twist over 220 chars');
  const tokIds = new Set<string>();
  const objIds = new Set<string>();
  for (const t of d.tokens) {
    if (tokIds.has(t.id) || objIds.has(t.id)) e.push(`duplicate id ${t.id}`);
    tokIds.add(t.id);
    if (!insideRink(t.x, t.y, 2.5)) e.push(`token ${t.id} (${t.x},${t.y}) is off the ice`);
    if (!insideView(d.ice, t.x)) e.push(`token ${t.id} x=${t.x} is outside the ${d.ice} area`);
    if (t.label.length > 3) e.push(`token ${t.id} label over 3 chars`);
  }
  for (const o of d.objects) {
    if (tokIds.has(o.id) || objIds.has(o.id)) e.push(`duplicate id ${o.id}`);
    objIds.add(o.id);
    if (!insideRink(o.x, o.y, 1)) e.push(`object ${o.id} (${o.x},${o.y}) is off the ice`);
    if (!insideView(d.ice, o.x)) e.push(`object ${o.id} x=${o.x} is outside the ${d.ice} area`);
  }
  const lineIds = new Set<string>();
  for (const l of d.lines) {
    if (lineIds.has(l.id)) e.push(`duplicate line id ${l.id}`);
    lineIds.add(l.id);
    if (l.step < 0 || l.step >= d.steps.length) e.push(`line ${l.id} step ${l.step} has no step label`);
    if (MOVE_KINDS.includes(l.kind) && !l.actor) e.push(`line ${l.id} needs an actor`);
    for (const p of l.pts) {
      if (!insideRink(p[0], p[1], 1)) e.push(`line ${l.id} point (${p[0]},${p[1]}) is off the ice`);
      if (!insideView(d.ice, p[0], 3)) e.push(`line ${l.id} point x=${p[0]} is outside the ${d.ice} area`);
    }
  }
  for (let s = 0; s < d.steps.length; s++) if (!d.lines.some((l) => l.step === s)) e.push(`step ${s + 1} has no lines`);
  const tl = buildTimeline(d);
  e.push(...tl.issues);
  if (tl.total > 40) e.push(`animation runs ${tl.total.toFixed(0)}s; keep it under 40s`);
  e.push(...offside(d, tl));
  return e;
}

/** A hockey person sees an offside before anything else on the page: nobody from the puck's team may beat it over the line. */
function offside(d: Drill, tl: ReturnType<typeof buildTimeline>): string[] {
  const out: string[] = [];
  const kind = new Map(d.tokens.map((t) => [t.id, t.kind]));
  // one puck up the ice only: with several lines going at once, the group ahead is just finishing
  const ids = d.objects.filter((o) => o.kind === 'puck').map((o) => o.id);
  if (ids.length !== 1) return out;
  const left = d.tokens.some((t) => t.kind === 'goalie') && d.tokens.every((t) => t.kind !== 'goalie' || t.x < 100);
  const holder = (id: string, t: number) => {
    const f = tl.frameAt(t); const p = f.pucks[id]; if (!p) return undefined;
    return Object.entries(f.tokens).map(([k, q]) => ({ k, d: Math.hypot(q[0] - p[0], q[1] - p[1]) })).sort((a, b) => a.d - b.d)[0];
  };
  for (const id of ids) {
    let last: string | undefined;
    for (let t = 0.1; t <= tl.total; t += 0.1) {
      const a = tl.frameAt(t - 0.1), b = tl.frameAt(t); const p = a.pucks[id], q = b.pucks[id];
      const h = holder(id, t - 0.1); if (h && h.d < 4) last = h.k;
      if (!p || !q || !last) continue;
      for (const [line, dir] of [left ? [75, -1] : [125, 1]]) {
        if (!((p[0] - line) * dir <= 0 && (q[0] - line) * dir > 0)) continue;
        const team = kind.get(last);
        if (team !== 'player' && team !== 'opponent') continue;
        for (const [k, z] of Object.entries(b.tokens)) if (k !== last && kind.get(k) === team && (z[0] - line) * dir > 2.5) out.push(`offside at ${t.toFixed(1)}s: ${d.tokens.find((x) => x.id === k)!.label} is ${((z[0] - line) * dir).toFixed(0)} ft over the line before the puck`);
      }
    }
  }
  return out;
}

for (const d of drillBank) {
  const errs = check(d);
  if (errs.length) {
    bad++;
    console.log(`✗ ${d.id}`);
    for (const x of errs) console.log('    ' + x);
  } else console.log(`✓ ${d.id}  (${buildTimeline(d).total.toFixed(1)}s)`);
}
const byCat: Record<string, number> = {};
for (const d of drillBank) byCat[d.category] = (byCat[d.category] ?? 0) + 1;
console.log(`\n${drillBank.length} drills, ${bad} with problems`);
console.log(Object.entries(byCat).map(([k, v]) => `${k}: ${v}`).join(' · '));
process.exit(bad ? 1 : 0);
