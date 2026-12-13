import { adjust } from '../model/adjust.ts';
import { AudioNote, dayOf, notesFor } from '../components/DrillNotes.tsx';
import { planMisfits } from '../model/autobuild.ts';
import { isOver, stepUp } from '../model/history.ts';
import { FixBar } from '../components/FixBar.tsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { set as idbSet } from 'idb-keyval';
import { useStore, uid } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { today } from '../model/dates.ts';
import { Icon } from '../components/Icon.tsx';
import { DrillBoard } from '../components/DrillBoard.tsx';
import { addMinutes, catInfo, fmtClock, fmtDate, toast, Segmented, Stepper, GoaliePick } from '../components/ui.tsx';
import { ReviewDialog } from '../components/ReviewDialog.tsx';
import { ShowBoard } from '../components/ShowBoard.tsx';
import { drillIn, groupSizes, drillIds, fmtMin, groupAt, groupsLabel, spots } from '../model/stations.ts';
import { teamTheme } from '../model/render.ts';
import { StationList } from '../components/StationList.tsx';
import { useSide } from '../store/side.ts';
import { asPlanned, bothEnds, bothEndsNote, goalieNote } from '../model/fit.ts';

// Where the coach is in a running practice, kept outside React so a locked phone, a reload or a wrong tap never loses it.
interface RunState { idx: number; itemId?: string; remaining: number; endsAt: number | null; startedAt: number | null; mins: Record<string, number>; reps: Record<string, number[]>; extra?: number; station?: number; shift?: number; shiftAt?: number; savedAt: number }
const runKey = (id: string) => `rinkside:run:${id}`;
export function loadRun(id: string): RunState | null {
  try {
    const s = JSON.parse(localStorage.getItem(runKey(id)) ?? 'null') as RunState | null;
    return s && Date.now() - s.savedAt < 4 * 3600000 ? s : null;
  } catch { return null; }
}
const clearRun = (id: string) => { try { localStorage.removeItem(runKey(id)); } catch { /* private mode */ } };

// Bench mode: one drill at a time, a big clock, rep tally, voice notes. Built to read at arm's length with gloves on.
export function RunScreen({ id }: { id: string }) {
  const { ready } = useStore();
  const [fresh, setFresh] = useState(0);
  return ready ? <Bench key={fresh} id={id} onRestart={() => { clearRun(id); setFresh(fresh + 1); }} /> : null;
}

function Bench({ id, onRestart }: { id: string; onRestart: () => void }) {
  const store = useStore();
  const { data } = store;
  const plan = data.plans.find((p) => p.id === id);
  const [saved] = useState(() => loadRun(id));
  // find the drill again by itself, not by its place in line: the plan may have changed since
  const [idx, setIdx] = useState(() => {
    const at = plan?.items.findIndex((i) => i.id === saved?.itemId) ?? -1;
    return at >= 0 ? at : Math.max(0, Math.min(saved?.idx ?? 0, (plan?.items.length ?? 1) - 1));
  });
  /** Back after a long break (a try-out at home, say): offer a clean start. */
  const [stale, setStale] = useState(() => !!saved?.startedAt && Date.now() - saved.savedAt > 20 * 60000);
  const [remaining, setRemaining] = useState(saved ? (saved.endsAt ? Math.max(0, (saved.endsAt - Date.now()) / 1000) : saved.remaining) : 0);
  const [endsAt, setEndsAt] = useState<number | null>(saved?.endsAt && saved.endsAt > Date.now() ? saved.endsAt : null);
  const [startedAt, setStartedAt] = useState<number | null>(saved?.startedAt ?? null);
  /** Minutes trimmed on the bench, for today only. */
  const [mins, setMins] = useState<Record<string, number>>(saved?.mins ?? {});
  const [reps, setReps] = useState<Record<string, number[]>>(saved?.reps ?? {});
  const [show, setShow] = useState(false);
  const [, setMinute] = useState(0);
  /** The block the clock is set for, so coming back to it never resets the time. */
  const clockFor = useRef(saved?.itemId);
  const [recording, setRecording] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [finished, setFinished] = useState(false);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const beeped = useRef(false);

  const blockMin = (it: { id: string; minutes: number }) => mins[it.id] ?? it.minutes;
  const item = plan?.items[idx];
  const [station, setStation] = useState(saved?.station ?? 0);
  /** Seconds added at the last station, so extra time never looks like an earlier turn. */
  const [extra, setExtra] = useState(saved?.extra ?? 0);
  /** Small-area games: seconds per shift (0 = off), and the time left on the clock when the next whistle goes. */
  const [shift, setShift] = useState(saved?.shift ?? 0);
  const [shiftAt, setShiftAt] = useState(saved?.shiftAt ?? 0);
  // A rotation: the same clock cut into equal turns, with a horn at every switch.
  const ids = item?.rotate ? drillIds(item) : [];
  const turns = ids.length;
  const turnSec = item && turns ? (blockMin(item) * 60) / turns : 0;
  const turn = turns ? Math.min(turns - 1, Math.max(0, Math.floor((blockMin(item!) * 60 - (remaining - extra) + 0.01) / turnSec))) : 0;
  const toSwitch = turns ? remaining - turnSec * (turns - 1 - turn) : remaining;
  const lastTurn = useRef({ id: item?.id, turn });
  const drill = item && plan ? drillIn(plan, item, turns ? Math.min(station, turns - 1) : 0, store.drillById) : undefined;
  const shown = drill && asPlanned(drill, turns && plan?.goalies !== undefined ? spots(turns, plan.ice, plan.goalies)[Math.min(station, turns - 1)].goalies : plan?.goalies);
  /** The words follow the drawing to the other wall. */
  const words = useSide(drill);
  const next = plan?.items[idx + 1];
  const nextDrill = next ? store.drillById(next.drillId) : undefined;
  const startClock = useMemo(() => (plan ? plan.items.slice(0, idx).reduce((a, i) => a + blockMin(i), 0) : 0), [plan, idx, mins]);

  // reset the clock when the block changes
  useEffect(() => {
    if (!item) return;
    if (clockFor.current === item.id) return;
    clockFor.current = item.id;
    setRemaining(blockMin(item) * 60); setEndsAt(null); beeped.current = false; setStation(0); setExtra(0); setShift(0);
  }, [item?.id]);

  // whistle: everyone moves one station over
  useEffect(() => {
    // a new block starts on the old block's leftover time for a moment: that's not a switch
    if (turns && item?.id === lastTurn.current.id && clockFor.current === item?.id && turn > lastTurn.current.turn && remaining > 0 && endsAt !== null) { horn(); navigator.vibrate?.([300, 120, 300]); }
    lastTurn.current = { id: item?.id, turn };
  }, [turn, item?.id]);

  // whistle: next shift
  useEffect(() => {
    if (!shift || endsAt === null || remaining > shiftAt || remaining <= 1) return;
    whistle(); navigator.vibrate?.(250);
    setShiftAt((a) => { let x = a; while (x >= remaining) x -= shift; return x; });
  }, [remaining, shift, shiftAt, endsAt]);

  // tick
  useEffect(() => {
    if (endsAt === null) return;
    const iv = window.setInterval(() => {
      const r = Math.max(0, (endsAt - Date.now()) / 1000);
      setRemaining(r);
      if (r <= 0 && !beeped.current) {
        beeped.current = true;
        horn();
        navigator.vibrate?.([300, 120, 300]);
        setEndsAt(null);
      }
    }, 250);
    return () => window.clearInterval(iv);
  }, [endsAt]);

  // keep the screen awake while running practice (the lock drops whenever the app is hidden, so take it again on return)
  useEffect(() => {
    let lock: { release: () => Promise<void> } | undefined;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } };
    const take = () => { if (document.visibilityState === 'visible') nav.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {}); };
    take();
    document.addEventListener('visibilitychange', take);
    return () => { document.removeEventListener('visibilitychange', take); void lock?.release(); };
  }, []);

  // remember the spot
  useEffect(() => {
    if (!item || (startedAt === null && idx === 0)) return;
    const s: RunState = { idx, itemId: item?.id, remaining: Math.round(remaining), endsAt, startedAt, mins, reps, extra, station, shift, shiftAt, savedAt: Date.now() };
    try { localStorage.setItem(runKey(id), JSON.stringify(s)); } catch { /* private mode */ }
  }, [idx, endsAt, startedAt, mins, reps, extra, station, shift, shiftAt, Math.round(remaining / 5)]);

  const held = useRef(false);
  // refresh the finish time while the clock is paused
  useEffect(() => { const iv = window.setInterval(() => setMinute((m) => m + 1), 20000); return () => window.clearInterval(iv); }, []);

  if (!plan || !item) return <div className="page"><p>Nothing to run.</p><button className="btn" onClick={() => go('plans')}>Back</button></div>;

  const running = endsAt !== null;
  const toggle = () => {
    wakeSound();
    setStale(false);
    if (running) { setEndsAt(null); return; }
    if (remaining <= 0) return;
    if (startedAt === null) setStartedAt(Date.now());
    setEndsAt(Date.now() + remaining * 1000);
  };

  // will we finish on time? The ice ends when the plan says, if practice started close to schedule.
  const total = plan.items.reduce((a, i) => a + i.minutes, 0);
  const later = plan.items.slice(idx + 1);
  const planned = new Date(`${plan.date}T${plan.start}:00`).getTime();
  const iceEnds = startedAt === null ? null : (Math.abs(startedAt - planned) < 30 * 60000 ? planned : startedAt) + total * 60000;
  const finish = Date.now() + remaining * 1000 + later.reduce((a, i) => a + blockMin(i), 0) * 60000;
  const over = iceEnds === null ? 0 : Math.round((finish - iceEnds) / 60000);
  const least = (i: { id: string }) => { const it = plan.items.find((x) => x.id === i.id); return it?.rotate ? 3 * drillIds(it).length : 3; };
  const canTrim = later.reduce((a, i) => a + Math.max(0, blockMin(i) - least(i)), 0);

  const catchUp = () => {
    const next = { ...mins };
    let left = Math.min(over, canTrim);
    while (left > 0) {
      const it = later.map((i) => ({ id: i.id, m: next[i.id] ?? i.minutes })).filter((i) => i.m > least(i)).sort((a, b) => b.m - a.m)[0];
      if (!it) break;
      next[it.id] = it.m - 1;
      left--;
    }
    setMins(next);
    toast('Trimmed the remaining drills to finish on time.');
  };
  const clockOf = (ms: number) => { const d = new Date(ms); return addMinutes(`${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, 0); };
  const addMin = () => {
    if (running) setEndsAt((e) => Math.max(e ?? 0, Date.now()) + 60000);
    setRemaining((r) => r + 60);
    setShiftAt((a) => a + 60);
    if (turns) setExtra((x) => x + 60);
    beeped.current = false;
  };
  /** Blow the whistle early: jump to the start of the next turn. */
  const switchNow = () => {
    const r = turnSec * (turns - 1 - turn);
    if (running) setEndsAt(Date.now() + r * 1000);
    setRemaining(r);
  };
  const pickShift = (sec: number) => {
    wakeSound();
    setShift(sec);
    setShiftAt(remaining - sec);
  };
  const goTo = (i: number) => { if (i >= 0 && i < plan.items.length) setIdx(i); };

  const lineNames = data.settings.modules.roster
    ? [...new Set(data.players.map((p) => p.line).filter(Boolean))] as string[]
    : [];
  const isGame = !!drill && drill.category === 'small-area';
  const groups = isGame ? [colorName(teamTheme(data.settings.accent).team), colorName(teamTheme(data.settings.accent).opp)] : lineNames.length ? lineNames : ['Group 1', 'Group 2', 'Group 3', 'Group 4'].slice(0, Math.max(2, plan.players));
  const myReps = reps[item.id] ?? groups.map(() => 0);
  const unTap = () => setReps((r) => ({ ...r, [item.id]: groups.map(() => 0) }));
  const tap = (g: number) => setReps((r) => ({ ...r, [item.id]: groups.map((_, k) => (r[item.id]?.[k] ?? 0) + (k === g ? 1 : 0)) }));

  const saveNote = (text?: string, audioKey?: string) => {
    store.update((s) => ({ ...s, notes: [{ id: uid('n'), planId: plan.id, drillId: drill?.id, at: Date.now(), text, audioKey }, ...s.notes] }));
    toast('Note saved to this drill');
  };

  const startRec = async () => {
    held.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // the first time, the phone asks about the microphone and the finger is already off the button
      if (!held.current) { stream.getTracks().forEach((t) => t.stop()); toast('The microphone is ready. Hold the button and talk.'); return; }
      const rec = new MediaRecorder(stream);
      chunks.current = [];
      rec.ondataavailable = (e) => chunks.current.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks.current, { type: rec.mimeType });
        if (blob.size < 2000) return; // tap, not a note
        const key = 'audio:' + uid();
        await idbSet(key, blob);
        saveNote(undefined, key);
      };
      rec.start();
      recRef.current = rec;
      setRecording(true);
    } catch {
      toast('Microphone not available. Type the note instead.');
    }
  };
  const stopRec = () => {
    held.current = false;
    recRef.current?.stop();
    recRef.current = null;
    setRecording(false);
  };

  // what you noticed the last time you ran it
  const lastNotes = drill && data.settings.modules.notes ? notesFor(data.notes, drill.id).filter((n) => n.planId !== plan.id).slice(0, 2) : [];

  const known = words && drill && stepUp(words, store.history.get(drill.id));
  // how many are actually in it: this station, or this end
  const inIt = turns ? groupSizes(plan.players, turns)[0] : drill && bothEnds(drill, plan.players, plan.ice, plan.goalies) ? Math.ceil(plan.players / 2) : plan.players;
  const fix = words && adjust(words, inIt);

  const pct = blockMin(item) ? 1 - remaining / (blockMin(item) * 60) : 0;
  const late = toSwitch <= 30 && toSwitch > 0;

  return (
    <div className="run">
      <header className="run-top">
        <div className="run-top-row">
          <button className="btn btn-ghost-dark" onClick={() => go(`plan/${plan.id}`)} aria-label="Leave run mode"><Icon name="x" />Exit</button>
          {startedAt !== null && over >= 2 ? (
            <button className="run-late" onClick={catchUp} disabled={canTrim === 0}>{over} min over{canTrim > 0 ? ' · tap to catch up' : ''}</button>
          ) : (
            <span className="run-eyebrow">{startedAt !== null ? `Ends ${clockOf(finish)}` : `${plan.name} · ${addMinutes(plan.start, startClock)}`}</span>
          )}
        </div>
        <div className="run-title-row">
          <div className="run-title">
            <span className="run-block">{turns ? `Block ${idx + 1} of ${plan.items.length} · ${groupsLabel(plan.players, turns)}` : `Drill ${idx + 1} of ${plan.items.length}${drill ? ' · ' + catInfo(drill.category).label : ''}`}</span>
            <h1>{turns ? `Stations: turn ${turn + 1} of ${turns}` : drill?.name ?? 'Missing drill'}</h1>
          </div>
          <div className={'run-clock' + (late ? ' late' : '') + (remaining <= 0 ? ' done' : '')}>
            <b>{fmtClock(toSwitch)}</b>
            <span>{remaining <= 0 ? 'time' : !running ? 'paused' : turns && turn < turns - 1 ? 'until the switch' : turns ? 'left at the last station' : shift ? `shift ${fmtClock(Math.max(0, Math.min(shift, remaining - Math.max(0, shiftAt))))}` : 'left in this drill'}</span>
          </div>
        </div>
        <div className="run-progress" aria-hidden="true">
          {plan.items.map((it, k) => (
            <span key={it.id} style={{ flex: blockMin(it) }} className={k < idx ? 'past' : k === idx ? 'now' : ''}>
              {k === idx && <i style={{ width: `${Math.min(100, pct * 100)}%` }} />}
            </span>
          ))}
        </div>
      </header>

      <main className="run-body">
        {stale && startedAt !== null && (
          <div className="card run-here run-back">
            <p><b>You left off here at {clockOf(saved!.savedAt)}.</b> Press start to carry on, or begin the practice from the top.</p>
            <button className="btn btn-dark" onClick={onRestart}><Icon name="undo" size={18} />Start over</button>
          </div>
        )}
        {startedAt === null && idx === 0 && !isOver(plan) && (
          <div className="card run-here">
            <div className="run-here-row">
              <label>Skaters here<Stepper value={plan.players} min={1} max={40} onChange={(v) => store.savePlan({ ...plan, players: v })} /></label>
              <label>Goalies<GoaliePick value={plan.goalies ?? 1} onChange={(v) => store.savePlan({ ...plan, goalies: v })} /></label>
            </div>
            <FixBar plan={plan} misfits={planMisfits(plan, store.drillById)} />
          </div>
        )}
        <div className="run-board card">
          {turns > 0 && drill && <h2 className="run-station-name">{drill.name}</h2>}
          {shown && <DrillBoard drill={shown} accent={data.settings.accent} autoPlay loop controls="mini" />}
          {drill && <button className="btn show-btn" onClick={() => setShow(true)}><Icon name="expand" />Show the players</button>}
        </div>
        <div className="run-side">
          {turns > 0 && (
            <div className="card run-stations">
              <h3>Who's where <small>tap one to see it</small></h3>
              <StationList plan={plan} item={item} on={Math.min(station, turns - 1)} onOpen={setStation} groupFor={(k) => `Group ${groupAt(k, turn, turns) + 1}`} />
            </div>
          )}
          {!turns && drill && bothEndsNote(drill, plan.players, plan.ice, plan.goalies) && <div className="card run-ends"><b>{bothEndsNote(drill, plan.players, plan.ice, plan.goalies)}</b></div>}
          {(() => {
            const net = drill && (turns
              ? goalieNote(drill, plan.goalies === undefined ? undefined : spots(turns, plan.ice, plan.goalies)[Math.min(station, turns - 1)].goalies)
              : goalieNote(drill, plan.goalies, bothEnds(drill, plan.players, plan.ice, plan.goalies) ? 2 : 1));
            return net ? <div className="card run-ends"><b>{net}</b></div> : null;
          })()}
          {item.notes && <div className="card run-ends"><b>{item.notes}</b></div>}
          {drill && drill.coachingPoints.length > 0 && (
            <div className="card run-points">
              <h3>Say this at the whiteboard</h3>
              <ol>{drill.coachingPoints.slice(0, 3).map((c, i) => <li key={i}>{c}</li>)}</ol>
              {drill.game && <p className="run-rules"><b>Scoring:</b> {drill.game.scoring}</p>}
              {drill.game?.twist && <p className="run-twist"><Icon name="bolt" size={18} /><span><b>Twist:</b> {drill.game.twist}</span></p>}
            </div>
          )}
          {lastNotes.length > 0 && (
            <div className="card run-last">
              <h3>From last time</h3>
              {lastNotes.map((n, k) => <div key={n.id}>{(!k || dayOf(lastNotes[k - 1].at) !== dayOf(n.at)) && <span className="when">{fmtDate(dayOf(n.at))}</span>}{n.text}{n.audioKey && <AudioNote k={n.audioKey} />}</div>)}
            </div>
          )}
          {!turns && (item.stations ?? []).length > 0 && (
            <div className="card">
              <h3>Also running</h3>
              {item.stations!.map((s) => <p key={s}><b>{store.drillById(s)?.name}</b></p>)}
            </div>
          )}
          {!turns && isGame && (
            <div className="card run-shift">
              <h3>Shifts <small>whistle every</small></h3>
              <Segmented<string> label="Shift length" value={String(shift)} onChange={(v) => pickShift(Number(v))} options={[{ id: '0', label: 'Off' }, { id: '30', label: '30 s' }, { id: '45', label: '45 s' }, { id: '60', label: '1 min' }, { id: '90', label: '1:30' }]} />
            </div>
          )}
          {!turns && drill?.category !== 'warmup' && drill?.category !== 'cooldown' && <div className={'card run-reps' + (isGame ? ' run-score' : '')}>
            {isGame
              ? <h3>Score <small>tap when they score</small>{myReps.some((n) => n > 0) && <button className="link" onClick={unTap}>New game</button>}</h3>
              : <h3>Reps <small>tap when a group goes</small></h3>}
            <div className="reps">
              {groups.map((g, k) => (
                <button key={g} onClick={() => tap(k)} style={isGame ? { background: k ? teamTheme(data.settings.accent).opp : teamTheme(data.settings.accent).team } : undefined} aria-label={`${g}: ${myReps[k] ?? 0} ${isGame ? 'goals' : 'reps'}. Tap to add one.`}>
                  <b>{g.replace('Group ', 'G')}</b>
                  <span>{myReps[k] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>}
          {fix && (fix.harder.length > 0 || fix.easier.length > 0 || fix.group.length > 0) && (
            <div className="card run-harder">
              {fix.group.length > 0 && <><h3>Your numbers</h3><ul>{fix.group.map((x) => <li key={x}>{x}</li>)}</ul></>}
              {fix.harder.length > 0 && <><h3>Too easy?{known ? <small>they've run it {store.history.get(drill.id)!.runs === 2 ? 'twice' : `${store.history.get(drill.id)!.runs} times`}</small> : null}</h3>
              <ul>{[...new Set([known, ...fix.harder].filter(Boolean))].slice(0, 2).map((x) => <li key={x}>{x}</li>)}</ul></>}
              {fix.easier.length > 0 && <><h3>Too hard?</h3><ul>{fix.easier.map((x) => <li key={x}>{x}</li>)}</ul></>}
            </div>
          )}
          {data.settings.modules.notes && (
            <div className="card run-note">
              <button
                className={'mic' + (recording ? ' on' : '')}
                onPointerDown={startRec}
                onPointerUp={stopRec}
                onPointerLeave={stopRec}
                aria-label="Hold to record a voice note"
              >
                <Icon name="mic" size={24} />
              </button>
              <div className="run-note-text">
                <b>{recording ? 'Recording… let go to save' : 'Hold to save a voice note'}</b>
                <form onSubmit={(e) => { e.preventDefault(); if (noteText.trim()) { saveNote(noteText.trim()); setNoteText(''); } }}>
                  <input value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="or type one: “#7 keeps cutting inside the cone”" aria-label="Text note" />
                </form>
              </div>
            </div>
          )}
          {nextDrill && (
            <button className="card run-next" onClick={() => goTo(idx + 1)}>
              <span>Up next · {addMinutes(plan.start, startClock + blockMin(item))}</span>
              <b>{next!.rotate ? `${drillIds(next!).length} stations` : nextDrill.name}</b>
              <span>{blockMin(next!)} min · {next!.rotate ? `${fmtMin(blockMin(next!) / drillIds(next!).length)} each` : nextDrill.equipment.join(', ') || 'no gear'}</span>
            </button>
          )}
        </div>
      </main>

      <footer className="run-actions">
        <button className="btn btn-outline-dark" onClick={() => goTo(idx - 1)} disabled={idx === 0} aria-label="Previous drill"><Icon name="left" /></button>
        <button className="btn btn-run" onClick={toggle}>{remaining <= 0 && !running ? 'Time!' : <span>{running ? 'Pause' : 'Start'}<span className="wide-only"> clock</span></span>}</button>
        {turns > 0 && turn < turns - 1
          ? <button className="btn btn-outline-dark" onClick={switchNow}><span>Switch<span className="wide-only"> now</span></span></button>
          : <button className="btn btn-outline-dark" onClick={addMin}>+1 min</button>}
        <button className={'btn btn-dark btn-next'} onClick={() => (idx < plan.items.length - 1 ? goTo(idx + 1) : plan.date > today() ? (clearRun(plan.id), go(`plan/${plan.id}`)) : setFinished(true))}>
          {idx < plan.items.length - 1 ? (turns ? 'Next' : 'Next drill') : 'Finish'}<Icon name="right" />
        </button>
      </footer>
      {finished && <ReviewDialog plan={plan} onClose={() => setFinished(false)} onDone={() => { clearRun(plan.id); go('plans'); }} />}
      {show && shown && <ShowBoard drill={shown} accent={data.settings.accent} onClose={() => setShow(false)} />}
    </div>
  );
}

/** What a coach would call that jersey. */
function colorName(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max < 0.3 || max - min < 0.12) return max > 0.6 ? 'White' : 'Black';
  const h = (max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4) * 60;
  const deg = (h + 360) % 360;
  return deg < 15 || deg > 335 ? 'Red' : deg < 45 ? 'Orange' : deg < 70 ? 'Gold' : deg < 170 ? 'Green' : deg < 195 ? 'Teal' : deg < 255 ? 'Blue' : 'Purple';
}

let audioCtx: AudioContext | null = null;
/** iPhones only let sound start from a tap, so get it ready whenever the coach touches the clock. */
function wakeSound() {
  try {
    audioCtx = audioCtx ?? new AudioContext();
    if (audioCtx.state !== 'running') void audioCtx.resume();
  } catch { /* no audio */ }
}

/** A pea whistle for shift changes, so nobody mixes it up with the horn that ends the drill. */
function whistle() {
  try {
    wakeSound();
    const ctx = audioCtx!;
    const t = ctx.currentTime;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.03);
    g.gain.setValueAtTime(0.3, t + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.62);
    g.connect(ctx.destination);
    // the pea: the tone flutters about 30 times a second
    const pea = ctx.createOscillator();
    const depth = ctx.createGain();
    pea.frequency.value = 30; depth.gain.value = 180;
    pea.connect(depth);
    const o = ctx.createOscillator();
    o.type = 'triangle'; o.frequency.value = 2500;
    depth.connect(o.frequency);
    o.connect(g);
    o.start(t); pea.start(t); o.stop(t + 0.65); pea.stop(t + 0.65);
  } catch { /* no audio */ }
}

function horn() {
  try {
    wakeSound();
    const ctx = audioCtx!;
    [0, 0.45].forEach((t0) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = 330;
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t0);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t0 + 0.38);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t0);
      o.stop(ctx.currentTime + t0 + 0.4);
    });
  } catch {
    /* no audio */
  }
}
