import { InstallHint } from '../components/InstallHint.tsx';
import { saveFile } from '../store/share.ts';
import { ageName, defaultAgeNames, defaultUnits } from '../model/region.ts';
import { useEffect, useState } from 'react';
import { makeBackup, readBackup } from '../store/backup.ts';
import { AudioNote, dayOf } from '../components/DrillNotes.tsx';
import type { AgeGroup, Drill, Plan, Player, PracticeNote } from '../model/types.ts';
import { AGE_GROUPS } from '../model/types.ts';
import { useStore, uid } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { compareShared, linkPayload, mergeShared, decodePayload } from '../store/share.ts';
import type { Payload } from '../store/share.ts';
import { Icon } from '../components/Icon.tsx';
import { DrillBoard } from '../components/DrillBoard.tsx';
import { DrillThumb, Empty, GoaliePick, Segmented, StylePick, addMinutes, catInfo, fmtDate, fmtTime, groupLabel, toast } from '../components/ui.tsx';
import { drillIds, drillIn } from '../model/stations.ts';
import { planGear } from '../model/gear.ts';

const SWATCHES = ['#1F4FD8', '#0E7C86', '#15803D', '#B91C1C', '#7C3AED', '#C2410C', '#111827', '#B45309'];

export function SettingsScreen() {
  const store = useStore();
  const [link, setLink] = useState('');
  const s = store.data.settings;
  const set = (patch: Partial<typeof s>) => store.update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const mod = (k: keyof typeof s.modules, v: boolean) => set({ modules: { ...s.modules, [k]: v } });

  const exportData = async () => {
    const { file, missing } = await makeBackup(store.data);
    if (!(await saveFile(file))) return;
    if (missing) toast(`Saved, but ${missing === 1 ? 'one photo or voice note' : `${missing} photos or voice notes`} couldn't be read. Try again in a minute.`);
    else set({ lastBackup: Date.now() });
  };
  const importData = (file: File) => {
    readBackup(file).then(async (b) => {
      if (!confirm('Replace everything on this device with this backup?')) return;
      const d = await b.apply();
      store.update(() => d);
      toast('Backup restored');
    }).catch(() => toast("That file isn't a Rinkside backup."));
  };

  return (
    <div className="page narrow">
      <div className="page-head"><h1>Settings</h1></div>
      <section className="card form rows">
        <h2>Your team</h2>
        <label><span>Name</span><input value={s.teamName} onChange={(e) => set({ teamName: e.target.value })} /></label>
        <div className="row-field">
          <span>Team color<span className="muted hint-inline">Your players on every drawing.</span></span>
          <div className="swatches">
            {SWATCHES.map((c) => (
              <button key={c} className={'swatch' + (c === s.accent ? ' on' : '')} style={{ background: c }} onClick={() => set({ accent: c })} aria-label={`Use color ${c}`} aria-pressed={c === s.accent} />
            ))}
          </div>
        </div>
        <label><span>Age group</span>
          <select value={s.defaultAge} onChange={(e) => set({ defaultAge: e.target.value as AgeGroup })}>{AGE_GROUPS.map((a) => <option key={a} value={a}>{ageName(a)}</option>)}</select>
        </label>
      </section>
      <section className="card form rows">
        <h2>A normal practice</h2>
        <label><span>Skaters<span className="muted hint-inline">New plans and the drill library start here.</span></span>
          <select value={s.groupSize ?? 0} onChange={(e) => set({ groupSize: Number(e.target.value) || undefined })}>
            <option value={0}>Not set</option>
            {Array.from({ length: 30 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} skater{n === 1 ? '' : 's'}</option>)}
          </select>
        </label>
        <label><span>Goalies</span><GoaliePick value={s.goalies ?? 1} onChange={(goalies) => set({ goalies })} /></label>
        <label><span>Drills<span className="muted hint-inline">Simple means you can explain it in 30 seconds. “Push them” goes past the basics.</span></span>
          <StylePick value={s.style ?? 'mix'} onChange={(style) => set({ style })} />
        </label>
      </section>
      <section className="card form rows">
        <h2>How it reads</h2>
        <label><span>Age names</span>
          <Segmented label="Age names" value={s.ageNames ?? defaultAgeNames()} onChange={(ageNames) => set({ ageNames })} options={[{ id: 'us', label: '12U' }, { id: 'intl', label: 'U13' }]} />
        </label>
        <label><span>Distances</span>
          <Segmented label="Distances" value={s.units ?? defaultUnits()} onChange={(units) => set({ units })} options={[{ id: 'ft', label: 'Feet' }, { id: 'm', label: 'Meters' }]} />
        </label>
      </section>
      <section className="card form">
        <h2>Extras</h2>
        <p className="muted">Turn on only what you use.</p>
        <Toggle on={s.modules.roster} set={(v) => mod('roster', v)} title="Roster, lines and attendance" body="Your players with numbers and lines. Attendance on each practice, and reps on the bench go by line." />
        <Toggle on={s.modules.notes} set={(v) => mod('notes', v)} title="Practice notes" body="Talk or type on the bench. It sticks to the drill and comes back next time you run it." />
        <Toggle on={s.modules.sharing} set={(v) => mod('sharing', v)} title="Send and share" body="Send a practice or a drill to your iPad or your assistants as a link or QR code." />
      </section>
      <section className="card form">
        <h2>Open a link</h2>
        <p className="muted">Someone sent you a practice or a drill? If tapping the link opens it somewhere else, copy it and paste it here.</p>
        <input placeholder="Paste the link" aria-label="Paste a practice or drill link" value={link} onChange={(e) => { const x = linkPayload(e.target.value); setLink(e.target.value); if (x) go(`import/${x}`); }} />
        {link.trim().length > 12 && !linkPayload(link) && <p className="muted">That doesn't look like a Rinkside link. Copy the whole thing and try again.</p>}
      </section>
      <section className="card form">
        <h2>Your data</h2>
        <InstallHint always />
        <p className="muted">Everything is saved on this device only. Save a backup now and then, and your seasons survive a lost phone or a new one.{s.lastBackup ? ` Last backup: ${new Date(s.lastBackup).toLocaleDateString()}.` : ' No backup yet.'}</p>
        <div className="row-actions">
          <button className="btn" onClick={exportData}><Icon name="download" />Save a backup</button>
          <label className="btn file-btn"><Icon name="upload" />Restore a backup<input type="file" accept="application/json" onChange={(e) => e.target.files?.[0] && importData(e.target.files[0])} /></label>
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

/** The coaching journal: what you noticed on the bench and what you wrote afterwards, practice by practice. */
export function NotesScreen() {
  const store = useStore();
  const { notes, plans } = store.data;
  const [q, setQ] = useState('');
  const drop = (n: PracticeNote) => {
    store.update((s) => ({ ...s, notes: s.notes.filter((x) => x.id !== n.id) }));
    toast('Note deleted', { label: 'Undo', run: () => store.update((s) => ({ ...s, notes: [n, ...s.notes].sort((a, b) => b.at - a.at) })) });
  };
  const name = (n: PracticeNote) => (n.drillId ? store.drillById(n.drillId)?.name : undefined);
  const groups = [
    ...plans.map((p) => ({ key: p.id, date: p.date, plan: p as Plan | undefined, notes: notes.filter((n) => n.planId === p.id) })).filter((g) => g.notes.length || g.plan?.review),
    ...[...new Set(notes.filter((n) => !plans.some((p) => p.id === n.planId)).map((n) => dayOf(n.at)))]
      .map((date) => ({ key: date, date, plan: undefined as Plan | undefined, notes: notes.filter((n) => !plans.some((p) => p.id === n.planId) && dayOf(n.at) === date) })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  const s = q.trim().toLowerCase();
  const shown = groups.filter((g) => !s || [g.plan?.name, g.plan?.review, ...g.notes.flatMap((n) => [n.text, name(n)])].join(' ').toLowerCase().includes(s));
  return (
    <div className="page narrow">
      <div className="page-head">
        <h1>Notes</h1>
        {groups.length > 4 && <label className="search"><Icon name="search" size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your notes" aria-label="Search your notes" /></label>}
      </div>
      {groups.length === 0 && (
        <section className="card notes-start">
          <h2>What you notice now, you’ll want next year.</h2>
          <ul>
            <li><Icon name="mic" size={20} /><span><b>On the bench,</b> hold the mic and talk, or type a line. It sticks to the drill you’re running.</span></li>
            <li><Icon name="star" size={20} /><span><b>After practice,</b> rate the drills and write one thing to remember.</span></li>
            <li><Icon name="restart" size={20} /><span><b>Next time that drill comes up,</b> your note is right there with it.</span></li>
          </ul>
        </section>
      )}
      {groups.length > 0 && shown.length === 0 && <Empty title="Nothing matches">Try a drill name or a word you would have used.</Empty>}
      {shown.map((g) => (
        <section key={g.key} className="card journal">
          <div className="journal-head">
            <span className="muted">{fmtDate(g.date)}</span>
            {g.plan ? <button className="journal-name" onClick={() => go(`plan/${g.plan!.id}`)}>{g.plan.name}<Icon name="right" size={16} /></button> : <b className="journal-name">Between practices</b>}
          </div>
          {g.plan?.review && <p className="journal-review">{g.plan.review}</p>}
          {g.notes.length > 0 && (
            <ul>
              {[...g.notes].sort((a, b) => a.at - b.at).map((n) => (
                <li key={n.id}>
                  <div>
                    {n.drillId && name(n) && <button className="link" onClick={() => go(`drill/${n.drillId}`)}>{name(n)}</button>}
                    {n.text && <p>{n.text}</p>}
                    {n.audioKey && <AudioNote k={n.audioKey} />}
                  </div>
                  <button className="btn btn-ghost btn-icon" onClick={() => drop(n)} aria-label="Delete note"><Icon name="trash" size={18} /></button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

/** The practice someone sent, the way it looks once it's yours: times, drawings and what to bring. */
function SharedPlan({ plan, byId }: { plan: Plan; byId: (id: string) => Drill | undefined }) {
  const { data } = useStore();
  const gear = planGear(plan, byId);
  let at = 0;
  return (
    <>
      <ol className="shared-plan">
        {plan.items.map((it) => {
          const start = addMinutes(plan.start, at);
          at += it.minutes;
          const ids = drillIds(it);
          return (
            <li key={it.id}>
              <span className="shared-time"><b>{start}</b>{it.minutes} min</span>
              <span className="shared-drills">
                {ids.map((x, k) => { const d = drillIn(plan, it, k, byId); return <span key={x}>{d ? <DrillThumb drill={d} accent={data.settings.accent} /> : <span className="thumb" />}<span><b>{d?.name ?? 'Drill'}</b>{ids.length > 1 ? <small>Station {k + 1}</small> : d && <small>{catInfo(d.category).label}</small>}{k === 0 && it.notes && <small>{it.notes}</small>}</span></span>; })}
              </span>
            </li>
          );
        })}
      </ol>
      {gear.length > 0 && <p className="gear"><b>Bring:</b> {gear.join(' · ')}</p>}
      {plan.notes && <p><b>Notes:</b> {plan.notes}</p>}
    </>
  );
}

export function ImportScreen({ payload }: { payload: string }) {
  const store = useStore();
  const [p, setP] = useState<Payload | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { decodePayload(payload).then(setP).catch(() => setErr(true)); }, [payload]);
  if (err) return <div className="page narrow"><Empty title="That link didn't open">It may have been cut short when it was copied.</Empty></div>;
  if (!p || !store.ready) return null;
  const state = compareShared(p, store.data.plans, store.data.customDrills);
  const mine = p.kind === 'plan' ? store.data.plans.some((x) => x.id === p.plan.id) : state !== 'new';
  const id = p.kind === 'plan' ? p.plan.id : p.drill.id;
  // photos stay on the device they were taken on, so keep ours
  const photoOf = (drillId: string) => store.data.customDrills.find((x) => x.id === drillId)?.photo;
  // drills in the link that this coach has changed since
  const edited = p.kind === 'plan' ? p.drills.filter((d) => store.data.customDrills.some((x) => x.id === d.id) && compareShared({ kind: 'drill', drill: d }, [], store.data.customDrills) === 'changed') : [];
  const save = (then: 'open' | 'run' = 'open', keepMine = false) => {
    if (state !== 'same') {
      const { plans, customDrills } = store.data;
      if (p.kind === 'drill') {
        // a built-in drill is already here
        if (store.drillById(id)?.source !== 'bank') store.saveDrill({ ...p.drill, source: 'custom', photo: photoOf(id) });
      } else {
        for (const d of p.drills) if (store.drillById(d.id)?.source !== 'bank' && !(keepMine && edited.includes(d))) store.saveDrill({ ...d, source: 'custom', photo: photoOf(d.id) });
        store.savePlan(mergeShared(p.plan, store.data.plans.find((x) => x.id === id)));
      }
      toast('Saved on this device', state === 'changed' && !keepMine ? { label: 'Undo', run: () => { store.update((s) => ({ ...s, plans, customDrills })); go('plans'); } } : undefined);
    }
    open(then);
  };
  const open = (then: 'open' | 'run') => go(p.kind === 'drill' ? `drill/${id}` : then === 'run' ? `run/${id}` : `plan/${id}`);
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
            <p className="muted">{fmtDate(p.plan.date)} · {fmtTime(p.plan.start)} · {ageName(p.plan.age)} · {groupLabel(p.plan.players, p.plan.goalies)}</p>
            <SharedPlan plan={p.plan} byId={(x) => p.drills.find((d) => d.id === x) ?? store.drillById(x)} />
          </>
        )}
        {mine && state === 'changed' ? (
          <>
            <p className="warn">You already have this {p.kind === 'plan' ? 'practice' : 'drill'}, and yours is different from the one in this link.</p>
            <div className="row-actions">
              <button className="btn btn-primary btn-lg" onClick={() => open('open')}>Open mine</button>
              <button className="btn btn-lg" onClick={() => save()}><Icon name="download" />Replace mine with this one</button>
            </div>
          </>
        ) : edited.length ? (
          <>
            <p className="warn">You changed {edited.map((d) => `“${store.drillById(d.id)?.name ?? d.name}”`).join(' and ')} on this device, so yours is different from the one in this practice.</p>
            <div className="row-actions">
              <button className="btn btn-primary btn-lg" onClick={() => save('open', true)}><Icon name="download" />Save, keep my {edited.length === 1 ? 'drill' : 'drills'}</button>
              <button className="btn btn-lg" onClick={() => save()}>Save and use theirs</button>
            </div>
          </>
        ) : (
          <div className="row-actions">
            <button className="btn btn-primary btn-lg" onClick={() => save()}>{state === 'same' ? 'Open it' : <><Icon name="download" />Save to this device</>}</button>
            {p.kind === 'plan' && <button className="btn btn-dark btn-lg" onClick={() => save('run')}><Icon name="whistle" />{state === 'same' ? 'Run it' : 'Save and run'}</button>}
          </div>
        )}
      </div>
    </div>
  );
}

