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
  return e;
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
