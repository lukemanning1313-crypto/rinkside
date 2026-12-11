import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as RPointerEvent } from 'react';
import type { Drill, DrillLine, IceArea, LineKind, ObjectKind, P, RinkObject, Token, TokenKind } from '../model/types.ts';
import { MOVE_KINDS } from '../model/types.ts';
import { buildTimeline } from '../model/sim.ts';
import type { State } from '../model/sim.ts';
import { lineColor, lineGeometry, objectMarkup, rinkMarkup, tokenColors, WHITEBOARD } from '../model/render.ts';
import type { Theme } from '../model/render.ts';
import { insideRink, viewBox } from '../model/rink.ts';
import { dist, distToPath, simplify, smooth } from '../model/geometry.ts';
import { uid } from '../store/store.tsx';
import { Icon } from './Icon.tsx';

export type Tool = 'select' | 'erase' | TokenKind | ObjectKind | LineKind;
export type Selection = { type: 'token' | 'object' | 'line'; id: string } | null;

interface Props {
  drill: Drill;
  area?: IceArea;
  accent?: string;
  editable?: boolean;
  tool?: Tool;
  step?: number;
  selection?: Selection;
  onSelect?: (s: Selection) => void;
  onChange?: (d: Drill) => void;
  onMessage?: (m: string) => void;
  controls?: 'full' | 'mini' | 'none';
  autoPlay?: boolean;
  loop?: boolean;
  big?: boolean;
}

type Drag =
  | { kind: 'move'; what: 'token' | 'object'; id: string; from: P; at: P }
  | { kind: 'stroke'; line: LineKind; pts: P[] }
  | null;

const clampToIce = (p: P): P => {
  let [x, y] = p;
  x = Math.max(3, Math.min(197, x));
  y = Math.max(3, Math.min(82, y));
  for (let k = 0; k < 20 && !insideRink(x, y, 3); k++) {
    x += (100 - x) * 0.05;
    y += (42.5 - y) * 0.05;
  }
  return [x, y];
};

export function nextLabel(drill: Drill, kind: TokenKind): string {
  const used = new Set(drill.tokens.map((t) => t.label));
  if (kind === 'goalie') return used.has('G') ? 'G2' : 'G';
  if (kind === 'coach') return used.has('C') ? 'C2' : 'C';
  const prefix = kind === 'opponent' ? 'X' : '';
  for (let i = 1; i < 60; i++) if (!used.has(prefix + i)) return prefix + i;
  return prefix + '?';
}

export function DrillBoard(props: Props) {
  const { drill, editable = false, tool = 'select', step = 0, selection = null, controls = 'full' } = props;
  const area = props.area ?? drill.ice;
  const theme: Theme = useMemo(() => ({ ...WHITEBOARD, team: props.accent ?? WHITEBOARD.team, pass: props.accent ?? WHITEBOARD.pass }), [props.accent]);
  const timeline = useMemo(() => buildTimeline(drill), [drill]);
  const svgRef = useRef<SVGSVGElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [drag, setDrag] = useState<Drag>(null);
  const raf = useRef(0);
  const last = useRef(0);

  // Playback loop
  useEffect(() => {
    if (!playing) return;
    last.current = performance.now();
    const tick = (now: number) => {
      const dt = ((now - last.current) / 1000) * speed;
      last.current = now;
      setT((cur) => {
        const nt = cur + dt;
        if (nt >= timeline.total + 0.6) {
          if (props.loop) return 0;
          setPlaying(false);
          return timeline.total;
        }
        return nt;
      });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, speed, timeline, props.loop]);

  useEffect(() => {
    setT(0);
    if (props.autoPlay) setPlaying(true);
  }, [drill.id, props.autoPlay]);

  // Editing resets playback so the board shows the step being edited.
  useEffect(() => {
    if (editable) { setPlaying(false); setT(0); }
  }, [editable, step, drill.lines.length]);

  const animating = playing || t > 0;
  const curStep = useMemo(() => {
    if (!animating) return editable ? step : -1;
    let i = 0;
    timeline.steps.forEach((s, k) => { if (t >= s.start) i = k; });
    return i;
  }, [animating, t, timeline, editable, step]);

  const state: State = animating
    ? timeline.frameAt(t)
    : editable
      ? timeline.states[Math.min(step, timeline.states.length - 1)]
      : timeline.states[0];

  const tokenPos = (tk: Token): P => {
    if (drag?.kind === 'move' && drag.what === 'token' && drag.id === tk.id) return drag.at;
    return state.tokens[tk.id] ?? [tk.x, tk.y];
  };
  const objPos = (o: RinkObject): P => {
    if (drag?.kind === 'move' && drag.what === 'object' && drag.id === o.id) return drag.at;
    if (o.kind === 'puck' && state.pucks[o.id]) return state.pucks[o.id];
    return [o.x, o.y];
  };

  const lineOpacity = (l: DrillLine) => {
    if (curStep < 0) return 1;
    if (l.step === curStep) return 1;
    return animating ? (l.step < curStep ? 0.3 : 0.18) : 0.25;
  };

  // ----- editing -----
  const toFeet = (e: { clientX: number; clientY: number }): P => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const m = svg.getScreenCTM();
    if (!m) return [0, 0];
    const r = pt.matrixTransform(m.inverse());
    return [r.x, r.y];
  };

  const stepState = timeline.states[Math.min(step, timeline.states.length - 1)];

  const hit = (p: P): Selection => {
    for (const tk of [...drill.tokens].reverse()) if (dist(p, stepState.tokens[tk.id] ?? [tk.x, tk.y]) < 3.8) return { type: 'token', id: tk.id };
    for (const o of [...drill.objects].reverse()) {
      const op = o.kind === 'puck' ? stepState.pucks[o.id] ?? [o.x, o.y] : [o.x, o.y] as P;
      if (dist(p, op) < (o.kind === 'net' ? 4 : 2.6)) return { type: 'object', id: o.id };
    }
    const lines = [...drill.lines].sort((a, b) => (a.step === step ? -1 : 0) - (b.step === step ? -1 : 0));
    for (const l of lines) if (distToPath(p, smooth(l.pts)) < 1.8) return { type: 'line', id: l.id };
    return null;
  };

  const commit = (d: Drill) => props.onChange?.(d);

  const removeItem = (s: NonNullable<Selection>) => {
    if (s.type === 'token') commit({ ...drill, tokens: drill.tokens.filter((x) => x.id !== s.id), lines: drill.lines.filter((l) => l.actor !== s.id) });
    else if (s.type === 'object') commit({ ...drill, objects: drill.objects.filter((x) => x.id !== s.id), lines: drill.lines.map((l) => (l.puck === s.id ? { ...l, puck: undefined } : l)) });
    else commit({ ...drill, lines: drill.lines.filter((x) => x.id !== s.id) });
    props.onSelect?.(null);
  };

  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (!editable || animating) return;
    const p = toFeet(e);
    if (tool === 'select') {
      const h = hit(p);
      props.onSelect?.(h);
      if (h && h.type !== 'line') {
        const item = h.type === 'token' ? drill.tokens.find((x) => x.id === h.id)! : drill.objects.find((x) => x.id === h.id)!;
        // Only the starting spot is draggable; it is what step 1 shows.
        if (step === 0) {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          setDrag({ kind: 'move', what: h.type, id: h.id, from: [item.x, item.y], at: [item.x, item.y] });
        } else props.onMessage?.('Go to step 1 to move starting spots.');
      }
      return;
    }
    if (tool === 'erase') {
      const h = hit(p);
      if (h) removeItem(h);
      return;
    }
    if (!insideRink(p[0], p[1], 1)) return;
    if (tool === 'player' || tool === 'opponent' || tool === 'goalie' || tool === 'coach') {
      const [x, y] = clampToIce(p);
      const tk: Token = { id: uid('t'), kind: tool, label: nextLabel(drill, tool), x: round(x), y: round(y) };
      commit({ ...drill, tokens: [...drill.tokens, tk] });
      props.onSelect?.({ type: 'token', id: tk.id });
      return;
    }
    if (tool === 'puck' || tool === 'cone' || tool === 'net' || tool === 'tire' || tool === 'pucks') {
      const [x, y] = clampToIce(p);
      const o: RinkObject = { id: uid('o'), kind: tool, x: round(x), y: round(y), ...(tool === 'net' ? { rot: x < 100 ? 180 : 0 } : {}) };
      commit({ ...drill, objects: [...drill.objects, o] });
      return;
    }
    // a line tool
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDrag({ kind: 'stroke', line: tool, pts: [p] });
  };

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!drag) return;
    const p = toFeet(e);
    if (drag.kind === 'move') setDrag({ ...drag, at: clampToIce(p) });
    else {
      const lastP = drag.pts[drag.pts.length - 1];
      if (dist(p, lastP) > 0.6 && insideRink(p[0], p[1], 0.5)) setDrag({ ...drag, pts: [...drag.pts, p] });
    }
  };

  const onUp = () => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    if (d.kind === 'move') {
      const at: P = [round(d.at[0]), round(d.at[1])];
      if (dist(at, d.from) < 0.3) return;
      if (d.what === 'token') {
        commit({
          ...drill,
          tokens: drill.tokens.map((x) => (x.id === d.id ? { ...x, x: at[0], y: at[1] } : x)),
          // drag the start of this player's first lines along with them
          lines: drill.lines.map((l) => (l.actor === d.id && dist(l.pts[0], d.from) < 1 ? { ...l, pts: [at, ...l.pts.slice(1)] } : l)),
        });
      } else {
        commit({
          ...drill,
          objects: drill.objects.map((x) => (x.id === d.id ? { ...x, x: at[0], y: at[1] } : x)),
          lines: drill.lines.map((l) => (!MOVE_KINDS.includes(l.kind) && dist(l.pts[0], d.from) < 1 ? { ...l, pts: [at, ...l.pts.slice(1)] } : l)),
        });
      }
      return;
    }
    // stroke → line
    const raw = d.pts;
    let len = 0;
    for (let i = 1; i < raw.length; i++) len += dist(raw[i], raw[i - 1]);
    if (len < 3) return;
    const isMove = MOVE_KINDS.includes(d.line);
    let eps = isMove ? 1.2 : 2.5;
    let pts = simplify(raw, eps);
    while (pts.length > 8) { eps *= 1.4; pts = simplify(raw, eps); }
    pts = pts.map((q) => [round(q[0]), round(q[1])] as P);
    const line: DrillLine = { id: uid('l'), kind: d.line, step, pts };
    if (isMove) {
      let best: string | undefined, bd = 6;
      for (const [id, q] of Object.entries(stepState.tokens)) { const dd = dist(q, raw[0]); if (dd < bd) { bd = dd; best = id; } }
      if (!best) { props.onMessage?.('Start a skating line on a player.'); return; }
      line.actor = best;
      line.pts[0] = [round(stepState.tokens[best][0]), round(stepState.tokens[best][1])];
    } else {
      let best: string | undefined, bd = 8;
      for (const [id, q] of Object.entries(stepState.pucks)) { const dd = dist(q, raw[0]); if (dd < bd) { bd = dd; best = id; } }
      if (best) line.pts[0] = [round(stepState.pucks[best][0]), round(stepState.pucks[best][1])];
      else props.onMessage?.('Drop a puck where the pass starts so it animates.');
      // land passes on a teammate's stick
      const end = line.pts[line.pts.length - 1];
      for (const q of Object.values(stepState.tokens)) if (dist(q, end) < 4) { line.pts[line.pts.length - 1] = [round(q[0]), round(q[1])]; break; }
    }
    commit({ ...drill, lines: [...drill.lines, line] });
  };

  // ----- render -----
  const markings = useMemo(() => rinkMarkup(theme), [theme]);
  const geoms = useMemo(() => new Map(drill.lines.map((l) => [l.id, lineGeometry(l)])), [drill.lines]);
  const stroke = drag?.kind === 'stroke' ? drag : null;
  const stepLabel = curStep >= 0 ? drill.steps[curStep] : '';

  return (
    <div className={'board' + (props.big ? ' board-big' : '')}>
      <div className="board-ice">
        <svg
          ref={svgRef}
          viewBox={viewBox(area)}
          className={editable && !animating ? 'editing tool-' + tool : ''}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={() => setDrag(null)}
          role="img"
          aria-label={`Diagram: ${drill.name}`}
        >
          <g dangerouslySetInnerHTML={{ __html: markings }} />
          {drill.lines.map((l) => {
            const g = geoms.get(l.id)!;
            const col = lineColor(l.kind, theme);
            const sel = selection?.type === 'line' && selection.id === l.id;
            return (
              <g key={l.id} opacity={lineOpacity(l)}>
                {sel && g.paths.map((p, i) => <path key={'h' + i} d={p.d} fill="none" stroke="#FFD34D" strokeWidth={2.6} strokeLinecap="round" />)}
                {g.paths.map((p, i) => (
                  <path key={i} d={p.d} fill="none" stroke={col} strokeWidth={p.w} strokeDasharray={p.dash} strokeLinecap="round" strokeLinejoin="round" />
                ))}
                {g.head && <polygon points={g.head} fill={col} />}
                {g.stop && <path d={g.stop} stroke={col} strokeWidth={0.9} />}
              </g>
            );
          })}
          {stroke && <path d={'M' + stroke.pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L')} fill="none" stroke={lineColor(stroke.line, theme)} strokeWidth={0.7} strokeDasharray={stroke.line === 'pass' ? '1.8 1.3' : undefined} strokeLinecap="round" />}
          {drill.objects.map((o) => {
            const [x, y] = objPos(o);
            const sel = selection?.type === 'object' && selection.id === o.id;
            return (
              <g key={o.id}>
                {sel && <circle cx={x} cy={y} r={3.2} fill="none" stroke="#FFB800" strokeWidth={0.8} />}
                <g dangerouslySetInnerHTML={{ __html: objectMarkup({ ...o, x, y }, theme) }} />
              </g>
            );
          })}
          {drill.tokens.map((tk) => {
            const [x, y] = tokenPos(tk);
            const c = tokenColors(tk, theme);
            const sel = selection?.type === 'token' && selection.id === tk.id;
            return (
              <g key={tk.id} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
                {sel && <circle r={4.8} fill="none" stroke="#FFB800" strokeWidth={0.9} />}
                <circle r={3.4} fill={c.fill} stroke={c.stroke} strokeWidth={0.6} />
                <text textAnchor="middle" y={1.15} fontSize={tk.label.length > 2 ? 2.5 : 3.1} fontWeight={700} fill={c.ink} style={{ pointerEvents: 'none' }}>
                  {tk.label}
                </text>
              </g>
            );
          })}
        </svg>
        {animating && stepLabel && controls !== 'none' && (
          <div className="board-caption">
            <b>{curStep + 1}</b> {stepLabel}
          </div>
        )}
      </div>
      {controls !== 'none' && (
        <div className="board-controls">
          <button className="btn btn-dark btn-play" onClick={() => { if (t >= timeline.total) setT(0); setPlaying(!playing); }} aria-label={playing ? 'Pause' : 'Play drill'}>
            <Icon name={playing ? 'pause' : 'play'} />
            {controls === 'full' && <span>{playing ? 'Pause' : t >= timeline.total ? 'Replay' : 'Play'}</span>}
          </button>
          <input
            className="scrub"
            type="range"
            min={0}
            max={timeline.total}
            step={0.01}
            value={Math.min(t, timeline.total)}
            onChange={(e) => { setPlaying(false); setT(Number(e.target.value)); }}
            aria-label="Scrub through the drill"
          />
          {controls === 'full' && (
            <>
              <button className="btn btn-ghost btn-sm" onClick={() => { setPlaying(false); setT(0); }} aria-label="Back to start">
                <Icon name="restart" />
              </button>
              <button className="btn btn-ghost btn-sm speed" onClick={() => setSpeed(speed === 1 ? 0.5 : speed === 0.5 ? 2 : 1)} aria-label="Playback speed">
                {speed}×
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function round(v: number) {
  return Math.round(v * 2) / 2;
}
