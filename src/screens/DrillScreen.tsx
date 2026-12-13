import { blankPlan } from '../model/planner.ts';
import { DrillExtras, Photo, PhotoButton, photoOnly } from '../components/DrillPhoto.tsx';
import { LinesAndWords } from '../components/LinesAndWords.tsx';
import { DrillNotes, notesFor } from '../components/DrillNotes.tsx';
import { ageName } from '../model/region.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AgeGroup, Category, Drill, DrillLine, IceArea, Level, TokenKind } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES, MOVE_KINDS } from '../model/types.ts';
import { buildTimeline } from '../model/sim.ts';
import { autoCaption } from '../model/describe.ts';
import { isUntouched, setups } from '../model/setups.ts';
import { flipDrill } from '../model/flip.ts';
import { VIEWS } from '../model/rink.ts';
import { drawnSkaters } from '../model/fit.ts';
import { today } from '../model/dates.ts';
import { DrillBoard } from '../components/DrillBoard.tsx';
import type { Selection, Tool } from '../components/DrillBoard.tsx';
import { Icon } from '../components/Icon.tsx';
import { ToolGlyph } from '../components/ToolGlyph.tsx';
import { DrillMeta, DrillThumb, Modal, Segmented, Stepper, toast, DateTile, HistoryLine } from '../components/ui.tsx';
import { planMinutes } from './PlansScreen.tsx';
import { isBank, uid, useStore } from '../store/store.tsx';
import { useSide } from '../store/side.ts';
import { go } from '../store/router.ts';
import { shareLink } from '../store/share.ts';
import { ShareDialog } from '../components/ShareDialog.tsx';

export function blankDrill(goalies = 1, age?: AgeGroup): Drill {
  return {
    id: uid('my-'),
    name: 'New drill',
    summary: '',
    category: 'puck-skills',
    ages: age ? [age] : ['10U', '12U'],
    level: 'core',
    minutes: 10,
    ice: 'half',
    players: { min: 4, max: 12 },
    goalies: Math.min(1, goalies),
    equipment: ['Pucks'],
    coachingPoints: [],
    progressions: [],
    steps: ['Step 1'],
    tokens: goalies > 0 ? [{ id: 'g', kind: 'goalie', label: 'G', x: 185, y: 42.5 }] : [],
    objects: [],
    lines: [],
    tags: [],
    source: 'custom',
  };
}

export function copyDrill(d: Drill): Drill {
  return { ...structuredClone(d), id: uid('my-'), name: d.name + ' (my copy)', source: 'custom' };
}

const TOOLS: { group: string; items: { id: Tool; label: string; key?: string }[] }[] = [
  { group: 'Edit', items: [{ id: 'select', label: 'Select / move' }, { id: 'erase', label: 'Erase' }] },
  { group: 'People', items: [{ id: 'player', label: 'Player' }, { id: 'opponent', label: 'Opponent' }, { id: 'goalie', label: 'Goalie' }, { id: 'coach', label: 'Coach' }] },
  { group: 'Gear', items: [{ id: 'puck', label: 'Puck' }, { id: 'pucks', label: 'Puck pile' }, { id: 'cone', label: 'Cone' }, { id: 'net', label: 'Net' }, { id: 'tire', label: 'Tire' }] },
  { group: 'Lines', items: [{ id: 'skate', label: 'Skate' }, { id: 'carry', label: 'Skate with puck' }, { id: 'backward', label: 'Skate backward' }, { id: 'pass', label: 'Pass' }, { id: 'shot', label: 'Shot' }] },
];

// the word under each tool; there's no hover text on a tablet
const SHORT: Partial<Record<Tool, string>> = { select: 'Move', opponent: 'Opp.', pucks: 'Pucks', carry: 'Carry', backward: 'Back', shot: 'Shoot' };

/** "2-on-1 rush", then "2-on-1 rush 2": five drills called New drill are no use in October. */
function freeName(name: string, drills: Drill[], id: string): string {
  const taken = new Set(drills.filter((d) => d.id !== id).map((d) => d.name.trim().toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  let n = 2;
  while (taken.has(`${name} ${n}`.toLowerCase())) n++;
  return `${name} ${n}`;
}

export function DrillScreen({ id, edit }: { id: string; edit?: boolean }) {
  const store = useStore();
  const { data } = store;
  const source = store.drillById(id);
  const [draft, setDraft] = useState<Drill | undefined>(source);
  const [past, setPast] = useState<Drill[]>([]);
  const [future, setFuture] = useState<Drill[]>([]);
  const [tool, setTool] = useState<Tool>('select');
  const [step, setStep] = useState(0);
  const [sel, setSel] = useState<Selection>(null);
  const [picked, setPicked] = useState(false);
  const [addTo, setAddTo] = useState(false);
  const [share, setShare] = useState<string | null>(null);
  const lastTyped = useRef({ key: '', at: 0 });

  useEffect(() => { setDraft(store.drillById(id)); setPast([]); setFuture([]); setStep(0); setSel(null); }, [id, store.ready]);

  const issues = useMemo(() => (draft ? buildTimeline(draft).issues : []), [draft]);

  if (!store.ready) return null;
  // always the drill as it is now: a photo takes a second to save, and the coach may have started drawing
  const addPhoto = useRef<(k: string) => void>(() => {});
  if (!draft) return <div className="page"><p>That drill isn't here anymore.</p><button className="btn" onClick={() => go('drills')}>Back to drills</button></div>;

  const editing = !!edit && !isBank(draft);
  const fav = data.favorites.includes(draft.id);

  const change = (raw: Drill, typing?: string) => {
    let d = autoCaption(draft, raw);
    // the fewest skaters can't be less than what's drawn
    const drawn = drawnSkaters(d);
    if (d.tokens !== draft.tokens && drawn > d.players.min) d = { ...d, players: { min: drawn, max: Math.max(drawn, d.players.max) } };
    const same = typing && lastTyped.current.key === typing && Date.now() - lastTyped.current.at < 1500;
    lastTyped.current = { key: typing ?? '', at: Date.now() };
    if (!same) setPast((p) => [...p.slice(-60), draft]);
    setFuture([]);
    setDraft(d);
    store.saveDrill(d);
  };
  addPhoto.current = (k) => change({ ...draft, photo: k });
  const undo = () => {
    if (!past.length) return;
    setFuture((f) => [draft, ...f]);
    const prev = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setDraft(prev);
    store.saveDrill(prev);
  };
  const redo = () => {
    if (!future.length) return;
    setPast((p) => [...p, draft]);
    const nxt = future[0];
    setFuture((f) => f.slice(1));
    setDraft(nxt);
    store.saveDrill(nxt);
  };
  const set = <K extends keyof Drill>(k: K, v: Drill[K]) => change({ ...draft, [k]: v }, k);

  const startEdit = () => {
    if (isBank(draft)) {
      const c = copyDrill(draft);
      store.saveDrill(c);
      toast('Copied to My drills. Edit away.');
      go(`drill/${c.id}/edit`);
    } else go(`drill/${draft.id}/edit`);
  };

  const selToken = sel?.type === 'token' ? draft.tokens.find((t) => t.id === sel.id) : undefined;
  const selLine = sel?.type === 'line' ? draft.lines.find((l) => l.id === sel.id) : undefined;
  const selObj = sel?.type === 'object' ? draft.objects.find((o) => o.id === sel.id) : undefined;
  const updLine = (patch: Partial<DrillLine>) => selLine && change({ ...draft, lines: draft.lines.map((l) => (l.id === selLine.id ? { ...l, ...patch } : l)) });

  const addStep = () => {
    const steps = [...draft.steps, `Step ${draft.steps.length + 1}`];
    change({ ...draft, steps });
    setStep(steps.length - 1);
  };
  const removeStep = (i: number) => {
    if (draft.steps.length < 2) return;
    const before = draft;
    change({
      ...draft,
      steps: draft.steps.filter((_, k) => k !== i),
      lines: draft.lines.filter((l) => l.step !== i).map((l) => (l.step > i ? { ...l, step: l.step - 1 } : l)),
    });
    setStep(Math.max(0, i - 1));
    toast(`Step ${i + 1} deleted`, { label: 'Undo', run: () => { setDraft(before); store.saveDrill(before); setStep(i); } });
  };

  return (
    <div className={'page drill-page' + (editing ? ' editing' : '')}>
      <div className="page-head">
        <button className="btn btn-ghost btn-icon" onClick={() => (editing ? go(`drill/${draft.id}`) : history.length > 1 ? history.back() : go('drills'))} aria-label="Back">
          <Icon name="left" />
        </button>
        {editing ? (
          <input className="title-input" value={draft.name} placeholder="Name this drill" onFocus={(e) => { if (/^New drill( \d+)?$/.test(draft.name)) e.target.select(); }} onBlur={() => { if (!draft.name.trim()) set('name', freeName('New drill', data.customDrills, draft.id)); }} onChange={(e) => set('name', e.target.value)} aria-label="Drill name" maxLength={40} />
        ) : (
          <h1>{draft.name}</h1>
        )}
        <div className="head-actions">
          {!editing && (
            <button className={'btn btn-ghost btn-icon' + (fav ? ' fav' : '')} onClick={() => store.toggleFavorite(draft.id)} aria-label={fav ? 'Remove from favorites' : 'Add to favorites'}>
              <Icon name="star" filled={fav} />
            </button>
          )}
          {editing ? (
            <>
              <button className="btn btn-ghost btn-icon" onClick={undo} disabled={!past.length} aria-label="Undo"><Icon name="undo" /></button>
              <button className="btn btn-ghost btn-icon" onClick={redo} disabled={!future.length} aria-label="Redo"><Icon name="redo" /></button>
              <button className="btn btn-primary" onClick={() => go(`drill/${draft.id}`)}><Icon name="check" />Done</button>
            </>
          ) : (
            <>
              {data.settings.modules.sharing && (
                <button className="btn btn-ghost" onClick={async () => setShare(await shareLink({ kind: 'drill', drill: draft }))}><Icon name="share" /><span className="hide-sm">Share</span></button>
              )}
              <button className="btn btn-ghost" onClick={() => setAddTo(true)}><Icon name="plus" /><span className="hide-sm">Add to plan</span></button>
              <button className="btn btn-primary" onClick={startEdit}><Icon name="edit" />{isBank(draft) ? 'Copy & edit' : 'Edit'}</button>
            </>
          )}
        </div>
      </div>

      <div className="drill-layout">
        <section className="card board-card">
          {editing && draft.photo && (
            <div className="photo-ref">
              <Photo k={draft.photo} alt="Your photo" />
              <p className="muted">{photoOnly(draft) ? 'Name it and press Done: the photo is the drill. Or draw it below and it moves.' : 'Your photo, to draw from.'}</p>
            </div>
          )}
          {editing && (
            <div className="toolbar" role="toolbar" aria-label="Drawing tools">
              {TOOLS.map((g) => (
                <div className="tool-group" key={g.group}>
                  <span className="tool-group-label">{g.group}</span>
                  {g.items.map((t) => (
                    <button key={t.id} className={'tool' + (tool === t.id ? ' on' : '')} onClick={() => { setTool(t.id); setSel(null); }} title={t.label} aria-label={t.label} aria-pressed={tool === t.id}>
                      <ToolGlyph tool={t.id} accent={data.settings.accent} /><small>{SHORT[t.id] ?? t.label}</small>
                    </button>
                  ))}
                  {g.group === 'Edit' && <button className="tool" onClick={() => change(flipDrill(draft))} title="Flip to the other side" aria-label="Flip to the other side"><Icon name="flip" size={20} /><small>Flip</small></button>}
                </div>
              ))}
              <div className="tool-group tool-ice">
                <span className="tool-group-label">Ice</span>
                <select value={draft.ice} onChange={(e) => set('ice', e.target.value as IceArea)} aria-label="Ice area">
                  {(Object.keys(VIEWS) as IceArea[]).map((a) => <option key={a} value={a}>{VIEWS[a].label}</option>)}
                </select>
              </div>
            </div>
          )}
          {editing && (
            <p className="tool-hint">
              <b>{TOOLS.flatMap((g) => g.items).find((t) => t.id === tool)?.label}.</b>{' '}
              {tool === 'select' && 'Drag anything to move it. Tap it to change it.'}
              {['player', 'opponent', 'goalie', 'coach', 'puck', 'pucks', 'cone', 'net', 'tire'].includes(tool) && 'Tap the ice to place it.'}
              {MOVE_KINDS.includes(tool as never) && 'Drag from a player. Draw again from where they end up and the next step starts itself.'}
              {(tool === 'pass' || tool === 'shot') && 'Drag from whoever has the puck. No puck yet? You get one.'}
              {tool === 'erase' && 'Tap anything to take it off.'}
            </p>
          )}
          <DrillBoard
            drill={draft}
            accent={data.settings.accent}
            editable={editing}
            tool={tool}
            step={step}
            selection={editing ? sel : null}
            onSelect={setSel}
            onChange={change}
            onMessage={toast}
            onStep={setStep}
            big
          />
          {editing && sel && (
            <div className="sel-panel">
              {selToken && (
                <>
                  <h3>{{ player: 'Player', opponent: 'Opponent', goalie: 'Goalie', coach: 'Coach' }[selToken.kind]} {selToken.label}</h3>
                  <label>Label<input value={selToken.label} maxLength={3} onChange={(e) => change({ ...draft, tokens: draft.tokens.map((t) => (t.id === selToken.id ? { ...t, label: e.target.value } : t)) })} /></label>
                  <Segmented<TokenKind> label="Type" value={selToken.kind} options={[{ id: 'player', label: 'Player' }, { id: 'opponent', label: 'Opp.' }, { id: 'goalie', label: 'Goalie' }, { id: 'coach', label: 'Coach' }]} onChange={(k) => change({ ...draft, tokens: draft.tokens.map((t) => (t.id === selToken.id ? { ...t, kind: k } : t)) })} />
                  <button className="btn btn-ghost btn-sm danger" onClick={() => { change({ ...draft, tokens: draft.tokens.filter((t) => t.id !== selToken.id), lines: draft.lines.filter((l) => l.actor !== selToken.id) }); setSel(null); }}><Icon name="trash" size={16} />Remove</button>
                </>
              )}
              {selLine && (
                <>
                  <h3>{{ skate: 'Skate', carry: 'Skate with puck', backward: 'Skate backward', pass: 'Pass', shot: 'Shot' }[selLine.kind]}{draft.tokens.find((t) => t.id === selLine.actor) ? `, ${draft.tokens.find((t) => t.id === selLine.actor)!.label}` : ''}</h3>
                  <label>Type
                    <select value={selLine.kind} onChange={(e) => updLine({ kind: e.target.value as DrillLine['kind'] })}>
                      <option value="skate">Skate</option><option value="carry">Skate with puck</option><option value="backward">Skate backward</option><option value="pass">Pass</option><option value="shot">Shot</option>
                    </select>
                  </label>
                  <label>Plays in step
                    <select value={selLine.step} onChange={(e) => updLine({ step: Number(e.target.value) })}>
                      {draft.steps.map((s, i) => <option key={i} value={i}>{i + 1}. {s}</option>)}
                    </select>
                  </label>
                  <label>Wait first (seconds)
                    <Stepper value={selLine.delay ?? 0} min={0} max={10} step={0.5} onChange={(v) => updLine({ delay: v || undefined })} />
                  </label>
                  {MOVE_KINDS.includes(selLine.kind) && (
                    <label className="check"><input type="checkbox" checked={!!selLine.stop} onChange={(e) => updLine({ stop: e.target.checked || undefined })} />Ends in a hard stop</label>
                  )}
                  <button className="btn btn-ghost btn-sm danger" onClick={() => { change({ ...draft, lines: draft.lines.filter((l) => l.id !== selLine.id) }); setSel(null); }}><Icon name="trash" size={16} />Remove line</button>
                </>
              )}
              {selObj && (
                <>
                  <h3>{{ puck: 'Puck', pucks: 'Puck pile', cone: 'Cone', net: 'Net', tire: 'Tire' }[selObj.kind as string] ?? 'Gear'}</h3>
                  {selObj.kind === 'net' && (
                    <button className="btn btn-ghost btn-sm" onClick={() => change({ ...draft, objects: draft.objects.map((o) => (o.id === selObj.id ? { ...o, rot: ((o.rot ?? 0) + 90) % 360 } : o)) })}><Icon name="restart" size={16} />Rotate</button>
                  )}
                  <button className="btn btn-ghost btn-sm danger" onClick={() => { change({ ...draft, objects: draft.objects.filter((o) => o.id !== selObj.id) }); setSel(null); }}><Icon name="trash" size={16} />Remove</button>
                </>
              )}
            </div>
          )}
          {editing && (
            <>
              <div className="steps-bar">
                {draft.steps.map((s, i) => (
                  <button key={i} className={'step-chip' + (i === step ? ' on' : '')} onClick={() => { setStep(i); setSel(null); }}>
                    <b>{i + 1}</b> {s}
                  </button>
                ))}
                <button className="step-chip add" onClick={addStep}><Icon name="plus" size={16} /> Next step</button>
              </div>
              <div className="step-edit">
                <label>
                  What happens in step {step + 1}
                  <input value={draft.steps[step] ?? ''} onChange={(e) => set('steps', draft.steps.map((s, i) => (i === step ? e.target.value : s)))} />
                </label>
                {draft.steps.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => removeStep(step)}><Icon name="trash" size={16} />Delete step</button>}
              </div>
              {issues.length > 0 && (
                <details className="issues">
                  <summary>{issues.length} thing{issues.length > 1 ? 's' : ''} won't animate right</summary>
                  <ul>{issues.map((x, i) => <li key={i}>{x}</li>)}</ul>
                </details>
              )}
            </>
          )}
        </section>

        <aside className="card details">
          {editing ? (
            <>
              <DrillForm d={draft} set={set} />
              <button className="btn btn-ghost btn-sm danger" style={{ marginTop: 16 }} onClick={() => {
                const gone = draft;
                store.deleteDrill(draft.id);
                toast('Drill deleted', { label: 'Undo', run: () => store.saveDrill(gone) });
                go('drills');
              }}><Icon name="trash" size={16} />Delete this drill</button>
            </>
          ) : (
            <>
              <HistoryLine r={store.history.get(draft.id)} />
              {/* something to remember goes first; the empty box waits at the bottom */}
              {notesFor(data.notes, draft.id).length > 0 ? <><DrillNotes key={draft.id} drillId={draft.id} add /><DrillDetails d={draft} /></> : <><DrillDetails d={draft} /><DrillNotes key={draft.id} drillId={draft.id} add /></>}
            </>
          )}
        </aside>
      </div>

      {editing && !picked && isUntouched(draft) && (
        <Modal title="Start with" onClose={() => setPicked(true)}>
          <div className="setup-grid">
            <button className="setup" onClick={() => setPicked(true)}><DrillThumb drill={draft} accent={data.settings.accent} /><b>Empty ice</b></button>
            <PhotoButton className="setup" onPhoto={(k) => { addPhoto.current(k); setPicked(true); }}><span className="thumb setup-photo"><Icon name="camera" size={34} /></span><b>A photo</b></PhotoButton>
            {setups(data.settings.goalies ?? 1).map((s) => (
              <button key={s.id} className="setup" onClick={() => { change({ ...draft, ...s.patch, name: freeName(s.name, [...store.drills, ...data.customDrills], draft.id) }); setPicked(true); setTool(s.id === 'box' ? 'pass' : 'carry'); }}>
                <DrillThumb drill={{ ...draft, ...s.patch }} accent={data.settings.accent} /><b>{s.name}</b>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {addTo && <AddToPlan drill={draft} onClose={() => setAddTo(false)} />}
      {share && <ShareDialog url={share} title={`Share “${draft.name}”`} photo={!!draft.photo} onClose={() => setShare(null)} />}
    </div>
  );
}

function DrillDetails({ d: drawn }: { d: Drill }) {
  const d = useSide(drawn);
  return (
    <>
      {d.why && <p className="why">{d.why}</p>}
      {d.summary && <p className="summary">{d.summary}</p>}
      <DrillExtras d={d} />
      <DrillMeta d={d} />
      {d.game && (
        <div className="game-card">
          <h3><Icon name="whistle" size={18} />Game rules</h3>
          {d.game.twist && <p className="twist"><Icon name="bolt" size={18} /><span><b>Twist</b> {d.game.twist}</span></p>}
          <dl>
            <dt>Teams</dt><dd>{d.game.teams}</dd>
            <dt>Area</dt><dd>{d.game.area}</dd>
            <dt>Scoring</dt><dd>{d.game.scoring}</dd>
            <dt>Rounds</dt><dd>{d.game.rounds}</dd>
          </dl>
          {d.game.constraints.length > 0 && <ul>{d.game.constraints.map((c, i) => <li key={i}>{c}</li>)}</ul>}
        </div>
      )}
      {d.coachingPoints.length > 0 && (
        <>
          <h3>Coaching points</h3>
          <ol className="points">{d.coachingPoints.map((c, i) => <li key={i}>{c}</li>)}</ol>
        </>
      )}
      {d.steps.length > 1 && (
        <>
          <h3>Sequence</h3>
          <ol className="seq">{d.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </>
      )}
      {d.progressions.length > 0 && (
        <>
          <h3>Progressions</h3>
          <ul className="plain">{d.progressions.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </>
      )}
      {d.noGoalie && <><h3>No goalie?</h3><p className="no-goalie">{d.noGoalie}</p></>}
      {d.equipment.length > 0 && <p className="gear"><b>Bring:</b> {d.equipment.map((e) => e.charAt(0).toLowerCase() + e.slice(1)).join(' · ')}</p>}
      <LinesAndWords d={d} />
    </>
  );
}

/** A text box that holds a list. Keeps exactly what's typed (spaces, new lines) and saves the tidy version. */
function ListBox({ value, onChange, rows, sep = '\n', placeholder }: { value: string[]; onChange: (v: string[]) => void; rows?: number; sep?: '\n' | ','; placeholder?: string }) {
  const show = (v: string[]) => v.join(sep === ',' ? ', ' : '\n');
  const read = (t: string) => t.split(sep).map((x) => x.trim()).filter(Boolean);
  const [text, setText] = useState(show(value));
  // undo, or a new drill: follow the saved list
  useEffect(() => { if (read(text).join('\n') !== value.join('\n')) setText(show(value)); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const type = (t: string) => { setText(t); const v = read(t); if (v.join('\n') !== value.join('\n')) onChange(v); };
  return rows ? <textarea rows={rows} value={text} placeholder={placeholder} onChange={(e) => type(e.target.value)} /> : <input value={text} placeholder={placeholder} onChange={(e) => type(e.target.value)} />;
}

function DrillForm({ d, set }: { d: Drill; set: <K extends keyof Drill>(k: K, v: Drill[K]) => void }) {
  const isGame = d.category === 'small-area';
  return (
    <div className="form">
      <label>What happens<textarea rows={3} value={d.summary} onChange={(e) => set('summary', e.target.value)} placeholder="One or two sentences a player would understand." /></label>
      <label>Video link<input type="url" inputMode="url" value={d.link ?? ''} onChange={(e) => set('link', e.target.value || undefined)} placeholder="Paste a link from YouTube or Instagram" /></label>
      <div className="photo-field">
        <PhotoButton className="btn btn-sm" onPhoto={(k) => set('photo', k)}><Icon name="camera" size={18} />{d.photo ? 'Change photo' : 'Add a photo'}</PhotoButton>
        {d.photo && <button type="button" className="btn btn-ghost btn-sm" onClick={() => set('photo', undefined)}><Icon name="x" size={16} />Remove</button>}
        {!d.photo && <span className="muted">Your whiteboard, or a page from a book.</span>}
      </div>
      <div className="form-row">
        <label>Category
          <select value={d.category} onChange={(e) => set('category', e.target.value as Category)}>
            {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <label>Level
          <select value={d.level} onChange={(e) => set('level', e.target.value as Level)}>
            <option value="intro">Simple</option><option value="core">Standard</option><option value="advanced">Advanced</option>
          </select>
        </label>
      </div>
      <label className="form-ice">Ice
        <select value={d.ice} onChange={(e) => set('ice', e.target.value as IceArea)}>
          {(Object.keys(VIEWS) as IceArea[]).map((a) => <option key={a} value={a}>{VIEWS[a].label}</option>)}
        </select>
      </label>
      <div className="form-row">
        <label>Minutes<Stepper value={d.minutes} min={2} max={40} onChange={(v) => set('minutes', v)} /></label>
        <label>Goalies<Stepper value={d.goalies} min={0} max={2} onChange={(v) => set('goalies', v)} /></label>
      </div>
      {d.goalies > 0 && <label>No goalie that day? Do this instead<input value={d.noGoalie ?? ''} onChange={(e) => set('noGoalie', e.target.value || undefined)} placeholder="Shoot at targets in the corners. Blank = needs a goalie." /></label>}
      <div className="form-row">
        <label>Fewest players<Stepper value={d.players.min} min={1} max={30} onChange={(v) => set('players', { min: v, max: Math.max(v, d.players.max) })} /></label>
        <label>Most players<Stepper value={d.players.max} min={1} max={40} onChange={(v) => set('players', { min: Math.min(v, d.players.min), max: v })} /></label>
      </div>
      <fieldset>
        <legend>Ages</legend>
        <div className="chips">
          {AGE_GROUPS.map((a) => (
            <button key={a} className={'chip' + (d.ages.includes(a) ? ' on' : '')} aria-pressed={d.ages.includes(a)} onClick={() => set('ages', d.ages.includes(a) ? d.ages.filter((x) => x !== a) : AGE_GROUPS.filter((x) => x === a || d.ages.includes(x)))}>{ageName(a)}</button>
          ))}
        </div>
      </fieldset>
      <label>Coaching points (one per line)<ListBox rows={4} value={d.coachingPoints} onChange={(v) => set('coachingPoints', v)} placeholder={'Stick on the ice before the pass.\nStop at the net.'} /></label>
      <label>Make it harder (one per line)<ListBox rows={2} value={d.progressions} onChange={(v) => set('progressions', v)} placeholder="Add a defender." /></label>
      <label>Gear (comma separated)<ListBox sep="," value={d.equipment} onChange={(v) => set('equipment', v)} /></label>
      {(isGame || d.game) && (
        <fieldset className="game-form">
          <legend>Game rules</legend>
          {(['teams', 'area', 'scoring', 'rounds'] as const).map((k) => (
            <label key={k}>{k[0].toUpperCase() + k.slice(1)}<input value={d.game?.[k] ?? ''} onChange={(e) => set('game', { teams: '', area: '', scoring: '', rounds: '', constraints: [], ...d.game, [k]: e.target.value })} /></label>
          ))}
          <label>Twist (the one wild rule that makes it fun)<input value={d.game?.twist ?? ''} maxLength={220} onChange={(e) => set('game', { teams: '', area: '', scoring: '', rounds: '', constraints: [], ...d.game, twist: e.target.value || undefined })} /></label>
          <label>Constraints (one per line)<ListBox rows={3} value={d.game?.constraints ?? []} onChange={(v) => set('game', { teams: '', area: '', scoring: '', rounds: '', ...d.game, constraints: v })} /></label>
        </fieldset>
      )}
      {!isGame && !d.game && <button className="btn btn-ghost btn-sm" onClick={() => set('game', { teams: '', area: '', scoring: '', rounds: '', constraints: [] })}><Icon name="whistle" size={16} />Add game rules</button>}
    </div>
  );
}

export function AddToPlan({ drill, onClose, leave = go }: { drill: Drill; onClose: () => void; leave?: (path: string) => void }) {
  const store = useStore();
  const plans = store.data.plans.filter((p) => p.date >= today() && !p.cancelled).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 12);
  return (
    <Modal title="Add to a practice" onClose={onClose}>
      <div className="pick-list">
        {plans.map((p) => {
          const on = p.items.some((i) => i.drillId === drill.id || i.stations?.includes(drill.id));
          return (
            <button key={p.id} className="pick pick-plan" onClick={() => {
              // before the cool-down, if there is one
              const end = store.drillById(p.items[p.items.length - 1]?.drillId ?? '')?.category === 'cooldown' ? p.items.length - 1 : p.items.length;
              store.savePlan({ ...p, items: [...p.items.slice(0, end), { id: uid('i'), drillId: drill.id, minutes: drill.minutes }, ...p.items.slice(end)] });
              toast(`Added to ${p.name}`, { label: 'Undo', run: () => store.savePlan(p) });
              onClose();
            }}>
              <DateTile iso={p.date} />
              <span><b>{p.name}</b><span>{planMinutes(p)} min · {p.items.length} drills{on ? ' · already in it' : ''}</span></span>
            </button>
          );
        })}
      </div>
      <button className={'btn ' + (plans.length ? 'btn-ghost' : 'btn-primary')} onClick={() => { const p = blankPlan(store.data.settings, uid, drill); store.savePlan(p); onClose(); leave(`plan/${p.id}`); }}><Icon name="plus" />New practice with this drill</button>
    </Modal>
  );
}

export { DrillDetails };
