import { ageName } from '../model/region.ts';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { AgeGroup, Category, DrillStyle, IceArea, Plan, PlanFormat, Season, SeasonGame, SeasonSlot, SeasonWeek } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES } from '../model/types.ts';
import { DAY_NAMES, addDays, daysBetween, monday, today } from '../model/dates.ts';
import { ratingsOf, wasRun } from '../model/history.ts';
import { copyPlan } from '../model/planner.ts';
import { BREAK, defaultSeasonName, nextSeason, openSlots, plansIn, seasonMondays, seasonOn, slotsBetween, suggestWeeks, takeBreak, weekFor } from '../model/season.ts';
import { defaultFormat, drillIds, perStation, stationCount } from '../model/stations.ts';
import { seasonIcs } from '../model/ics.ts';
import { saveFile } from '../store/share.ts';
import { DEFAULT_TEAM, teamOn, useStore, uid } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { Icon } from '../components/Icon.tsx';
import { FormatPick, GoaliePick, Modal, Segmented, Stepper, StylePick, groupLabel, fmtTime, fmtDate, toast } from '../components/ui.tsx';
import { PracticesHead, planMinutes, useBuildSlot } from './PlansScreen.tsx';
import { openLibrary } from './DrillsScreen.tsx';

const SKILLS = CATEGORIES.filter((c) => !['warmup', 'cooldown', 'small-area'].includes(c.id));

export function SeasonScreen() {
  const store = useStore();
  const { data } = store;
  const t = today();
  const sorted = [...data.seasons].sort((a, b) => b.start.localeCompare(a.start));
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [form, setForm] = useState<'new' | 'edit' | null>(null);
  const [showEarlier, setShowEarlier] = useState(false);
  const [away, setAway] = useState(false);
  const season = sorted.find((s) => s.id === pickedId) ?? seasonOn(data.seasons, t) ?? sorted.filter((s) => s.start > t).pop() ?? sorted[0];

  if (!store.ready) return null;
  if (!season) {
    return (
      <div className="page season-new">
        <PracticesHead view="season" />
        <h2 className="season-start">Plan your season</h2>
        <p className="lead">Set your practice days once. Every week gets a theme that builds on the last, and each practice is one tap to build. Next year you start from this one.</p>
        <section className="card"><SeasonForm onDone={() => undefined} /></section>
      </div>
    );
  }

  const weeks = seasonMondays(season);
  const thisWeek = monday(t);
  const earlier = weeks.filter((w) => w < thisWeek);
  const ahead = weeks.filter((w) => w >= thisWeek);
  const ended = season.end < t;
  const carryOver = () => {
    const n = nextSeason(season, data.season, () => uid('s'));
    store.update((d) => ({ ...d, seasons: [...d.seasons, n.season], season: [...d.season, ...n.weeks] }));
    setPickedId(n.season.id);
    toast(`${n.season.name} is ready, with the same days and themes.`);
  };
  const hasNext = data.seasons.some((s) => s.start > season.end);

  return (
    <div className="page narrow season-page">
      <PracticesHead view="season" />
      <div className="season-cols">
      <aside className="season-side">
      <SeasonSummary season={season} head={(
        <div className="season-head">
          {sorted.length > 1 ? (
            <select className="season-pick" value={season.id} onChange={(e) => setPickedId(e.target.value)} aria-label="Season">
              {sorted.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          ) : <h2>{season.name}</h2>}
          <button className="btn btn-ghost btn-sm" onClick={() => setForm('edit')}><Icon name="edit" size={16} />Edit</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setForm('new')}><Icon name="plus" size={16} />New season</button>
        </div>
      )} />
      <div className="season-share">
        {season.end > t && season.slots.length > 0 && <button className="btn" onClick={() => setAway(true)}><Icon name="pause" size={18} />Add a break</button>}
        <button className="btn" onClick={() => go(`season/print/${season.id}`)}><Icon name="print" size={18} />Print the season</button>
        <button className="btn" onClick={() => void saveFile(new File([seasonIcs(season, data.season, data.plans, teamOn(data.settings))], `${season.name.replace(/[^\w–-]+/g, '-')}-practices.ics`, { type: 'text/calendar' }))}><Icon name="share" size={18} />Send to my calendar</button>
      </div>
      {!hasNext && (ended || daysBetween(t, season.end) < 45) && (
        <button className="ask" onClick={carryOver}>
          <Icon name="copy" /><span><b>Start next season from this one.</b> <span>Same practice days and weekly themes, one year on. Edit anything after.</span></span><Icon name="right" size={18} />
        </button>
      )}
      </aside>
      <div className="season-main">
      {earlier.length > 0 && (
        <button className="btn btn-ghost btn-sm earlier" onClick={() => setShowEarlier(!showEarlier)} aria-expanded={showEarlier}>
          <Icon name={showEarlier ? 'up' : 'down'} size={16} />{showEarlier ? 'Hide' : 'Show'} {earlier.length} earlier week{earlier.length > 1 ? 's' : ''}
        </button>
      )}
      <div className="weeks">
        {(showEarlier || ended ? weeks : ahead).map((w) => <WeekCard key={w} season={season} weekOf={w} />)}
      </div>
      </div>
      </div>
      {form && (
        <Modal title={form === 'edit' ? 'Edit season' : 'New season'} onClose={() => setForm(null)}>
          <SeasonForm season={form === 'edit' ? season : undefined} onDone={(id) => { setForm(null); setPickedId(id ?? null); }} />
        </Modal>
      )}
      {away && <BreakDialog season={season} onClose={() => setAway(false)} />}
    </div>
  );
}

/** Two weeks off at Christmas in one go, instead of crossing off days one at a time. */
function BreakDialog({ season, onClose }: { season: Season; onClose: () => void }) {
  const store = useStore();
  const { data } = store;
  const t = today();
  const first = season.start > t ? season.start : t;
  const xmas = [`${first.slice(0, 4)}-12-23`, `${Number(first.slice(0, 4)) + 1}-01-03`];
  const holidays = xmas[0] >= first && xmas[1] <= season.end && !season.skip.some((d) => d >= xmas[0] && d <= xmas[1]);
  const [from, setFrom] = useState(holidays ? xmas[0] : addDays(monday(first), 7));
  const [to, setTo] = useState(holidays ? xmas[1] : addDays(monday(first), 13));
  const plan = useMemo(() => (from <= to ? takeBreak(season, data.season, data.plans, from, to, () => uid('w')) : undefined), [season, data.season, data.plans, from, to]);
  const days = plan?.count ?? 0;
  const save = () => {
    if (!plan) return;
    const before = { skip: season.skip, weeks: data.season.filter((w) => w.seasonId === season.id) };
    const ids = new Set(plan.off.map((p) => p.id));
    const set = (skip: string[], weeks: SeasonWeek[], off: boolean) => store.update((d) => ({
      ...d,
      seasons: d.seasons.map((x) => (x.id === season.id ? { ...x, skip } : x)),
      season: [...d.season.filter((w) => w.seasonId !== season.id), ...weeks],
      plans: d.plans.map((p) => (ids.has(p.id) ? { ...p, cancelled: off || undefined, updatedAt: Date.now() } : p)),
    }));
    set(plan.skip, plan.weeks.filter((w) => w.seasonId === season.id), true);
    toast(`${days} practice${days === 1 ? '' : 's'} off`, { label: 'Undo', run: () => set(before.skip, before.weeks, false) });
    onClose();
  };
  return (
    <Modal title="Add a break" onClose={onClose}>
      <div className="form">
        <p className="muted">Holidays, a tournament, or no ice. The themes wait until you're back.</p>
        <div className="form-row">
          <label>First day off<input type="date" value={from} min={season.start} max={season.end} onChange={(e) => { const v = e.target.value; if (!v) return; setFrom(v); if (v > to) setTo(addDays(v, 6)); }} /></label>
          <label>Last day off<input type="date" value={to} min={from} max={season.end} onChange={(e) => e.target.value && setTo(e.target.value)} /></label>
        </div>
        <p className="break-count">{!plan ? 'The last day has to come after the first.' : days ? <><b>{days} practice{days === 1 ? '' : 's'} come{days === 1 ? 's' : ''} off.</b>{plan.off.length ? ` ${plan.off.length === 1 ? 'One is' : `${plan.off.length} are`} already planned. You can bring ${plan.off.length === 1 ? 'it' : 'them'} back any time.` : ''}</> : 'No practices on those days.'}</p>
        <div className="row-actions">
          <button className="btn btn-primary btn-lg" onClick={save} disabled={!days}>Take the break</button>
        </div>
      </div>
    </Modal>
  );
}

function SeasonSummary({ season, head }: { season: Season; head: ReactNode }) {
  const store = useStore();
  const run = plansIn(season, store.data.plans).filter(wasRun);
  const { mins, loved } = useMemo(() => {
    const m: Partial<Record<Category, number>> = {};
    const hits = new Map<string, number>();
    for (const p of run) for (const it of p.items) {
      for (const id of it.rotate ? drillIds(it) : [it.drillId]) {
        const d = store.drillById(id);
        if (d) m[d.category] = (m[d.category] ?? 0) + Math.round(it.rotate ? perStation(it) : it.minutes);
      }
      for (const r of ratingsOf(it)) if (r.rating === 'hit') hits.set(r.id, (hits.get(r.id) ?? 0) + 1);
    }
    return { mins: m, loved: [...hits].sort((a, b) => b[1] - a[1]).slice(0, 5) };
  }, [store.data.plans, season.id]);
  const cats = CATEGORIES.filter((c) => c.id !== 'warmup' && c.id !== 'cooldown' && (c.id !== 'goalie' || mins.goalie));
  // what hasn't had any ice yet; team systems don't matter to a small group
  const missing = cats.filter((c) => !mins[c.id] && c.id !== 'goalie' && (c.id !== 'systems' || (season.players >= 10 && season.age !== '8U')));
  const max = Math.max(1, ...cats.map((c) => mins[c.id] ?? 0));
  const total = slotsBetween(season, season.start, season.end).length;
  const days = season.slots.map((s) => `${DAY_NAMES[s.dow]} ${fmtTime(s.start)}`).join(', ');
  return (
    <section className="card season-sum">
      {head}
      <p className="muted">{fmtDate(season.start)} to {fmtDate(season.end)} · {days || 'no set days'} · {ageName(season.age)} · {groupLabel(season.players, season.goalies)}</p>
      <SeasonStrip season={season} />
      <p className="season-count"><b>{run.length}</b> of {Math.max(total, run.length)} practices run</p>
      {run.length > 0 && (
        <details open={window.matchMedia('(min-width: 1100px)').matches}>
          <summary>Where the ice time went</summary>
          <div className="coverage">
            {cats.map((c) => (
              <button key={c.id} className="cov-row" onClick={() => openLibrary(c.id)} title={`See ${c.label.toLowerCase()} drills`}>
                <span>{c.label}</span>
                <span className="cov-bar"><i style={{ width: `${((mins[c.id] ?? 0) / max) * 100}%`, background: c.color }} /></span>
                <b>{mins[c.id] ?? 0}′</b>
              </button>
            ))}
          </div>
          {run.length >= 4 && missing.length > 0 && <p className="keepers"><b>Nothing yet on:</b> {missing.map((c) => c.label.toLowerCase()).join(', ')}. Tap one above to see drills.</p>}
          {loved.length > 0 && <p className="keepers"><b>They loved:</b> {loved.map(([id]) => store.drillById(id)?.name).filter(Boolean).join(', ')}</p>}
        </details>
      )}
    </section>
  );
}

/** The whole season in one line: each week in the color of what it works on, filled once it's been run. */
function SeasonStrip({ season }: { season: Season }) {
  const { data } = useStore();
  const weeks: string[] = [];
  const firstDay = slotsBetween(season, season.start, season.end)[0]?.date ?? season.start;
  for (let w = monday(firstDay); w <= season.end; w = addDays(w, 7)) weeks.push(w);
  const now = monday(today());
  const mine = plansIn(season, data.plans);
  return (
    <div className="strip-season">
      {weeks.map((w) => {
        const week = weekFor(data.season, w, season.id);
        const end = addDays(w, 6);
        const ran = mine.some((p) => p.date >= w && p.date <= end && wasRun(p));
        const built = mine.some((p) => p.date >= w && p.date <= end && !p.cancelled);
        const color = CATEGORIES.find((c) => c.id === week?.skills[0])?.color ?? '#b8c0cd';
        const first = new Date(w + 'T12:00:00').getDate() <= 7;
        return (
          <button key={w} className={(w === now ? 'now ' : '') + (ran ? 'ran' : built ? 'built' : '')} style={{ ['--c' as string]: color }}
            aria-label={`Week of ${fmtDate(w)}: ${week?.focus || 'no theme'}`} title={week?.focus}
            onClick={() => document.getElementById(`week-${w}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            <i /><span>{first || w === weeks[0] ? new Date(w + 'T12:00:00').toLocaleDateString(undefined, { month: 'short' }) : ''}</span>
          </button>
        );
      })}
    </div>
  );
}

function WeekCard({ season, weekOf }: { season: Season; weekOf: string }) {
  const store = useStore();
  const { data } = store;
  const buildSlots = useBuildSlot();
  const [edit, setEdit] = useState(false);
  const [gameForm, setGameForm] = useState(false);
  const [gameDate, setGameDate] = useState(addDays(weekOf, 5));
  const [vs, setVs] = useState('');
  const t = today();
  const end = addDays(weekOf, 6);
  const games = (season.games ?? []).filter((g) => g.date >= weekOf && g.date <= end);
  const setGames = (fn: (g: SeasonGame[]) => SeasonGame[]) => store.update((d) => ({ ...d, seasons: d.seasons.map((x) => (x.id === season.id ? { ...x, games: fn(x.games ?? []) } : x)) }));
  const week = weekFor(data.season, weekOf, season.id);
  const plans = plansIn(season, data.plans).filter((p) => p.date >= weekOf && p.date <= end).sort((a, b) => a.date.localeCompare(b.date));
  const open = openSlots(season, data.plans, weekOf > t ? weekOf : t, end);
  const current = weekOf === monday(t);
  const skipped = season.skip.filter((d) => d >= weekOf && d <= end && !plans.some((p) => p.date === d)).sort();
  // the same week one year earlier: what worked then is the best starting point now
  const lastYear = data.plans.filter((p) => p.date >= addDays(weekOf, -364) && p.date <= addDays(end, -364) && wasRun(p));
  const save = (patch: Partial<SeasonWeek>) => store.update((d) => {
    const w = week ?? { id: uid('w'), seasonId: season.id, weekOf, focus: '', skills: [] };
    return { ...d, season: [...d.season.filter((x) => x.id !== w.id), { ...w, ...patch }] };
  });
  const skip = (date: string, off: boolean) => store.update((d) => ({ ...d, season: off ? d.season : d.season.map((w) => (w.seasonId === season.id && w.weekOf === weekOf && w.focus === BREAK ? { ...w, focus: '' } : w)), seasons: d.seasons.map((x) => (x.id === season.id ? { ...x, skip: off ? [...x.skip, date] : x.skip.filter((y) => y !== date) } : x)) }));
  const reuse = (p: Plan) => {
    const to = open[0];
    const ahead = plans.filter((x) => !wasRun(x) && !x.cancelled && x.date >= t);
    const taken = to ? undefined : ahead.find((x) => x.date === addDays(p.date, 364)) ?? ahead[0];
    if (taken && !confirm(`Replace ${fmtDate(taken.date)}'s practice with “${p.name}”?`)) return;
    const c = copyPlan(p, { date: to?.date ?? taken?.date ?? addDays(p.date, 364), start: to?.slot.start ?? taken?.start, seasonId: season.id }, uid);
    if (taken) c.id = taken.id;
    store.savePlan(c);
    toast(`Copied to ${fmtDate(c.date)}`);
    go(`plan/${c.id}`);
  };
  return (
    <section id={`week-${weekOf}`} className={'card week' + (current ? ' current' : '')}>
      <div className="week-head">
        <div>
          <span className="week-of">{current ? 'This week' : `Week of ${fmtDate(weekOf).replace(/^\w+,?\s/, '')}`}</span>
          <h2>{week?.focus || 'No theme yet'}</h2>
        </div>
        <button className="btn btn-ghost btn-sm" onClick={() => setEdit(!edit)} aria-expanded={edit}>{edit ? 'Done' : <><Icon name="edit" size={16} />Theme</>}</button>
      </div>
      {edit ? (
        <div className="form">
          <label>Theme<input value={week?.focus ?? ''} placeholder="e.g. Puck protection" onChange={(e) => save({ focus: e.target.value })} /></label>
          <label>What to watch for<input value={week?.note ?? ''} placeholder="One thing you'll say all week" onChange={(e) => save({ note: e.target.value })} /></label>
          <div className="chips">
            {SKILLS.map((c) => {
              const on = !!week?.skills.includes(c.id);
              return <button key={c.id} className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => save({ skills: on ? week!.skills.filter((x) => x !== c.id) : [...(week?.skills ?? []), c.id] })}>{c.label}</button>;
            })}
          </div>
        </div>
      ) : week?.note ? <p className="muted week-cue">{week.note}</p> : null}
      <div className="week-days">
        {[
          ...plans.map((p) => ({ date: p.date, row: (
          <button key={p.id} className={'day' + (p.cancelled ? ' off' : wasRun(p) ? ' ran' : '')} onClick={() => go(`plan/${p.id}`)}>
            <span>{fmtDate(p.date)}</span>
            <b>{p.cancelled ? 'Called off' : p.name}</b>
            <i>{wasRun(p) ? <Icon name="check" size={16} /> : `${planMinutes(p)} min`}</i>
          </button>
          ) })),
          ...open.map((s) => ({ date: s.date, row: (
          <div key={s.date + s.slot.start} className="day-wrap">
            <button className="day open" onClick={() => go(`plan/${buildSlots([s])[0].id}`)}>
              <span>{fmtDate(s.date)}</span>
              <b>Build this practice</b>
              <i><Icon name="wand" size={16} /></i>
            </button>
            <button className="btn btn-ghost btn-icon" onClick={() => skip(s.date, true)} aria-label={`No practice on ${fmtDate(s.date)}`} title="No practice that day"><Icon name="x" size={18} /></button>
          </div>
          ) })),
          ...skipped.map((date) => ({ date, row: (
          <div key={date} className="day off"><span>{fmtDate(date)}</span><b>No practice</b><button className="link" onClick={() => skip(date, false)}>Put back</button></div>
          ) })),
          ...games.map((g) => ({ date: g.date + 'z', row: (
          <div key={'game' + g.date} className="day-wrap">
            <div className="day game"><span>{fmtDate(g.date)}</span><b>Game{g.vs ? `: ${g.vs}` : ''}</b><i><Icon name="trophy" size={16} /></i></div>
            <button className="btn btn-ghost btn-icon" onClick={() => { setGames((x) => x.filter((y) => y !== g)); toast('Game removed', { label: 'Undo', run: () => setGames((x) => [...x, g]) }); }} aria-label={`Remove the game on ${fmtDate(g.date)}`}><Icon name="x" size={18} /></button>
          </div>
          ) })),
        ].sort((a, b) => a.date.localeCompare(b.date)).map((x) => x.row)}
        {plans.length === 0 && skipped.length === 0 && open.length === 0 && games.length === 0 && <p className="muted">{weekOf < monday(t) ? 'No practices recorded.' : 'No practice this week.'}</p>}
      </div>
      {end >= t && (gameForm ? (
        <form className="game-add" onSubmit={(e) => { e.preventDefault(); setGames((x) => [...x.filter((g) => g.date !== gameDate), { date: gameDate, vs: vs.trim() || undefined }]); setGameForm(false); setVs(''); }}>
          <select value={gameDate} onChange={(e) => setGameDate(e.target.value)} aria-label="Game day">
            {[0, 1, 2, 3, 4, 5, 6].map((n) => addDays(weekOf, n)).map((d) => <option key={d} value={d}>{fmtDate(d)}</option>)}
          </select>
          <input value={vs} onChange={(e) => setVs(e.target.value)} placeholder="Against (optional)" aria-label="Opponent" maxLength={40} />
          <button className="btn btn-dark" type="submit">Add</button>
        </form>
      ) : <button className="btn btn-ghost btn-sm add-game" onClick={() => setGameForm(true)}><Icon name="plus" size={16} />Add a game</button>)}
      {lastYear.length > 0 && !wasAllRun(plans, open.length) && (
        <div className="last-year">
          <h3>This week last season</h3>
          {lastYear.map((p) => {
            const hits = p.items.flatMap(ratingsOf).filter((r) => r.rating === 'hit').map((r) => store.drillById(r.id)?.name).filter(Boolean);
            return (
              <div key={p.id} className="ly-row">
                <span><b>{p.name}</b><span className="muted">{hits.length ? `They loved ${hits.join(', ')}` : `${p.items.length} drills`}{p.review ? `. “${p.review}”` : ''}</span></span>
                <button className="btn btn-sm" onClick={() => reuse(p)}><Icon name="copy" size={16} />Use again</button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

function wasAllRun(plans: Plan[], open: number) {
  return open === 0 && plans.length > 0 && plans.every(wasRun);
}

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function SeasonForm({ season, onDone }: { season?: Season; onDone: (id?: string) => void }) {
  const store = useStore();
  const s0 = store.data.settings;
  const t = today();
  const [start, setStart] = useState(season?.start ?? t);
  const [end, setEnd] = useState(season?.end ?? defaultEnd(t));
  const [name, setName] = useState(season?.name ?? '');
  // the first season is when a coach would name the team; after that it lives in Settings
  const unnamed = !season && (!s0.teamName || s0.teamName === DEFAULT_TEAM);
  const [team, setTeam] = useState('');
  const [age, setAge] = useState<AgeGroup>(season?.age ?? s0.defaultAge);
  const [players, setPlayers] = useState(season?.players ?? s0.groupSize ?? 12);
  const [goalies, setGoalies] = useState(season?.goalies ?? s0.goalies ?? 1);
  const [style, setStyle] = useState<DrillStyle>(season?.style ?? s0.style ?? 'mix');
  const [format, setFormat] = useState<PlanFormat | undefined>(season?.format);
  const [slots, setSlots] = useState<SeasonSlot[]>(season?.slots ?? []);
  const mainIce = slots[0]?.ice ?? 'half';
  const toggleDay = (dow: number) => setSlots(slots.some((x) => x.dow === dow)
    ? slots.filter((x) => x.dow !== dow)
    : [...slots, { ...(slots[slots.length - 1] ?? { start: '17:00', minutes: 60, ice: 'half' as IceArea }), dow }].sort((a, b) => DAY_ORDER.indexOf(a.dow) - DAY_ORDER.indexOf(b.dow)));
  const upd = (dow: number, patch: Partial<SeasonSlot>) => setSlots(slots.map((x) => (x.dow === dow ? { ...x, ...patch } : x)));
  const weeks = start <= end ? seasonMondays({ start, end, slots }).length : 0;
  const bad = end < start ? 'The last day is before the first day.' : slots.length === 0 ? 'Pick at least one practice day.' : '';

  const save = () => {
    const next: Season = { ...season, id: season?.id ?? uid('s'), name: name.trim() || defaultSeasonName(start), start, end, age, players, goalies, style, format, slots, skip: season?.skip ?? [] };
    store.update((d) => {
      const have = new Set(d.season.filter((w) => w.seasonId === next.id || (!w.seasonId && w.focus)).map((w) => w.weekOf));
      const fresh = suggestWeeks(next, () => uid('w')).filter((w) => !have.has(w.weekOf));
      return {
        ...d,
        seasons: [...d.seasons.filter((x) => x.id !== next.id), next],
        season: [...d.season, ...fresh],
        settings: season ? d.settings : { ...d.settings, ...(team.trim() ? { teamName: team.trim() } : {}), defaultAge: age, groupSize: players, goalies, style },
      };
    });
    toast(season ? 'Season updated' : `${weeks} weeks planned. Change any theme you like.`);
    onDone(next.id);
  };

  return (
    <div className="form">
      {unnamed && <label>Team name<input value={team} onChange={(e) => setTeam(e.target.value)} placeholder="Riverside Peewee A" maxLength={40} /></label>}
      <div className="form-row">
        <label>First day<input type="date" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></label>
        <label>Last day<input type="date" value={end} onChange={(e) => e.target.value && setEnd(e.target.value)} /></label>
      </div>
      <fieldset>
        <legend>Practice days</legend>
        <div className="chips days">
          {DAY_ORDER.map((d) => { const on = slots.some((x) => x.dow === d); return <button key={d} type="button" className={'chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggleDay(d)}>{DAY_NAMES[d]}</button>; })}
        </div>
        {slots.map((x) => (
          <div key={x.dow} className="slot-row">
            <b>{DAY_NAMES[x.dow]}</b>
            <input type="time" value={x.start} onChange={(e) => e.target.value && upd(x.dow, { start: e.target.value })} aria-label={`${DAY_NAMES[x.dow]} start`} />
            <select value={x.minutes} onChange={(e) => upd(x.dow, { minutes: Number(e.target.value) })} aria-label={`${DAY_NAMES[x.dow]} length`}>{[30, 45, 50, 60, 75, 80, 90, 120].map((m) => <option key={m} value={m}>{m} min</option>)}</select>
            <select value={x.ice} onChange={(e) => upd(x.dow, { ice: e.target.value as IceArea })} aria-label={`${DAY_NAMES[x.dow]} ice`}><option value="full">Full ice</option><option value="half">Half ice</option><option value="zone">One zone</option></select>
          </div>
        ))}
      </fieldset>
      <label>Age group
        <Segmented<AgeGroup> label="Age group" value={age} onChange={setAge} options={AGE_GROUPS.map((a) => ({ id: a, label: ageName(a) }))} />
      </label>
      <div className="form-row">
        <label>Usual skaters<Stepper value={players} min={1} max={40} onChange={setPlayers} /></label>
        <label>Usual goalies<GoaliePick value={goalies} onChange={setGoalies} /></label>
      </div>
      {(stationCount(players, mainIce) > 1 || format === 'stations') && <label>How you run it
        <FormatPick value={format ?? defaultFormat(age, players, mainIce)} onChange={setFormat} players={players} ice={mainIce} />
      </label>}
      <label>Drills
        <StylePick value={style} onChange={setStyle} />
      </label>
      <label>Season name<input value={name} onChange={(e) => setName(e.target.value)} placeholder={defaultSeasonName(start)} /></label>
      {season && <button className="btn btn-ghost danger" onClick={() => {
          if (!confirm(`Delete ${season.name}? Your practices stay; the schedule and weekly themes go.`)) return;
          store.update((d) => ({ ...d, seasons: d.seasons.filter((x) => x.id !== season.id), season: d.season.filter((w) => w.seasonId !== season.id) }));
          onDone();
        }}><Icon name="trash" size={18} />Delete season</button>}
      {bad && <p className="warn">{bad}</p>}
      <div className="row-actions stick">
        <button className="btn btn-primary btn-lg" disabled={!!bad} onClick={save}><Icon name="check" />{season ? 'Save changes' : `Plan ${weeks} week${weeks === 1 ? '' : 's'}`}</button>
      </div>
    </div>
  );
}

/** Most hockey seasons wrap up in mid March. */
function defaultEnd(t: string): string {
  const y = Number(t.slice(0, 4));
  const thisYear = `${y}-03-15`;
  return daysBetween(t, thisYear) > 28 ? thisYear : `${y + 1}-03-15`;
}
