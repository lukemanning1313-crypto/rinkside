import { drawnFor, fewest } from './solo.ts';
import { needsMiddle } from './place.ts';
import type { Drill, IceArea } from './types.ts';

/** Skaters in the drawing (both teams, no goalies or coaches). */
export const drawnSkaters = (d: Drill) => d.tokens.filter((t) => t.kind === 'player' || t.kind === 'opponent').length;

// Does a drill work for this many skaters? On a full sheet, a half-ice or one-zone drill can run at both ends at once.

// One that can't be run without a goalie needs a goalie at each end.

const doubles = (d: Drill, ice: IceArea, goalies?: number) => ice === 'full' && (d.ice === 'half' || d.ice === 'zone')
  && (!d.goalies || !!d.noGoalie || goalies === undefined || goalies >= d.goalies * 2);

export function maxSkaters(d: Drill, ice: IceArea, goalies?: number): number {
  return doubles(d, ice, goalies) ? d.players.max * 2 : d.players.max;
}

export function bothEnds(d: Drill, players: number, ice: IceArea, goalies?: number): boolean {
  return doubles(d, ice, goalies) && players > d.players.max && players >= d.players.min * 2;
}

/** "Run it at both ends, 9 at each." */
export function bothEndsNote(d: Drill, players: number, ice: IceArea, goalies?: number): string | undefined {
  if (!bothEnds(d, players, ice, goalies)) return undefined;
  const a = Math.floor(players / 2), b = Math.ceil(players / 2);
  return `Run it at both ends, ${a === b ? a : `${a} and ${b}`} skaters${a === b ? ' at each' : ''}`;
}

/** 1 = right size, 0 = doesn't work. In between = it runs, with longer lines than ideal. */
export function sizeFit(d: Drill, players: number, ice: IceArea, goalies?: number): number {
  // never offer a drill that shows more players than the coach has
  if (players < fewest(d) || drawnSkaters(drawnFor(d, players)) > players) return 0;
  const max = maxSkaters(d, ice, goalies);
  if (players <= max) return 1;
  return players <= max * 1.35 ? 0.45 : 0;
}

/** Does it work with the goalies you have? 'adapt' = yes, with a small change. */
export function goalieFit(d: Drill, goalies: number | undefined): 'ok' | 'adapt' | 'no' {
  if (goalies === undefined || d.goalies <= goalies) return 'ok';
  return d.noGoalie ? 'adapt' : 'no';
}

/** What to do about the goalie you don't have, in one line. */
export function goalieNote(d: Drill, goalies: number | undefined, ends = 1): string | undefined {
  if (goalies === undefined || d.goalies * ends <= goalies) return undefined;
  if (!d.noGoalie) return goalies === 0 ? 'This one needs a goalie.' : undefined;
  return goalies === 0 ? `No goalie: ${d.noGoalie}` : `One net has no goalie. At that end: ${d.noGoalie.charAt(0).toLowerCase()}${d.noGoalie.slice(1)}`;
}

/** Both of the above in a few words, for a row in a plan. The drill itself has the details. */
export function setupNote(d: Drill, players: number, goalies: number | undefined, ice: IceArea): string | undefined {
  const ends = bothEnds(d, players, ice, goalies);
  const a = Math.floor(players / 2), b = Math.ceil(players / 2);
  const split = ends ? `Both ends, ${a === b ? `${a} at each` : `${a} and ${b}`}` : undefined;
  const missing = goalies !== undefined && d.goalies * (ends ? 2 : 1) > goalies;
  if (!missing) return split;
  // the coach already said there's no goalie; the drill itself says how to run it that way
  if (goalies === 0) return [split, d.noGoalie ? '' : 'Needs a goalie'].filter(Boolean).join('. ') || undefined;
  return [split, 'One net has no goalie'].filter(Boolean).join('. ');
}

/** Which drills can run on this much ice. */
export const ICE_FITS: Record<IceArea, IceArea[]> = {
  full: ['full', 'half', 'zone', 'neutral'],
  half: ['half', 'zone', 'neutral'],
  zone: ['zone', 'neutral'],
  neutral: ['neutral', 'zone'],
};

/** Does it fit the ice? Nearly everything drawn in the neutral zone can be run in an end zone; a few are about the middle itself. */
export const iceFits = (d: Drill, ice: IceArea): boolean => ICE_FITS[ice].includes(d.ice) && !(needsMiddle(d) && (ice === 'zone' || ice === 'half'));

/** Why a drill no longer works for who showed up, in a few words. Nothing = it's fine. */
export function misfit(d: Drill, players: number, goalies: number | undefined, ice: IceArea): string | undefined {
  if (players < fewest(d)) return `Needs ${d.players.min} skaters`;
  if (drawnSkaters(drawnFor(d, players)) > players) return `Drawn for ${drawnSkaters(d)} skaters`;
  if (sizeFit(d, players, ice, goalies) === 0) return `Too many skaters. Works with up to ${maxSkaters(d, ice, goalies)}`;
  if (goalieFit(d, goalies) === 'no') return goalies === 0 ? 'Needs a goalie' : `Needs ${d.goalies} goalies`;
  if (!iceFits(d, ice)) return d.ice === 'full' ? 'Needs full ice' : needsMiddle(d) ? 'Needs the neutral zone' : 'Needs more ice';
  return undefined;
}

const bare = new WeakMap<Drill, Drill>();

/** With no goalie on the ice, the drawing shows an open net. A drill that plays the puck at the goalie stays as drawn. */
export function asPlanned(d: Drill, goalies?: number): Drill {
  if (goalies !== 0 || !d.noGoalie) return d;
  const had = bare.get(d);
  if (had) return had;
  const g = d.tokens.filter((t) => t.kind === 'goalie');
  const lines = d.lines.filter((l) => !g.some((t) => t.id === l.actor));
  const needed = d.steps.some((s, i) => /goalie/i.test(s) || !lines.some((l) => l.step === i))
    || lines.some((l) => l.kind === 'pass' && g.some((t) => [l.pts[0], l.pts[l.pts.length - 1]].some(([x, y]) => Math.hypot(x - t.x, y - t.y) < 5)));
  const out = !g.length || needed ? d : { ...d, tokens: d.tokens.filter((t) => t.kind !== 'goalie'), lines };
  bare.set(d, out);
  return out;
}
