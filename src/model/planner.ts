import type { AgeGroup, Category, Drill, DrillStyle, IceArea, Plan, SeasonWeek } from './types.ts';
import { CATEGORIES } from './types.ts';
import type { History } from './history.ts';
import { buildPractice } from './autobuild.ts';
import { daysBetween } from './dates.ts';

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
  near.forEach(({ p }, i) => p.items.forEach((it) => { w[it.drillId] = Math.min(w[it.drillId] ?? 1, [0.12, 0.25, 0.45, 0.65][i]); }));
  return w;
}

export interface PlanInput {
  age: AgeGroup;
  minutes: number;
  players: number;
  ice: IceArea;
  goalies?: number;
  style?: DrillStyle;
  focus: Category[];
  date: string;
  start: string;
  week?: SeasonWeek;
  seasonId?: string;
  replace?: Plan;
}

export function makePlan(bank: Drill[], plans: Plan[], history: History, inp: PlanInput, uid: (p?: string) => string): { plan: Plan; note?: string } {
  const { items, note } = buildPractice(
    bank,
    { age: inp.age, minutes: inp.minutes, players: inp.players, ice: inp.ice, goalies: inp.goalies, style: inp.style, focus: inp.focus, recent: recentWeights(plans, inp.date, inp.replace?.id), history },
    () => uid('i'),
  );
  const fromTheme = inp.week?.focus && sameSkills(inp.focus, inp.week.skills) ? inp.week.focus : '';
  const skills = inp.focus.map(label).join(' + ');
  const madeOf = [...new Set(items.map((i) => bank.find((d) => d.id === i.drillId)?.category).filter((c): c is Category => !!c && !['warmup', 'cooldown', 'small-area', 'skating', 'goalie'].includes(c)))].slice(0, 2).map((c, i) => (i ? label(c).toLowerCase() : label(c))).join(' and ');
  return {
    note,
    plan: {
      ...(inp.replace ?? {}),
      id: inp.replace?.id ?? uid('p'),
      name: inp.replace?.name ?? (fromTheme || skills || madeOf || 'Practice'),
      date: inp.date,
      start: inp.start,
      focus: fromTheme || inp.focus.map(label).join(', '),
      age: inp.age,
      ice: inp.ice,
      players: inp.players,
      goalies: inp.goalies,
      style: inp.style,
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
    id: uid('p'), name: p.name, date: to.date, start: to.start ?? p.start, focus: p.focus, age: p.age, ice: p.ice, players: p.players, goalies: p.goalies, style: p.style, notes: p.notes,
    items: p.items.map((i) => ({ id: uid('i'), drillId: i.drillId, minutes: i.minutes, notes: i.notes, stations: i.stations })),
    seasonId: to.seasonId, updatedAt: Date.now(),
  };
}
