import { ageName } from '../model/region.ts';
import { useMemo, useState } from 'react';
import type { AgeGroup, Category, DrillStyle, IceArea, Plan, PlanFormat, PlanDay, Season } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES } from '../model/types.ts';
import { addDays, dayOfWeek, daysBetween, monday, today } from '../model/dates.ts';
import { isOver, ratingsOf } from '../model/history.ts';
import { blankPlan, leanOn, makePlan, skillMinutes } from '../model/planner.ts';
import { drillIn, defaultFormat, drillIds, fmtMin, perStation, stationCount } from '../model/stations.ts';
import { planGear } from '../model/gear.ts';
import { dayFor, gameAfter, openSlots, seasonOn, slotsBetween, weekFor } from '../model/season.ts';
import type { Slot } from '../model/season.ts';
import { useStore, uid } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { InstallHint } from '../components/InstallHint.tsx';
import { Icon } from '../components/Icon.tsx';
import { DateTile, DrillThumb, FormatPick, GoaliePick, Modal, Segmented, Stepper, StylePick, catInfo, groupLabel, fmtDate, fmtTime, toast, DayPick } from '../components/ui.tsx';
import { DrillBoard } from '../components/DrillBoard.tsx';
import { asPlanned } from '../model/fit.ts';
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
    for (const { date, slot, seasonId } of slots) {
      const season = store.data.seasons.find((s) => s.id === seasonId);
      if (!season) continue;
      const week = weekFor(store.data.season, date, season.id);
      const { plan } = makePlan(store.drills, plans, store.history, {
        age: season.age, minutes: slot.minutes, players: season.players, ice: slot.ice, goalies: season.goalies ?? store.data.settings.goalies, style: season.style ?? store.data.settings.style, format: dayFor(season, date) ? 'group' : season.format, day: dayFor(season, date), focus: dayFor(season, date) ? [] : week?.skills ?? [], date, start: slot.start, week, seasonId: season.id,
      }, uid);
      if (week?.note && !plan.day) plan.notes = `Watch for: ${week.note}`;
      plans = [...plans, plan];
      made.push(plan);
    }
    store.update((d) => ({ ...d, plans: [...made, ...d.plans] }));
    return made;
  };
}

type View = 'list' | 'calendar' | 'season';
const VIEW_AT: Record<View, string> = { list: 'plans', calendar: 'calendar', season: 'season' };

/** The top of the Practices tab, the same over the list, the month and the season. */
export function PracticesHead({ view }: { view: View }) {
  const store = useStore();
  const [building, setBuilding] = useState(false);
  const { data } = store;
  const blank = () => {
    const p = blankPlan(data.settings, uid);
    store.savePlan(p);
    go(`plan/${p.id}`);
  };

  const started = data.plans.length > 0 || data.seasons.length > 0;
  return (
    <div className="page-head practices-head">
      <h1>Practices</h1>
      {(started || view !== 'list') && <Segmented<View> label="Show practices as" value={view} onChange={(v) => go(VIEW_AT[v])} options={[{ id: 'list', label: 'List' }, { id: 'calendar', label: 'Calendar' }, { id: 'season', label: 'Season' }]} />}
      <div className="head-actions">
        <button className="btn btn-ghost" onClick={blank} aria-label="Blank plan"><Icon name="plus" /><span className="hide-sm">Blank plan</span></button>
        {started && <button className="btn btn-primary" onClick={() => setBuilding(true)}><Icon name="wand" />Build a practice</button>}
      </div>
      {building && <BuildDialog onClose={() => setBuilding(false)} />}
    </div>
  );
}

export function PlansScreen() {
  const store = useStore();
  const { data } = store;
  const buildSlots = useBuildSlot();
  const hello = store.drillById('simple-trans-2on0-one-pass');
  const [building, setBuilding] = useState(false);
  const [review, setReview] = useState<Plan | null>(null);
  const [allPast, setAllPast] = useState(false);
  const [q, setQ] = useState('');
  const t = today();
  const done = (p: Plan) => isOver(p);

  const plans = [...data.plans].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const upcoming = plans.filter((p) => !done(p));
  const past = plans.filter(done).reverse();
  const season = seasonOn(data.seasons, t) ?? data.seasons.find((s) => s.start > t);
  const nextGame = season?.games?.filter((g) => g.date >= t && g.date <= addDays(t, 14)).sort((a, b) => a.date.localeCompare(b.date))[0];
  // a coach can run two teams at once
  const current = data.seasons.filter((s) => s.start <= addDays(t, 13) && s.end >= t);
  const open = current.flatMap((s) => openSlots(s, data.plans, t, addDays(t, 13))).sort((a, b) => a.date.localeCompare(b.date) || a.slot.start.localeCompare(b.slot.start));
  const next = upcoming[0] && (!open[0] || upcoming[0].date <= open[0].date) ? upcoming[0] : undefined;
  // once this week's ice is done, the theme that matters is the next one
  const ahead = upcoming[0] && open[0] ? (upcoming[0].date < open[0].date ? upcoming[0].date : open[0].date) : upcoming[0]?.date ?? open[0]?.date;
  const themeDay = ahead && monday(ahead) === addDays(monday(t), 7) ? ahead : t;
  const week = weekFor(data.season, themeDay, season?.id);
  const toReview = past.find((p) => !p.reviewedAt && p.items.length > 0 && daysBetween(p.date, t) <= 10);

  const rest: ({ kind: 'plan'; p: Plan } | { kind: 'open'; s: Slot })[] = [
    ...upcoming.filter((p) => p !== next).map((p) => ({ kind: 'plan' as const, p })),
    ...open.map((s) => ({ kind: 'open' as const, s })),
  ].sort((a, b) => (a.kind === 'plan' ? a.p.date : a.s.date).localeCompare(b.kind === 'plan' ? b.p.date : b.s.date));

  const match = (p: Plan) => {
    const s = q.trim().toLowerCase();
    return !s || [p.name, p.focus, p.notes, p.review, ...data.notes.filter((n) => n.planId === p.id).map((n) => n.text), ...p.items.flatMap(drillIds).map((id) => store.drillById(id)?.name)].join(' ').toLowerCase().includes(s);
  };
  const pastShown = past.filter(match);
  const backupDue = data.plans.length >= 8 && Date.now() - (data.settings.lastBackup ?? 0) > 30 * 86400000;

  return (
    <div className="page">
      <PracticesHead view="list" />

      {toReview && (
        <button className="ask" onClick={() => setReview(toReview)}>
          <Icon name="star" /><span><b>How did {whenLabel(toReview.date).toLowerCase() === 'today' ? "today's practice" : whenLabel(toReview.date) === 'Yesterday' ? "yesterday's practice" : `${fmtDate(toReview.date)}`} go?</b> <span>30 seconds now makes the next one better.</span></span><Icon name="right" size={18} />
        </button>
      )}

      {next && <NextCard p={next} />}
      {next && <InstallHint />}

      {plans.length === 0 && !season && (
        <section className="card hello">
          <div className="hello-text">
            <h2>Plan your next practice in a minute.</h2>
            <p>Say how many skaters, how much ice and what to work on. You get a full plan with every drill drawn and moving. Change anything, then run it from the bench.</p>
            <button className="btn btn-primary btn-big" onClick={() => setBuilding(true)}><Icon name="wand" />Build a practice</button>
          </div>
          {hello && <button className="hello-ice" onClick={() => go('drills')} aria-label={`${hello.name}. Look through the drills`}><DrillBoard drill={hello} accent={store.data.settings.accent} autoPlay loop controls="none" /></button>}
        </section>
      )}
      {plans.length === 0 && !season && (
        <div className="start start-two">
          <button className="card start-card" onClick={() => go('season')}>
            <Icon name="calendar" size={26} />
            <b>Plan the season</b>
            <span className="muted">Set your practice days once. You get a theme for every week, and each practice is one tap to build.</span>
          </button>
          <button className="card start-card" onClick={() => go('drills')}>
            <Icon name="rink" size={26} />
            <b>Look through the drills</b>
            <span className="muted">{store.drills.length} animated drills and small-area games, filtered by age and group size. Or draw your own.</span>
          </button>
        </div>
      )}
      {!next && <InstallHint />}

      {rest.length > 0 && (
        <div className="section-row">
          <h2 className="section">Coming up</h2>
          {open.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => { const m = buildSlots(open); toast(`Built ${m.length} practices. Open any of them to change it.`); }}><Icon name="wand" size={16} />Build all {open.length}</button>}
        </div>
      )}
      {week?.focus && season && slotsBetween(season, week.weekOf, addDays(week.weekOf, 6)).length > 0 && <p className="theme-line"><Icon name="calendar" size={18} /><span>{themeDay === t ? 'This week' : 'Next week'}: <b>{week.focus}</b>{week.note ? <span className="muted"> · {week.note}</span> : null}</span></p>}
      {nextGame && <p className="theme-line"><Icon name="trophy" size={18} /><span>Next game: <b>{fmtDate(nextGame.date)}</b>{nextGame.vs ? `, ${nextGame.vs}` : ''}</span></p>}
      <div className="plan-list">
        {rest.map((r) => (r.kind === 'plan' ? <PlanCard key={r.p.id} p={r.p} /> : (
          <OpenCard key={r.s.seasonId + r.s.date + r.s.slot.start} s={r.s} team={current.length > 1 ? current.find((x) => x.id === r.s.seasonId)?.name : undefined} focus={weekFor(data.season, r.s.date, r.s.seasonId)?.focus} onBuild={() => go(`plan/${buildSlots([r.s])[0].id}`)} onSkip={() => { store.update((d) => ({ ...d, seasons: d.seasons.map((x) => (x.id === r.s.seasonId ? { ...x, skip: [...x.skip, r.s.date] } : x)) })); toast(`No practice ${fmtDate(r.s.date)}. You can put it back under Season.`); }} />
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

/** The practice as a bar of colors, one per drill, stations split evenly. */
export function MiniBar({ p }: { p: Plan }) {
  const store = useStore();
  return (
    <span className="mini-bar" aria-hidden="true">
      {p.items.flatMap((i) => (i.rotate ? drillIds(i) : [i.drillId]).map((x) => {
        const d = store.drillById(x);
        return <span key={i.id + x} style={{ flex: i.rotate ? perStation(i) : i.minutes, background: d ? catInfo(d.category).color : '#ccc' }} />;
      }))}
    </span>
  );
}

/** Whose ice it is, for a coach running two teams at once. */
export function teamOfPlan(seasons: Season[], p: Plan): string | undefined {
  const near = seasons.filter((s) => s.start <= p.date && p.date <= s.end);
  return near.length > 1 ? near.find((s) => s.id === p.seasonId)?.name : undefined;
}

function NextCard({ p }: { p: Plan }) {
  const store = useStore();
  const team = teamOfPlan(store.data.seasons, p);
  const drills = p.items.flatMap((i) => drillIds(i).map((_, k) => drillIn(p, i, k, store.drillById))).filter((d) => !!d);
  const gear = planGear(p, store.drillById);
  const planDrills = drills;
  const [sheet, setSheet] = useState<number | null>(null);
  return (
    <section className="card next-card">
      <button className="next-main" onClick={() => go(`plan/${p.id}`)}>
        <span className="next-when">{whenLabel(p.date)} · {fmtTime(p.start)}</span>
        <b className="next-name">{p.name}</b>
        <span className="muted">{team && <b className="team-name">{team} · </b>}{planMinutes(p)} min · {groupLabel(p.players, p.goalies)} · {drills.length} drill{drills.length === 1 ? '' : 's'}</span>
        <MiniBar p={p} />
      </button>
      <div className="strip">
        {p.items.flatMap((i) => (i.rotate ? drillIds(i) : [i.drillId]).map((x, k) => ({ i, x, k }))).map(({ i, x, k }) => {
          const d = drillIn(p, i, k, store.drillById);
          return d && (
            <button key={i.id + x} onClick={() => setSheet(planDrills.indexOf(d))} aria-label={`Look at ${d.name}`}>
              <DrillThumb drill={asPlanned(d, p.goalies)} accent={store.data.settings.accent} />
              <span>{d.name}</span>
              <b>{i.rotate ? `Station · ${fmtMin(perStation(i))}` : `${i.minutes} min`}</b>
            </button>
          );
        })}
      </div>
      {gear.length > 0 && <p className="gear"><b>Bring:</b> {gear.join(' · ')}</p>}
      <div className="next-actions">
        <button className="btn btn-dark btn-lg" onClick={() => go(`run/${p.id}`)} disabled={!p.items.length}><Icon name="whistle" />{loadRun(p.id) ? 'Back to practice' : 'Run practice'}</button>
        <button className="btn btn-lg" onClick={() => go(`plan/${p.id}`)}>Open</button>
      </div>
      {sheet !== null && planDrills[sheet] && <DrillSheet list={planDrills} index={sheet} onIndex={setSheet} onClose={() => setSheet(null)} inPlan goalies={p.goalies} />}
    </section>
  );
}

function OpenCard({ s, focus, team, onBuild, onSkip }: { s: Slot; focus?: string; team?: string; onBuild: () => void; onSkip: () => void }) {
  return (
    <article className="plan-card card open-card">
      <DateTile iso={s.date} />
      <div className="plan-card-body">
        <h3>{focus || 'Not planned yet'}</h3>
        <p className="muted">{team ? `${team} · ` : ''}{fmtTime(s.slot.start)} · {s.slot.minutes} min{focus ? ' · not planned yet' : ''}</p>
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
  const team = teamOfPlan(store.data.seasons, p);
  const loved = p.items.flatMap(ratingsOf).filter((r) => r.rating === 'hit').length;
  const flopped = p.items.flatMap(ratingsOf).filter((r) => r.rating === 'flop').length;
  return (
    <article className={'plan-card card' + (p.cancelled ? ' off' : '')}>
      <button className="plan-card-main" onClick={() => go(`plan/${p.id}`)}>
        <DateTile iso={p.date} />
        <div className="plan-card-body">
          <h3>{p.name}</h3>
          <p className="muted">{team && <b className="team-name">{team} · </b>}{p.cancelled ? 'Called off' : past ? `${mins} min` : `${fmtTime(p.start)} · ${mins} min · ${groupLabel(p.players)}`}{loved ? ` · ${loved} loved` : ''}{flopped ? ` · ${flopped} flopped` : ''}</p>
          <MiniBar p={p} />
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

export function BuildDialog({ onClose, replacePlan, on }: { onClose: () => void; replacePlan?: Plan; /** Start on this day. */ on?: string }) {
  const store = useStore();
  const { data } = store;
  // with a season set up, start from the next ice time that has no plan yet
  const [open] = useState(() => { if (on) { const s = seasonOn(data.seasons, on); const slot = s?.slots.find((x) => x.dow === dayOfWeek(on)) ?? s?.slots[0]; return s && slot ? { date: on, slot, s } : undefined; } const s = replacePlan ? undefined : seasonOn(data.seasons, today()); const o = s && openSlots(s, data.plans, today(), addDays(today(), 45))[0]; return o && s ? { ...o, s } : undefined; });
  const [age, setAge] = useState<AgeGroup>(replacePlan?.age ?? open?.s.age ?? data.settings.defaultAge);
  const [minutes, setMinutes] = useState(replacePlan ? planMinutes(replacePlan) || 60 : open?.slot.minutes ?? 60);
  const [players, setPlayers] = useState(replacePlan?.players ?? open?.s.players ?? data.settings.groupSize ?? 8);
  const [ice, setIce] = useState<IceArea>(replacePlan?.ice ?? open?.slot.ice ?? 'half');
  const [goalies, setGoalies] = useState(replacePlan?.goalies ?? open?.s.goalies ?? data.settings.goalies ?? 1);
  const [style, setStyle] = useState<DrillStyle>(replacePlan?.style ?? data.settings.style ?? 'mix');
  const [format, setFormat] = useState<PlanFormat | undefined>(replacePlan?.format);
  const [dayPick, setDay] = useState<PlanDay | 'regular' | undefined>(replacePlan ? replacePlan.day ?? 'regular' : undefined);
  const [date, setDate] = useState(replacePlan?.date ?? on ?? open?.date ?? today(1));
  const season = data.seasons.find((s) => s.id === replacePlan?.seasonId && s.start <= date && date <= s.end) ?? seasonOn(data.seasons, date);
  const week = weekFor(data.season, date, season?.id);
  const game = gameAfter(season, date);
  // a game tomorrow suggests a light one; the coach has the last word
  const day = dayPick === 'regular' ? undefined : dayPick ?? dayFor(season, date);
  // until the coach picks something, follow that week's theme
  const [picked, setPicked] = useState<Category[] | null>(null);
  const focus = picked ?? week?.skills ?? [];
  const light = useMemo(() => {
    const lean = leanOn(skillMinutes(data.plans, date, store.drillById, replacePlan?.id)) ?? {};
    const young = AGE_GROUPS.indexOf(age) < AGE_GROUPS.indexOf('12U');
    return (Object.entries(lean) as [Category, number][]).filter(([c, w]) => w >= 1.4 && !(young && c === 'defending')).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([c]) => catInfo(c).label.toLowerCase());
  }, [data.plans, date, age]);
  const setFocus = (f: Category[]) => setPicked(f);
  const [start, setStart] = useState(replacePlan?.start ?? open?.slot.start ?? '17:00');

  /** Moving to another ice day brings that day's time, length and ice along. */
  const pickDate = (d: string) => {
    if (!d) return;
    setDate(d);
    const slot = seasonOn(data.seasons, d)?.slots.find((x) => x.dow === dayOfWeek(d));
    if (slot) { setStart(slot.start); if (!replacePlan) { setMinutes(slot.minutes); setIce(slot.ice); } }
  };

  const build = () => {
    const { plan: p, note } = makePlan(store.drills, data.plans, store.history, { age, minutes, players, ice, goalies, style, format: day ? 'group' : format ?? defaultFormat(age, players, ice), day, focus: day ? [] : focus, date, start, week, seasonId: season?.id, replace: replacePlan }, uid);
    const usual = data.seasons.find((s) => s.id === p.seasonId)?.slots.find((s) => s.dow === dayOfWeek(date) && s.start === start)?.minutes;
    store.savePlan({ ...p, iceMinutes: usual === minutes ? undefined : minutes });
    // the first practice sets the normal group; after that a one-off (two goalies at a guest skate) doesn't change it
    if (!data.settings.groupSize) store.update((d) => ({ ...d, settings: { ...d.settings, goalies, style, groupSize: players, defaultAge: age } }));
    if (note) toast(note);
    onClose();
    go(`plan/${p.id}`);
  };

  return (
    <Modal title={replacePlan ? 'Rebuild this practice' : 'Build a practice'} onClose={onClose}>
      <div className="form">
        <div className="form-row">
          <label>Date<input type="date" value={date} onChange={(e) => pickDate(e.target.value)} /></label>
          <label>Start<input type="time" value={start} onChange={(e) => e.target.value && setStart(e.target.value)} /></label>
        </div>
        <label>What kind of practice
          <DayPick value={day} onChange={(d) => setDay(d ?? 'regular')} />
          {game && <span className="pick-note"><b>Game the next day{game.vs ? `: ${game.vs}` : ''}.</b></span>}
        </label>
        <label>Age group
          <div className="chips">
            {AGE_GROUPS.map((a) => <button key={a} className={'chip' + (a === age ? ' on' : '')} aria-pressed={a === age} onClick={() => setAge(a)}>{ageName(a)}</button>)}
          </div>
        </label>
        <label>How long
          <Segmented<string> label="Minutes" value={String(minutes)} onChange={(v) => setMinutes(Number(v))} options={[...new Set([30, 45, 50, 60, 75, 90, minutes])].sort((a, b) => a - b).map((m) => ({ id: String(m), label: `${m}′` }))} />
        </label>
        <div className="form-row">
          <label>Skaters<Stepper value={players} min={1} max={40} onChange={setPlayers} /></label>
          <label>Goalies<GoaliePick value={goalies} onChange={setGoalies} /></label>
        </div>
        <label>Ice you have
          <Segmented<IceArea> label="Ice" value={ice} onChange={setIce} options={[{ id: 'full', label: 'Full' }, { id: 'half', label: 'Half' }, { id: 'zone', label: 'One zone' }]} />
        </label>
        {!day && (stationCount(players, ice) > 1 || format === 'stations') && <label>How you run it
          <FormatPick value={format ?? defaultFormat(age, players, ice)} onChange={setFormat} players={players} ice={ice} />
        </label>}
        <label>Drills
          <StylePick value={style} onChange={setStyle} />
        </label>
        {!day && <label>{week?.focus && !picked ? `Work on (this week's theme: ${week.focus})` : 'Work on (optional)'}
          <div className="chips">
            {FOCUS_OPTS.map((c) => (
              <button key={c.id} className={'chip' + (focus.includes(c.id) ? ' on' : '')} aria-pressed={focus.includes(c.id)} onClick={() => setFocus(focus.includes(c.id) ? focus.filter((x) => x !== c.id) : [...focus, c.id])}>{c.label}</button>
            ))}
          </div>
        </label>}
        <p className="muted">Picks drills that fit, warm-up to cool-down. It leans on drills you rated well and holds back ones you just ran.{!day && !focus.length && light.length ? ` You've been light on ${light.join(' and ')}, so it leans that way.` : ''}</p>
        <div className="row-actions stick">
          <button className="btn btn-primary btn-lg" onClick={build}><Icon name="wand" />{replacePlan ? 'Rebuild' : 'Build it'}</button>
        </div>
      </div>
    </Modal>
  );
}
