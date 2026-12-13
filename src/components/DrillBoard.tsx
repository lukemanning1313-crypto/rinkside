import { Photo, photoOnly } from './DrillPhoto.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as RPointerEvent } from 'react';
import type { Drill, DrillLine, IceArea, LineKind, ObjectKind, P, RinkObject, Token, TokenKind } from '../model/types.ts';
import { MOVE_KINDS } from '../model/types.ts';
import { buildTimeline } from '../model/sim.ts';
import type { State } from '../model/sim.ts';
import { lineColor, lineGeometry, objectMarkup, rinkMarkup, teamTheme, tokenColors } from '../model/render.ts';
import type { Theme } from '../model/render.ts';
import { turn, useSide, useTurned } from '../store/side.ts';
import { insideRink, viewBox } from '../model/rink.ts';
import { dist, distToPath, simplify, smooth } from '../model/geometry.ts';
import { uid } from '../store/store.tsx';
import { Icon } from './Icon.tsx';

export type Tool = 'select' | 'erase' | TokenKind | ObjectKind | LineKind;
export type Selection = { type: 'token' | 'object' | 'line'; id: string } | null;

/** A marker stroke on top of the drawing. Never part of the drill. */
export interface Ink { color: string; pts: P[] }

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
  /** Drawing from where a player ends up moves on to the next step. */
  onStep?: (step: number) => void;
  controls?: 'full' | 'mini' | 'none';
  autoPlay?: boolean;
  loop?: boolean;
  big?: boolean;
  /** Stand the rink on end, net at the top: for a phone or tablet held upright. */
  upright?: boolean;
  ink?: Ink[];
  /** Marker in hand: dragging draws instead of anything else. */
  pen?: string;
  onInk?: (i: Ink) => void;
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

function closest(spots: Record<string, P>, p: P, within: number): { id: string; d: number } | undefined {
  let best: { id: string; d: number } | undefined;
  for (const [id, q] of Object.entries(spots)) { const d = dist(q, p); if (d < (best?.d ?? within)) best = { id, d }; }
  return best;
}

export function nextLabel(drill: Drill, kind: TokenKind): string {
  const used = new Set(drill.tokens.map((t) => t.label));
  if (kind === 'goalie') return used.has('G') ? 'G2' : 'G';
  if (kind === 'coach') return used.has('C') ? 'C2' : 'C';
  const prefix = kind === 'opponent' ? 'X' : '';
  for (let i = 1; i < 60; i++) if (!used.has(prefix + i)) return prefix + i;
  return prefix + '?';
}

export function DrillBoard(props: Props) {
  return photoOnly(props.drill) && !props.editable ? <div className="photo-board"><Photo k={props.drill.photo!} alt={`Photo of ${props.drill.name}`} /></div> : <Board {...props} />;
}

function Board(props: Props) {
  const flipped = useTurned(props.drill.id);
  const shown = useSide(props.drill);
  const drill = props.editable ? props.drill : shown;
  const { editable = false, tool = 'select', step = 0, selection = null, controls = 'full' } = props;
  const area = props.area ?? drill.ice;
  const theme: Theme = useMemo(() => teamTheme(props.accent), [props.accent]);
  const timeline = useMemo(() => buildTimeline(drill), [drill]);
  const svgRef = useRef<SVGSVGElement>(null);
  const iceRef = useRef<SVGGElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [drag, setDrag] = useState<Drag>(null);
  const [wet, setWet] = useState<P[] | null>(null);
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
    const m = (iceRef.current ?? svg).getScreenCTM();
    if (!m) return [0, 0];
    const r = pt.matrixTransform(m.inverse());
    return [r.x, r.y];
  };

  const stepState = timeline.states[Math.min(step, timeline.states.length - 1)];
  const afterState = timeline.states[Math.min(step + 1, timeline.states.length - 1)];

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

  /** The finger that's drawing. A palm or a second hand on the glass is ignored. */
  const finger = useRef<number | null>(null);
  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if ((wet || drag) && e.pointerId !== finger.current) return;
    finger.current = e.pointerId;
    if (props.pen) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setPlaying(false);
      setWet([toFeet(e)]);
      return;
    }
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
    if (e.pointerId !== finger.current) return;
    if (wet) {
      const p = toFeet(e);
      if (dist(p, wet[wet.length - 1]) > 0.5) setWet([...wet, p]);
      return;
    }
    if (!drag) return;
    const p = toFeet(e);
    if (drag.kind === 'move') setDrag({ ...drag, at: clampToIce(p) });
    else {
      const lastP = drag.pts[drag.pts.length - 1];
      if (dist(p, lastP) > 0.6 && insideRink(p[0], p[1], 0.5)) setDrag({ ...drag, pts: [...drag.pts, p] });
    }
  };

  const onUp = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.pointerId !== finger.current) return;
    if (wet) {
      // a tap leaves a dot
      const pts = wet.length > 1 ? smooth(simplify(wet, 0.3)) : [wet[0], [wet[0][0] + 0.01, wet[0][1]] as P];
      props.onInk?.({ color: props.pen ?? '#1D2433', pts });
      setWet(null);
      return;
    }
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
      const busy = new Set(drill.lines.filter((l) => l.step === step).map((l) => l.actor));
      let best = closest(stepState.tokens, raw[0], 6);
      const onward = closest(afterState.tokens, raw[0], 6);
      // Drawing from the end of someone's route means "and then": it belongs to the next step.
      if (onward && busy.has(onward.id) && (!best || onward.d < best.d)) { best = onward; line.step = step + 1; }
      if (!best) { props.onMessage?.('Start a skating line on a player.'); return; }
      const from = (line.step > step ? afterState : stepState).tokens[best.id];
      line.actor = best.id;
      line.pts[0] = [round(from[0]), round(from[1])];
    } else {
      const moved = (id: string) => { const a = stepState.pucks[id], b = afterState.pucks[id]; return !!a && !!b && dist(a, b) > 1; };
      const now = closest(stepState.pucks, raw[0], 8);
      const onward = closest(afterState.pucks, raw[0], 8);
      if (onward && moved(onward.id) && (!now || onward.d < now.d)) line.step = step + 1;
      const st = line.step > step ? afterState : stepState;
      const best = line.step > step ? onward : now;
      if (best) line.pts[0] = [round(st.pucks[best.id][0]), round(st.pucks[best.id][1])];
      // land passes on a teammate's stick
      const end = line.pts[line.pts.length - 1];
      const catchers = line.kind === 'pass' ? [...Object.values(st.tokens), ...Object.values(afterState.tokens)] : [];
      for (const q of catchers) if (dist(q, end) < 4) { line.pts[line.pts.length - 1] = [round(q[0]), round(q[1])]; break; }
    }
    // Nobody had a puck there? Put one down, so what was drawn plays.
    const objects = [...drill.objects];
    if (line.kind !== 'skate' && line.kind !== 'backward') {
      const pucks = (line.step > step ? afterState : stepState).pucks;
      if (!closest(pucks, line.pts[0], isMove ? 7 : 8)) objects.push({ id: uid('o'), kind: 'puck', x: round(line.pts[0][0] + (isMove ? 2 : 0)), y: round(line.pts[0][1] + (isMove ? 1 : 0)) });
    }
    const steps = line.step < drill.steps.length ? drill.steps : [...drill.steps, `Step ${line.step + 1}`];
    commit({ ...drill, objects, steps, lines: [...drill.lines, line] });
    if (line.step !== step) props.onStep?.(line.step);
  };

  // ----- render -----
  const [vx, vy, vw, vh] = viewBox(area).split(' ').map(Number);
  const up = !!props.upright;
  const shape = up ? vh / vw : vw / vh;
  /** Keeps letters and cones the right way up when the rink is standing on end. */
  const level = up ? 'rotate(90)' : undefined;
  const markings = useMemo(() => rinkMarkup(theme), [theme]);
  const geoms = useMemo(() => new Map(drill.lines.map((l) => [l.id, lineGeometry(l)])), [drill.lines]);
  const stroke = drag?.kind === 'stroke' ? drag : null;

  return (
    <div className={'board' + (props.big ? ' board-big' : '')}>
      <div className="board-ice">
        <svg
          ref={svgRef}
          viewBox={up ? `${vy} ${-(vx + vw)} ${vh} ${vw}` : viewBox(area)}
          style={{ ['--ar' as string]: shape }}
          className={props.pen ? 'editing pen' : editable && !animating ? 'editing tool-' + tool : ''}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={(e) => { if (e.pointerId !== finger.current) return; setDrag(null); setWet(null); }}
          role="img"
          aria-label={`Diagram: ${drill.name}`}
        >
          <g ref={iceRef} transform={up ? 'rotate(-90)' : undefined}>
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
                <g transform={up && o.kind === 'cone' ? `rotate(90 ${x} ${y})` : undefined} dangerouslySetInnerHTML={{ __html: objectMarkup({ ...o, x, y }, theme) }} />
              </g>
            );
          })}
          {editable && !animating && drill.tokens.map((tk) => {
            // where this player ends up: the next line starts here
            const a = stepState.tokens[tk.id], b = afterState.tokens[tk.id];
            if (!a || !b || dist(a, b) < 2) return null;
            return <circle key={'end' + tk.id} cx={b[0]} cy={b[1]} r={3.4} fill={tokenColors(tk, theme).fill} fillOpacity={0.14} stroke={tokenColors(tk, theme).stroke} strokeWidth={0.5} strokeDasharray="1.3 1" />;
          })}
          {drill.tokens.map((tk) => {
            const [x, y] = tokenPos(tk);
            const c = tokenColors(tk, theme);
            const sel = selection?.type === 'token' && selection.id === tk.id;
            return (
              <g key={tk.id} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
                {sel && <circle r={4.8} fill="none" stroke="#FFB800" strokeWidth={0.9} />}
                <circle r={3.4} fill={c.fill} stroke={c.stroke} strokeWidth={0.6} />
                <text transform={level} textAnchor="middle" y={1.15} fontSize={tk.label.length > 2 ? 2.5 : 3.1} fontWeight={700} fill={c.ink} style={{ pointerEvents: 'none' }}>
                  {tk.label}
                </text>
              </g>
            );
          })}
          {[...(props.ink ?? []), ...(wet ? [{ color: props.pen ?? '#1D2433', pts: wet }] : [])].map((k, i) => (
            <path key={'ink' + i} d={'M' + k.pts.map((p) => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L')} fill="none" stroke={k.color} strokeWidth={1.1} strokeLinecap="round" strokeLinejoin="round" style={{ pointerEvents: 'none' }} />
          ))}
          </g>
        </svg>
      </div>
      {controls !== 'none' && drill.steps.length > 0 && (
        // Under the ice, never on it. Every step is laid out in the same spot so the box doesn't change size as the drill plays.
        <div className="board-caption" aria-live="off">
          {drill.steps.map((s, i) => (
            <span key={i} className={i === Math.max(0, curStep) ? 'on' : ''} aria-hidden={i !== Math.max(0, curStep)}><b>{i + 1}</b>{s}</span>
          ))}
        </div>
      )}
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
              <button className="btn btn-ghost btn-sm to-start" onClick={() => { setPlaying(false); setT(0); }} aria-label="Back to start">
                <Icon name="restart" />
              </button>
              <button className="btn btn-ghost btn-sm speed" onClick={() => setSpeed(speed === 1 ? 0.5 : speed === 0.5 ? 2 : 1)} aria-label="Playback speed">
                {speed}×
              </button>
            </>
          )}
          {!editable && (
            <button className={'btn btn-ghost btn-sm flip' + (flipped ? ' on' : '')} onClick={() => turn(drill.id)} aria-pressed={flipped} aria-label="Run it from the other side" title="Run it from the other side">
              <Icon name="flip" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function round(v: number) {
  return Math.round(v * 2) / 2;
}
