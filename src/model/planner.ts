import type { AgeGroup, Category, Drill, DrillStyle, IceArea, Plan, PlanDay, PlanFormat, PlanItem, SeasonWeek } from './types.ts';
import { CATEGORIES } from './types.ts';
import type { History } from './history.ts';
import { buildPractice } from './autobuild.ts';
import { daysBetween, today } from './dates.ts';
import { iceFits } from './fit.ts';
import { defaultFormat, drillIds, perStation } from './stations.ts';

const label = (c: Category) => CATEGORIES.find((x) => x.id === c)?.label ?? c;

/** Holds back drills used in the practices closest to this date, the nearest ones hardest. */
export function recentWeights(plans: Plan[], date: string, skipId?: string): Record<string, number> {
  const near = plans
    .filter((p) => p.id !== skipId && !p.cancelled && p.items.length)
    .map((p) => ({ p, gap: Math.abs(daysBetween(p.date, date)) }))
    .filter((x) => x.gap <= 28)
    .sort((a, b) => a.gap - b.gap)
    .slice(0, 4);
  const w: Record<string, number> = {};
  near.forEach(({ p }, i) => p.items.flatMap(drillIds).forEach((id) => { w[id] = Math.min(w[id] ?? 1, [0.12, 0.25, 0.45, 0.65][i]); }));
  return w;
}

const SKILLS: Category[] = ['puck-skills', 'passing', 'shooting', 'transition', 'defending'];

/** Minutes on each skill over the last eight weeks or so, planned practices ahead included. Nothing until there are three practices to go on. */
export function skillMinutes(plans: Plan[], date: string, byId: (id: string) => Drill | undefined, skipId?: string): Partial<Record<Category, number>> | undefined {
  const near = plans.filter((p) => p.id !== skipId && !p.cancelled && p.items.length && daysBetween(p.date, date) <= 56 && daysBetween(p.date, date) >= -14);
  if (near.length < 3) return undefined;
  const mins: Partial<Record<Category, number>> = Object.fromEntries(SKILLS.map((c) => [c, 0]));
  for (const it of near.flatMap((p) => p.items)) for (const id of it.rotate ? drillIds(it) : [it.drillId]) {
    const c = byId(id)?.category;
    if (c && c in mins) mins[c]! += it.rotate ? perStation(it) : it.minutes;
  }
  return mins;
}

/** When no skill is asked for, lean toward what the group has had least of. */
export function leanOn(mins?: Partial<Record<Category, number>>): Partial<Record<Category, number>> | undefined {
  if (!mins) return undefined;
  const avg = Object.values(mins).reduce((a, b) => a + b, 0) / SKILLS.length;
  return Object.fromEntries(SKILLS.map((c) => [c, Math.min(1.8, Math.max(0.6, (avg + 12) / ((mins[c] ?? 0) + 12)))]));
}

export interface PlanInput {
  age: AgeGroup;
  minutes: number;
  players: number;
  ice: IceArea;
  goalies?: number;
  style?: DrillStyle;
  format?: PlanFormat;
  day?: PlanDay;
  focus: Category[];
  date: string;
  start: string;
  week?: SeasonWeek;
  seasonId?: string;
  replace?: Plan;
}

export const DAY_NAMES: Record<PlanDay, string> = { pregame: 'Pre-game skate', games: 'All games', hard: 'Battle day' };

export function makePlan(bank: Drill[], plans: Plan[], history: History, inp: PlanInput, uid: (p?: string) => string): { plan: Plan; note?: string } {
  const format = inp.format ?? defaultFormat(inp.age, inp.players, inp.ice);
  const themed = !!inp.week?.focus && sameSkills(inp.focus, inp.week.skills);
  const all = new Map(bank.map((d) => [d.id, d]));
  const { items, note } = buildPractice(
    bank,
    { age: inp.age, minutes: inp.minutes, players: inp.players, ice: inp.ice, goalies: inp.goalies, style: inp.style, format, day: inp.day, focus: inp.focus, recent: recentWeights(plans, inp.date, inp.replace?.id), lean: leanOn(skillMinutes(plans, inp.date, (id) => all.get(id), inp.replace?.id)), theme: themed, history },
    () => uid('i'),
  );
  // same staff as last time, until the coach says otherwise
  for (const it of items) if (it.rotate) {
    const last = [...(inp.replace ? [inp.replace] : []), ...plans.filter((p) => p.date <= inp.date).sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)]
      .filter((p) => p.ice === inp.ice && (!inp.seasonId || p.seasonId === inp.seasonId)).flatMap((p) => p.items).find((x) => x.rotate && x.leads?.some(Boolean) && drillIds(x).length === drillIds(it).length);
    if (last?.leads) it.leads = [...last.leads];
  }
  const fromTheme = themed ? inp.week!.focus : '';
  const skills = inp.focus.map(label).join(' + ');
  const madeOf = [...new Set(items.flatMap(drillIds).map((id) => bank.find((d) => d.id === id)?.category).filter((c): c is Category => !!c && !['warmup', 'cooldown', 'small-area', 'skating', 'goalie'].includes(c)))].slice(0, 2).map((c, i) => (i ? label(c).toLowerCase() : label(c))).join(' and ');
  // a name the coach typed stays; one the app made up follows the new plan
  const old = inp.replace;
  const ours = old && (old.name === old.focus || old.name === old.focus.split(', ').join(' + ') || old.name === 'New practice' || old.name === 'Practice' || Object.values(DAY_NAMES).includes(old.name));
  const keep = old && !ours ? old.name : undefined;
  return {
    note,
    plan: {
      ...(inp.replace ?? {}),
      id: inp.replace?.id ?? uid('p'),
      name: keep ?? (inp.day ? DAY_NAMES[inp.day] : undefined) ?? (fromTheme || skills || madeOf || 'Practice'),
      date: inp.date,
      start: inp.start,
      focus: inp.day ? '' : fromTheme || inp.focus.map(label).join(', '),
      age: inp.age,
      ice: inp.ice,
      players: inp.players,
      goalies: inp.goalies,
      style: inp.style,
      format,
      day: inp.day,
      items,
      seasonId: inp.seasonId ?? inp.replace?.seasonId,
      updatedAt: Date.now(),
    },
  };
}

function sameSkills(a: Category[], b: Category[]) {
  return a.length === b.length && a.every((x) => b.includes(x));
}

/** A fresh copy of a practice for another day: same drills, notes and lengths, no ratings. */
export function copyPlan(p: Plan, to: { date: string; start?: string; seasonId?: string }, uid: (p?: string) => string): Plan {
  return {
    id: uid('p'), name: p.name, date: to.date, start: to.start ?? p.start, focus: p.focus, age: p.age, ice: p.ice, players: p.players, goalies: p.goalies, style: p.style, format: p.format, day: p.day, notes: p.notes,
    items: p.items.map((i) => ({ id: uid('i'), drillId: i.drillId, minutes: i.minutes, notes: i.notes, stations: i.stations, rotate: i.rotate, leads: i.leads })),
    seasonId: to.seasonId, updatedAt: Date.now(),
  };
}

/** An empty practice for tomorrow with the coach's usual group, or one that starts with a drill they picked. */
export function blankPlan(usual: { defaultAge: AgeGroup; groupSize?: number; goalies?: number; style?: DrillStyle }, uid: (p?: string) => string, first?: Drill): Plan {
  return {
    id: uid('p'), name: 'New practice', date: today(1), start: '17:00', focus: '', age: usual.defaultAge, ice: first && !iceFits(first, 'half') ? 'full' : 'half',
    players: usual.groupSize ?? 8, goalies: usual.goalies, style: usual.style, items: first ? [{ id: uid('i'), drillId: first.id, minutes: first.minutes }] : [], updatedAt: Date.now(),
  };
}

/** Where a kind of drill belongs in a practice. */
const ORDER: Category[] = ['warmup', 'skating', 'goalie', 'puck-skills', 'passing', 'shooting', 'transition', 'defending', 'systems', 'small-area', 'cooldown'];

/**
 * "I know the two I want, fill in the rest." The coach's drills stay in their order with their minutes and notes;
 * the builder fills the time that's left around them, and skips a kind of drill they already have.
 */
export function fillAround(bank: Drill[], plans: Plan[], history: History, plan: Plan, minutes: number, uid: (p?: string) => string): PlanItem[] {
  const byId = new Map(bank.map((d) => [d.id, d]));
  const mine = plan.items;
  const have = new Set(mine.flatMap(drillIds));
  let open = minutes - mine.reduce((a, i) => a + i.minutes, 0);
  if (open < 4) return mine;
  const built = makePlan(bank.filter((d) => !have.has(d.id)), plans, history, {
    age: plan.age, minutes, players: plan.players, ice: plan.ice, goalies: plan.goalies, style: plan.style, format: 'group', day: plan.day,
    focus: CATEGORIES.filter((c) => plan.focus.split(', ').includes(c.label)).map((c) => c.id), date: plan.date, start: plan.start, seasonId: plan.seasonId, replace: plan,
  }, uid).plan.items;
  const cat = (i: PlanItem): Category => byId.get(i.drillId)?.category ?? 'puck-skills';
  const spare = [...built];
  // each drill of theirs takes the place of one of the same kind, or the nearest kind
  for (const m of mine) {
    if (!spare.length) break;
    const at = ORDER.indexOf(cat(m));
    const gap = (i: PlanItem) => Math.abs(ORDER.indexOf(cat(i)) - at);
    const k = spare.reduce((best, i, n) => (gap(i) < gap(spare[best]) ? n : best), 0);
    if (gap(spare[k]) <= 4 || spare.length > 3) spare.splice(k, 1);
  }
  // less than about six minutes each isn't a drill: let go of extras from the middle, then the ends
  const last = (i: PlanItem) => (cat(i) === 'warmup' || cat(i) === 'cooldown' ? 1 : 0);
  while (spare.length > 1 && open / spare.length < 6.5) {
    const k = spare.reduce((best, i, n) => (last(i) < last(spare[best]) || (last(i) === last(spare[best]) && i.minutes < spare[best].minutes) ? n : best), 0);
    spare.splice(k, 1);
  }
  const weight = spare.reduce((a, i) => a + i.minutes, 0);
  const want = open;
  const fill = spare.map((i) => { const m = Math.max(4, Math.round((i.minutes / weight) * want)); open -= m; return { ...i, minutes: m }; });
  for (let n = 0; open !== 0 && fill.length && n < 200; n++) {
    const i = [...fill].sort((a, b) => (open > 0 ? a.minutes - b.minutes : b.minutes - a.minutes)).find((x) => open > 0 ? !last(x) || fill.every(last) : x.minutes > 4);
    if (!i) break;
    i.minutes += Math.sign(open); open -= Math.sign(open);
  }
  // theirs keep their order; each new one goes in front of the first of theirs that belongs later
  const out = [...mine];
  for (const i of fill) {
    const at = ORDER.indexOf(cat(i));
    const k = out.findIndex((x) => ORDER.indexOf(cat(x)) > at);
    out.splice(k < 0 ? out.length : k, 0, i);
  }
  return out;
}
