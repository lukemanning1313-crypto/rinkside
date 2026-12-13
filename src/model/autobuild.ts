import type { AgeGroup, Category, Drill, DrillStyle, IceArea, Level, PlanItem } from './types.ts';
import { AGE_GROUPS } from './types.ts';
import type { History } from './history.ts';
import { ratingWeight } from './history.ts';
import { bothEnds, drawnSkaters, goalieFit, maxSkaters, sizeFit } from './fit.ts';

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
  focus: Category[];
  /** Drill id → how much to hold it back (0..1) because it was just used. */
  recent: Record<string, number>;
  /** What this coach has run before: loved drills come back more, flops fade out. */
  history?: History;
  seed?: number;
}

const ICE_FITS: Record<IceArea, IceArea[]> = {
  full: ['full', 'half', 'zone', 'neutral'],
  half: ['half', 'zone', 'neutral'],
  zone: ['zone', 'neutral'],
  neutral: ['neutral', 'zone'],
};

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

/** How well a drill suits this group right now. Higher = better. */
function suit(d: Drill, inp: Pick<BuildInput, 'age' | 'players' | 'ice' | 'goalies' | 'style' | 'recent' | 'history'>): number {
  // prefer drills built for this group size over ones that merely tolerate it
  const each = bothEnds(d, inp.players, inp.ice) ? inp.players / 2 : inp.players;
  const size = ((d.tags.includes(`${inp.players} skaters`) ? 2.2 : 1) * Math.max(0.3, sizeFit(d, inp.players, inp.ice))) / (1 + Math.max(0, each - d.players.min) / 8 + Math.max(0, maxSkaters(d, inp.ice) - inp.players) / 16);
  return (inp.recent[d.id] ?? 1) * (d.ages.includes(inp.age) ? 1.6 : 1) * size * ratingWeight(inp.history?.get(d.id))
    * (['warmup', 'cooldown', 'small-area'].includes(d.category) && inp.style !== 'simple' ? 1 : STYLE[inp.style ?? 'mix'][d.level])
    // an empty net is second best; with goalies on the ice, give them shots
    * (goalieFit(d, inp.goalies) === 'adapt' ? 0.55 : inp.goalies && d.goalies ? 1.25 : 1);
}

/** Other drills that could take this one's place: same kind, fits the group, best first. */
export function alternatives(bank: Drill[], current: Drill | undefined, inp: Omit<BuildInput, 'minutes' | 'focus'>, exclude: string[]): Drill[] {
  const ageIdx = AGE_GROUPS.indexOf(inp.age);
  const rand = rng(inp.seed ?? Date.now());
  const fits = (d: Drill, slack: number, strict: boolean) =>
    (!current || d.category === current.category) && d.id !== current?.id && !exclude.includes(d.id) && goalieFit(d, inp.goalies) !== 'no' &&
    d.ages.some((a) => Math.abs(AGE_GROUPS.indexOf(a) - ageIdx) <= slack) &&
    (!strict || (ICE_FITS[inp.ice].includes(d.ice) && sizeFit(d, inp.players, inp.ice) > 0));
  const strict = bank.filter((d) => fits(d, 0, true));
  const list = strict.length >= 3 ? strict : [...strict, ...bank.filter((d) => !strict.includes(d) && fits(d, 1, true))];
  return list.map((d) => ({ d, w: suit(d, inp) * (0.8 + 0.4 * rand()) })).sort((a, b) => b.w - a.w).map((x) => x.d);
}

interface Block { cats: Category[]; share: number; focusable: boolean }

export function buildPractice(bank: Drill[], inp: BuildInput, uid: () => string): { items: PlanItem[]; note?: string } {
  const rand = rng(inp.seed ?? Date.now());
  const older = AGE_GROUPS.indexOf(inp.age) >= AGE_GROUPS.indexOf('12U');
  const skill: Category[] = ['puck-skills', 'passing', 'shooting', 'transition', 'defending'];
  const focusSkill = inp.focus.filter((f) => skill.includes(f));
  const blocks: Block[] = [
    { cats: ['warmup'], share: 0.1, focusable: false },
    { cats: ['skating'], share: 0.15, focusable: false },
    { cats: focusSkill.length ? focusSkill : ['puck-skills', 'passing'], share: 0.17, focusable: true },
    { cats: focusSkill.length ? focusSkill : older ? ['shooting', 'transition', 'defending'] : ['shooting', 'transition'], share: 0.17, focusable: true },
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
  if (inp.minutes < 40) blocks.splice(blocks.length - 2, 1); // short practice: drop the second game/systems block

  const total = blocks.reduce((a, b) => a + b.share, 0);
  const used = new Set<string>();
  const items: PlanItem[] = [];
  const ageIdx = AGE_GROUPS.indexOf(inp.age);
  const missing: string[] = [];

  for (const b of blocks) {
    const target = Math.max(4, Math.round((inp.minutes * b.share) / total));
    const tryPick = (ageSlack: number, iceStrict: boolean, cats = b.cats) => {
      const cands = bank.filter((d) => {
        if (!cats.includes(d.category) || used.has(d.id) || goalieFit(d, inp.goalies) === 'no') return false;
        const okAge = d.ages.some((a) => Math.abs(AGE_GROUPS.indexOf(a) - ageIdx) <= ageSlack);
        const okIce = iceStrict ? ICE_FITS[inp.ice].includes(d.ice) : true;
        const okSize = ageSlack > 1 ? Math.max(d.players.min, drawnSkaters(d)) <= Math.max(inp.players, 2) : sizeFit(d, Math.max(inp.players, 2), inp.ice) > 0;
        return okAge && okIce && okSize;
      });
      if (!cands.length) return undefined;
      const w = cands.map((d) => suit(d, inp) * (0.5 + rand()));
      let best = 0;
      w.forEach((x, i) => { if (x > w[best]) best = i; });
      return cands[best];
    };
    const d = tryPick(0, true) ?? tryPick(1, true) ?? tryPick(1, false)
      // nothing of that kind fits: another skill beats a hole in the practice
      ?? (b.focusable || b.cats[0] === 'small-area' ? tryPick(0, true, skill) ?? tryPick(1, true, skill) : undefined) ?? tryPick(6, false);
    if (!d) { missing.push(b.cats.join('/')); continue; }
    used.add(d.id);
    items.push({ id: uid(), drillId: d.id, minutes: Math.round((target + Math.min(target, d.minutes)) / 2) });
  }

  // land exactly on the requested length by nudging the longest blocks
  let diff = inp.minutes - items.reduce((a, i) => a + i.minutes, 0);
  const order = [...items].sort((a, b) => b.minutes - a.minutes);
  let k = 0;
  while (diff !== 0 && order.length && k < 200) {
    const it = order[k % order.length];
    if (diff > 0) { it.minutes++; diff--; } else if (it.minutes > 3) { it.minutes--; diff++; }
    k++;
  }
  return { items, note: missing.length ? `No drill in the bank fit: ${missing.join(', ')}.` : undefined };
}
