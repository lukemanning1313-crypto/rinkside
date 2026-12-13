import { useEffect, useMemo, useState } from 'react';
import type { Category, Drill, DrillLine, IceArea, Level, TokenKind } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES, MOVE_KINDS } from '../model/types.ts';
import { buildTimeline } from '../model/sim.ts';
import { VIEWS } from '../model/rink.ts';
import { DrillBoard } from '../components/DrillBoard.tsx';
import type { Selection, Tool } from '../components/DrillBoard.tsx';
import { Icon } from '../components/Icon.tsx';
import { DrillMeta, Modal, Segmented, Stepper, toast } from '../components/ui.tsx';
import { isBank, uid, useStore } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { shareLink } from '../store/share.ts';
import { ShareDialog } from '../components/ShareDialog.tsx';

export function blankDrill(): Drill {
  return {
    id: uid('my-'),
    name: 'New drill',
    summary: '',
    category: 'puck-skills',
    ages: ['10U', '12U'],
    level: 'core',
    minutes: 10,
    ice: 'half',
    players: { min: 4, max: 12 },
    goalies: 1,
    equipment: ['Pucks'],
    coachingPoints: [],
    progressions: [],
    steps: ['Step 1'],
    tokens: [{ id: 'g', kind: 'goalie', label: 'G', x: 185, y: 42.5 }],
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

export function ToolGlyph({ tool, accent }: { tool: Tool; accent: string }) {
  const head = <path d="M30 10 L24 6.2 L24 13.8 Z" fill="currentColor" />;
  const circ = (fill: string, label: string, ink: string, stroke = fill) => (
    <>
      <circle cx="16" cy="10" r="7.5" fill={fill} stroke={stroke} strokeWidth="1.6" />
      <text x="16" y="13.4" textAnchor="middle" fontSize="9.5" fontWeight="700" fill={ink}>{label}</text>
    </>
  );
  let g;
  switch (tool) {
    case 'select': g = <path d="M12 2 L12 17 L15.5 13.5 L18.3 18.6 L20.3 17.6 L17.6 12.6 L22.5 12.6 Z" fill="currentColor" />; break;
    case 'erase': g = <path d="M9 17h14M10.5 13.5l7-7 5 5-5.5 5.5h-4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />; break;
    case 'player': g = circ(accent, '1', '#fff'); break;
    case 'opponent': g = circ('#fff', 'X', '#B01E31', '#D7263D'); break;
    case 'goalie': g = circ('#1D2433', 'G', '#fff'); break;
    case 'coach': g = circ('#F28C28', 'C', '#1D2433'); break;
    case 'puck': g = <ellipse cx="16" cy="10" rx="5.5" ry="3" fill="currentColor" />; break;
    case 'pucks': g = <g fill="currentColor"><circle cx="13" cy="8" r="2.6" /><circle cx="19" cy="8" r="2.6" /><circle cx="16" cy="13" r="2.6" /></g>; break;
    case 'cone': g = <path d="M16 3 L22 17 L10 17 Z" fill="#F28C28" />; break;
    case 'net': g = <path d="M11 4 H21 V16 H11" fill="none" stroke="currentColor" strokeWidth="1.8" />; break;
    case 'tire': g = <circle cx="16" cy="10" r="5.5" fill="none" stroke="currentColor" strokeWidth="2.6" />; break;
    case 'skate': g = <><path d="M3 10 H25" stroke="currentColor" strokeWidth="1.8" />{head}</>; break;
    case 'carry': g = <><path d="M3 10 Q5.5 5.5 8 10 T13 10 T18 10 T23 10 L25 10" fill="none" stroke="currentColor" strokeWidth="1.8" />{head}</>; break;
    case 'backward': g = <><path d="M3 10 H25 M8 6 V14 M14 6 V14 M20 6 V14" stroke="currentColor" strokeWidth="1.8" />{head}</>; break;
    case 'pass': g = <><path d="M3 10 H25" stroke="currentColor" strokeWidth="1.8" strokeDasharray="3 2.6" />{head}</>; break;
    case 'shot': g = <><path d="M3 7.6 H25 M3 12.4 H25" stroke="currentColor" strokeWidth="1.6" />{head}</>; break;
  }
  return <svg width="32" height="20" viewBox="0 0 32 20" aria-hidden="true">{g}</svg>;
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
  const [addTo, setAddTo] = useState(false);
  const [share, setShare] = useState<string | null>(null);

  useEffect(() => { setDraft(store.drillById(id)); setPast([]); setFuture([]); setStep(0); setSel(null); }, [id, store.ready]);

  const issues = useMemo(() => (draft ? buildTimeline(draft).issues : []), [draft]);

  if (!store.ready) return null;
  if (!draft) return <div className="page"><p>That drill isn't here anymore.</p><button className="btn" onClick={() => go('drills')}>Back to drills</button></div>;

  const editing = !!edit && !isBank(draft);
  const fav = data.favorites.includes(draft.id);

  const change = (d: Drill) => {
    setPast((p) => [...p.slice(-60), draft]);
    setFuture([]);
    setDraft(d);
    store.saveDrill(d);
  };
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
  const set = <K extends keyof Drill>(k: K, v: Drill[K]) => change({ ...draft, [k]: v });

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
    if (draft.lines.some((l) => l.step === i) && !confirm(`Delete step ${i + 1} and its lines?`)) return;
    change({
      ...draft,
      steps: draft.steps.filter((_, k) => k !== i),
      lines: draft.lines.filter((l) => l.step !== i).map((l) => (l.step > i ? { ...l, step: l.step - 1 } : l)),
    });
    setStep(Math.max(0, i - 1));
  };

  return (
    <div className="page drill-page">
      <div className="page-head">
        <button className="btn btn-ghost btn-icon" onClick={() => (editing ? go(`drill/${draft.id}`) : history.length > 1 ? history.back() : go('drills'))} aria-label="Back">
          <Icon name="left" />
        </button>
        {editing ? (
          <input className="title-input" value={draft.name} onChange={(e) => set('name', e.target.value)} aria-label="Drill name" maxLength={40} />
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
          {editing && (
            <div className="toolbar" role="toolbar" aria-label="Drawing tools">
              {TOOLS.map((g) => (
                <div className="tool-group" key={g.group}>
                  <span className="tool-group-label">{g.group}</span>
                  {g.items.map((t) => (
                    <button key={t.id} className={'tool' + (tool === t.id ? ' on' : '')} onClick={() => { setTool(t.id); setSel(null); }} title={t.label} aria-label={t.label} aria-pressed={tool === t.id}>
                      <ToolGlyph tool={t.id} accent={data.settings.accent} />
                    </button>
                  ))}
                </div>
              ))}
              <div className="tool-group">
                <span className="tool-group-label">Ice</span>
                <select value={draft.ice} onChange={(e) => set('ice', e.target.value as IceArea)} aria-label="Ice area">
                  {(Object.keys(VIEWS) as IceArea[]).map((a) => <option key={a} value={a}>{VIEWS[a].label}</option>)}
                </select>
              </div>
            </div>
          )}
          <DrillBoard
            drill={draft}
            accent={data.settings.accent}
            editable={editing}
            tool={tool}
            step={step}
            selection={sel}
            onSelect={setSel}
            onChange={change}
            onMessage={toast}
            big
          />
          {editing && (
            <>
              <div className="steps-bar">
                {draft.steps.map((s, i) => (
                  <button key={i} className={'step-chip' + (i === step ? ' on' : '')} onClick={() => { setStep(i); setSel(null); }}>
                    <b>{i + 1}</b> {s}
                  </button>
                ))}
                <button className="step-chip add" onClick={addStep}><Icon name="plus" size={16} /> Step</button>
              </div>
              <div className="step-edit">
                <label>
                  Step {step + 1} label
                  <input value={draft.steps[step] ?? ''} onChange={(e) => set('steps', draft.steps.map((s, i) => (i === step ? e.target.value : s)))} />
                </label>
                {draft.steps.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => removeStep(step)}><Icon name="trash" size={16} />Delete step</button>}
              </div>
              <p className="hint">
                {tool === 'select' && 'Tap a player, puck or line to select it. Drag starting spots on step 1.'}
                {(tool === 'player' || tool === 'opponent' || tool === 'goalie' || tool === 'coach') && 'Tap the ice to place.'}
                {(tool === 'puck' || tool === 'pucks' || tool === 'cone' || tool === 'net' || tool === 'tire') && 'Tap the ice to place.'}
                {MOVE_KINDS.includes(tool as never) && `Drag from a player to draw. It plays in step ${step + 1}.`}
                {(tool === 'pass' || tool === 'shot') && `Drag from the puck to draw. It plays in step ${step + 1}.`}
                {tool === 'erase' && 'Tap anything to remove it.'}
              </p>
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
          {editing && sel && (
            <div className="sel-panel">
              {selToken && (
                <>
                  <h3>Selected: {selToken.label}</h3>
                  <label>Label<input value={selToken.label} maxLength={3} onChange={(e) => change({ ...draft, tokens: draft.tokens.map((t) => (t.id === selToken.id ? { ...t, label: e.target.value } : t)) })} /></label>
                  <Segmented<TokenKind> label="Type" value={selToken.kind} options={[{ id: 'player', label: 'Player' }, { id: 'opponent', label: 'Opp.' }, { id: 'goalie', label: 'Goalie' }, { id: 'coach', label: 'Coach' }]} onChange={(k) => change({ ...draft, tokens: draft.tokens.map((t) => (t.id === selToken.id ? { ...t, kind: k } : t)) })} />
                  <button className="btn btn-ghost btn-sm danger" onClick={() => { change({ ...draft, tokens: draft.tokens.filter((t) => t.id !== selToken.id), lines: draft.lines.filter((l) => l.actor !== selToken.id) }); setSel(null); }}><Icon name="trash" size={16} />Remove</button>
                </>
              )}
              {selLine && (
                <>
                  <h3>Selected line</h3>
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
                  <label>Wait before starting (seconds)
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
                  <h3>Selected {selObj.kind === 'pucks' ? 'puck pile' : selObj.kind}</h3>
                  {selObj.kind === 'net' && (
                    <button className="btn btn-ghost btn-sm" onClick={() => change({ ...draft, objects: draft.objects.map((o) => (o.id === selObj.id ? { ...o, rot: ((o.rot ?? 0) + 90) % 360 } : o)) })}><Icon name="restart" size={16} />Rotate</button>
                  )}
                  <button className="btn btn-ghost btn-sm danger" onClick={() => { change({ ...draft, objects: draft.objects.filter((o) => o.id !== selObj.id) }); setSel(null); }}><Icon name="trash" size={16} />Remove</button>
                </>
              )}
            </div>
          )}

          {editing ? (
            <>
              <DrillForm d={draft} set={set} />
              <button className="btn btn-ghost btn-sm danger" style={{ marginTop: 16 }} onClick={() => {
                if (!confirm(`Delete “${draft.name}”? This can't be undone.`)) return;
                store.deleteDrill(draft.id);
                toast('Drill deleted');
                go('drills');
              }}><Icon name="trash" size={16} />Delete this drill</button>
            </>
          ) : (
            <DrillDetails d={draft} />
          )}
        </aside>
      </div>

      {addTo && <AddToPlan drill={draft} onClose={() => setAddTo(false)} />}
      {share && <ShareDialog url={share} title={`Share “${draft.name}”`} onClose={() => setShare(null)} />}
    </div>
  );
}

function DrillDetails({ d }: { d: Drill }) {
  return (
    <>
      {d.why && <p className="why">{d.why}</p>}
      {d.summary && <p className="summary">{d.summary}</p>}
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
    </>
  );
}

function lines(v: string[]) {
  return v.join('\n');
}
function unlines(s: string) {
  return s.split('\n').map((x) => x.trim()).filter(Boolean);
}

function DrillForm({ d, set }: { d: Drill; set: <K extends keyof Drill>(k: K, v: Drill[K]) => void }) {
  const isGame = d.category === 'small-area';
  return (
    <div className="form">
      <label>What happens<textarea rows={3} value={d.summary} onChange={(e) => set('summary', e.target.value)} placeholder="One or two sentences a player would understand." /></label>
      <div className="form-row">
        <label>Category
          <select value={d.category} onChange={(e) => set('category', e.target.value as Category)}>
            {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <label>Level
          <select value={d.level} onChange={(e) => set('level', e.target.value as Level)}>
            <option value="intro">Intro</option><option value="core">Core</option><option value="advanced">Advanced</option>
          </select>
        </label>
      </div>
      <div className="form-row">
        <label>Minutes<Stepper value={d.minutes} min={2} max={40} onChange={(v) => set('minutes', v)} /></label>
        <label>Goalies<Stepper value={d.goalies} min={0} max={2} onChange={(v) => set('goalies', v)} /></label>
      </div>
      <div className="form-row">
        <label>Fewest players<Stepper value={d.players.min} min={1} max={30} onChange={(v) => set('players', { min: v, max: Math.max(v, d.players.max) })} /></label>
        <label>Most players<Stepper value={d.players.max} min={1} max={40} onChange={(v) => set('players', { min: Math.min(v, d.players.min), max: v })} /></label>
      </div>
      <fieldset>
        <legend>Ages</legend>
        <div className="chips">
          {AGE_GROUPS.map((a) => (
            <button key={a} className={'chip' + (d.ages.includes(a) ? ' on' : '')} aria-pressed={d.ages.includes(a)} onClick={() => set('ages', d.ages.includes(a) ? d.ages.filter((x) => x !== a) : AGE_GROUPS.filter((x) => x === a || d.ages.includes(x)))}>{a}</button>
          ))}
        </div>
      </fieldset>
      <label>Coaching points (one per line)<textarea rows={4} value={lines(d.coachingPoints)} onChange={(e) => set('coachingPoints', unlines(e.target.value))} /></label>
      <label>Progressions (one per line)<textarea rows={2} value={lines(d.progressions)} onChange={(e) => set('progressions', unlines(e.target.value))} /></label>
      <label>Gear (comma separated)<input value={d.equipment.join(', ')} onChange={(e) => set('equipment', e.target.value.split(',').map((x) => x.trim()).filter(Boolean))} /></label>
      {(isGame || d.game) && (
        <fieldset className="game-form">
          <legend>Game rules</legend>
          {(['teams', 'area', 'scoring', 'rounds'] as const).map((k) => (
            <label key={k}>{k[0].toUpperCase() + k.slice(1)}<input value={d.game?.[k] ?? ''} onChange={(e) => set('game', { teams: '', area: '', scoring: '', rounds: '', constraints: [], ...d.game, [k]: e.target.value })} /></label>
          ))}
          <label>Twist (the one wild rule that makes it fun)<input value={d.game?.twist ?? ''} maxLength={220} onChange={(e) => set('game', { teams: '', area: '', scoring: '', rounds: '', constraints: [], ...d.game, twist: e.target.value || undefined })} /></label>
          <label>Constraints (one per line)<textarea rows={3} value={lines(d.game?.constraints ?? [])} onChange={(e) => set('game', { teams: '', area: '', scoring: '', rounds: '', ...d.game, constraints: unlines(e.target.value) })} /></label>
        </fieldset>
      )}
      {!isGame && !d.game && <button className="btn btn-ghost btn-sm" onClick={() => set('game', { teams: '', area: '', scoring: '', rounds: '', constraints: [] })}><Icon name="whistle" size={16} />Add game rules</button>}
    </div>
  );
}

export function AddToPlan({ drill, onClose }: { drill: Drill; onClose: () => void }) {
  const store = useStore();
  const plans = [...store.data.plans].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <Modal title="Add to a practice plan" onClose={onClose}>
      {plans.length === 0 && <p>No plans yet. Make one on the Plans tab.</p>}
      <div className="pick-list">
        {plans.map((p) => (
          <button key={p.id} className="pick" onClick={() => {
            store.savePlan({ ...p, items: [...p.items, { id: uid('i'), drillId: drill.id, minutes: drill.minutes }] });
            toast(`Added to ${p.name}`);
            onClose();
          }}>
            <b>{p.name}</b><span>{p.date} · {p.items.length} drills</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

export { DrillDetails };
