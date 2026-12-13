import { useEffect, useState } from 'react';
import type { AgeGroup, Drill, IceArea, Plan, PlanItem } from '../model/types.ts';
import { AGE_GROUPS } from '../model/types.ts';
import { useStore, uid, isBank } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { shareLink } from '../store/share.ts';
import { Icon } from '../components/Icon.tsx';
import { DrillBoard } from '../components/DrillBoard.tsx';
import { ShareDialog } from '../components/ShareDialog.tsx';
import { CatTag, DrillThumb, GoaliePick, groupLabel, Empty, HistoryLine, Modal, Stepper, addMinutes, fmtTime, catInfo, fmtDate, toast } from '../components/ui.tsx';
import { DrillBrowser } from './DrillsScreen.tsx';
import { DrillDetails } from './DrillScreen.tsx';
import { BuildDialog, planMinutes } from './PlansScreen.tsx';
import { SwapDialog } from '../components/SwapDialog.tsx';
import { ReviewDialog } from '../components/ReviewDialog.tsx';
import { DrillSheet } from '../components/DrillSheet.tsx';
import { addDays, today } from '../model/dates.ts';
import { copyPlan } from '../model/planner.ts';
import { openSlots, seasonOn } from '../model/season.ts';
import { gearFor } from '../model/gear.ts';
import { bothEnds, bothEndsNote, goalieNote } from '../model/fit.ts';

export function PlanScreen({ id }: { id: string }) {
  const store = useStore();
  const { data } = store;
  const plan = data.plans.find((p) => p.id === id);
  const [picker, setPicker] = useState<{ stationFor?: string; replace?: string } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [share, setShare] = useState<string | null>(null);
  const [rebuild, setRebuild] = useState(false);
  const [metaOpen, setMetaOpen] = useState(false);
  const [swapId, setSwapId] = useState<string | null>(null);
  const [review, setReview] = useState(false);
  const [sheet, setSheet] = useState<number | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (plan && !selected && plan.items[0] && !window.matchMedia('(max-width: 1000px)').matches) setSelected(plan.items[0].id);
  }, [plan?.id]);

  if (!store.ready) return null;
  if (!plan) return <div className="page"><p>That plan isn't here anymore.</p><button className="btn" onClick={() => go('plans')}>Back to plans</button></div>;

  const save = (p: Partial<Plan>) => store.savePlan({ ...plan, ...p });
  const setItems = (items: PlanItem[]) => save({ items });
  const updItem = (iid: string, patch: Partial<PlanItem>) => setItems(plan.items.map((i) => (i.id === iid ? { ...i, ...patch } : i)));
  const move = (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= plan.items.length) return;
    const items = plan.items.slice();
    [items[idx], items[j]] = [items[j], items[idx]];
    setItems(items);
  };
  const total = planMinutes(plan);
  const sel = plan.items.find((i) => i.id === selected);
  const selDrill = sel ? store.drillById(sel.drillId) : undefined;
  let clock = 0;

  const planDrills = plan.items.map((i) => store.drillById(i.drillId)).filter((d) => !!d);
  const gear = gearFor(plan.items.flatMap((i) => [i.drillId, ...(i.stations ?? [])]).map((x) => store.drillById(x)).filter((d) => !!d));
  const goalieLine = goalieLoad(plan, store.drillById);
  const swapItem = plan.items.find((i) => i.id === swapId);
  const swapTo = (iid: string, d: { id: string; name: string }) => {
    updItem(iid, { drillId: d.id, rating: undefined });
    toast(`Swapped in ${d.name}`);
    setSwapId(null);
  };
  const past = plan.date < today() || !!plan.reviewedAt;
  const useAgain = () => {
    const season = seasonOn(data.seasons, today());
    const slot = season && openSlots(season, data.plans, today(), addDays(today(), 60))[0];
    const c = copyPlan(plan, { date: slot?.date ?? today(1), start: slot?.slot.start, seasonId: slot ? season.id : undefined }, uid);
    store.savePlan(c);
    toast(`Copied to ${fmtDate(c.date)}`);
    go(`plan/${c.id}`);
  };

  const doShare = async () => {
    const custom = plan.items.flatMap((i) => [i.drillId, ...(i.stations ?? [])]).map((x) => store.drillById(x)).filter((d) => d && !isBank(d)) as NonNullable<ReturnType<typeof store.drillById>>[];
    setShare(await shareLink({ kind: 'plan', plan, drills: custom }));
  };

  const present = data.attendance.find((a) => a.planId === plan.id)?.present ?? [];
  const togglePresent = (pid: string) => store.update((s) => {
    const others = s.attendance.filter((a) => a.planId !== plan.id);
    const cur = new Set(present);
    if (cur.has(pid)) cur.delete(pid); else cur.add(pid);
    return { ...s, attendance: [...others, { planId: plan.id, present: [...cur] }] };
  });

  return (
    <div className="page plan-page">
      <div className="page-head">
        <button className="btn btn-ghost btn-icon" onClick={() => go('plans')} aria-label="Back to plans"><Icon name="left" /></button>
        <input className="title-input" value={plan.name} onChange={(e) => save({ name: e.target.value })} aria-label="Plan name" />
        <div className="head-actions">
          {data.settings.modules.sharing && <button className="btn btn-ghost" onClick={doShare}><Icon name="qr" /><span className="hide-sm">Send to iPad</span></button>}
          <button className="btn btn-ghost" onClick={() => go(`print/${plan.id}`)}><Icon name="print" /><span className="hide-sm">Print</span></button>
          <button className="btn btn-ghost" onClick={useAgain} disabled={!plan.items.length}><Icon name="copy" /><span className={past ? '' : 'hide-sm'}>Use again</span></button>
          {past
            ? <button className="btn btn-dark" onClick={() => setReview(true)} disabled={!plan.items.length}><Icon name="star" />{plan.reviewedAt ? 'Change review' : 'How did it go?'}</button>
            : <button className="btn btn-dark" onClick={() => go(`run/${plan.id}`)} disabled={!plan.items.length}><Icon name="whistle" />Run practice</button>}
        </div>
      </div>

      <button className="plan-meta-summary card" onClick={() => setMetaOpen(!metaOpen)} aria-expanded={metaOpen}>
        <span><b>{fmtDate(plan.date)} · {fmtTime(plan.start)}</b> · {plan.age} · {groupLabel(plan.players, plan.goalies)} · {plan.ice === 'full' ? 'Full' : plan.ice === 'half' ? 'Half' : 'One zone'} ice{plan.focus ? ` · ${plan.focus}` : ''}</span>
        <Icon name={metaOpen ? 'up' : 'edit'} size={18} />
      </button>
      <div className={'plan-meta card' + (metaOpen ? ' open' : '')}>
        <label>Date<input type="date" value={plan.date} onChange={(e) => save({ date: e.target.value })} /></label>
        <label>Start<input type="time" value={plan.start} onChange={(e) => save({ start: e.target.value })} /></label>
        <label>Age<select value={plan.age} onChange={(e) => save({ age: e.target.value as AgeGroup })}>{AGE_GROUPS.map((a) => <option key={a}>{a}</option>)}</select></label>
        <label>Skaters<Stepper value={plan.players} min={1} max={40} onChange={(v) => save({ players: v })} /></label>
        <label>Goalies<GoaliePick value={plan.goalies ?? 1} onChange={(v) => save({ goalies: v })} /></label>
        <label>Ice<select value={plan.ice} onChange={(e) => save({ ice: e.target.value as IceArea })}><option value="full">Full</option><option value="half">Half</option><option value="zone">One zone</option></select></label>
        <label className="grow">Focus<input value={plan.focus} placeholder="e.g. Puck protection, shooting in stride" onChange={(e) => save({ focus: e.target.value })} /></label>
      </div>

      {plan.review && <p className="remember"><Icon name="notes" size={18} /><span><b>You said:</b> {plan.review}</span></p>}

      <div className="plan-layout">
        <section className="card plan-items">
          <div className="plan-items-head">
            <div>
              <b>{total} min</b>
              <span className="muted"> · {addMinutes(plan.start, 0)}–{addMinutes(plan.start, total)}</span>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => setRebuild(true)}><Icon name="wand" size={16} />Rebuild</button>
          </div>
          <div className="mini-bar big" aria-hidden="true">
            {plan.items.map((i) => {
              const d = store.drillById(i.drillId);
              return <span key={i.id} style={{ flex: i.minutes, background: d ? catInfo(d.category).color : '#ccc' }} />;
            })}
          </div>
          {plan.items.length === 0 && <Empty title="No drills yet"><p>Add drills from the library, or rebuild it automatically.</p></Empty>}
          <ol className="items">
            {plan.items.map((it, idx) => {
              const d = store.drillById(it.drillId);
              const startAt = clock;
              clock += it.minutes;
              const isSel = it.id === selected;
              return (
                <li key={it.id} className={'item' + (isSel ? ' on' : '') + (openId === it.id ? ' open' : '')}>
                  <button className="item-main" onClick={() => { setSelected(it.id); if (d && window.matchMedia('(max-width: 1000px)').matches) setSheet(planDrills.indexOf(d)); }}>
                    <span className="item-time">{addMinutes(plan.start, startAt)}</span>
                    <span className="item-bar" style={{ background: d ? catInfo(d.category).color : '#ccc' }} />
                    {d && <DrillThumb drill={d} accent={data.settings.accent} />}
                    <span className="item-text">
                      <b>{d?.name ?? 'Missing drill'}</b>
                      <span className="muted">{d && <CatTag c={d.category} />}{(it.stations?.length ?? 0) > 0 && ` + ${it.stations!.length} station${it.stations!.length > 1 ? 's' : ''}`}{it.rating === 'hit' ? ' Loved it' : it.rating === 'flop' ? ' Flopped' : ''}</span>
                      {d && bothEndsNote(d, plan.players, plan.ice) && <span className="ends">{bothEndsNote(d, plan.players, plan.ice)}</span>}
                      {d && goalieNote(d, plan.goalies, bothEnds(d, plan.players, plan.ice) ? 2 : 1) && <span className="ends">{goalieNote(d, plan.goalies, bothEnds(d, plan.players, plan.ice) ? 2 : 1)}</span>}
                    </span>
                  </button>
                  <button className="item-min" onClick={() => { setSelected(it.id); setOpenId(openId === it.id ? null : it.id); }} aria-expanded={openId === it.id} aria-label={`Change ${d?.name ?? 'this drill'}, ${it.minutes} minutes`}>{it.minutes} min<Icon name="down" size={16} /></button>
                  {openId === it.id && <div className="item-controls">
                    <Stepper value={it.minutes} min={1} max={45} suffix="′" onChange={(v) => updItem(it.id, { minutes: v })} />
                    <div className="item-move">
                      <button className="btn btn-ghost btn-sm swap-btn" onClick={() => { setSelected(it.id); setSwapId(it.id); }} aria-label={`Swap ${d?.name ?? 'this drill'} for another`}><Icon name="swap" size={18} />Swap</button>
                      <button className="btn btn-ghost btn-icon" onClick={() => move(idx, -1)} disabled={idx === 0} aria-label="Move up"><Icon name="up" size={18} /></button>
                      <button className="btn btn-ghost btn-icon" onClick={() => move(idx, 1)} disabled={idx === plan.items.length - 1} aria-label="Move down"><Icon name="down" size={18} /></button>
                      <button className="btn btn-ghost btn-icon" onClick={() => { const before = plan; setItems(plan.items.filter((x) => x.id !== it.id)); if (isSel) setSelected(null); toast(`Removed ${d?.name ?? 'the drill'}`, { label: 'Undo', run: () => store.savePlan(before) }); }} aria-label="Remove from plan"><Icon name="trash" size={18} /></button>
                    </div>
                  </div>}
                  {openId === it.id && (
                    <div className="item-extra">
                      {(it.stations ?? []).map((sid) => {
                        const sd = store.drillById(sid);
                        return (
                          <div key={sid} className="station">
                            <span>Station: <b>{sd?.name ?? sid}</b></span>
                            <button className="btn btn-ghost btn-icon" onClick={() => updItem(it.id, { stations: it.stations!.filter((x) => x !== sid) })} aria-label="Remove station"><Icon name="x" size={16} /></button>
                          </div>
                        );
                      })}
                      <button className="btn btn-ghost btn-sm" onClick={() => setPicker({ stationFor: it.id })}><Icon name="plus" size={16} />Run a second drill alongside this one</button>
                      <textarea rows={2} placeholder="Notes for this block (groups, who's where, reminders)" value={it.notes ?? ''} onChange={(e) => updItem(it.id, { notes: e.target.value })} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <button className="btn btn-add" onClick={() => setPicker({})}><Icon name="plus" />Add drill</button>
          {gear.length > 0 && <p className="gear"><b>Bring:</b> {gear.join(' · ')}</p>}
          {goalieLine && <p className="goalie-line"><b>Goalies:</b> {goalieLine}</p>}
          <label className="plan-notes">Practice notes<textarea rows={3} value={plan.notes ?? ''} onChange={(e) => save({ notes: e.target.value })} placeholder="Anything for the staff: lines, who's out, what to watch for." /></label>
        </section>

        <aside className="plan-side">
          {selDrill ? (
            <div className="card">
              <div className="side-head">
                <h2>{selDrill.name}</h2>
                <button className="btn btn-ghost btn-sm" onClick={() => go(`drill/${selDrill.id}`)}>Open<Icon name="right" size={16} /></button>
              </div>
              <DrillBoard drill={selDrill} accent={data.settings.accent} />
              <HistoryLine r={store.history.get(selDrill.id)} />
              <DrillDetails d={selDrill} />
            </div>
          ) : (
            <div className="card"><p className="muted">Select a drill in the plan to see it here.</p></div>
          )}
          {data.settings.modules.roster && data.players.length > 0 && (
            <div className="card">
              <h3>Attendance · {present.length}/{data.players.length}</h3>
              <div className="attend">
                {data.players.map((pl) => (
                  <label key={pl.id} className="check"><input type="checkbox" checked={present.includes(pl.id)} onChange={() => togglePresent(pl.id)} />#{pl.number} {pl.name}</label>
                ))}
              </div>
            </div>
          )}
          <button className="btn btn-ghost btn-sm danger" onClick={() => { if (confirm('Delete this plan?')) { store.deletePlan(plan.id); go('plans'); } }}><Icon name="trash" size={16} />Delete plan</button>
        </aside>
      </div>

      {picker && (
        <Modal title={picker.stationFor ? 'Pick a station drill' : picker.replace ? 'Swap in a drill' : 'Add a drill'} onClose={() => setPicker(null)} wide>
          <DrillBrowser
            initial={{ age: plan.age, players: plan.players, goalies: plan.goalies ?? -1 }}
            onPick={(d) => {
              if (picker.replace) swapTo(picker.replace, d);
              else if (picker.stationFor) updItem(picker.stationFor, { stations: [...(plan.items.find((i) => i.id === picker.stationFor)?.stations ?? []), d.id] });
              else {
                const it = { id: uid('i'), drillId: d.id, minutes: d.minutes };
                setItems([...plan.items, it]);
                setSelected(it.id);
              }
              if (!picker.replace) toast(`Added ${d.name}`);
              setPicker(null);
            }}
          />
        </Modal>
      )}
      {swapItem && <SwapDialog plan={plan} item={swapItem} onSwap={(d) => swapTo(swapItem.id, d)} onBrowse={() => { setPicker({ replace: swapItem.id }); setSwapId(null); }} onClose={() => setSwapId(null)} />}
      {review && <ReviewDialog plan={plan} onClose={() => setReview(false)} />}
      {sheet !== null && planDrills[sheet] && <DrillSheet list={planDrills} index={sheet} onIndex={setSheet} onClose={() => setSheet(null)} inPlan />}
      {rebuild && <BuildDialog replacePlan={plan} onClose={() => setRebuild(false)} />}
      {share && <ShareDialog url={share} title="Send this plan" onClose={() => setShare(null)} />}
    </div>
  );
}

/** How much work the goalies get, and the longest stretch they'd stand around. */
function goalieLoad(plan: Plan, byId: (id: string) => Drill | undefined): string | undefined {
  if (!plan.goalies || !plan.items.length) return undefined;
  const busy = (i: PlanItem) => [i.drillId, ...(i.stations ?? [])].some((x) => (byId(x)?.goalies ?? 0) > 0);
  const work = plan.items.filter(busy).reduce((a, i) => a + i.minutes, 0);
  let clock = 0, from = 0, run = 0, best = { from: 0, len: 0 };
  for (const i of plan.items) {
    if (busy(i)) run = 0;
    else { if (!run) from = clock; run += i.minutes; if (run > best.len) best = { from, len: run }; }
    clock += i.minutes;
  }
  const idle = best.len >= 10 ? ` Nothing for them ${addMinutes(plan.start, best.from)}–${addMinutes(plan.start, best.from + best.len)}, a good window for crease work.` : '';
  return work ? `shots in ${work} of ${planMinutes(plan)} minutes.${idle}` : `no shots in this practice. Swap in a drill that uses the net.`;
}
