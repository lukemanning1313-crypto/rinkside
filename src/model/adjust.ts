import type { Drill } from './types.ts';

// A drill's progressions hold three different things: harder versions, easier versions, and what to do with more or fewer kids.
// On the bench a coach asks one of those questions at a time.

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const EASIER = /^easier( for \w+)?:\s*/i;
const HARDER = /^(harder|then|next):\s*/i;
/** "With 5 or 6 players, …" */
const COUNT = /\bwith (\d+)( (?:or|to) (\d+))?( players| skaters)?,/i;
/** The same at the start of a line, where coaches skip the comma: "With 3 players no passing back" */
const COUNT_FIRST = /^with (\d+)( (?:or|to) (\d+))?( (?:players|skaters)\b|,)/i;
const GROUP = /^(bigger group|big group|got the whole sheet|no goalie:)/i;

export interface Adjust { harder: string[]; easier: string[]; /** For this many skaters only. */ group: string[] }

export function adjust(d: Drill, players?: number): Adjust {
  const out: Adjust = { harder: [], easier: [], group: [] };
  for (const p of d.progressions) {
    if (EASIER.test(p)) { out.easier.push(cap(p.replace(EASIER, ''))); continue; }
    const at = p.search(COUNT);
    const whole = GROUP.test(p) || COUNT_FIRST.test(p);
    const tip = whole ? p : at > 0 ? p.slice(at) : undefined;
    const rest = whole ? '' : at > 0 ? p.slice(0, at).trim() : p;
    if (rest) out.harder.push(cap(rest.replace(HARDER, '')));
    // "with 3, one feeder; with 5 or 6, the extras join": keep the half that's about this group
    for (const part of tip?.split(/;\s*/) ?? []) {
      const m = part.match(COUNT) ?? part.match(COUNT_FIRST);
      // the coach's own words never disappear, even when they don't name a number
      if (!m && d.source === 'custom') out.group.push(cap(part));
      if (m && players !== undefined && players >= Number(m[1]) && players <= Number(m[3] ?? m[1])) out.group.push(cap(part.replace(/\.?$/, '.')));
    }
  }
  return out;
}
