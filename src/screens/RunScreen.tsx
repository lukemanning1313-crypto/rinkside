import { useEffect, useMemo, useRef, useState } from 'react';
import { set as idbSet } from 'idb-keyval';
import { useStore, uid } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { today } from '../model/dates.ts';
import { Icon } from '../components/Icon.tsx';
import { DrillBoard } from '../components/DrillBoard.tsx';
import { addMinutes, catInfo, fmtClock, toast } from '../components/ui.tsx';
import { ReviewDialog } from '../components/ReviewDialog.tsx';
import { ShowBoard } from '../components/ShowBoard.tsx';
import { bothEnds, bothEndsNote, goalieNote } from '../model/fit.ts';

// Where the coach is in a running practice, kept outside React so a locked phone, a reload or a wrong tap never loses it.
interface RunState { idx: number; itemId?: string; remaining: number; endsAt: number | null; startedAt: number | null; mins: Record<string, number>; reps: Record<string, number[]>; savedAt: number }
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
  const store = useStore();
  const { data } = store;
  const plan = data.plans.find((p) => p.id === id);
  const [saved] = useState(() => loadRun(id));
  const [idx, setIdx] = useState(saved?.idx ?? 0);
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
  const drill = item ? store.drillById(item.drillId) : undefined;
  const next = plan?.items[idx + 1];
  const nextDrill = next ? store.drillById(next.drillId) : undefined;
  const startClock = useMemo(() => (plan ? plan.items.slice(0, idx).reduce((a, i) => a + blockMin(i), 0) : 0), [plan, idx, mins]);

  // reset the clock when the block changes
  useEffect(() => {
    if (!item) return;
    if (clockFor.current === item.id) return;
    clockFor.current = item.id;
    setRemaining(blockMin(item) * 60); setEndsAt(null); beeped.current = false;
  }, [item?.id]);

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
    const s: RunState = { idx, itemId: item?.id, remaining: Math.round(remaining), endsAt, startedAt, mins, reps, savedAt: Date.now() };
    try { localStorage.setItem(runKey(id), JSON.stringify(s)); } catch { /* private mode */ }
  }, [idx, endsAt, startedAt, mins, reps, Math.round(remaining / 5)]);

  // refresh the finish time while the clock is paused
  useEffect(() => { const iv = window.setInterval(() => setMinute((m) => m + 1), 20000); return () => window.clearInterval(iv); }, []);

  if (!store.ready) return null;
  if (!plan || !item) return <div className="page"><p>Nothing to run.</p><button className="btn" onClick={() => go('plans')}>Back</button></div>;

  const running = endsAt !== null;
  const toggle = () => {
    if (running) { setEndsAt(null); return; }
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
  const canTrim = later.reduce((a, i) => a + Math.max(0, blockMin(i) - 3), 0);
  const catchUp = () => {
    const next = { ...mins };
    let left = Math.min(over, canTrim);
    while (left > 0) {
      const it = later.map((i) => ({ id: i.id, m: next[i.id] ?? i.minutes })).sort((a, b) => b.m - a.m)[0];
      if (!it || it.m <= 3) break;
      next[it.id] = it.m - 1;
      left--;
    }
    setMins(next);
    toast('Trimmed the remaining drills to finish on time.');
  };
  const clockOf = (ms: number) => { const d = new Date(ms); return addMinutes(`${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, 0); };
  const addMin = () => {
    if (running) setEndsAt((e) => (e ?? Date.now()) + 60000);
    setRemaining((r) => r + 60);
    beeped.current = false;
  };
  const goTo = (i: number) => { if (i >= 0 && i < plan.items.length) setIdx(i); };

  const lineNames = data.settings.modules.roster
    ? [...new Set(data.players.map((p) => p.line).filter(Boolean))] as string[]
    : [];
  const groups = lineNames.length ? lineNames : ['Group 1', 'Group 2', 'Group 3', 'Group 4'];
  const myReps = reps[item.id] ?? groups.map(() => 0);
  const tap = (g: number) => setReps((r) => ({ ...r, [item.id]: groups.map((_, k) => (myReps[k] ?? 0) + (k === g ? 1 : 0)) }));

  const saveNote = (text?: string, audioKey?: string) => {
    store.update((s) => ({ ...s, notes: [{ id: uid('n'), planId: plan.id, drillId: drill?.id, at: Date.now(), text, audioKey }, ...s.notes] }));
    toast('Note saved to this drill');
  };

  const startRec = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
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
    recRef.current?.stop();
    recRef.current = null;
    setRecording(false);
  };

  const pct = blockMin(item) ? 1 - remaining / (blockMin(item) * 60) : 0;
  const late = remaining <= 30 && remaining > 0;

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
            <span className="run-block">BLOCK {idx + 1} OF {plan.items.length}{drill ? ' · ' + catInfo(drill.category).label.toUpperCase() : ''}</span>
            <h1>{drill?.name ?? 'Missing drill'}</h1>
          </div>
          <div className={'run-clock' + (late ? ' late' : '') + (remaining <= 0 ? ' done' : '')}>
            <b>{fmtClock(remaining)}</b>
            <span>{remaining <= 0 ? 'time' : running ? 'left in this drill' : 'paused'}</span>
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
        <div className="run-board card">
          {drill && <DrillBoard drill={drill} accent={data.settings.accent} autoPlay loop controls="mini" />}
          {drill && <button className="btn show-btn" onClick={() => setShow(true)}><Icon name="expand" />Show the players</button>}
        </div>
        <div className="run-side">
          {drill && bothEndsNote(drill, plan.players, plan.ice) && <div className="card run-ends"><b>{bothEndsNote(drill, plan.players, plan.ice)}</b></div>}
          {drill && goalieNote(drill, plan.goalies, bothEnds(drill, plan.players, plan.ice) ? 2 : 1) && <div className="card run-ends"><b>{goalieNote(drill, plan.goalies, bothEnds(drill, plan.players, plan.ice) ? 2 : 1)}</b></div>}
          {item.notes && <div className="card run-ends"><b>{item.notes}</b></div>}
          {drill && drill.coachingPoints.length > 0 && (
            <div className="card run-points">
              <h3>SAY THIS AT THE WHITEBOARD</h3>
              <ol>{drill.coachingPoints.slice(0, 3).map((c, i) => <li key={i}>{c}</li>)}</ol>
              {drill.game && <p className="run-rules"><b>Scoring:</b> {drill.game.scoring}</p>}
              {drill.game?.twist && <p className="run-twist"><Icon name="bolt" size={18} /><span><b>Twist:</b> {drill.game.twist}</span></p>}
            </div>
          )}
          {(item.stations ?? []).length > 0 && (
            <div className="card">
              <h3>ALSO RUNNING</h3>
              {item.stations!.map((s) => <p key={s}><b>{store.drillById(s)?.name}</b></p>)}
            </div>
          )}
          <div className="card run-reps">
            <h3>REPS · TAP WHEN A GROUP GOES</h3>
            <div className="reps">
              {groups.map((g, k) => (
                <button key={g} onClick={() => tap(k)} aria-label={`${g}: ${myReps[k] ?? 0} reps. Tap to add one.`}>
                  <b>{g.replace('Group ', 'G')}</b>
                  <span>{myReps[k] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>
          {data.settings.modules.notes && (
            <div className="card run-note">
              <button
                className={'mic' + (recording ? ' on' : '')}
                onPointerDown={startRec}
                onPointerUp={stopRec}
                onPointerLeave={() => recording && stopRec()}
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
              <span>UP NEXT · {addMinutes(plan.start, startClock + blockMin(item))}</span>
              <b>{nextDrill.name}</b>
              <span>{blockMin(next!)} min · {nextDrill.equipment.join(', ') || 'no gear'}</span>
            </button>
          )}
        </div>
      </main>

      <footer className="run-actions">
        <button className="btn btn-outline-dark" onClick={() => goTo(idx - 1)} disabled={idx === 0} aria-label="Previous drill"><Icon name="left" /></button>
        <button className="btn btn-run" onClick={toggle}>{running ? 'Pause clock' : remaining <= 0 ? 'Time!' : 'Start clock'}</button>
        <button className="btn btn-outline-dark" onClick={addMin}>+1 min</button>
        <button className="btn btn-dark btn-next" onClick={() => (idx < plan.items.length - 1 ? goTo(idx + 1) : plan.date > today() ? (clearRun(plan.id), go(`plan/${plan.id}`)) : setFinished(true))}>
          {idx < plan.items.length - 1 ? 'Next drill' : 'Finish'}<Icon name="right" />
        </button>
      </footer>
      {finished && <ReviewDialog plan={plan} onClose={() => { clearRun(plan.id); go('plans'); }} />}
      {show && drill && <ShowBoard drill={drill} accent={data.settings.accent} onClose={() => setShow(false)} />}
    </div>
  );
}

let audioCtx: AudioContext | null = null;
function horn() {
  try {
    audioCtx = audioCtx ?? new AudioContext();
    const ctx = audioCtx;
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
