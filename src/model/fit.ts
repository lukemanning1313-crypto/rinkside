import type { Drill, IceArea } from './types.ts';

/** Skaters in the drawing (both teams, no goalies or coaches). */
export const drawnSkaters = (d: Drill) => d.tokens.filter((t) => t.kind === 'player' || t.kind === 'opponent').length;

// Does a drill work for this many skaters? On a full sheet, a half-ice or one-zone drill can run at both ends at once.

const doubles = (d: Drill, ice: IceArea) => ice === 'full' && (d.ice === 'half' || d.ice === 'zone');

export function maxSkaters(d: Drill, ice: IceArea): number {
  return doubles(d, ice) ? d.players.max * 2 : d.players.max;
}

export function bothEnds(d: Drill, players: number, ice: IceArea): boolean {
  return doubles(d, ice) && players > d.players.max && players >= d.players.min * 2;
}

/** "Run it at both ends, 9 at each." */
export function bothEndsNote(d: Drill, players: number, ice: IceArea): string | undefined {
  if (!bothEnds(d, players, ice)) return undefined;
  const a = Math.floor(players / 2), b = Math.ceil(players / 2);
  return `Run it at both ends, ${a === b ? a : `${a} and ${b}`} skaters${a === b ? ' at each' : ''}`;
}

/** 1 = right size, 0 = doesn't work. In between = it runs, with longer lines than ideal. */
export function sizeFit(d: Drill, players: number, ice: IceArea): number {
  // never offer a drill that shows more players than the coach has
  if (players < d.players.min || drawnSkaters(d) > players) return 0;
  const max = maxSkaters(d, ice);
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
  return goalies === 0 ? `No goalie: ${d.noGoalie}` : `One net has no goalie. There: ${d.noGoalie.charAt(0).toLowerCase()}${d.noGoalie.slice(1)}`;
}
