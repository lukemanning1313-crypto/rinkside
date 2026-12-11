import { useEffect, useMemo, useState } from 'react';
import { get as idbGet } from 'idb-keyval';
import type { AgeGroup, Category, Player, SeasonWeek } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES } from '../model/types.ts';
import { DEFAULT_SETTINGS, useStore, uid } from '../store/store.tsx';
import type { Data } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { decodePayload } from '../store/share.ts';
import type { Payload } from '../store/share.ts';
import { Icon } from '../components/Icon.tsx';
import { DrillBoard } from '../components/DrillBoard.tsx';
import { Empty, catInfo, fmtDate, toast } from '../components/ui.tsx';
import { today } from './PlansScreen.tsx';

const SWATCHES = ['#1F4FD8', '#0E7C86', '#15803D', '#B91C1C', '#7C3AED', '#C2410C', '#111827', '#B45309'];

export function SettingsScreen() {
  const store = useStore();
  const s = store.data.settings;
  const set = (patch: Partial<typeof s>) => store.update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const mod = (k: keyof typeof s.modules, v: boolean) => set({ modules: { ...s.modules, [k]: v } });

  const exportData = () => {
    const blob = new Blob([JSON.stringify(store.data, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `rinkside-backup-${today()}.json`;
    a.click();
  };
  const importData = (file: File) => {
    file.text().then((t) => {
      const d = JSON.parse(t) as Data;
      if (!Array.isArray(d.plans)) throw new Error('not a backup');
      if (!confirm('Replace everything on this device with this backup?')) return;
      store.update(() => ({ ...d, settings: { ...DEFAULT_SETTINGS, ...d.settings } }));
      toast('Backup restored');
    }).catch(() => toast("That file isn't a Rinkside backup."));
  };

  return (
    <div className="page narrow">
      <div className="page-head"><h1>Settings</h1></div>
      <section className="card form">
        <h2>Team</h2>
        <label>Team or group name<input value={s.teamName} onChange={(e) => set({ teamName: e.target.value })} /></label>
        <label>Usual age group
          <select value={s.defaultAge} onChange={(e) => set({ defaultAge: e.target.value as AgeGroup })}>{AGE_GROUPS.map((a) => <option key={a}>{a}</option>)}</select>
        </label>
        <label>Usual number of skaters
          <select value={s.groupSize ?? 0} onChange={(e) => set({ groupSize: Number(e.target.value) || undefined })}>
            <option value={0}>Not set</option>
            {Array.from({ length: 24 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n} skaters</option>)}
          </select>
          <span className="muted hint-inline">The drill library starts filtered to drills that work with this many, best fits first. New plans start with it too.</span>
        </label>
        <fieldset>
          <legend>Team color (your players on every diagram)</legend>
          <div className="swatches">
            {SWATCHES.map((c) => (
              <button key={c} className={'swatch' + (c === s.accent ? ' on' : '')} style={{ background: c }} onClick={() => set({ accent: c })} aria-label={`Use color ${c}`} aria-pressed={c === s.accent} />
            ))}
          </div>
        </fieldset>
      </section>
      <section className="card form">
        <h2>Extras</h2>
        <p className="muted">Turn on only what you use. The core (plans, drills, run mode) is always there.</p>
        <Toggle on={s.modules.roster} set={(v) => mod('roster', v)} title="Roster, lines and attendance" body="Your players with numbers and lines. Attendance on each plan; reps in run mode go by line." />
        <Toggle on={s.modules.season} set={(v) => mod('season', v)} title="Season planner" body="Map a focus to each week and see which skills your practices have covered." />
        <Toggle on={s.modules.notes} set={(v) => mod('notes', v)} title="Practice notes" body="Voice or typed notes from the bench, saved to the drill, reviewed after." />
        <Toggle on={s.modules.sharing} set={(v) => mod('sharing', v)} title="Send and share" body="Send a plan or drill to your iPad or staff as a link or QR code." />
      </section>
      <section className="card form">
        <h2>Your data</h2>
        <p className="muted">Everything is saved on this device only. Back it up now and then, or to move it to another device.</p>
        <div className="row-actions">
          <button className="btn btn-ghost" onClick={exportData}><Icon name="download" />Download backup</button>
          <label className="btn btn-ghost file-btn"><Icon name="upload" />Restore backup<input type="file" accept="application/json" onChange={(e) => e.target.files?.[0] && importData(e.target.files[0])} /></label>
        </div>
      </section>
    </div>
  );
}

function Toggle({ on, set, title, body }: { on: boolean; set: (v: boolean) => void; title: string; body: string }) {
  return (
    <label className="toggle-row">
      <span><b>{title}</b><span className="muted">{body}</span></span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} />
    </label>
  );
}

export function RosterScreen() {
  const store = useStore();
  const players = [...store.data.players].sort((a, b) => (a.line ?? '~').localeCompare(b.line ?? '~') || Number(a.number) - Number(b.number));
  const upd = (p: Player) => store.update((d) => ({ ...d, players: d.players.map((x) => (x.id === p.id ? p : x)) }));
  const add = () => store.update((d) => ({ ...d, players: [...d.players, { id: uid('pl'), name: '', number: '', position: 'F', line: 'Line 1' }] }));
  return (
    <div className="page narrow">
      <div className="page-head"><h1>Roster</h1><div className="head-actions"><button className="btn btn-primary" onClick={add}><Icon name="plus" />Add player</button></div></div>
      {players.length === 0 ? <Empty title="No players yet"><p>Add your group. Lines you set here become the rep groups in run mode.</p></Empty> : (
        <div className="card roster">
          <div className="roster-row head"><span>#</span><span>Name</span><span>Pos</span><span>Line / group</span><span /></div>
          {players.map((p) => (
            <div className="roster-row" key={p.id}>
              <input value={p.number} onChange={(e) => upd({ ...p, number: e.target.value })} aria-label="Number" inputMode="numeric" />
              <input value={p.name} onChange={(e) => upd({ ...p, name: e.target.value })} aria-label="Name" placeholder="Name" />
              <select value={p.position} onChange={(e) => upd({ ...p, position: e.target.value as Player['position'] })} aria-label="Position"><option>F</option><option>D</option><option>G</option></select>
              <input value={p.line ?? ''} onChange={(e) => upd({ ...p, line: e.target.value })} aria-label="Line" placeholder="Line 1" />
              <button className="btn btn-ghost btn-icon" onClick={() => store.update((d) => ({ ...d, players: d.players.filter((x) => x.id !== p.id) }))} aria-label="Remove player"><Icon name="trash" size={18} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function monday(iso: string) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export function SeasonScreen() {
  const store = useStore();
  const weeks = [...store.data.season].sort((a, b) => a.weekOf.localeCompare(b.weekOf));
  const upd = (w: SeasonWeek) => store.update((d) => ({ ...d, season: d.season.map((x) => (x.id === w.id ? w : x)) }));
  const add = () => {
    const last = weeks[weeks.length - 1];
    const base = last ? new Date(last.weekOf + 'T12:00:00') : new Date(monday(today()) + 'T12:00:00');
    if (last) base.setDate(base.getDate() + 7);
    store.update((d) => ({ ...d, season: [...d.season, { id: uid('w'), weekOf: base.toISOString().slice(0, 10), focus: '', skills: [] }] }));
  };
  // minutes per category across all plans, to show what's been covered
  const coverage = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of store.data.plans) for (const it of p.items) {
      const d = store.drillById(it.drillId);
      if (d) m[d.category] = (m[d.category] ?? 0) + it.minutes;
    }
    return m;
  }, [store.data.plans, store.drills]);
  const max = Math.max(1, ...Object.values(coverage));
  const skillCats = CATEGORIES.filter((c) => c.id !== 'warmup' && c.id !== 'cooldown');

  return (
    <div className="page narrow">
      <div className="page-head"><h1>Season</h1><div className="head-actions"><button className="btn btn-primary" onClick={add}><Icon name="plus" />Add week</button></div></div>
      <section className="card">
        <h2>Minutes spent so far</h2>
        <div className="coverage">
          {skillCats.map((c) => (
            <div key={c.id} className="cov-row">
              <span>{c.label}</span>
              <span className="cov-bar"><i style={{ width: `${((coverage[c.id] ?? 0) / max) * 100}%`, background: c.color }} /></span>
              <b>{coverage[c.id] ?? 0}′</b>
            </div>
          ))}
        </div>
      </section>
      {weeks.length === 0 ? <Empty title="No weeks planned"><p>Add a week and pick what to emphasize. "Build a practice" starts from the current week's focus.</p></Empty> : (
        <div className="weeks">
          {weeks.map((w) => (
            <div key={w.id} className={'card week' + (w.weekOf === monday(today()) ? ' current' : '')}>
              <div className="week-head">
                <b>Week of {fmtDate(w.weekOf)}</b>
                <button className="btn btn-ghost btn-icon" onClick={() => store.update((d) => ({ ...d, season: d.season.filter((x) => x.id !== w.id) }))} aria-label="Remove week"><Icon name="trash" size={18} /></button>
              </div>
              <input value={w.focus} placeholder="Theme, e.g. Puck protection" onChange={(e) => upd({ ...w, focus: e.target.value })} aria-label="Week focus" />
              <div className="chips">
                {skillCats.map((c) => (
                  <button key={c.id} className={'chip' + (w.skills.includes(c.id) ? ' on' : '')} aria-pressed={w.skills.includes(c.id)} onClick={() => upd({ ...w, skills: w.skills.includes(c.id) ? w.skills.filter((x) => x !== c.id) : [...w.skills, c.id as Category] })}>{c.label}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AudioNote({ k }: { k: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    let u: string | undefined;
    idbGet(k).then((b: Blob | undefined) => { if (b) { u = URL.createObjectURL(b); setUrl(u); } });
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [k]);
  return url ? <audio controls src={url} /> : <span className="muted">Audio missing</span>;
}

export function NotesScreen() {
  const store = useStore();
  const notes = store.data.notes;
  return (
    <div className="page narrow">
      <div className="page-head"><h1>Practice notes</h1></div>
      {notes.length === 0 ? <Empty title="No notes yet"><p>In run mode, hold the mic button to save a voice note, or type one. They land here, tagged to the drill.</p></Empty> : (
        <div className="notes">
          {notes.map((n) => {
            const d = n.drillId ? store.drillById(n.drillId) : undefined;
            const p = store.data.plans.find((x) => x.id === n.planId);
            return (
              <div key={n.id} className="card note">
                <div className="note-head">
                  <span className="muted">{new Date(n.at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                  {d && <button className="link" onClick={() => go(`drill/${d.id}`)}>{d.name}</button>}
                  {p && <span className="muted">· {p.name}</span>}
                  <button className="btn btn-ghost btn-icon" onClick={() => store.update((s) => ({ ...s, notes: s.notes.filter((x) => x.id !== n.id) }))} aria-label="Delete note"><Icon name="trash" size={18} /></button>
                </div>
                {n.text && <p>{n.text}</p>}
                {n.audioKey && <AudioNote k={n.audioKey} />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ImportScreen({ payload }: { payload: string }) {
  const store = useStore();
  const [p, setP] = useState<Payload | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { decodePayload(payload).then(setP).catch(() => setErr(true)); }, [payload]);
  if (err) return <div className="page narrow"><Empty title="That link didn't open">It may have been cut short when it was copied.</Empty></div>;
  if (!p || !store.ready) return null;
  const save = () => {
    if (p.kind === 'drill') {
      store.saveDrill({ ...p.drill, source: 'custom' });
      go(`drill/${p.drill.id}`);
    } else {
      for (const d of p.drills) store.saveDrill({ ...d, source: 'custom' });
      store.savePlan(p.plan);
      go(`plan/${p.plan.id}`);
    }
    toast('Saved on this device');
  };
  return (
    <div className="page narrow">
      <div className="page-head"><h1>Shared with you</h1></div>
      <div className="card">
        {p.kind === 'drill' ? (
          <>
            <h2>{p.drill.name}</h2>
            <DrillBoard drill={p.drill} accent={store.data.settings.accent} />
            <p>{p.drill.summary}</p>
          </>
        ) : (
          <>
            <h2>{p.plan.name}</h2>
            <p className="muted">{fmtDate(p.plan.date)} · {p.plan.age} · {p.plan.items.length} drills</p>
            <ol>{p.plan.items.map((it) => <li key={it.id}>{store.drillById(it.drillId)?.name ?? p.drills.find((d) => d.id === it.drillId)?.name ?? 'Drill'} · {it.minutes} min</li>)}</ol>
          </>
        )}
        <div className="row-actions">
          <button className="btn btn-primary btn-lg" onClick={save}><Icon name="download" />Save to this device</button>
          {p.kind === 'plan' && <button className="btn btn-dark btn-lg" onClick={() => { save(); go(`run/${p.plan.id}`); }}><Icon name="whistle" />Save and run</button>}
        </div>
      </div>
    </div>
  );
}

export { catInfo };
