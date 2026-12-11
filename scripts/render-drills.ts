// Renders drills to PNG so they can be looked at: npm run render-drills -- <batch-file> [drill-id]
// Writes start and end frames to .renders/<id>.png (start = lines + starting spots).
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { drillSvg } from '../src/model/render.ts';
import { buildTimeline } from '../src/model/sim.ts';
import type { Drill } from '../src/model/types.ts';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const [batch, only] = process.argv.slice(2);
const mod = await import(batch ? `../src/data/drills/${batch}.ts` : '../src/data/drills/index.ts');
const drills: Drill[] = batch ? (Object.values(mod).find(Array.isArray) as Drill[]) : mod.drillBank;
const out = join(import.meta.dirname, '..', '.renders');
const tmp = join(out, 'svg-' + process.pid);
mkdirSync(tmp, { recursive: true });
for (const d of drills) {
  if (only && d.id !== only) continue;
  const tl = buildTimeline(d);
  const svgStart = drillSvg(d, { width: 1400 });
  const svgEnd = drillSvg(d, { width: 1400, state: tl.frameAt(tl.total) });
  // start and end frames side by side, each 700 wide
  const ratio = { full: 91 / 206, half: 91 / 106, zone: 91 / 81, neutral: 91 / 56 }[d.ice];
  const h = Math.round(700 * ratio);
  const both = `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="${h + 50}" style="background:#fff">
<text x="10" y="32" font-size="26" font-family="Arial">${d.id} — START</text><text x="710" y="32" font-size="26" font-family="Arial">END</text>
<g transform="translate(0 44)">${svgStart.replace('width="1400"', `width="700" height="${h}"`)}</g>
<g transform="translate(700 44)">${svgEnd.replace('width="1400"', `width="700" height="${h}"`)}</g></svg>`;
  const f = join(tmp, d.id + '.svg');
  writeFileSync(f, both);
  const png = join(out, d.id + '.png');
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--window-size=1400,${h + 50}`, `--screenshot=${png}`, 'file://' + f], { stdio: 'ignore', timeout: 30000 });
  console.log(png);
}
rmSync(tmp, { recursive: true, force: true });
