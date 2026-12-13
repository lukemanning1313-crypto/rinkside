import type { Drill, IceArea } from './types.ts';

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
  if (players < d.players.min) return 0;
  const max = maxSkaters(d, ice);
  if (players <= max) return 1;
  return players <= max * 1.35 ? 0.45 : 0;
}
