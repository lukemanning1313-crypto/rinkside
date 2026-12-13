import { useMemo, useState } from 'react';
import type { AgeGroup, Category, DrillStyle, IceArea, Plan, Season, SeasonSlot, SeasonWeek } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES } from '../model/types.ts';
import { DAY_NAMES, addDays, daysBetween, monday, today } from '../model/dates.ts';
import { wasRun } from '../model/history.ts';
import { copyPlan } from '../model/planner.ts';
import { defaultSeasonName, nextSeason, openSlots, plansIn, seasonMondays, seasonOn, slotsBetween, suggestWeeks, weekFor } from '../model/season.ts';
import { useStore, uid } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { Icon } from '../components/Icon.tsx';
import { GoaliePick, Modal, Segmented, Stepper, StylePick, groupLabel, fmtTime, fmtDate, toast } from '../components/ui.tsx';
import { planMinutes, useBuildSlot } from './PlansScreen.tsx';

const SKILLS = CATEGORIES.filter((c) => !['warmup', 'cooldown', 'small-area'].includes(c.id));

export function SeasonScreen() {
  const store = useStore();
  const { data } = store;
  const t = today();
  const sorted = [...data.seasons].sort((a, b) => b.start.localeCompare(a.start));
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [form, setForm] = useState<'new' | 'edit' | null>(null);
  const [showEarlier, setShowEarlier] = useState(false);
  const season = sorted.find((s) => s.id === pickedId) ?? seasonOn(data.seasons, t) ?? sorted.filter((s) => s.start > t).pop() ?? sorted[0];

  if (!store.ready) return null;
  if (!season) {
    return (
      <div className="page narrow">
        <div className="page-head"><h1>Plan your season</h1></div>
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
      <div className="page-head">
        <h1>{season.name}</h1>
        <div className="head-actions">
          {sorted.length > 1 && (
            <select className="season-pick" value={season.id} onChange={(e) => setPickedId(e.target.value)} aria-label="Season">
              {sorted.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
          <button className="btn btn-ghost" onClick={() => setForm('edit')}><Icon name="edit" size={18} />Edit</button>
          <button className="btn btn-ghost" onClick={() => setForm('new')} aria-label="New season"><Icon name="plus" size={18} /><span className="hide-sm">New season</span></button>
        </div>
      </div>
      <SeasonSummary season={season} />
      {!hasNext && (ended || daysBetween(t, season.end) < 45) && (
        <button className="ask" onClick={carryOver}>
          <Icon name="copy" /><span><b>Start next season from this one.</b> <span>Same practice days and weekly themes, one year on. Edit anything after.</span></span><Icon name="right" size={18} />
        </button>
      )}
      {earlier.length > 0 && (
        <button className="btn btn-ghost btn-sm earlier" onClick={() => setShowEarlier(!showEarlier)} aria-expanded={showEarlier}>
          <Icon name={showEarlier ? 'up' : 'down'} size={16} />{showEarlier ? 'Hide' : 'Show'} {earlier.length} earlier week{earlier.length > 1 ? 's' : ''}
        </button>
      )}
      <div className="weeks">
        {(showEarlier || ended ? weeks : ahead).map((w) => <WeekCard key={w} season={season} weekOf={w} />)}
      </div>
      {form && (
        <Modal title={form === 'edit' ? 'Edit season' : 'New season'} onClose={() => setForm(null)}>
          <SeasonForm season={form === 'edit' ? season : undefined} onDone={(id) => { setForm(null); setPickedId(id ?? null); }} />
        </Modal>
      )}
    </div>
  );
}

function SeasonSummary({ season }: { season: Season }) {
  const store = useStore();
  const run = plansIn(season, store.data.plans).filter(wasRun);
  const { mins, loved } = useMemo(() => {
    const m: Partial<Record<Category, number>> = {};
    const hits = new Map<string, number>();
    for (const p of run) for (const it of p.items) {
      const d = store.drillById(it.drillId);
      if (d) m[d.category] = (m[d.category] ?? 0) + it.minutes;
      if (it.rating === 'hit') hits.set(it.drillId, (hits.get(it.drillId) ?? 0) + 1);
    }
    return { mins: m, loved: [...hits].sort((a, b) => b[1] - a[1]).slice(0, 5) };
  }, [store.data.plans, season.id]);
  const cats = CATEGORIES.filter((c) => c.id !== 'warmup' && c.id !== 'cooldown' && (c.id !== 'goalie' || mins.goalie));
  const max = Math.max(1, ...cats.map((c) => mins[c.id] ?? 0));
  const total = slotsBetween(season, season.start, season.end).length;
  const days = season.slots.map((s) => `${DAY_NAMES[s.dow]} ${fmtTime(s.start)}`).join(', ');
  return (
    <section className="card season-sum">
      <p className="muted">{fmtDate(season.start)} to {fmtDate(season.end)} · {days || 'no set days'} · {season.age} · {groupLabel(season.players, season.goalies)}</p>
      <p className="season-count"><b>{run.length}</b> of {Math.max(total, run.length)} practices run</p>
      {run.length > 0 && (
        <details>
          <summary>Where the ice time went</summary>
          <div className="coverage">
            {cats.map((c) => (
              <div key={c.id} className="cov-row">
                <span>{c.label}</span>
                <span className="cov-bar"><i style={{ width: `${((mins[c.id] ?? 0) / max) * 100}%`, background: c.color }} /></span>
                <b>{mins[c.id] ?? 0}′</b>
              </div>
            ))}
          </div>
          {loved.length > 0 && <p className="keepers"><b>They loved:</b> {loved.map(([id]) => store.drillById(id)?.name).filter(Boolean).join(', ')}</p>}
        </details>
      )}
    </section>
  );
}

function WeekCard({ season, weekOf }: { season: Season; weekOf: string }) {
  const store = useStore();
  const { data } = store;
  const buildSlots = useBuildSlot();
  const [edit, setEdit] = useState(false);
  const t = today();
  const end = addDays(weekOf, 6);
  const week = weekFor(data.season, weekOf, season.id);
  const plans = plansIn(season, data.plans).filter((p) => p.date >= weekOf && p.date <= end).sort((a, b) => a.date.localeCompare(b.date));
  const open = openSlots(season, data.plans, weekOf > t ? weekOf : t, end);
  const current = weekOf === monday(t);
  const skipped = season.skip.filter((d) => d >= weekOf && d <= end).sort();
  // the same week one year earlier: what worked then is the best starting point now
  const lastYear = data.plans.filter((p) => p.date >= addDays(weekOf, -364) && p.date <= addDays(end, -364) && wasRun(p));
  const save = (patch: Partial<SeasonWeek>) => store.update((d) => {
    const w = week ?? { id: uid('w'), seasonId: season.id, weekOf, focus: '', skills: [] };
    return { ...d, season: [...d.season.filter((x) => x.id !== w.id), { ...w, ...patch }] };
  });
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
    <section className={'card week' + (current ? ' current' : '')}>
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
        {plans.map((p) => (
          <button key={p.id} className={'day' + (p.cancelled ? ' off' : wasRun(p) ? ' ran' : '')} onClick={() => go(`plan/${p.id}`)}>
            <span>{fmtDate(p.date)}</span>
            <b>{p.cancelled ? 'Called off' : p.name}</b>
            <i>{wasRun(p) ? <Icon name="check" size={16} /> : `${planMinutes(p)} min`}</i>
          </button>
        ))}
        {open.map((s) => (
          <button key={s.date + s.slot.start} className="day open" onClick={() => go(`plan/${buildSlots([s])[0].id}`)}>
            <span>{fmtDate(s.date)}</span>
            <b>Build this practice</b>
            <i><Icon name="wand" size={16} /></i>
          </button>
        ))}
        {skipped.map((date) => (
          <div key={date} className="day off"><span>{fmtDate(date)}</span><b>No practice</b><button className="link" onClick={() => store.update((d) => ({ ...d, seasons: d.seasons.map((x) => (x.id === season.id ? { ...x, skip: x.skip.filter((y) => y !== date) } : x)) }))}>Put back</button></div>
        ))}
        {plans.length === 0 && skipped.length === 0 && open.length === 0 && <p className="muted">{weekOf < monday(t) ? 'No practices recorded.' : 'No practice this week.'}</p>}
      </div>
      {lastYear.length > 0 && !wasAllRun(plans, open.length) && (
        <div className="last-year">
          <h3>This week last season</h3>
          {lastYear.map((p) => {
            const hits = p.items.filter((i) => i.rating === 'hit').map((i) => store.drillById(i.drillId)?.name).filter(Boolean);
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
  const [age, setAge] = useState<AgeGroup>(season?.age ?? s0.defaultAge);
  const [players, setPlayers] = useState(season?.players ?? s0.groupSize ?? 12);
  const [goalies, setGoalies] = useState(season?.goalies ?? s0.goalies ?? 1);
  const [style, setStyle] = useState<DrillStyle>(season?.style ?? s0.style ?? 'mix');
  const [slots, setSlots] = useState<SeasonSlot[]>(season?.slots ?? []);
  const toggleDay = (dow: number) => setSlots(slots.some((x) => x.dow === dow)
    ? slots.filter((x) => x.dow !== dow)
    : [...slots, { ...(slots[slots.length - 1] ?? { start: '17:00', minutes: 60, ice: 'half' as IceArea }), dow }].sort((a, b) => DAY_ORDER.indexOf(a.dow) - DAY_ORDER.indexOf(b.dow)));
  const upd = (dow: number, patch: Partial<SeasonSlot>) => setSlots(slots.map((x) => (x.dow === dow ? { ...x, ...patch } : x)));
  const weeks = start <= end ? seasonMondays({ start, end, slots }).length : 0;
  const bad = end < start ? 'The last day is before the first day.' : slots.length === 0 ? 'Pick at least one practice day.' : '';

  const save = () => {
    const next: Season = { id: season?.id ?? uid('s'), name: name.trim() || defaultSeasonName(start), start, end, age, players, goalies, style, slots, skip: season?.skip ?? [] };
    store.update((d) => {
      const have = new Set(d.season.filter((w) => w.seasonId === next.id || (!w.seasonId && w.focus)).map((w) => w.weekOf));
      const fresh = suggestWeeks(next, () => uid('w')).filter((w) => !have.has(w.weekOf));
      return {
        ...d,
        seasons: [...d.seasons.filter((x) => x.id !== next.id), next],
        season: [...d.season, ...fresh],
        settings: season ? d.settings : { ...d.settings, defaultAge: age, groupSize: players, goalies, style },
      };
    });
    toast(season ? 'Season updated' : `${weeks} weeks planned. Change any theme you like.`);
    onDone(next.id);
  };

  return (
    <div className="form">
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
        <Segmented<AgeGroup> label="Age group" value={age} onChange={setAge} options={AGE_GROUPS.map((a) => ({ id: a, label: a }))} />
      </label>
      <div className="form-row">
        <label>Usual skaters<Stepper value={players} min={2} max={40} onChange={setPlayers} /></label>
        <label>Usual goalies<GoaliePick value={goalies} onChange={setGoalies} /></label>
      </div>
      <label>Drills
        <StylePick value={style} onChange={setStyle} />
      </label>
      <label>Season name<input value={name} onChange={(e) => setName(e.target.value)} placeholder={defaultSeasonName(start)} /></label>
      <div className="row-actions">
        <button className="btn btn-primary btn-lg" disabled={!!bad} onClick={save}><Icon name="check" />{season ? 'Save changes' : `Plan ${weeks} week${weeks === 1 ? '' : 's'}`}</button>
        {season && <button className="btn btn-ghost danger" onClick={() => {
          if (!confirm(`Delete ${season.name}? Your practices stay; the schedule and weekly themes go.`)) return;
          store.update((d) => ({ ...d, seasons: d.seasons.filter((x) => x.id !== season.id), season: d.season.filter((w) => w.seasonId !== season.id) }));
          onDone();
        }}><Icon name="trash" size={18} />Delete season</button>}
      </div>
      {bad && <p className="muted">{bad}</p>}
    </div>
  );
}

/** Most hockey seasons wrap up in mid March. */
function defaultEnd(t: string): string {
  const y = Number(t.slice(0, 4));
  const thisYear = `${y}-03-15`;
  return daysBetween(t, thisYear) > 28 ? thisYear : `${y + 1}-03-15`;
}
