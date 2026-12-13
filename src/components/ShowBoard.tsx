import { photoOnly } from './DrillPhoto.tsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Drill, IceArea } from '../model/types.ts';
import { VIEWS } from '../model/rink.ts';
import { DrillBoard } from './DrillBoard.tsx';
import type { Ink, Tool } from './DrillBoard.tsx';
import { ToolGlyph } from './ToolGlyph.tsx';
import { Icon } from './Icon.tsx';

const INKS = [{ id: 'Black', c: '#1D2433' }, { id: 'Blue', c: '#1F4FD8' }, { id: 'Red', c: '#D7263D' }];
const MAGNETS: { id: Tool; label: string }[] = [{ id: 'player', label: 'Player' }, { id: 'opponent', label: 'Opponent' }, { id: 'goalie', label: 'Goalie' }, { id: 'puck', label: 'Puck' }, { id: 'cone', label: 'Cone' }];

const cleanIce = (ice: IceArea): Drill => ({
  id: 'whiteboard', name: 'Whiteboard', summary: '', category: 'systems', ages: [], level: 'core', minutes: 0, ice, players: { min: 1, max: 1 }, goalies: 0,
  equipment: [], coachingPoints: [], progressions: [], steps: [''], tokens: [], objects: [], lines: [], tags: [], source: 'custom',
});

interface Sheet { board: Drill; ink: Ink[] }
// The whiteboard keeps what's on it until it's wiped or the app is closed, like the real one.
let kept: Sheet = { board: cleanIce('half'), ink: [] };

// Hold the tablet up to the group: the drill as big as it goes, playing on a loop, with a marker to draw on it. Or clean ice.
export function ShowBoard({ drill, accent, onClose }: { drill?: Drill; accent: string; onClose: () => void }) {
  const [clean, setClean] = useState(!drill);
  const [pen, setPen] = useState<string | undefined>(drill ? undefined : INKS[0].c);
  const [tool, setTool] = useState<Tool>('select');
  const [ink, setInk] = useState<Ink[]>([]);
  const [sheet, setSheet] = useState<Sheet>(kept);
  const past = useRef<Sheet[]>([]);
  const [tall, setTall] = useState(() => window.matchMedia('(orientation: portrait)').matches);
  useEffect(() => {
    const m = window.matchMedia('(orientation: portrait)');
    const on = () => setTall(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  const upright = (ice: IceArea) => tall && (ice === 'full' || ice === 'half');

  useEffect(() => { kept = sheet; }, [sheet]);
  useEffect(() => {
    // The phone's back button puts the board away and leaves whatever was under it open.
    history.pushState({ rinksideShow: true }, '');
    const pop = () => onClose();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('popstate', pop);
    window.addEventListener('keydown', k, true);
    return () => { window.removeEventListener('popstate', pop); window.removeEventListener('keydown', k, true); };
  }, []);
  const close = () => history.back();

  const put = (s: Sheet) => { past.current = [...past.current.slice(-60), sheet]; setSheet(s); };
  const undo = () => {
    if (!clean) return setInk(ink.slice(0, -1));
    const s = past.current.pop();
    if (s) setSheet(s);
  };
  const wipe = () => (clean ? put({ board: cleanIce(sheet.board.ice), ink: [] }) : setInk([]));
  const marked = clean ? sheet.ink.length + sheet.board.tokens.length + sheet.board.objects.length > 0 : ink.length > 0;
  const swap = () => { setClean(!clean); setTool('select'); setPen(clean ? undefined : INKS[0].c); };

  return createPortal(
    <div className={"show" + (clean ? " clean" : "")} role="dialog" onClick={(e) => e.stopPropagation()} aria-label={clean ? 'Whiteboard' : `${drill!.name}, full screen`}>
      <div className="show-head">
        <h1>{clean ? 'Whiteboard' : drill!.name}</h1>
        {drill && <button className="btn" onClick={swap}><Icon name={clean ? 'left' : 'rink'} size={18} />{clean ? 'Back to the drill' : 'Clean ice'}</button>}
        <button className="btn" onClick={close}><Icon name="x" /><span className="hide-sm">Close</span></button>
      </div>
      {clean
        ? <DrillBoard key="clean" upright={upright(sheet.board.ice)} drill={sheet.board} accent={accent} editable tool={tool} controls="none" onChange={(board) => put({ ...sheet, board })} ink={sheet.ink} pen={pen} onInk={(i) => put({ ...sheet, ink: [...sheet.ink, i] })} />
        : <DrillBoard key="drill" upright={upright(drill!.ice)} drill={drill!} accent={accent} autoPlay loop ink={ink} pen={pen} onInk={(i) => setInk([...ink, i])} />}
      {(clean || !photoOnly(drill!)) && <div className="show-tools" role="toolbar" aria-label="Markers">
        <button className={'tool' + (!pen && tool === 'select' ? ' on' : '')} onClick={() => { setPen(undefined); setTool('select'); }} aria-pressed={!pen && tool === 'select'} aria-label={clean ? 'Move things' : 'Put the marker down'} title={clean ? 'Move things' : 'Put the marker down'}><ToolGlyph tool="select" accent={accent} /></button>
        {INKS.map((k) => (
          <button key={k.id} className={'tool pen-pick' + (pen === k.c ? ' on' : '')} onClick={() => setPen(k.c)} aria-pressed={pen === k.c} aria-label={`${k.id} marker`} title={`${k.id} marker`}><Icon name="marker" size={24} /><i style={{ background: k.c }} /></button>
        ))}
        {clean && <span className="show-magnets">{MAGNETS.map((m) => (
          <button key={m.id} className={'tool' + (!pen && tool === m.id ? ' on' : '')} onClick={() => { setPen(undefined); setTool(m.id); }} aria-pressed={!pen && tool === m.id} aria-label={m.label} title={m.label}><ToolGlyph tool={m.id} accent={accent} /></button>
        ))}</span>}
        {clean && (
          <select value={sheet.board.ice} onChange={(e) => put({ ...sheet, board: { ...sheet.board, ice: e.target.value as IceArea } })} aria-label="Ice area">
            {(Object.keys(VIEWS) as IceArea[]).map((a) => <option key={a} value={a}>{VIEWS[a].label}</option>)}
          </select>
        )}
        <span className="show-wipe">
          <button className="btn btn-ghost btn-icon" onClick={undo} disabled={clean ? !past.current.length : !ink.length} aria-label="Undo"><Icon name="undo" /></button>
          <button className="btn" onClick={wipe} disabled={!marked}>Wipe</button>
        </span>
      </div>}
    </div>,
    document.body,
  );
}
