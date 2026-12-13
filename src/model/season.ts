import type { AgeGroup, Category, Plan, Season, SeasonSlot, SeasonWeek } from './types.ts';
import { AGE_GROUPS } from './types.ts';
import { addDays, dayOfWeek, monday } from './dates.ts';

// Season planning with plain rules: weekly themes that build on each other and come back around.

interface Theme {
  focus: string;
  skills: Category[];
  /** What the coach watches for all week. */
  cue: string;
  /** 0 = early season, 1 = middle, 2 = late */
  phase: 0 | 1 | 2;
  minAge?: AgeGroup;
  minPlayers?: number;
}

const THEMES: Theme[] = [
  { phase: 0, focus: 'Edges and balance', skills: ['skating', 'puck-skills'], cue: 'Knees bent, glide on one foot, use both edges.' },
  { phase: 0, focus: 'Hands with the head up', skills: ['puck-skills'], cue: 'Eyes off the puck. Can they tell you how many fingers you are holding up?' },
  { phase: 0, focus: 'Crisp passing and receiving', skills: ['passing'], cue: 'Give a target, cushion the puck, move your feet after the pass.' },
  { phase: 0, focus: 'Quick starts and stops', skills: ['skating', 'transition'], cue: 'Three hard strides out of every stop, both directions.' },
  { phase: 0, focus: 'Shooting basics', skills: ['shooting'], cue: 'Weight transfer, follow through at the target, rebounds are live.' },
  { phase: 1, focus: 'Puck protection', skills: ['puck-skills', 'skating'], cue: 'Body between the checker and the puck, wide base, strong on the stick.' },
  { phase: 1, focus: 'Give and go', skills: ['passing', 'transition'], cue: 'Pass, then go. The passer has to be the next option.' },
  { phase: 1, focus: 'Shooting in stride', skills: ['shooting', 'skating'], cue: 'No gliding into the shot. Feet keep moving through the release.' },
  { phase: 1, focus: 'Beating a defender 1-on-1', skills: ['puck-skills', 'defending'], cue: 'Attack the heels, change speed, then change lanes.' },
  { phase: 1, focus: 'Turns and pivots under pressure', skills: ['skating', 'passing'], cue: 'Shoulder check first, tight turn away from pressure.' },
  { phase: 1, focus: 'Gap control and angling', skills: ['defending', 'skating'], cue: 'Steer to the boards, stick on puck, match their speed.', minAge: '12U' },
  { phase: 1, focus: 'Breakouts', skills: ['passing', 'systems'], cue: 'Shoulder check, first pass on the tape, support underneath.', minAge: '12U', minPlayers: 8 },
  { phase: 2, focus: '2-on-1s and odd-man rushes', skills: ['transition', 'shooting'], cue: 'Puck carrier makes the defender commit before passing.' },
  { phase: 2, focus: 'Scoring in tight', skills: ['shooting', 'puck-skills'], cue: 'Stop at the net, stick on the ice, second and third chances.' },
  { phase: 2, focus: 'Playing fast', skills: ['passing', 'transition'], cue: 'One touch when you can. Next play before the puck arrives.' },
  { phase: 2, focus: 'Compete and battle', skills: ['defending', 'puck-skills'], cue: 'First to the puck, win the second effort.' },
  { phase: 2, focus: 'Forecheck and team play', skills: ['systems', 'transition'], cue: 'First player angles, second reads, third stays high.', minAge: '12U', minPlayers: 8 },
  { phase: 2, focus: 'Offensive zone chances', skills: ['systems', 'shooting'], cue: 'Move the puck low to high, screen, find the rebound.', minAge: '14U', minPlayers: 8 },
];

function themesFor(age: AgeGroup, players: number, phase: number): Theme[] {
  const a = AGE_GROUPS.indexOf(age);
  return THEMES.filter((t) => t.phase === phase && (!t.minAge || a >= AGE_GROUPS.indexOf(t.minAge)) && players >= (t.minPlayers ?? 0));
}

/** The season's weeks, from the first one that has a practice in it. */
export function seasonMondays(s: Pick<Season, 'start' | 'end' | 'slots'>): string[] {
  const out: string[] = [];
  for (let m = monday(s.start); m <= s.end && out.length < 60; m = addDays(m, 7)) out.push(m);
  while (s.slots.length && out.length && !s.slots.some((x) => { const d = addDays(out[0], (x.dow + 6) % 7); return d >= s.start && d <= s.end; })) out.shift();
  return out;
}

/** A theme for every week: fundamentals first, then skills at speed, then game situations. */
export function suggestWeeks(s: Season, uid: () => string): SeasonWeek[] {
  const weeks = seasonMondays(s);
  const n = weeks.length;
  const taken = [0, 0, 0];
  return weeks.map((weekOf, i) => {
    const phase = i < n * 0.34 ? 0 : i < n * 0.7 ? 1 : 2;
    const pool = themesFor(s.age, s.players, phase);
    const t = pool[taken[phase]++ % pool.length];
    return { id: uid(), seasonId: s.id, weekOf, focus: t.focus, skills: t.skills, note: t.cue };
  });
}

export interface Slot { date: string; slot: SeasonSlot }

/** Every practice date the season's weekly schedule calls for, skipping the days marked off. */
export function slotsBetween(s: Season, from: string, to: string): Slot[] {
  const out: Slot[] = [];
  const last = to < s.end ? to : s.end;
  for (let d = from > s.start ? from : s.start; d <= last; d = addDays(d, 1)) {
    if (s.skip.includes(d)) continue;
    for (const slot of s.slots) if (slot.dow === dayOfWeek(d)) out.push({ date: d, slot });
  }
  return out;
}

export function seasonOn(seasons: Season[], date: string): Season | undefined {
  return seasons.find((s) => s.start <= date && date <= s.end);
}

export function weekFor(weeks: SeasonWeek[], date: string, seasonId?: string): SeasonWeek | undefined {
  const m = monday(date);
  const at = weeks.filter((w) => w.weekOf === m);
  return at.find((w) => w.seasonId === seasonId) ?? at.find((w) => !w.seasonId);
}

export function plansIn(s: Season, plans: Plan[]): Plan[] {
  return plans.filter((p) => p.date >= s.start && p.date <= s.end && (!p.seasonId || p.seasonId === s.id));
}

/** Slots with no practice planned that day yet. */
export function openSlots(s: Season, plans: Plan[], from: string, to: string): Slot[] {
  const mine = plansIn(s, plans);
  return slotsBetween(s, from, to).filter((x) => !mine.some((p) => p.date === x.date));
}

/** Same weekdays, one year on (52 weeks), with the themes carried over. */
export function nextSeason(s: Season, weeks: SeasonWeek[], uid: () => string): { season: Season; weeks: SeasonWeek[] } {
  const bump = (name: string) => {
    const r = name.replace(/(\d{4})([–-])(\d{2,4})/, (_, a: string, dash: string, b: string) => `${Number(a) + 1}${dash}${String(Number(b) + 1).padStart(b.length, '0')}`);
    return r !== name ? r : `${name} (next)`;
  };
  const ages = AGE_GROUPS;
  const season: Season = { ...s, id: uid(), name: bump(s.name), start: addDays(s.start, 364), end: addDays(s.end, 364), skip: [], age: ages.includes(s.age) ? s.age : ages[0] };
  const mine = weeks.filter((w) => w.weekOf >= monday(s.start) && w.weekOf <= s.end && (!w.seasonId || w.seasonId === s.id));
  return { season, weeks: mine.map((w) => ({ ...w, id: uid(), seasonId: season.id, weekOf: addDays(w.weekOf, 364) })) };
}

export function defaultSeasonName(start: string): string {
  const y = Number(start.slice(0, 4));
  const fall = Number(start.slice(5, 7)) >= 7;
  return fall ? `${y}–${String(y + 1).slice(2)}` : `${y - 1}–${String(y).slice(2)}`;
}
