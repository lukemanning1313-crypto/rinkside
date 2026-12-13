import type { AgeGroup, Drill } from './types.ts';

// The same drill bank reads right in Minnesota, Toronto and Luleå: age names and distances follow the coach.

export type AgeNames = 'us' | 'intl';
export type Units = 'ft' | 'm';

const lang = () => { try { return navigator.language || 'en-US'; } catch { return 'en-US'; } };
export const defaultAgeNames = (): AgeNames => (/-US$/i.test(lang()) || /^en$/i.test(lang()) ? 'us' : 'intl');
export const defaultUnits = (): Units => (/-(US|CA)$/i.test(lang()) || /^en$/i.test(lang()) ? 'ft' : 'm');

let names: AgeNames = 'us';
export function setAgeNames(n: AgeNames) { names = n; }

/** "12 and under" is 12U in the US and U13 nearly everywhere else. */
export function ageName(a: AgeGroup, n: AgeNames = names): string {
  if (n === 'us' || a === 'Adult') return a;
  return `U${parseInt(a, 10) + 1}`;
}

const WORDS: Record<string, number> = { three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30 };
const num = (s: string) => WORDS[s.toLowerCase()] ?? Number(s);
const toM = (ft: number) => { const m = ft * 0.3048; return m < 4 ? Math.round(m * 2) / 2 : Math.round(m); };
const N = `\\d+|${Object.keys(WORDS).join('|')}`;
const FEET = new RegExp(`\\b(${N})(?:( to |-|–)(${N}))?([ -])(?:feet|foot|ft)\\b`, 'gi');

export function metric(text: string): string {
  return text.replace(FEET, (_, a: string, sep: string | undefined, b: string | undefined) => (b ? `${toM(num(a))}${sep}${toM(num(b))} m` : `${toM(num(a))} m`));
}

export function metricDrill(d: Drill): Drill {
  const t = metric, all = (x: string[]) => x.map(metric);
  return {
    ...d, summary: t(d.summary), why: d.why && t(d.why), noGoalie: d.noGoalie && t(d.noGoalie), equipment: all(d.equipment),
    coachingPoints: all(d.coachingPoints), progressions: all(d.progressions), steps: all(d.steps),
    game: d.game && { ...d.game, teams: t(d.game.teams), area: t(d.game.area), scoring: t(d.game.scoring), rounds: t(d.game.rounds), constraints: all(d.game.constraints), twist: d.game.twist && t(d.game.twist) },
  };
}
