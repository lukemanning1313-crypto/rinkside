import type { Drill } from './types.ts';
import { CATEGORIES } from './types.ts';

// Search the way coaches type: "2 on 1", "2v1" and "2-on-1" are the same thing, words in any order.
const SHORT: [RegExp, string][] = [
  [/\bpp\b/g, 'power play'],
  [/\bpk\b/g, 'penalty kill'],
  [/\b(dz|d zone|dzone)\b/g, 'defensive zone'],
  [/\b(oz|o zone|ozone)\b/g, 'offensive zone'],
  [/\b(nz|n zone)\b/g, 'neutral zone'],
  [/\bstick handling\b/g, 'stickhandling'],
  [/\bbreak out\b/g, 'breakout'],
  [/\bfore check\b/g, 'forecheck'],
  [/\bback check\b/g, 'backcheck'],
  [/\b(sag|small area games?)\b/g, 'small area game'],
  [/\b(dekes?|deking)\b/g, 'deke'],
];

export function plain(text: string): string {
  let s = ` ${text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ')} `;
  s = s.replace(/(\d)\s*(?:on|vs|v|x)\s*(?=\d)/g, '$1v');
  for (const [re, to] of SHORT) s = s.replace(re, to);
  return s.replace(/\s+/g, ' ');
}

const cache = new WeakMap<Drill, { name: string; all: string }>();
function text(d: Drill) {
  let t = cache.get(d);
  if (!t) {
    const cat = CATEGORIES.find((c) => c.id === d.category)?.label ?? '';
    t = { name: plain(d.name), all: plain([d.name, cat, d.summary, ...d.tags, ...d.coachingPoints].join(' ')) };
    cache.set(d, t);
  }
  return t;
}

/** 0 = no match. Higher = better: words in the name count most. A word matches from its start ("pass" finds "passing"). */
export function searchScore(d: Drill, q: string): number {
  const words = plain(q).trim().split(' ').filter(Boolean);
  if (!words.length) return 1;
  const t = text(d);
  let score = 0;
  for (const w of words) {
    const stem = w.length > 4 ? w.replace(/(ing|ers|es|s)$/, '') : w;
    if (t.name.includes(' ' + stem)) score += 5;
    else if (t.all.includes(' ' + stem)) score += 1;
    else return 0;
  }
  return score;
}
