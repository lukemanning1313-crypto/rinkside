import { useState } from 'react';
import type { AgeGroup, Category, IceArea, Plan } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES } from '../model/types.ts';
import { buildPractice } from '../model/autobuild.ts';
import { useStore, uid } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { Icon } from '../components/Icon.tsx';
import { Empty, Modal, Segmented, Stepper, catInfo, fmtDate, addMinutes, toast } from '../components/ui.tsx';

export function today(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

export function planMinutes(p: Plan): number {
  return p.items.reduce((a, i) => a + i.minutes, 0);
}

function currentWeekFocus(season: { weekOf: string; focus: string; skills: Category[] }[]) {
  const t = today();
  return [...season].sort((a, b) => b.weekOf.localeCompare(a.weekOf)).find((w) => w.weekOf <= t);
}

export function PlansScreen() {
  const store = useStore();
  const { data } = store;
  const [building, setBuilding] = useState(false);
  const plans = [...data.plans].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const upcoming = plans.filter((p) => p.date >= today());
  const past = plans.filter((p) => p.date < today()).reverse();
  const week = data.settings.modules.season ? currentWeekFocus(data.season) : undefined;

  const blank = () => {
    const p: Plan = { id: uid('p'), name: 'New practice', date: today(1), start: '17:00', focus: '', age: data.settings.defaultAge, ice: 'half', players: data.settings.groupSize ?? 8, items: [], updatedAt: Date.now() };
    store.savePlan(p);
    go(`plan/${p.id}`);
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>Practice plans</h1>
        <div className="head-actions">
          <button className="btn btn-ghost" onClick={blank} aria-label="Blank plan"><Icon name="plus" /><span className="hide-sm">Blank plan</span></button>
          <button className="btn btn-primary" onClick={() => setBuilding(true)}><Icon name="wand" />Build a practice</button>
        </div>
      </div>
      {week && (
        <div className="banner">
          <Icon name="calendar" /> <span>This week's focus: <b>{week.focus || week.skills.map((s) => catInfo(s).label).join(', ')}</b></span>
        </div>
      )}
      {plans.length === 0 ? (
        <Empty title="No practices yet">
          <p>Build one in a few seconds: pick the age, how long you have and what to work on.</p>
          <button className="btn btn-primary" onClick={() => setBuilding(true)}><Icon name="wand" />Build a practice</button>
        </Empty>
      ) : (
        <>
          {upcoming.length > 0 && <h2 className="section">Coming up</h2>}
          <div className="plan-list">{upcoming.map((p) => <PlanCard key={p.id} p={p} />)}</div>
          {past.length > 0 && <h2 className="section">Past</h2>}
          <div className="plan-list">{past.map((p) => <PlanCard key={p.id} p={p} />)}</div>
        </>
      )}
      {building && <BuildDialog onClose={() => setBuilding(false)} defaultFocus={week?.skills ?? []} />}
    </div>
  );
}

function PlanCard({ p }: { p: Plan }) {
  const store = useStore();
  const mins = planMinutes(p);
  return (
    <article className="plan-card card">
      <button className="plan-card-main" onClick={() => go(`plan/${p.id}`)}>
        <div className="plan-date"><span>{fmtDate(p.date)}</span><b>{addMinutes(p.start, 0)}</b></div>
        <div className="plan-card-body">
          <h3>{p.name}</h3>
          <p className="muted">{p.age} · {p.players} players · {mins} min · {p.items.length} drills</p>
          <div className="mini-bar" aria-hidden="true">
            {p.items.map((i) => {
              const d = store.drillById(i.drillId);
              return <span key={i.id} style={{ flex: i.minutes, background: d ? catInfo(d.category).color : '#ccc' }} />;
            })}
          </div>
        </div>
      </button>
      <div className="plan-card-actions">
        <button className="btn btn-ghost btn-icon hide-sm" onClick={() => go(`print/${p.id}`)} aria-label="Print"><Icon name="print" /></button>
        <button className="btn btn-dark" onClick={() => go(`run/${p.id}`)}><Icon name="whistle" />Run</button>
      </div>
    </article>
  );
}

const FOCUS_OPTS = CATEGORIES.filter((c) => !['warmup', 'cooldown', 'small-area'].includes(c.id));

export function BuildDialog({ onClose, defaultFocus, replacePlan }: { onClose: () => void; defaultFocus?: Category[]; replacePlan?: Plan }) {
  const store = useStore();
  const { data } = store;
  const [age, setAge] = useState<AgeGroup>(replacePlan?.age ?? data.settings.defaultAge);
  const [minutes, setMinutes] = useState(replacePlan ? planMinutes(replacePlan) || 60 : 60);
  const [players, setPlayers] = useState(replacePlan?.players ?? data.settings.groupSize ?? 8);
  const [ice, setIce] = useState<IceArea>(replacePlan?.ice ?? 'half');
  const [focus, setFocus] = useState<Category[]>(defaultFocus ?? []);
  const [date, setDate] = useState(replacePlan?.date ?? today(1));
  const [start, setStart] = useState(replacePlan?.start ?? '17:00');

  const build = () => {
    const recent = [...data.plans].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).flatMap((p) => p.items.map((i) => i.drillId));
    const { items, note } = buildPractice(store.drills, { age, minutes, players, ice, focus, recent }, () => uid('i'));
    const name = focus.length ? focus.map((f) => catInfo(f).label).join(' + ') : 'Practice';
    const p: Plan = { id: replacePlan?.id ?? uid('p'), name: replacePlan?.name ?? name, date, start, focus: focus.map((f) => catInfo(f).label).join(', '), age, ice, players, items, notes: replacePlan?.notes, updatedAt: Date.now() };
    store.savePlan(p);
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
          <label>Ice you have
            <Segmented<IceArea> label="Ice" value={ice} onChange={setIce} options={[{ id: 'full', label: 'Full' }, { id: 'half', label: 'Half' }, { id: 'zone', label: 'One zone' }]} />
          </label>
        </div>
        <label>Work on (optional)
          <div className="chips">
            {FOCUS_OPTS.map((c) => (
              <button key={c.id} className={'chip' + (focus.includes(c.id) ? ' on' : '')} aria-pressed={focus.includes(c.id)} onClick={() => setFocus(focus.includes(c.id) ? focus.filter((x) => x !== c.id) : [...focus, c.id])}>{c.label}</button>
            ))}
          </div>
        </label>
        <p className="muted">Picks drills that fit the age, group size and ice from the drill bank, warm-up to cool-down. Change anything after.</p>
        <div className="row-actions">
          <button className="btn btn-primary btn-lg" onClick={build}><Icon name="wand" />{replacePlan ? 'Rebuild' : 'Build it'}</button>
        </div>
      </div>
    </Modal>
  );
}
