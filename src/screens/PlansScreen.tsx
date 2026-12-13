import { useState } from 'react';
import type { AgeGroup, Category, DrillStyle, IceArea, Plan } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES } from '../model/types.ts';
import { addDays, daysBetween, today } from '../model/dates.ts';
import { makePlan } from '../model/planner.ts';
import { gearFor } from '../model/gear.ts';
import { openSlots, seasonOn, slotsBetween, weekFor } from '../model/season.ts';
import type { Slot } from '../model/season.ts';
import { useStore, uid } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { Icon } from '../components/Icon.tsx';
import { DrillThumb, GoaliePick, Modal, Segmented, Stepper, StylePick, catInfo, groupLabel, fmtDate, fmtTime, toast } from '../components/ui.tsx';
import { DrillSheet } from '../components/DrillSheet.tsx';
import { loadRun } from './RunScreen.tsx';
import { ReviewDialog } from '../components/ReviewDialog.tsx';

export function planMinutes(p: Plan): number {
  return p.items.reduce((a, i) => a + i.minutes, 0);
}

/** "Today", "Tomorrow", or the date. */
export function whenLabel(iso: string): string {
  const n = daysBetween(today(), iso);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : fmtDate(iso);
}

/** Builds the practice for an open date on the season calendar, from that week's theme. */
export function useBuildSlot() {
  const store = useStore();
  return (slots: Slot[]): Plan[] => {
    const made: Plan[] = [];
    let plans = store.data.plans;
    for (const { date, slot } of slots) {
      const season = seasonOn(store.data.seasons, date);
      if (!season) continue;
      const week = weekFor(store.data.season, date, season.id);
      const { plan } = makePlan(store.drills, plans, store.history, {
        age: season.age, minutes: slot.minutes, players: season.players, ice: slot.ice, goalies: season.goalies ?? store.data.settings.goalies, style: season.style ?? store.data.settings.style, focus: week?.skills ?? [], date, start: slot.start, week, seasonId: season.id,
      }, uid);
      if (week?.note) plan.notes = `Watch for: ${week.note}`;
      plans = [...plans, plan];
      made.push(plan);
    }
    store.update((d) => ({ ...d, plans: [...made, ...d.plans] }));
    return made;
  };
}

export function PlansScreen() {
  const store = useStore();
  const { data } = store;
  const buildSlots = useBuildSlot();
  const [building, setBuilding] = useState(false);
  const [review, setReview] = useState<Plan | null>(null);
  const [allPast, setAllPast] = useState(false);
  const [q, setQ] = useState('');
  const t = today();
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const endMin = (p: Plan) => Number(p.start.slice(0, 2)) * 60 + Number(p.start.slice(3)) + planMinutes(p);
  const done = (p: Plan) => p.date < t || !!p.reviewedAt || (p.date === t && p.items.length > 0 && endMin(p) < nowMin);

  const plans = [...data.plans].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const upcoming = plans.filter((p) => !done(p));
  const past = plans.filter(done).reverse();
  const season = seasonOn(data.seasons, t) ?? data.seasons.find((s) => s.start > t);
  const open = season ? openSlots(season, data.plans, t, addDays(t, 13)) : [];
  const next = upcoming[0] && (!open[0] || upcoming[0].date <= open[0].date) ? upcoming[0] : undefined;
  const week = weekFor(data.season, t, season?.id);
  const toReview = past.find((p) => !p.reviewedAt && p.items.length > 0 && daysBetween(p.date, t) <= 10);

  const rest: ({ kind: 'plan'; p: Plan } | { kind: 'open'; s: Slot })[] = [
    ...upcoming.filter((p) => p !== next).map((p) => ({ kind: 'plan' as const, p })),
    ...open.map((s) => ({ kind: 'open' as const, s })),
  ].sort((a, b) => (a.kind === 'plan' ? a.p.date : a.s.date).localeCompare(b.kind === 'plan' ? b.p.date : b.s.date));

  const match = (p: Plan) => {
    const s = q.trim().toLowerCase();
    return !s || [p.name, p.focus, p.notes, p.review, ...p.items.map((i) => store.drillById(i.drillId)?.name)].join(' ').toLowerCase().includes(s);
  };
  const pastShown = past.filter(match);
  const backupDue = data.plans.length >= 8 && Date.now() - (data.settings.lastBackup ?? 0) > 30 * 86400000;

  const blank = () => {
    const p: Plan = { id: uid('p'), name: 'New practice', date: today(1), start: '17:00', focus: '', age: data.settings.defaultAge, ice: 'half', players: data.settings.groupSize ?? 8, goalies: data.settings.goalies, style: data.settings.style, items: [], updatedAt: Date.now() };
    store.savePlan(p);
    go(`plan/${p.id}`);
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>Practices</h1>
        <div className="head-actions">
          <button className="btn btn-ghost" onClick={blank} aria-label="Blank plan"><Icon name="plus" /><span className="hide-sm">Blank plan</span></button>
          <button className="btn btn-primary" onClick={() => setBuilding(true)}><Icon name="wand" />Build a practice</button>
        </div>
      </div>

      {toReview && (
        <button className="ask" onClick={() => setReview(toReview)}>
          <Icon name="star" /><span><b>How did {whenLabel(toReview.date).toLowerCase() === 'today' ? "today's practice" : whenLabel(toReview.date) === 'Yesterday' ? "yesterday's practice" : `${fmtDate(toReview.date)}`} go?</b> <span>30 seconds now makes the next one better.</span></span><Icon name="right" size={18} />
        </button>
      )}

      {next && <NextCard p={next} />}

      {plans.length === 0 && !season && (
        <div className="start">
          <button className="card start-card" onClick={() => go('season')}>
            <Icon name="calendar" size={26} />
            <b>Plan the season</b>
            <span className="muted">Set your practice days once. You get a theme for every week, and each practice is one tap to build.</span>
          </button>
          <button className="card start-card" onClick={() => setBuilding(true)}>
            <Icon name="wand" size={26} />
            <b>Build one practice</b>
            <span className="muted">Age, minutes, skaters and what to work on. A full practice comes back in a second, and you can change anything.</span>
          </button>
          <button className="card start-card" onClick={() => go('drills')}>
            <Icon name="rink" size={26} />
            <b>Look through the drills</b>
            <span className="muted">{store.drills.length} animated drills and small-area games, filtered by age and group size. Or draw your own.</span>
          </button>
        </div>
      )}

      {rest.length > 0 && (
        <div className="section-row">
          <h2 className="section">Next two weeks</h2>
          {open.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => { const m = buildSlots(open); toast(`Built ${m.length} practices. Open any of them to change it.`); }}><Icon name="wand" size={16} />Build all {open.length}</button>}
        </div>
      )}
      {week?.focus && season && slotsBetween(season, week.weekOf, addDays(week.weekOf, 6)).length > 0 && <p className="theme-line"><Icon name="calendar" size={18} /><span>This week: <b>{week.focus}</b>{week.note ? <span className="muted"> · {week.note}</span> : null}</span></p>}
      <div className="plan-list">
        {rest.map((r) => (r.kind === 'plan' ? <PlanCard key={r.p.id} p={r.p} /> : (
          <OpenCard key={r.s.date + r.s.slot.start} s={r.s} focus={weekFor(data.season, r.s.date, season?.id)?.focus} onBuild={() => go(`plan/${buildSlots([r.s])[0].id}`)} onSkip={() => { store.update((d) => ({ ...d, seasons: d.seasons.map((x) => (x.id === season!.id ? { ...x, skip: [...x.skip, r.s.date] } : x)) })); toast(`No practice ${fmtDate(r.s.date)}. Put it back from the Season tab.`); }} />
        )))}
      </div>
      {!season && plans.length > 0 && (
        <button className="ask ask-quiet" onClick={() => go('season')}>
          <Icon name="calendar" /><span><b>Plan the whole season.</b> <span>Set your practice days once and get a theme for every week.</span></span><Icon name="right" size={18} />
        </button>
      )}

      {past.length > 0 && (
        <>
          <div className="section-row">
            <h2 className="section">Past practices</h2>
            {past.length > 6 && (
              <label className="search past-search"><Icon name="search" size={16} /><input placeholder="Search by drill, focus or note" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search past practices" /></label>
            )}
          </div>
          <div className="plan-list">{(allPast || q ? pastShown : pastShown.slice(0, 6)).map((p) => <PlanCard key={p.id} p={p} past />)}</div>
          {q && pastShown.length === 0 && <p className="muted">No past practice mentions that.</p>}
          {!allPast && !q && past.length > 6 && <button className="btn btn-ghost" onClick={() => setAllPast(true)}>Show all {past.length}</button>}
        </>
      )}
      {backupDue && (
        <button className="ask ask-quiet" onClick={() => go('settings')}>
          <Icon name="download" /><span><b>Save a backup of your practices.</b> <span>They live only on this device. One file keeps them safe.</span></span><Icon name="right" size={18} />
        </button>
      )}
      {building && <BuildDialog onClose={() => setBuilding(false)} />}
      {review && <ReviewDialog plan={review} onClose={() => setReview(null)} />}
    </div>
  );
}

function NextCard({ p }: { p: Plan }) {
  const store = useStore();
  const drills = p.items.flatMap((i) => [i.drillId, ...(i.stations ?? [])]).map((x) => store.drillById(x)).filter((d) => !!d);
  const gear = gearFor(drills);
  const planDrills = p.items.map((i) => store.drillById(i.drillId)).filter((d) => !!d);
  const [sheet, setSheet] = useState<number | null>(null);
  return (
    <section className="card next-card">
      <button className="next-main" onClick={() => go(`plan/${p.id}`)}>
        <span className="next-when">{whenLabel(p.date)} · {fmtTime(p.start)}</span>
        <b className="next-name">{p.name}</b>
        <span className="muted">{planMinutes(p)} min · {groupLabel(p.players, p.goalies)} · {p.items.length} drill{p.items.length === 1 ? '' : 's'}</span>
        <span className="mini-bar" aria-hidden="true">
          {p.items.map((i) => { const d = store.drillById(i.drillId); return <span key={i.id} style={{ flex: i.minutes, background: d ? catInfo(d.category).color : '#ccc' }} />; })}
        </span>
      </button>
      <div className="strip">
        {p.items.map((i) => {
          const d = store.drillById(i.drillId);
          return d && (
            <button key={i.id} onClick={() => setSheet(planDrills.indexOf(d))} aria-label={`Look at ${d.name}`}>
              <DrillThumb drill={d} accent={store.data.settings.accent} />
              <span>{d.name}</span>
              <b>{i.minutes} min</b>
            </button>
          );
        })}
      </div>
      {gear.length > 0 && <p className="gear"><b>Bring:</b> {gear.join(' · ')}</p>}
      <div className="next-actions">
        <button className="btn btn-dark btn-lg" onClick={() => go(`run/${p.id}`)} disabled={!p.items.length}><Icon name="whistle" />{loadRun(p.id) ? 'Back to practice' : 'Run practice'}</button>
        <button className="btn btn-lg" onClick={() => go(`plan/${p.id}`)}>Open</button>
      </div>
      {sheet !== null && planDrills[sheet] && <DrillSheet list={planDrills} index={sheet} onIndex={setSheet} onClose={() => setSheet(null)} inPlan />}
    </section>
  );
}

function OpenCard({ s, focus, onBuild, onSkip }: { s: Slot; focus?: string; onBuild: () => void; onSkip: () => void }) {
  return (
    <article className="plan-card card open-card">
      <div className="plan-date"><span>{fmtDate(s.date)}</span><b>{fmtTime(s.slot.start)}</b></div>
      <div className="plan-card-body">
        <h3>{focus || 'Not planned yet'}</h3>
        <p className="muted">{s.slot.minutes} min · nothing planned yet</p>
      </div>
      <div className="plan-card-actions">
        <button className="btn btn-ghost btn-icon" onClick={onSkip} aria-label={`No practice on ${fmtDate(s.date)}`} title="No practice that day"><Icon name="x" size={18} /></button>
        <button className="btn" onClick={onBuild}><Icon name="wand" size={18} />Build</button>
      </div>
    </article>
  );
}

export function PlanCard({ p, past }: { p: Plan; past?: boolean }) {
  const store = useStore();
  const mins = planMinutes(p);
  const loved = p.items.filter((i) => i.rating === 'hit').length;
  const flopped = p.items.filter((i) => i.rating === 'flop').length;
  return (
    <article className={'plan-card card' + (p.cancelled ? ' off' : '')}>
      <button className="plan-card-main" onClick={() => go(`plan/${p.id}`)}>
        <div className="plan-date"><span>{fmtDate(p.date)}</span><b>{fmtTime(p.start)}</b></div>
        <div className="plan-card-body">
          <h3>{p.name}</h3>
          <p className="muted">{p.cancelled ? 'Called off' : `${p.age} · ${p.players} skaters · ${mins} min`}{loved ? ` · ${loved} loved` : ''}{flopped ? ` · ${flopped} flopped` : ''}</p>
          <div className="mini-bar" aria-hidden="true">
            {p.items.map((i) => {
              const d = store.drillById(i.drillId);
              return <span key={i.id} style={{ flex: i.minutes, background: d ? catInfo(d.category).color : '#ccc' }} />;
            })}
          </div>
        </div>
      </button>
      {p.date === today() && !past && (
        <div className="plan-card-actions">
          <button className="btn btn-dark" onClick={() => go(`run/${p.id}`)} disabled={!p.items.length}><Icon name="whistle" />Run</button>
        </div>
      )}
    </article>
  );
}

const FOCUS_OPTS = CATEGORIES.filter((c) => !['warmup', 'cooldown', 'small-area'].includes(c.id));

export function BuildDialog({ onClose, replacePlan }: { onClose: () => void; replacePlan?: Plan }) {
  const store = useStore();
  const { data } = store;
  const [age, setAge] = useState<AgeGroup>(replacePlan?.age ?? data.settings.defaultAge);
  const [minutes, setMinutes] = useState(replacePlan ? planMinutes(replacePlan) || 60 : 60);
  const [players, setPlayers] = useState(replacePlan?.players ?? data.settings.groupSize ?? 8);
  const [ice, setIce] = useState<IceArea>(replacePlan?.ice ?? 'half');
  const [goalies, setGoalies] = useState(replacePlan?.goalies ?? data.settings.goalies ?? 1);
  const [style, setStyle] = useState<DrillStyle>(replacePlan?.style ?? data.settings.style ?? 'mix');
  const [date, setDate] = useState(replacePlan?.date ?? today(1));
  const season = seasonOn(data.seasons, date);
  const week = weekFor(data.season, date, season?.id);
  // until the coach picks something, follow that week's theme
  const [picked, setPicked] = useState<Category[] | null>(null);
  const focus = picked ?? week?.skills ?? [];
  const setFocus = (f: Category[]) => setPicked(f);
  const [start, setStart] = useState(replacePlan?.start ?? '17:00');

  const build = () => {
    const { plan: p, note } = makePlan(store.drills, data.plans, store.history, { age, minutes, players, ice, goalies, style, focus, date, start, week, seasonId: season?.id, replace: replacePlan }, uid);
    store.savePlan(p);
    // remember the group, so next time it's one tap
    store.update((d) => ({ ...d, settings: { ...d.settings, goalies, style, groupSize: d.settings.groupSize ?? players } }));
    if (note) toast(note);
    onClose();
    go(`plan/${p.id}`);
  };

  return (
    <Modal title={replacePlan ? 'Rebuild this practice' : 'Build a practice'} onClose={onClose}>
      <div className="form">
        <div className="form-row">
          <label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label>Start<input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        </div>
        <label>Age group
          <div className="chips">
            {AGE_GROUPS.map((a) => <button key={a} className={'chip' + (a === age ? ' on' : '')} aria-pressed={a === age} onClick={() => setAge(a)}>{a}</button>)}
          </div>
        </label>
        <label>How long
          <Segmented<string> label="Minutes" value={String(minutes)} onChange={(v) => setMinutes(Number(v))} options={[30, 45, 50, 60, 75, 90].map((m) => ({ id: String(m), label: `${m}′` }))} />
        </label>
        <div className="form-row">
          <label>Skaters<Stepper value={players} min={2} max={40} onChange={setPlayers} /></label>
          <label>Goalies<GoaliePick value={goalies} onChange={setGoalies} /></label>
        </div>
        <label>Ice you have
          <Segmented<IceArea> label="Ice" value={ice} onChange={setIce} options={[{ id: 'full', label: 'Full' }, { id: 'half', label: 'Half' }, { id: 'zone', label: 'One zone' }]} />
        </label>
        <label>Drills
          <StylePick value={style} onChange={setStyle} />
        </label>
        <label>{week?.focus && !picked ? `Work on (this week's theme: ${week.focus})` : 'Work on (optional)'}
          <div className="chips">
            {FOCUS_OPTS.map((c) => (
              <button key={c.id} className={'chip' + (focus.includes(c.id) ? ' on' : '')} aria-pressed={focus.includes(c.id)} onClick={() => setFocus(focus.includes(c.id) ? focus.filter((x) => x !== c.id) : [...focus, c.id])}>{c.label}</button>
            ))}
          </div>
        </label>
        <p className="muted">Picks drills that fit, warm-up to cool-down. It leans on drills you rated well and holds back ones you just ran.</p>
        <div className="row-actions">
          <button className="btn btn-primary btn-lg" onClick={build}><Icon name="wand" />{replacePlan ? 'Rebuild' : 'Build it'}</button>
        </div>
      </div>
    </Modal>
  );
}
