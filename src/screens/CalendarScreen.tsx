import { useState } from 'react';
import type { Plan, Season, SeasonGame } from '../model/types.ts';
import { addDays, dayOfWeek, today } from '../model/dates.ts';
import { wasRun } from '../model/history.ts';
import { drillIds } from '../model/stations.ts';
import { openSlots, seasonOn, weekFor } from '../model/season.ts';
import type { Slot } from '../model/season.ts';
import { defaultAgeNames } from '../model/region.ts';
import { useStore } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { Icon } from '../components/Icon.tsx';
import { catInfo, fmtDate, fmtTime, groupLabel, toast } from '../components/ui.tsx';
import { BuildDialog, MiniBar, PracticesHead, planMinutes, useBuildSlot } from './PlansScreen.tsx';

// The month at a glance: practices, games, open ice and breaks. Tap a day to see it, plan it or put a game on it.
interface Day { date: string; plans: Plan[]; open: Slot[]; games: { g: SeasonGame; s: Season }[]; off: Season[] }

/** Where the coach was looking, so coming back from a practice lands on the same month and day. */
let last = { month: '', day: '' };

const firstOf = (iso: string) => iso.slice(0, 8) + '01';
const shiftMonth = (first: string, n: number) => { const d = new Date(first + 'T12:00:00'); d.setMonth(d.getMonth() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`; };
const clock = (t: string) => fmtTime(t).replace(':00', '');

export function CalendarScreen() {
  const { data, drillById } = useStore();
  const t = today();
  const [month, setMonth] = useState(last.month || firstOf(t));
  const [day, setDay] = useState(last.day || t);
  const [building, setBuilding] = useState<string | null>(null);
  last = { month, day };

  // the week starts on Sunday in the US and Canada, on Monday nearly everywhere else
  const sunday = /-CA$/i.test(navigator.language) || (data.settings.ageNames ?? defaultAgeNames()) === 'us';
  const lead = sunday ? dayOfWeek(month) : (dayOfWeek(month) + 6) % 7;
  const start = addDays(month, -lead);
  const next = shiftMonth(month, 1);
  const dates: string[] = [];
  for (let d = start; d < next || dates.length % 7; d = addDays(d, 1)) dates.push(d);
  const end = dates[dates.length - 1];

  const open = data.seasons.flatMap((s) => (s.end >= t ? openSlots(s, data.plans, start > t ? start : t, end) : []));
  const days: Day[] = dates.map((date) => ({
    date,
    plans: data.plans.filter((p) => p.date === date).sort((a, b) => a.start.localeCompare(b.start)),
    open: open.filter((x) => x.date === date),
    games: data.seasons.flatMap((s) => (s.games ?? []).filter((g) => g.date === date).map((g) => ({ g, s }))),
    off: data.seasons.filter((s) => s.skip.includes(date) && !data.plans.some((p) => p.date === date && (!p.seasonId || p.seasonId === s.id))),
  }));
  const inMonth = days.filter((d) => d.date >= month && d.date < next);
  const practices = inMonth.reduce((a, d) => a + d.plans.filter((p) => !p.cancelled).length + d.open.length, 0);
  const games = inMonth.reduce((a, d) => a + d.games.length, 0);
  const toMonth = (m: string) => { setMonth(m); setDay(m === firstOf(t) ? t : m); };
  const picked = days.find((d) => d.date === day);
  const color = (p: Plan) => { const ds = p.items.flatMap(drillIds).map(drillById).filter((d) => d && !['warmup', 'cooldown', 'small-area'].includes(d.category)); return ds[0] ? catInfo(ds[0].category).color : '#8A93A3'; };

  return (
    <div className="page">
      <PracticesHead view="calendar" />
      <div className="cal-cols">
        <section className="card cal">
          <div className="cal-head">
            <div className="cal-title">
              <h2 aria-live="polite">{new Date(month + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
              <span className="muted">{practices ? `${practices} practice${practices === 1 ? '' : 's'}` : 'No practices'}{games ? `, ${games} game${games === 1 ? '' : 's'}` : ''}</span>
            </div>
            {(month !== firstOf(t) || day !== t) && <button className="btn btn-sm" onClick={() => { setMonth(firstOf(t)); setDay(t); }}>Today</button>}
            <button className="btn btn-icon" onClick={() => toMonth(shiftMonth(month, -1))} aria-label="Month before"><Icon name="left" /></button>
            <button className="btn btn-icon" onClick={() => toMonth(next)} aria-label="Next month"><Icon name="right" /></button>
          </div>
          <div className="cal-grid cal-names" aria-hidden="true">{dates.slice(0, 7).map((d) => <span key={d}>{new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short' })}</span>)}</div>
          <div className="cal-grid">
            {days.map((d) => {
              const marks = [
                ...d.games.map(({ g, s }) => ({ key: 'g' + s.id, cls: 'game', time: 'Game', text: g.vs ?? '', color: undefined })),
                ...d.plans.map((p) => ({ key: p.id, cls: p.cancelled ? 'off' : wasRun(p) ? 'ran' : 'plan', time: p.cancelled ? 'Called off' : clock(p.start), text: p.cancelled ? '' : p.name, color: color(p) })),
                ...d.open.map((s) => ({ key: s.seasonId + s.slot.start, cls: 'open', time: clock(s.slot.start), text: 'Not planned', color: undefined })),
                ...d.off.map((s) => ({ key: 'off' + s.id, cls: 'off', time: 'No practice', text: '', color: undefined })),
              ];
              const outside = d.date < month || d.date >= next;
              return (
                <button key={d.date} className={'cal-day' + (outside ? ' outside' : '') + (d.date === t ? ' today' : '') + (d.date === day ? ' on' : '')} aria-pressed={d.date === day}
                  aria-label={`${fmtDate(d.date)}${marks.length ? ': ' + marks.map((m) => `${m.time} ${m.text}`.trim()).join(', ') : ''}`} onClick={() => setDay(d.date)}>
                  <b className="cal-num">{Number(d.date.slice(8))}</b>
                  {marks.slice(0, 2).map((m) => (
                    <span key={m.key} className={'cal-mark ' + m.cls} style={m.color ? { ['--c' as string]: m.color } : undefined}>
                      {m.cls === 'game' && <Icon name="trophy" size={13} />}<i>{m.time}</i>{m.text && <em>{m.text}</em>}
                    </span>
                  ))}
                  {marks.length > 2 && <span className="cal-more">+{marks.length - 2}</span>}
                </button>
              );
            })}
          </div>
        </section>
        {picked && <DayPanel d={picked} onBuild={() => setBuilding(picked.date)} />}
      </div>
      {building && <BuildDialog on={building} onClose={() => setBuilding(null)} />}
    </div>
  );
}

function DayPanel({ d, onBuild }: { d: Day; onBuild: () => void }) {
  const store = useStore();
  const { data } = store;
  const buildSlots = useBuildSlot();
  const t = today();
  const [gameForm, setGameForm] = useState('');
  const [vs, setVs] = useState('');
  const season = seasonOn(data.seasons, d.date);
  const week = weekFor(data.season, d.date, d.plans[0]?.seasonId ?? d.open[0]?.seasonId ?? season?.id);
  const ahead = d.date >= t;
  const patch = (id: string, fn: (s: Season) => Season) => store.update((x) => ({ ...x, seasons: x.seasons.map((s) => (s.id === id ? fn(s) : s)) }));
  const setGames = (id: string, fn: (g: SeasonGame[]) => SeasonGame[]) => patch(id, (s) => ({ ...s, games: fn(s.games ?? []) }));
  const empty = !d.plans.length && !d.open.length && !d.games.length;
  return (
    <section className="card cal-panel">
      <h2>{d.date === t ? 'Today' : fmtDate(d.date)}</h2>
      {week?.focus && <p className="muted cal-theme">Theme this week: <b>{week.focus}</b></p>}
      {d.games.map(({ g, s }) => (
        <div key={'g' + s.id} className="day-wrap">
          <div className="cal-gamecard"><Icon name="trophy" size={18} /><b>{g.vs ? `Game against ${g.vs}` : 'Game'}</b></div>
          <button className="btn btn-ghost btn-icon" aria-label="Remove this game" title="Remove this game" onClick={() => { setGames(s.id, (x) => x.filter((y) => y.date !== g.date)); toast('Game removed', { label: 'Undo', run: () => setGames(s.id, (x) => [...x, g]) }); }}><Icon name="x" size={18} /></button>
        </div>
      ))}
      {d.plans.map((p) => (
        <div key={p.id} className={'cal-plan' + (p.cancelled ? ' off' : '')}>
          <button className="cal-plan-main" onClick={() => go(`plan/${p.id}`)}>
            <b>{p.name}</b>
            <span className="muted">{p.cancelled ? 'Called off' : `${fmtTime(p.start)} · ${planMinutes(p)} min · ${groupLabel(p.players, p.goalies)}`}</span>
            <MiniBar p={p} />
          </button>
          <div className="row-actions">
            {p.date === t && !p.cancelled && p.items.length > 0 && <button className="btn btn-dark" onClick={() => go(`run/${p.id}`)}><Icon name="whistle" />Run practice</button>}
            <button className="btn" onClick={() => go(`plan/${p.id}`)}>Open</button>
          </div>
        </div>
      ))}
      {d.open.map((s) => (
        <div key={s.seasonId + s.slot.start} className="cal-plan open">
          <b>{fmtTime(s.slot.start)} · {s.slot.minutes} min</b>
          <span className="muted">Ice time with no plan yet.</span>
          <div className="row-actions">
            <button className="btn btn-primary" onClick={() => go(`plan/${buildSlots([s])[0].id}`)}><Icon name="wand" />Build it</button>
            <button className="btn btn-ghost" onClick={() => patch(s.seasonId, (x) => ({ ...x, skip: [...x.skip, d.date] }))}>No practice that day</button>
          </div>
        </div>
      ))}
      {d.off.map((s) => <p key={s.id} className="cal-off">No practice. <button className="link" onClick={() => patch(s.id, (x) => ({ ...x, skip: x.skip.filter((y) => y !== d.date) }))}>Put it back</button></p>)}
      {empty && !d.off.length && <p className="muted">{ahead ? 'Nothing on this day.' : 'Nothing happened on this day.'}</p>}
      {ahead && (
        <div className="cal-add">
          {!d.open.length && <button className="btn btn-ghost btn-sm" onClick={onBuild}><Icon name="plus" size={16} />{d.plans.length ? 'Add another practice' : 'Add a practice'}</button>}
          {season && !d.games.length && gameForm !== d.date && <button className="btn btn-ghost btn-sm" onClick={() => { setGameForm(d.date); setVs(''); }}><Icon name="trophy" size={16} />Add a game</button>}
        </div>
      )}
      {season && gameForm === d.date && (
        <form className="cal-game" onSubmit={(e) => { e.preventDefault(); setGames(season.id, (x) => [...x.filter((g) => g.date !== d.date), { date: d.date, vs: vs.trim() || undefined }]); setGameForm(''); }}>
          <input autoFocus value={vs} onChange={(e) => setVs(e.target.value)} placeholder="Against (optional)" aria-label="Opponent" maxLength={40} />
          <button className="btn btn-dark" type="submit">Add</button>
        </form>
      )}
    </section>
  );
}
