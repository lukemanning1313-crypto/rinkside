import type { Drill, LineKind } from '../model/types.ts';
import { wordsIn } from '../model/words.ts';
import { useStore } from '../store/store.tsx';
import { Icon } from './Icon.tsx';
import { ToolGlyph } from './ToolGlyph.tsx';

const LINES: [LineKind, string][] = [['skate', 'Skate'], ['carry', 'Skate with the puck'], ['backward', 'Skate backward'], ['pass', 'Pass'], ['shot', 'Shot']];

/** What the drawing and the hockey words mean, for whoever got handed the whistle. Closed until somebody wants it. */
export function LinesAndWords({ d }: { d: Drill }) {
  const { data } = useStore();
  const lines = LINES.filter(([k]) => d.lines.some((l) => l.kind === k));
  const words = wordsIn(d);
  const opp = d.tokens.some((t) => t.kind === 'opponent');
  if (!lines.length && !words.length) return null;
  return (
    <details className="lw">
      <summary>{words.length ? 'What the lines and words mean' : 'What the lines mean'}<Icon name="down" size={16} /></summary>
      <ul className="lw-lines">
        {lines.map(([k, label]) => <li key={k}><ToolGlyph tool={k} accent={data.settings.accent} />{label}</li>)}
        {d.lines.some((l) => l.stop) && <li><svg width="32" height="20" viewBox="0 0 32 20" aria-hidden="true"><path d="M3 10 H24 M24 4 V16" stroke="currentColor" strokeWidth="2" /></svg>Hard stop</li>}
        {opp && <li><ToolGlyph tool="opponent" accent={data.settings.accent} />Other side</li>}
        {d.tokens.some((t) => t.kind === 'coach') && <li><ToolGlyph tool="coach" accent={data.settings.accent} />You</li>}
      </ul>
      {words.length > 0 && <dl>{words.map((w) => <div key={w.term}><dt>{w.term}</dt><dd>{w.means}</dd></div>)}</dl>}
    </details>
  );
}
