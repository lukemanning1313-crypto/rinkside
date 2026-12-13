import type { Drill, DrillLine, IceArea, P, RinkObject, Token } from './types.ts';
import { arrowHead, hashTicks, offsetPath, smooth, stopBar, toD, trimEnd, wavyPath } from './geometry.ts';
import { RINK, viewBox } from './rink.ts';
import type { State } from './sim.ts';

export interface Theme {
  ice: string;
  boards: string;
  red: string;
  blue: string;
  crease: string;
  ink: string;
  pass: string;
  shot: string;
  team: string;
  teamInk: string;
  opp: string;
  oppInk: string;
  goalie: string;
  coach: string;
  puck: string;
  cone: string;
}

export const WHITEBOARD: Theme = {
  ice: '#FCFEFF',
  boards: '#1D2433',
  red: '#D7263D',
  blue: '#1F4FD8',
  crease: '#DCE8FF',
  ink: '#1D2433',
  pass: '#1F4FD8',
  shot: '#D7263D',
  team: '#1F4FD8',
  teamInk: '#FFFFFF',
  opp: '#D7263D',
  oppInk: '#B01E31',
  goalie: '#1D2433',
  coach: '#F28C28',
  puck: '#111111',
  cone: '#F28C28',
};

/** Diagram colors for a team color: the other team, the goalie and passes always stay easy to tell apart. */
export function teamTheme(accent?: string): Theme {
  if (!accent) return WHITEBOARD;
  const n = parseInt(accent.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const warm = r > 120 && r > g * 1.6 && r > b * 1.4;
  const dark = Math.max(r, g, b) < 70;
  return {
    ...WHITEBOARD, team: accent,
    pass: warm || dark ? WHITEBOARD.blue : accent,
    ...(warm ? { opp: WHITEBOARD.blue, oppInk: '#173CA6' } : {}),
    ...(dark ? { goalie: '#64748B' } : {}),
  };
}

export function lineColor(kind: DrillLine['kind'], th: Theme): string {
  return kind === 'pass' ? th.pass : kind === 'shot' ? th.shot : th.ink;
}

export interface LineGeom {
  paths: { d: string; w: number; dash?: string }[];
  head: string;
  stop?: string;
}

/** Path data for one drill line in standard hockey notation. */
export function lineGeometry(l: DrillLine): LineGeom {
  const D = smooth(l.pts);
  const hs = l.kind === 'shot' ? 2.8 : 2.4;
  const body = trimEnd(D, hs * 0.85);
  const paths: LineGeom['paths'] = [];
  switch (l.kind) {
    case 'skate':
      paths.push({ d: toD(body), w: 0.6 });
      break;
    case 'pass':
      paths.push({ d: toD(body), w: 0.6, dash: '1.8 1.3' });
      break;
    case 'carry':
      paths.push({ d: toD(wavyPath(body)), w: 0.6 });
      break;
    case 'backward':
      paths.push({ d: toD(body), w: 0.6 });
      paths.push({ d: hashTicks(body), w: 0.5 });
      break;
    case 'shot':
      paths.push({ d: toD(offsetPath(body, 0.7)), w: 0.45 });
      paths.push({ d: toD(offsetPath(body, -0.7)), w: 0.45 });
      break;
  }
  return { paths, head: l.stop ? '' : arrowHead(D, hs), stop: l.stop ? stopBar(D) : undefined };
}

/** Static rink markings as SVG markup (trusted, generated here). */
export function rinkMarkup(th: Theme): string {
  const c = (x: number, y: number, r: number, stroke: string, fill = 'none', sw = 0.35) =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${fill === 'none' ? stroke : 'none'}" stroke-width="${sw}"/>`;
  const R = RINK;
  let s = `<rect x="0" y="0" width="200" height="85" rx="${R.corner}" ry="${R.corner}" fill="${th.ice}" stroke="${th.boards}" stroke-width="1.4"/>`;
  // yellow kick plate along the bottom of the boards
  s += `<rect x="1" y="1" width="198" height="83" rx="${R.corner - 1}" ry="${R.corner - 1}" fill="none" stroke="#F2C230" stroke-width="0.6"/>`;
  s += `<rect x="74.45" y="0.6" width="1.1" height="83.8" fill="${th.blue}"/><rect x="124.45" y="0.6" width="1.1" height="83.8" fill="${th.blue}"/>`;
  s += `<rect x="99.5" y="0.6" width="1" height="83.8" fill="${th.red}"/>`;
  s += `<line x1="11" y1="5.8" x2="11" y2="79.2" stroke="${th.red}" stroke-width="0.35"/><line x1="189" y1="5.8" x2="189" y2="79.2" stroke="${th.red}" stroke-width="0.35"/>`;
  s += c(100, 42.5, 15, th.blue) + `<circle cx="100" cy="42.5" r="0.6" fill="${th.blue}"/>`;
  // white breaks in the red line, and the referee's crease
  for (let y = 4; y < 84; y += 6) s += `<rect x="99.72" y="${y}" width="0.56" height="1.6" fill="${th.ice}"/>`;
  s += `<path d="M90 84.2 A10 10 0 0 1 110 84.2" fill="none" stroke="${th.red}" stroke-width="0.3"/>`;
  for (const [x, y] of R.zoneDots) {
    s += c(x, y, 15, th.red) + `<circle cx="${x}" cy="${y}" r="1" fill="${th.red}"/>`;
    let m = '';
    // hash marks on the circle, and the L's around the dot
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      m += `M${x + sx * 2.9} ${y + sy * 14.7}v${sy * 2}`;
      m += `M${x + sx * 2} ${y + sy * 3.75}v${sy * -3}h${sx * 4}`;
    }
    s += `<path d="${m}" fill="none" stroke="${th.red}" stroke-width="0.28"/>`;
  }
  for (const [x, y] of R.neutralDots) s += `<circle cx="${x}" cy="${y}" r="0.9" fill="${th.red}"/>`;
  s += `<path d="M11 38.5 L15.5 38.5 A4 4 0 0 1 15.5 46.5 L11 46.5 Z" fill="${th.crease}" stroke="${th.red}" stroke-width="0.3"/>`;
  s += `<path d="M189 38.5 L184.5 38.5 A4 4 0 0 0 184.5 46.5 L189 46.5 Z" fill="${th.crease}" stroke="${th.red}" stroke-width="0.3"/>`;
  s += `<rect x="7.7" y="39.5" width="3.3" height="6" fill="none" stroke="${th.ink}" stroke-width="0.5"/>`;
  s += `<rect x="189" y="39.5" width="3.3" height="6" fill="none" stroke="${th.ink}" stroke-width="0.5"/>`;
  return s;
}

export function tokenColors(t: Token, th: Theme) {
  switch (t.kind) {
    case 'player': return { fill: th.team, stroke: th.team, ink: th.teamInk };
    case 'opponent': return { fill: '#FFFFFF', stroke: th.opp, ink: th.oppInk };
    case 'goalie': return { fill: th.goalie, stroke: th.goalie, ink: '#FFFFFF' };
    case 'coach': return { fill: th.coach, stroke: th.coach, ink: '#1D2433' };
  }
}

export function objectMarkup(o: RinkObject, th: Theme): string {
  switch (o.kind) {
    case 'puck': return `<circle cx="${o.x}" cy="${o.y}" r="1.15" fill="${th.puck}"/>`;
    case 'cone': return `<polygon points="${o.x},${o.y - 1.9} ${o.x - 1.6},${o.y + 1.9} ${o.x + 1.6},${o.y + 1.9}" fill="${th.cone}"/>`;
    case 'tire': return `<circle cx="${o.x}" cy="${o.y}" r="2.2" fill="none" stroke="${th.ink}" stroke-width="1"/>`;
    case 'pucks': return [[-1.3, 0], [1.3, 0], [0, -1.2], [0, 1.2]].map(([dx, dy]) => `<circle cx="${o.x + dx}" cy="${o.y + dy}" r="1.05" fill="${th.puck}"/>`).join('');
    case 'net': {
      const r = o.rot ?? 0;
      return `<g transform="translate(${o.x} ${o.y}) rotate(${r})"><path d="M0 -3 L3.3 -3 L3.3 3 L0 3" fill="none" stroke="${th.ink}" stroke-width="0.5"/></g>`;
    }
  }
}

/** A whole drill as an SVG string: for print, thumbnails and the drill-check renders. */
export function drillSvg(drill: Drill, opts: { state?: State; area?: IceArea; theme?: Theme; width?: number } = {}): string {
  const th = opts.theme ?? WHITEBOARD;
  const area = opts.area ?? drill.ice;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox(area)}"${opts.width ? ` width="${opts.width}"` : ''} font-family="Barlow Condensed, Arial Narrow, sans-serif">`;
  s += rinkMarkup(th);
  for (const l of drill.lines) {
    const g = lineGeometry(l);
    const col = lineColor(l.kind, th);
    for (const p of g.paths) s += `<path d="${p.d}" fill="none" stroke="${col}" stroke-width="${p.w}" ${p.dash ? `stroke-dasharray="${p.dash}"` : ''} stroke-linecap="round" stroke-linejoin="round"/>`;
    if (g.head) s += `<polygon points="${g.head}" fill="${col}"/>`;
    if (g.stop) s += `<path d="${g.stop}" stroke="${col}" stroke-width="0.9"/>`;
  }
  for (const o of drill.objects) {
    const pos = o.kind === 'puck' && opts.state?.pucks[o.id];
    s += objectMarkup(pos ? { ...o, x: pos[0], y: pos[1] } : o, th);
  }
  for (const t of drill.tokens) {
    const p: P = opts.state?.tokens[t.id] ?? [t.x, t.y];
    const c = tokenColors(t, th);
    s += `<g transform="translate(${p[0].toFixed(2)} ${p[1].toFixed(2)})"><circle r="3.4" fill="${c.fill}" stroke="${c.stroke}" stroke-width="0.6"/><text text-anchor="middle" y="1.15" font-size="${t.label.length > 2 ? 2.5 : 3.1}" font-weight="700" fill="${c.ink}">${esc(t.label)}</text></g>`;
  }
  // step numbers at the start of each line group, so a still image still reads in order
  if (drill.steps.length > 1) {
    const seen = new Set<number>();
    for (const l of drill.lines) {
      if (seen.has(l.step)) continue;
      seen.add(l.step);
      // a goalie's little pushes: the number would cover the move (the steps are listed under the ice anyway)
      if (drill.lines.filter((x) => x.step === l.step).every((x) => span(x.pts) < 9)) continue;
      const mid = smooth(l.pts)[Math.floor(smooth(l.pts).length / 2)];
      s += `<g transform="translate(${mid[0].toFixed(1)} ${(mid[1] - 3.6).toFixed(1)})"><circle r="2.1" fill="#FFFFFF" stroke="${th.ink}" stroke-width="0.4"/><text text-anchor="middle" y="0.9" font-size="2.6" font-weight="700" fill="${th.ink}">${l.step + 1}</text></g>`;
    }
  }
  return s + '</svg>';
}

const span = (p: P[]): number => p.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
