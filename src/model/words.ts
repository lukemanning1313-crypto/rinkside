import type { Drill } from './types.ts';

// For the parent who got handed the whistle. Only the words a drill actually uses get shown.
const WORDS: { term: string; find: RegExp; means: string }[] = [
  { term: 'Slot', find: /\bslot\b/i, means: 'The ice right in front of the net, between the two circles. Most goals come from here.' },
  { term: 'Hash marks', find: /\bhash ?marks?\b|\bhashes\b/i, means: 'The short lines on the sides of the face-off circles.' },
  { term: 'Crease', find: /\bcrease\b/i, means: 'The blue paint in front of the net. The goalie’s space.' },
  { term: 'Neutral zone', find: /\bneutral[- ]zone\b/i, means: 'The middle of the rink, between the two blue lines.' },
  { term: 'Half wall', find: /\bhalf[- ]wall\b/i, means: 'The side boards beside a face-off circle, about halfway between the blue line and the corner.' },
  { term: 'The wall', find: /\b(the|side|off the|along the) wall\b/i, means: 'The boards.' },
  { term: 'The point', find: /\b(at|from|to) the point\b|\bpoint (shot|man)\b/i, means: 'Just inside the blue line, where the defenders stand when you have the puck in the other end.' },
  { term: 'Strong side, weak side', find: /\b(strong|weak) side\b/i, means: 'Strong side is the half of the ice with the puck. Weak side is the other half.' },
  { term: 'Far post', find: /\bfar post\b/i, means: 'The goal post farther from the puck.' },
  { term: 'Short side', find: /\bshort[- ]side\b/i, means: 'The side of the net closer to the shooter.' },
  { term: 'D', find: /\bD\b|\bD-to-D\b/, means: 'Defender. D-to-D is a pass from one defender to the other.' },
  { term: 'F1, F2, F3', find: /\bF[123]\b/, means: 'The forwards, in the order they get there. F1 is first to the puck.' },
  { term: 'Breakout', find: /\bbreak(ing)?[- ]?outs?\b/i, means: 'Getting the puck out of your own end.' },
  { term: 'Regroup', find: /\bregroup/i, means: 'Turning back with the puck to start the attack over.' },
  { term: 'Forecheck', find: /\bforecheck/i, means: 'Going after the puck while the other team still has it in their own end.' },
  { term: 'Backcheck', find: /\bbackcheck/i, means: 'Skating hard back toward your own net to catch their rush.' },
  { term: 'Cycle', find: /\bcycl(e|ing)\b/i, means: 'Keeping the puck low along the boards by leaving it for the next teammate and rolling off.' },
  { term: 'Gap', find: /\b(your|tight|same|good|close) gap\b|\bclose the gap\b|\bgap (control|is)\b/i, means: 'The space between a defender and the puck carrier. A good one is a stick length or two.' },
  { term: 'Angling', find: /\bangles? (them|him|her|x|the (puck )?carrier)\b|\bangling\b/i, means: 'Steering the puck carrier toward the boards until they run out of room.' },
  { term: 'Odd-man rush', find: /\bodd-man\b/i, means: 'More attackers than defenders, like a 2-on-1.' },
  { term: 'Give-and-go', find: /\bgive[- ]and[- ]go/i, means: 'Pass it, skate to open ice, get it back.' },
  { term: 'Saucer pass', find: /\bsaucer/i, means: 'A pass that lifts over a stick and lands flat.' },
  { term: 'One-timer', find: /\bone-timers?\b/i, means: 'Shooting a pass without stopping it first.' },
  { term: 'Poke check', find: /\bpoke[- ]checks?\b/i, means: 'A quick jab of the stick to knock the puck away.' },
  { term: 'Toe drag', find: /\btoe[- ]drags?\b/i, means: 'Pulling the puck back toward you with the tip of the blade.' },
  { term: 'Screen', find: /\bscreen(s|ing|ed)?\b/i, means: 'Standing where the goalie can’t see the shot.' },
  { term: 'Inside edge, outside edge', find: /\b(inside|outside) edges?\b|\binside or outside edge/i, means: 'Each skate blade has two edges. Inside is the big-toe side, outside is the little-toe side.' },
  { term: 'Crossovers', find: /\bcross(ing)?[- ]?overs?\b/i, means: 'Stepping the outside foot over the inside one to keep speed through a turn.' },
  { term: 'Pivot', find: /\bpivots?\b/i, means: 'Switching between forward and backward skating without stopping.' },
  { term: 'C-cut', find: /\bC-cuts?\b/i, means: 'Pushing one skate out and around in the shape of a C, blade on the ice the whole time.' },
  { term: '10-and-2', find: /\b10-and-2\b/i, means: 'Gliding with heels together and toes pointed apart, like the hands of a clock.' },
];

/** The hockey words in this drill, in the order a coach reads them. */
export function wordsIn(d: Drill): { term: string; means: string }[] {
  const text = [d.why, d.summary, ...(d.game ? [d.game.teams, d.game.area, d.game.scoring, d.game.rounds, d.game.twist, ...d.game.constraints] : []), ...d.coachingPoints, ...d.steps, ...d.progressions].filter(Boolean).join('\n');
  return WORDS.map((w) => ({ w, at: text.search(w.find) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at).map(({ w }) => ({ term: w.term, means: w.means }));
}
