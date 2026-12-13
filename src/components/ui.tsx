import { Photo, photoOnly } from './DrillPhoto.tsx';
import { ageName } from '../model/region.ts';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { Category, Drill, DrillStyle, IceArea, PlanDay, PlanFormat } from '../model/types.ts';
import { groupsLabel, stationCount } from '../model/stations.ts';
import { CATEGORIES, LEVELS } from '../model/types.ts';
import { drillSvg, teamTheme } from '../model/render.ts';
import { VIEWS } from '../model/rink.ts';
import type { DrillRecord } from '../model/history.ts';
import { Icon } from './Icon.tsx';

export const catInfo = (c: Category) => CATEGORIES.find((x) => x.id === c) ?? CATEGORIES[0];

export function CatTag({ c }: { c: Category }) {
  const info = catInfo(c);
  return (
    <span className="tag" style={{ background: info.color + '1A', color: shade(info.color) }}>
      {info.label}
    </span>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className="tag">{children}</span>;
}

export function ageRange(d: Drill): string {
  if (d.ages.length === 7) return 'All ages';
  if (d.ages.length === 1) return ageName(d.ages[0]);
  return `${ageName(d.ages[0])}–${ageName(d.ages[d.ages.length - 1])}`;
}

export const levelLabel = (d: Drill) => LEVELS.find((l) => l.id === d.level)?.label ?? '';

/** "12 skaters + 1 goalie" */
export function groupLabel(players: number, goalies?: number): string {
  return `${players} skater${players === 1 ? '' : 's'}${goalies ? ` + ${goalies} goalie${goalies === 1 ? '' : 's'}` : goalies === 0 ? ', no goalie' : ''}`;
}

export function GoaliePick({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return <Segmented<string> label="Goalies" value={String(Math.min(2, value))} onChange={(v) => onChange(Number(v))} options={[{ id: '0', label: 'None' }, { id: '1', label: '1' }, { id: '2', label: '2' }]} />;
}

export function StylePick({ value, onChange }: { value: DrillStyle; onChange: (s: DrillStyle) => void }) {
  return <Segmented<DrillStyle> label="Kind of drills" value={value} onChange={onChange} options={[{ id: 'simple', label: 'Keep it simple' }, { id: 'mix', label: 'A mix' }, { id: 'advanced', label: 'Push them' }]} />;
}

/** One group, or small groups rotating. Says what that means for this many kids. */
const DAYS: { id: PlanDay | 'regular'; label: string; hint: string }[] = [
  { id: 'regular', label: 'Regular', hint: 'Warm-up, skating, skills, games.' },
  { id: 'pregame', label: 'Day before a game', hint: 'Quick and crisp. Touches, shots and a short game. No battles, fresh legs.' },
  { id: 'games', label: 'All games', hint: 'Warm up, then small-area games until the buzzer. Good after a hard week.' },
  { id: 'hard', label: 'Battle day', hint: 'Legs, 1-on-1s and games with a winner.' },
];

/** What kind of practice the day calls for. */
export function DayPick({ value, onChange }: { value?: PlanDay; onChange: (d?: PlanDay) => void }) {
  const cur = DAYS.find((d) => d.id === (value ?? 'regular'))!;
  return (
    <>
      <div className="chips">
        {DAYS.map((d) => <button key={d.id} type="button" className={'chip' + (d === cur ? ' on' : '')} aria-pressed={d === cur} onClick={() => onChange(d.id === 'regular' ? undefined : d.id)}>{d.label}</button>)}
      </div>
      <span className="pick-note">{cur.hint}</span>
    </>
  );
}

export function FormatPick({ value, onChange, players, ice }: { value: PlanFormat; onChange: (f: PlanFormat) => void; players: number; ice: IceArea }) {
  const n = stationCount(players, ice);
  return (
    <>
      <Segmented<PlanFormat> label="How you run it" value={value} onChange={onChange} options={[{ id: 'group', label: 'Everyone together' }, { id: 'stations', label: 'Stations' }]} />
      {value === 'stations' && <span className="pick-note">{n > 1 ? `${groupsLabel(players, n)}, rotating through ${n} stations. Warm-up and the last game are together.` : 'Needs at least 8 skaters and half ice. Until then, everyone stays together.'}</span>}
    </>
  );
}

export function DrillThumb({ drill, accent }: { drill: Drill; accent: string }) {
  const html = useMemo(() => drillSvg(drill, { theme: teamTheme(accent) }), [drill, accent]);
  if (photoOnly(drill)) return <div className="thumb"><Photo k={drill.photo!} alt="" /></div>;
  return <div className="thumb" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function DrillMeta({ d }: { d: Drill }) {
  return (
    <div className="meta-row">
      <CatTag c={d.category} />
      <Tag>{levelLabel(d)}</Tag>
      <Tag>{ageRange(d)}</Tag>
      <Tag>{d.minutes} min</Tag>
      <Tag>{VIEWS[d.ice].label}</Tag>
      <Tag>{d.players.min === d.players.max ? d.players.min : `${d.players.min}–${d.players.max}`} skaters</Tag>
      {d.goalies > 0 && <Tag>{d.goalies === 1 ? '1 goalie' : `${d.goalies} goalies`}{d.noGoalie ? ', or none' : ''}</Tag>}
    </div>
  );
}

/** "You've run this 3 times, last Nov 12. Loved it twice." */
export function HistoryLine({ r }: { r?: DrillRecord }) {
  if (!r) return null;
  const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
  return (
    <span className="history">
      <Icon name={r.hits > r.flops ? 'star' : 'clock'} size={14} filled={r.hits > r.flops} />
      Run {times(r.runs)}, last {fmtDate(r.last)}{r.hits ? `. Loved it ${times(r.hits)}` : ''}{r.flops ? `. Flopped ${times(r.flops)}` : ''}
    </span>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className={'modal' + (wide ? ' modal-wide' : '')} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close">
            <Icon name="x" />
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} className={o.id === value ? 'on' : ''} onClick={() => onChange(o.id)} aria-pressed={o.id === value}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ value, onChange, min = 1, max = 60, step = 1, suffix }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number; suffix?: string }) {
  return (
    <div className="stepper">
      <button className="btn btn-ghost btn-icon" onClick={() => onChange(Math.max(min, value - step))} aria-label="Less">
        <Icon name="minus" size={16} />
      </button>
      <span>
        {value}
        {suffix}
      </span>
      <button className="btn btn-ghost btn-icon" onClick={() => onChange(Math.min(max, value + step))} aria-label="More">
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

export interface ToastAction { label: string; run: () => void }
let toastFn: ((m: string, a?: ToastAction) => void) | null = null;
export function toast(m: string, action?: ToastAction) {
  toastFn?.(m, action);
}
export function ToastHost() {
  const [msg, setMsg] = useState<{ m: string; a?: ToastAction } | null>(null);
  useEffect(() => {
    let timer: number | undefined;
    toastFn = (m, a) => {
      setMsg({ m, a });
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMsg(null), a ? 6000 : 2600);
    };
    return () => { toastFn = null; };
  }, []);
  return msg ? <div className="toast" role="status">{msg.m}{msg.a && <button onClick={() => { msg.a!.run(); setMsg(null); }}>{msg.a.label}</button>}</div> : null;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name="rink" size={36} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 24-hour clock where the device uses one (most of Europe), AM/PM where it doesn't. */
const H12 = (() => { try { return new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 ?? true; } catch { return true; } })();

/** A practice time for a heading or card: "5:00 PM" or "17:00". */
export function fmtTime(hhmm: string): string {
  const pm = Number(hhmm.split(':')[0]) % 24 >= 12;
  return H12 ? `${addMinutes(hhmm, 0)} ${pm ? 'PM' : 'AM'}` : addMinutes(hhmm, 0);
}

/** Clock time some minutes after the start, without AM/PM (for lists inside one practice). */
export function addMinutes(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(':').map(Number);
  const t = h * 60 + m + mins;
  const hh = Math.floor(t / 60) % 24;
  const mm = t % 60;
  if (!H12) return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${String(mm).padStart(2, '0')}`;
}

/** A little calendar page: Tue / 15 / Dec. */
export function DateTile({ iso }: { iso: string }) {
  const d = new Date(iso + 'T12:00:00');
  const part = (o: Intl.DateTimeFormatOptions) => d.toLocaleDateString(undefined, o);
  return <div className="plan-date"><span>{part({ weekday: 'short' })}</span><b>{d.getDate()}</b><span>{part({ month: 'short' })}</span></div>;
}

export function fmtDate(iso: string): string {
  const d = new Date(iso + 'T12:00:00');
  // another season's date needs its year
  if (Math.abs(d.getTime() - Date.now()) > 200 * 86400000) return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function shade(hex: string) {
  // darken a category color for text on its tint
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * 0.72), g = Math.round(((n >> 8) & 255) * 0.72), b = Math.round((n & 255) * 0.72);
  return `rgb(${r},${g},${b})`;
}
