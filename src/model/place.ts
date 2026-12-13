import type { Drill, IceArea, P } from './types.ts';

// Most drills drawn between the blue lines only need open ice and two side boards. A coach who rents one end
// (or half a sheet) runs them in the end zone, so that's where the plan draws and describes them.
// The zone is 64 feet deep to the goal line; these drills use about 50.

const SHIFT = 53;
/** Center-circle drills go to a face-off circle instead. */
const TO_CIRCLE = new Set(['fun-last-puck-standing']);
/** These are about the middle of the ice itself. */
const MIDDLE_ONLY = new Set(['team-pass-regroup-loops']);

export const needsMiddle = (d: Drill): boolean => d.ice === 'neutral' && MIDDLE_ONLY.has(d.id);

const SWAPS: [RegExp, string][] = [
  [/Split the neutral zone/g, 'Split the zone'],
  [/Neutral zone, cross-ice/g, 'One zone, cross-ice'],
  [/blue line to blue line/g, 'blue line to goal line'],
  [/from one blue line to the other/g, 'from the blue line to the goal line'],
  [/start on one blue line and cross to the other/g, 'start on the blue line and cross to the goal line'],
  [/Each bench waits along its own blue line/g, 'One bench waits on the blue line, the other on the goal line'],
  [/the other team's blue line/g, "the other team's line"],
  [/Each team defends (a|one) blue line/g, 'One team defends the blue line, the other the goal line'],
  [/(at|from) (the|both) blue lines/g, '$1 the blue line and the goal line'],
  [/Over the blue line with the puck/g, 'Over the line with the puck'],
  [/over a blue line/g, 'over the blue line'],
  [/the far blue line/g, 'the goal line'],
  [/the nearest blue line/g, 'the blue line'],
  [/a second ring of cones around a neutral-zone dot/g, 'a second game in the other circle'],
  [/around the neutral-zone dots/g, 'around the face-off dots'],
  [/the center circle/g, 'a face-off circle'],
  [/The center circle/g, 'A face-off circle'],
  [/on the center dot/g, 'in the middle'],
  [/the center dot/g, 'the middle'],
  [/the middle of the neutral zone/g, 'the middle of the zone'],
  [/the neutral zone/g, 'the zone'],
  [/Neutral zone/g, 'One zone'],
];

const say = (s: string) => SWAPS.reduce((a, [re, to]) => a.replace(re, to), s);
const says = (l: string[]) => l.map(say);

const moved = new WeakMap<Drill, Drill>();

function toEnd(d: Drill): Drill {
  const had = moved.get(d);
  if (had) return had;
  const [dx, dy] = TO_CIRCLE.has(d.id) ? [69, -20.5] : [SHIFT, 0];
  const at = <T extends { x: number; y: number }>(t: T): T => ({ ...t, x: t.x + dx, y: t.y + dy });
  const out: Drill = {
    ...d,
    ice: 'zone',
    // "Easy glide to the center circle": there isn't one down here
    summary: d.id === 'cd-circle-up' ? d.summary.replace('the center circle', 'the middle') : say(d.summary),
    coachingPoints: says(d.coachingPoints),
    progressions: says(d.progressions),
    equipment: says(d.equipment),
    steps: says(d.steps),
    noGoalie: d.noGoalie && say(d.noGoalie),
    game: d.game && { ...d.game, teams: say(d.game.teams), area: say(d.game.area), scoring: say(d.game.scoring), rounds: say(d.game.rounds), constraints: says(d.game.constraints), twist: d.game.twist && say(d.game.twist) },
    tokens: d.tokens.map(at),
    objects: d.objects.map(at),
    lines: d.lines.map((l) => ({ ...l, pts: l.pts.map(([x, y]): P => [x + dx, y + dy]) })),
  };
  moved.set(d, out);
  return out;
}

/** The drill where this group will run it. `middle` = a station that's outside the zone on purpose. */
export function placed<T extends Drill | undefined>(d: T, ice: IceArea, middle = false): T {
  // a drill the coach drew stays where the coach drew it
  if (!d || d.ice !== 'neutral' || d.source === 'custom' || middle || needsMiddle(d) || (ice !== 'zone' && ice !== 'half')) return d;
  return toEnd(d) as T;
}
