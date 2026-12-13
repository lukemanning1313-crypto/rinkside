import type { AgeGroup, Category, Drill, DrillStyle, IceArea, Level, Plan, PlanDay, PlanFormat, PlanItem } from './types.ts';
import { AGE_GROUPS } from './types.ts';
import type { History } from './history.ts';
import { ratingWeight } from './history.ts';
import type { Spot } from './stations.ts';
import { SPOT_CATS, drillIds, fitsSpot, groupSizes, perStation, spots, stationCount } from './stations.ts';
import { bothEnds, drawnSkaters, goalieFit, iceFits, maxSkaters, misfit, sizeFit } from './fit.ts';

// Builds a practice from the drill bank with plain rules: no AI, no network.
// Shape: warm-up → skating → skill blocks (weighted to the focus) → compete game → (systems for older groups) → cool-down.

export interface BuildInput {
  age: AgeGroup;
  minutes: number;
  players: number;
  ice: IceArea;
  /** Goalies coming; missing = unknown, so don't filter on it. */
  goalies?: number;
  style?: DrillStyle;
  format?: PlanFormat;
  day?: PlanDay;
  focus: Category[];
  /** Drill id → how much to hold it back (0..1) because it was just used. */
  recent: Record<string, number>;
  /** Skill → how much to lean on it (about 0.6..1.8), from what the group has done least lately. */
  lean?: Partial<Record<Category, number>>;
  /** A theme week rather than a skill the coach picked: the second skill block can go to what the group is short on. */
  theme?: boolean;
  /** What this coach has run before: loved drills come back more, flops fade out. */
  history?: History;
  seed?: number;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

const STYLE: Record<DrillStyle, Record<Level, number>> = {
  simple: { intro: 1.8, core: 0.8, advanced: 0.05 },
  mix: { intro: 1, core: 1, advanced: 1 },
  advanced: { intro: 0.45, core: 1, advanced: 2.4 },
};

const HEAVY = ['compete', 'battle', 'conditioning', 'race', '1-on-1', '1v1', 'body contact', 'checking', 'boards'];
/** Fresh legs the day before a game; the opposite when the coach wants them to work. */
function dayWeight(d: Drill, day?: PlanDay): number {
  const heavy = d.category === 'defending' || d.tags.some((t) => HEAVY.includes(t));
  if (day === 'pregame') return (d.category === 'small-area' ? (d.tags.some((t) => ['battle', '1v1', 'boards', 'corner', 'net front', 'net-front', 'conditioning'].includes(t)) || /1v1|war|battle/i.test(d.name) ? 0.05 : 1) : heavy ? 0.05 : 1)
    // what a team wants to run through once more before the game
    * (d.tags.some((t) => ['power play', 'penalty kill', 'faceoff', 'breakout'].includes(t)) ? 2.5 : 1) * (d.level === 'advanced' ? 0.4 : 1) * (d.goalies ? 1.3 : 1);
  if (day === 'hard') return heavy ? 2.2 : 0.7;
  return 1;
}

/** The shape of a practice that isn't a regular one. */
function dayBlocks(day: PlanDay, older: boolean, players: number, minutes: number): Block[] {
  const b = (share: number, ...cats: Category[]): Block => ({ cats, share, focusable: false });
  if (day === 'games') {
    const n = minutes < 40 ? 2 : minutes < 70 ? 4 : 5;
    return [b(0.12, 'warmup'), ...Array.from({ length: n }, () => b(0.8 / n, 'small-area')), b(0.08, 'cooldown')];
  }
  if (day === 'pregame') return [
    b(0.16, 'warmup'), b(0.2, 'passing'), b(0.22, 'shooting'),
    // a team walks through its special teams; a small group gets a rush and more shots
    older && players >= 10 ? b(0.2, 'systems') : b(0.2, 'transition', 'shooting'),
    b(0.14, 'small-area'), b(0.08, 'cooldown'),
  ];
  return [b(0.1, 'warmup'), b(0.16, 'skating'), b(0.2, 'defending', 'puck-skills'), b(0.18, 'transition', 'defending'), b(0.17, 'small-area'), b(0.14, 'small-area'), b(0.05, 'cooldown')].slice(minutes < 40 ? 1 : 0);
}

/** Goalie-and-coach work beside another drill. Never the plan for the whole group. */
const sideWork = (d: Drill) => d.tags.includes('side work');

/** How well a drill suits this group right now. Higher = better. */
function suit(d: Drill, inp: Pick<BuildInput, 'age' | 'players' | 'ice' | 'goalies' | 'style' | 'recent' | 'history' | 'day'>): number {
  // prefer drills built for this group size over ones that merely tolerate it
  const each = bothEnds(d, inp.players, inp.ice, inp.goalies) ? inp.players / 2 : inp.players;
  const size = ((d.tags.includes(`${inp.players} skaters`) ? 2.2 : 1) * Math.max(0.3, sizeFit(d, inp.players, inp.ice, inp.goalies))) / (1 + Math.max(0, each - d.players.min) / 8 + Math.max(0, maxSkaters(d, inp.ice, inp.goalies) - inp.players) / 16);
  return dayWeight(d, inp.day) * (inp.recent[d.id] ?? 1) * (d.ages.includes(inp.age) ? 1.6 : 1) * size * ratingWeight(inp.history?.get(d.id))
    * (['warmup', 'cooldown', 'small-area'].includes(d.category) && inp.style !== 'simple' ? 1 : STYLE[inp.style ?? 'mix'][d.level])
    // an empty net is second best; with goalies on the ice, give them shots
    * (goalieFit(d, inp.goalies) === 'adapt' ? 0.55 : inp.goalies && d.goalies ? 1.25 : 1);
}

/** Other drills that could take this one's place: same kind, fits the group, best first. */
export function alternatives(bank: Drill[], current: Drill | undefined, inp: Omit<BuildInput, 'minutes' | 'focus'>, exclude: string[]): Drill[] {
  const ageIdx = AGE_GROUPS.indexOf(inp.age);
  const rand = rng(inp.seed ?? Date.now());
  const fits = (d: Drill, slack: number, strict: boolean) =>
    !sideWork(d) && (!current || d.category === current.category) && d.id !== current?.id && !exclude.includes(d.id) && goalieFit(d, inp.goalies) !== 'no' &&
    d.ages.some((a) => Math.abs(AGE_GROUPS.indexOf(a) - ageIdx) <= slack) &&
    (!strict || (iceFits(d, inp.ice) && sizeFit(d, inp.players, inp.ice, inp.goalies) > 0));
  const strict = bank.filter((d) => fits(d, 0, true));
  const list = strict.length >= 3 ? strict : [...strict, ...bank.filter((d) => !strict.includes(d) && fits(d, 1, true))];
  return list.map((d) => ({ d, w: suit(d, inp) * (0.8 + 0.4 * rand()) })).sort((a, b) => b.w - a.w).map((x) => x.d);
}

/** Drills that could run at one station instead. Same kind first, then anything that suits the spot. */
export function stationAlternatives(bank: Drill[], current: Drill | undefined, spot: Spot, inp: Omit<BuildInput, 'minutes' | 'focus'>, exclude: string[]): Drill[] {
  const ageIdx = AGE_GROUPS.indexOf(inp.age);
  const rand = rng(inp.seed ?? Date.now());
  return bank
    .filter((d) => !exclude.includes(d.id) && fitsSpot(d, spot) && SPOT_CATS[spot.kind].includes(d.category) && goalieFit(d, inp.goalies) !== 'no'
      && d.ages.some((a) => Math.abs(AGE_GROUPS.indexOf(a) - ageIdx) <= 1) && sizeFit(d, inp.players, 'zone') > 0)
    .map((d) => ({ d, w: suit(d, inp) * (0.8 + 0.4 * rand()) * (d.category === current?.category ? 3 : 1) }))
    .sort((a, b) => b.w - a.w).map((x) => x.d);
}

/** A drill that isn't in the library anymore. */
export const GONE = 'This drill was deleted';

/** What no longer fits after a kid calls in sick or the ice changes: item id (and station) → why. */
export function planMisfits(plan: Pick<Plan, 'items' | 'players' | 'goalies' | 'ice'>, byId: (id: string) => Drill | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const it of plan.items) {
    if (!it.rotate) {
      const d = byId(it.drillId);
      const why = d ? misfit(d, plan.players, plan.goalies, plan.ice) : GONE;
      if (why) out.set(it.id, why);
      continue;
    }
    const ids = drillIds(it);
    const sizes = groupSizes(plan.players, ids.length);
    const where = spots(ids.length, plan.ice, plan.goalies ?? 1);
    // a station of two or three kids is a waste of a station: fewer of them, or everybody together
    const small = sizes[sizes.length - 1];
    if (small < 4 && stationCount(plan.players, plan.ice) < ids.length) { ids.forEach((_, k) => out.set(`${it.id}:${k}`, `Only ${small} in a group`)); continue; }
    ids.forEach((id, k) => {
      const d = byId(id);
      const why = d ? misfit(d, sizes[sizes.length - 1], where[k].goalies, 'zone') ?? misfit(d, sizes[0], where[k].goalies, 'zone') : GONE;
      if (why) out.set(`${it.id}:${k}`, why);
    });
  }
  return out;
}

/** Swap only the drills that no longer fit. Everything else, and the length of the practice, stays. */
export function repairItems(bank: Drill[], plan: Plan, byId: (id: string) => Drill | undefined, inp: Omit<BuildInput, 'minutes' | 'focus'>, uid: () => string): PlanItem[] {
  // a group too small for this many stations: fewer of them, or back to one drill at a time
  const n0 = stationCount(plan.players, plan.ice);
  const items = plan.items.flatMap((it): PlanItem[] => {
    const ids = drillIds(it);
    if (!it.rotate || ids.length <= n0) return [it];
    if (n0 > 1) return [{ ...it, stations: ids.slice(1, n0), minutes: Math.max(3, Math.round(it.minutes / n0)) * n0 }];
    const each = Math.floor(perStation(it));
    return ids.map((id, k) => ({ id: k ? uid() : it.id, drillId: id, minutes: k ? each : it.minutes - each * (ids.length - 1), ...(k ? {} : { notes: it.notes }) }));
  });
  const bad = planMisfits({ ...plan, items }, byId);
  const used = new Set(items.flatMap(drillIds));
  const take = (list: Drill[]) => { const d = list.find((x) => !used.has(x.id)); if (d) used.add(d.id); return d?.id; };
  return items.map((it) => {
    if (!it.rotate) {
      if (!bad.has(it.id)) return it;
      const cur = byId(it.drillId);
      const same = alternatives(bank, cur, inp, [...used]);
      const other = cur && !['warmup', 'cooldown'].includes(cur.category)
        ? alternatives(bank, undefined, inp, [...used]).filter((d) => ['small-area', 'puck-skills', 'passing', 'shooting', 'skating'].includes(d.category)) : [];
      const id = take(same) ?? take(other);
      return id ? { ...it, drillId: id, rating: undefined } : it;
    }
    const ids = drillIds(it);
    const sizes = groupSizes(plan.players, ids.length);
    const where = spots(ids.length, plan.ice, plan.goalies ?? 1);
    const next = ids.map((id, k) => {
      if (!bad.has(`${it.id}:${k}`)) return id;
      const list = stationAlternatives(bank, byId(id), where[k], { ...inp, players: sizes[0], ice: 'zone', goalies: where[k].goalies }, [...used]);
      return take(list.filter((d) => !misfit(d, sizes[sizes.length - 1], where[k].goalies, 'zone'))) ?? id;
    });
    return { ...it, drillId: next[0], stations: next.slice(1) };
  });
}

interface Block { cats: Category[]; share: number; focusable: boolean }

export function buildPractice(all: Drill[], inp: BuildInput, uid: () => string): { items: PlanItem[]; note?: string } {
  const bank = all.filter((d) => !sideWork(d));
  const rand = rng(inp.seed ?? Date.now());
  const older = AGE_GROUPS.indexOf(inp.age) >= AGE_GROUPS.indexOf('12U');
  const skill: Category[] = ['puck-skills', 'passing', 'shooting', 'transition', 'defending'];
  const focusSkill = inp.focus.filter((f) => skill.includes(f));
  if (inp.day) return fillBlocks(dayBlocks(inp.day, older, inp.players, inp.minutes));
  const short = inp.theme && focusSkill.length === 1
    ? skill.filter((c) => c !== focusSkill[0] && (inp.lean?.[c] ?? 1) >= 1.3 && (older || c !== 'defending')).sort((a, b) => inp.lean![b]! - inp.lean![a]!).slice(0, 2) : [];
  const blocks: Block[] = [
    { cats: ['warmup'], share: 0.1, focusable: false },
    { cats: ['skating'], share: 0.15, focusable: false },
    { cats: focusSkill.length ? focusSkill : ['puck-skills', 'passing'], share: 0.17, focusable: true },
    { cats: short.length ? short : focusSkill.length ? focusSkill : older ? ['shooting', 'transition', 'defending'] : ['shooting', 'transition'], share: 0.17, focusable: true },
    { cats: ['small-area'], share: 0.24, focusable: false },
  ];
  if (older && inp.players >= 8 && (inp.focus.includes('systems') || inp.minutes >= 60)) blocks.push({ cats: ['systems'], share: 0.12, focusable: true });
  else blocks.push({ cats: ['small-area'], share: 0.12, focusable: false });
  blocks.push({ cats: ['cooldown'], share: 0.05, focusable: false });
  if (inp.focus.includes('skating')) {
    blocks[1].share += 0.08;
    blocks[4].share -= 0.08;
  }
  if (inp.focus.includes('goalie') && inp.goalies !== 0) {
    blocks[3].share -= 0.1;
    blocks.splice(4, 0, { cats: ['goalie'], share: 0.1, focusable: true });
  }
  // Stations: warm up together, rotate through small groups for most of the hour, then everybody plays.
  const rotation = inp.format === 'stations' ? buildRotation(bank, inp, focusSkill, rand, uid) : undefined;
  if (rotation) return finishStations(rotation);
  if (inp.minutes < 40) blocks.splice(blocks.length - 2, 1); // short practice: drop the second game/systems block

  return fillBlocks(blocks);

  /** The whole sheet and a team on it: one block goes end to end instead of everything running at both ends.
      Every time from 12U up, every other time at 10U, never at 8U. */
  function goLong(blocks: Block[]): { at: number; d: Drill } | undefined {
    const ageIdx = AGE_GROUPS.indexOf(inp.age);
    if (inp.ice !== 'full' || inp.players < 8 || inp.minutes < 40 || inp.day === 'games' || inp.age === '8U' || (inp.age === '10U' && rand() < 0.5)) return undefined;
    const opts = blocks.flatMap((b, at) => (b.cats.some((c) => ['warmup', 'cooldown', 'small-area', 'goalie'].includes(c)) ? [] : bank
      .filter((d) => d.ice === 'full' && b.cats.includes(d.category) && d.ages.includes(AGE_GROUPS[ageIdx]) && goalieFit(d, inp.goalies) !== 'no' && sizeFit(d, inp.players, inp.ice, inp.goalies) > 0)
      .map((d) => ({ at, d, w: suit(d, inp) * (0.5 + rand()) * (inp.lean?.[d.category] ?? 1) }))));
    return opts.sort((a, b) => b.w - a.w)[0];
  }

  function finishStations(rot: PlanItem): { items: PlanItem[]; note?: string } {
    const rest = inp.minutes - rot.minutes;
    const open: Block[] = rest < 12
      ? [{ cats: ['warmup'], share: 1, focusable: false }]
      : rest > 34
        ? [{ cats: ['warmup'], share: 0.18, focusable: false }, { cats: focusSkill.length ? focusSkill : ['transition', 'shooting', 'passing'], share: 0.34, focusable: true }]
        : [{ cats: ['warmup'], share: 0.32, focusable: false }];
    const close: Block[] = rest < 12 ? [] : [{ cats: ['small-area'], share: rest > 34 ? 0.38 : 0.54, focusable: false }, ...(rest >= 18 ? [{ cats: ['cooldown'] as Category[], share: 0.14, focusable: false }] : [])];
    const out = fillBlocks([...open, ...close], rest, rot);
    return { ...out, items: [...out.items.slice(0, open.length), rot, ...out.items.slice(open.length)] };
  }

  function fillBlocks(blocks: Block[], minutes = inp.minutes, taken?: PlanItem): { items: PlanItem[]; note?: string } {
  const total = blocks.reduce((a, b) => a + b.share, 0);
  const used = new Set<string>(taken ? [taken.drillId, ...(taken.stations ?? [])] : []);
  const items: PlanItem[] = [];
  const ageIdx = AGE_GROUPS.indexOf(inp.age);
  const missing: string[] = [];
  const long = taken ? undefined : goLong(blocks);
  if (long) used.add(long.d.id);

  for (const [at, b] of blocks.entries()) {
    const target = Math.max(4, Math.round((minutes * b.share) / total));
    const tryPick = (ageSlack: number, iceStrict: boolean, cats = b.cats) => {
      const cands = bank.filter((d) => {
        if (!cats.includes(d.category) || used.has(d.id) || goalieFit(d, inp.goalies) === 'no') return false;
        const okAge = d.ages.some((a) => Math.abs(AGE_GROUPS.indexOf(a) - ageIdx) <= ageSlack);
        const okIce = iceStrict ? iceFits(d, inp.ice) : true;
        const okSize = ageSlack > 1 ? Math.max(d.players.min, drawnSkaters(d)) <= Math.max(inp.players, 2) : sizeFit(d, inp.players, inp.ice, inp.goalies) > 0;
        return okAge && okIce && okSize;
      });
      if (!cands.length) return undefined;
      const w = cands.map((d) => suit(d, inp) * (0.5 + rand()) * (cats.length > 1 ? inp.lean?.[d.category] ?? 1 : 1));
      let best = 0;
      w.forEach((x, i) => { if (x > w[best]) best = i; });
      return cands[best];
    };
    const ends = b.cats.some((c) => c === 'warmup' || c === 'cooldown');
    const d = (long?.at === at ? long.d : undefined) ?? tryPick(0, true) ?? tryPick(1, true)
      // nothing of that kind fits: another skill or a game on the ice you have beats a drill that needs ice you don't
      ?? (ends ? undefined : tryPick(0, true, skill) ?? tryPick(0, true, ['small-area', 'skating']) ?? tryPick(1, true, [...skill, 'small-area', 'skating']))
      ?? tryPick(2, true) ?? tryPick(1, false) ?? tryPick(6, false);
    if (!d) { missing.push(b.cats.join('/')); continue; }
    used.add(d.id);
    items.push({ id: uid(), drillId: d.id, minutes: Math.round((target + Math.min(target, d.minutes)) / 2) });
  }

  // land exactly on the requested length by nudging the longest blocks
  let diff = minutes - items.reduce((a, i) => a + i.minutes, 0);
  const order = [...items].sort((a, b) => b.minutes - a.minutes);
  let k = 0;
  while (diff !== 0 && order.length && k < 200) {
    const it = order[k % order.length];
    if (diff > 0) { it.minutes++; diff--; } else if (it.minutes > 3) { it.minutes--; diff++; }
    k++;
  }
  return { items, note: missing.length ? `No drill in the bank fit: ${missing.join(', ')}.` : undefined };
  }
}

/** Picks a different kind of drill for each spot on the ice. Nothing if the group or the sheet is too small for stations. */
function buildRotation(bank: Drill[], inp: BuildInput, focus: Category[], rand: () => number, uid: () => string): PlanItem | undefined {
  const n = stationCount(inp.players, inp.ice);
  if (n < 2) return undefined;
  const sizes = groupSizes(inp.players, n);
  const ageIdx = AGE_GROUPS.indexOf(inp.age);
  const picked: Drill[] = [];
  const place = spots(n, inp.ice, inp.goalies ?? 1);
  // what a coach wants out of each spot before choosing a drill: shots where the goalie is, hands and feet in the middle.
  // Everybody plays a game at the end anyway, so only three or more stations get one in the rotation.
  const young = ageIdx <= AGE_GROUPS.indexOf('10U');
  // too many kids for one game on this ice: the game has to be a station
  const closer = bank.some((d) => d.category === 'small-area' && iceFits(d, inp.ice) && goalieFit(d, inp.goalies) !== 'no' && sizeFit(d, inp.players, inp.ice, inp.goalies) > 0 && d.ages.some((a) => Math.abs(AGE_GROUPS.indexOf(a) - ageIdx) <= 1));
  const want = (s: Spot, c: Category): number => {
    if (c === 'small-area' && picked.some((d) => d.category === c)) return 0;
    if (c === 'small-area' && !closer) return 30;
    if (c === 'small-area') return n > 2 ? (s.kind === 'end' ? 2.2 : 0.8) * (young ? 1.8 : 1) : 0;
    if (s.kind === 'middle') return { 'puck-skills': 2, skating: 2, passing: 1.6 }[c as string] ?? 0;
    return { shooting: s.goalies ? 3.4 : 1.4, passing: 1.3, transition: 1.2, defending: young ? 0.5 : 1.5, 'puck-skills': 1, skating: 0.5 }[c as string] ?? 0;
  };
  const PUCK: Category[] = ['shooting', 'passing', 'puck-skills'];
  place.forEach((s, at) => {
    const cands = (slack: number) => bank.filter((d) => !picked.includes(d) && fitsSpot(d, s) && SPOT_CATS[s.kind].includes(d.category)
      && goalieFit(d, s.goalies) !== 'no' && d.ages.some((a) => Math.abs(AGE_GROUPS.indexOf(a) - ageIdx) <= slack)
      && sizeFit(d, sizes[0], 'zone') > 0 && sizeFit(d, sizes[n - 1], 'zone') > 0);
    const list = cands(0).length >= 3 ? cands(0) : cands(1);
    const score = (d: Drill) => suit(d, { ...inp, players: sizes[0], ice: 'zone', goalies: s.goalies }) * (0.5 + rand())
      // a drill drawn around the net belongs where the net is
      * (s.kind === 'end' && d.ice === 'zone' ? 1.6 : 1);
    let kinds = SPOT_CATS[s.kind].map((c) => {
      const of = list.filter((d) => d.category === c);
      // one of each kind: four skating stations is a conditioning class
      const w = !of.length ? 0 : want(s, c) * (picked.some((p) => p.category === c) ? 0.05 : 1) * (focus.includes(c) ? 4 : 1) * Math.max(...of.map((d) => inp.recent[d.id] ?? 1));
      return { of, c, w };
    }).filter((k) => k.w > 0);
    // somebody has to be working with a puck
    if (at === n - 1 && !picked.some((p) => PUCK.includes(p.category)) && kinds.some((k) => PUCK.includes(k.c))) kinds = kinds.filter((k) => PUCK.includes(k.c));
    if (!kinds.length) return;
    let roll = rand() * kinds.reduce((a, k) => a + k.w, 0);
    const kind = kinds.find((k) => (roll -= k.w) <= 0) ?? kinds[0];
    picked.push(kind.of.map((d) => ({ d, w: score(d) })).sort((a, b) => b.w - a.w)[0].d);
  });
  if (picked.length < 2) return undefined;
  const each = Math.max(4, Math.min(picked.length === 2 ? 13 : picked.length === 3 ? 11 : 10, Math.round((inp.minutes * (inp.minutes < 45 ? 0.55 : 0.6)) / picked.length)));
  return { id: uid(), drillId: picked[0].id, stations: picked.slice(1).map((d) => d.id), rotate: true, minutes: each * picked.length };
}
