import { ageName } from '../model/region.ts';
import { useEffect, useState } from 'react';
import type { AgeGroup, Drill, IceArea, Plan, PlanItem } from '../model/types.ts';
import { AGE_GROUPS } from '../model/types.ts';
import { useStore, uid, isBank, teamOn } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { shareLink } from '../store/share.ts';
import { Icon } from '../components/Icon.tsx';
import { DrillBoard } from '../components/DrillBoard.tsx';
import { planText } from '../components/planText.ts';
import { ShareDialog } from '../components/ShareDialog.tsx';
import { CatTag, DrillThumb, GoaliePick, groupLabel, Empty, HistoryLine, Modal, Stepper, addMinutes, fmtTime, catInfo, fmtDate, toast } from '../components/ui.tsx';
import { DrillBrowser } from './DrillsScreen.tsx';
import { DrillDetails } from './DrillScreen.tsx';
import { BuildDialog, planMinutes, teamOfPlan } from './PlansScreen.tsx';
import { SwapDialog } from '../components/SwapDialog.tsx';
import { ReviewDialog } from '../components/ReviewDialog.tsx';
import { DrillSheet } from '../components/DrillSheet.tsx';
import { addDays, dayOfWeek, today } from '../model/dates.ts';
import { planMisfits } from '../model/autobuild.ts';
import { DrillNotes } from '../components/DrillNotes.tsx';
import { FixBar } from '../components/FixBar.tsx';
import { copyPlan, fillAround } from '../model/planner.ts';
import { openSlots, seasonOn } from '../model/season.ts';
import { drillIn, drillIds, fitMinutes, fmtMin, groupSizes, groupsLabel, perStation, sharedIceNote, spots } from '../model/stations.ts';
import { StationList } from '../components/StationList.tsx';
import { isOver, stepUp } from '../model/history.ts';
import { planGear } from '../model/gear.ts';
import { asPlanned, setupNote } from '../model/fit.ts';

export function PlanScreen({ id }: { id: string }) {
  const store = useStore();
  const { data } = store;
  const plan = data.plans.find((p) => p.id === id);
  const [picker, setPicker] = useState<{ replace?: string; station?: number } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [share, setShare] = useState<string | null>(null);
  const [rebuild, setRebuild] = useState(false);
  const [metaPick, setMetaOpen] = useState<boolean>();
  const [swapId, setSwapId] = useState<string | null>(null);
  const [swapStation, setSwapStation] = useState<number | undefined>();
  /** Which station of a rotation is showing in the side panel. */
  const [stationIdx, setStationIdx] = useState(0);
  const [review, setReview] = useState(false);
  const [sheet, setSheet] = useState<number | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [crease, setCrease] = useState(false);

  useEffect(() => {
    if (plan && !plan.items.some((i) => i.id === selected) && plan.items[0] && !window.matchMedia('(max-width: 1000px)').matches) setSelected(plan.items[0].id);
  }, [plan?.id, plan?.items]);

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
  // Drag a row by its grip; rows trade places as you pass the middle of the next one.
  const dragTo = (id: string, y: number) => {
    const rows = [...document.querySelectorAll<HTMLElement>('.plan-items .item')];
    const from = plan.items.findIndex((i) => i.id === id);
    const mid = (k: number) => { const r = rows[k].getBoundingClientRect(); return r.top + r.height / 2; };
    if (from > 0 && y < mid(from - 1)) move(from, -1);
    else if (from < plan.items.length - 1 && y > mid(from + 1)) move(from, 1);
  };
  const total = planMinutes(plan);
  const sel = plan.items.find((i) => i.id === selected);
  const selDrill = sel ? drillIn(plan, sel, sel.rotate && drillIds(sel)[stationIdx] ? stationIdx : 0, store.drillById) : undefined;
  let clock = 0;

  const planDrills = plan.items.flatMap((i) => drillIds(i).map((_, k) => drillIn(plan, i, k, store.drillById))).filter((d) => !!d);
  // who showed up isn't always who you planned for
  const bad = isOver(plan) ? new Map<string, string>() : planMisfits(plan, store.drillById);
  const gear = planGear(plan, store.drillById);
  const creaseDrills = store.drills.filter((d) => d.tags.includes('side work')).slice(0, 1);
  const goalieLine = goalieLoad(plan, store.drillById);
  const swapItem = plan.items.find((i) => i.id === swapId);
  const setStations = (it: PlanItem, ids: string[], leads = it.leads) => updItem(it.id, {
    drillId: ids[0], stations: ids.slice(1), leads,
    // keep whole minutes at each station when one is added or taken away
    ...(it.rotate ? { minutes: Math.max(3, Math.round(perStation(it))) * ids.length, rotate: ids.length > 1 || undefined } : {}),
  });
  /** The library opens filtered to who'll be doing the drill: one group for a station, otherwise everybody. */
  const pickerFilters = () => {
    const it = picker?.station === undefined ? undefined : plan.items.find((i) => i.id === picker.replace);
    if (!it) return { age: plan.age, players: plan.players, goalies: plan.goalies ?? -1, ice: plan.ice === 'full' ? 'all' as const : plan.ice };
    const n = Math.max(drillIds(it).length, picker!.station! + 1);
    return { age: plan.age, ice: 'zone' as const, players: groupSizes(plan.players, n)[0], goalies: spots(n, plan.ice, plan.goalies ?? 1)[picker!.station!].goalies };
  };
  const swapTo = (iid: string, d: { id: string; name: string }, station?: number) => {
    const it = plan.items.find((i) => i.id === iid);
    if (it && station !== undefined) { const ids = drillIds(it); setStations(it, station >= ids.length ? [...ids.filter((x) => x !== d.id), d.id] : ids.map((x, k) => (k === station ? d.id : x))); }
    else updItem(iid, { drillId: d.id, rating: undefined });
    toast(it && station !== undefined && station >= drillIds(it).length ? `Added ${d.name}` : `Swapped in ${d.name}`);
    setSwapId(null);
    setSwapStation(undefined);
  };
  const past = isOver(plan);
  // the season knows how long this ice slot is
  const iceMin = plan.iceMinutes ?? data.seasons.find((s) => s.id === plan.seasonId)?.slots.find((s) => s.dow === dayOfWeek(plan.date) && s.start === plan.start)?.minutes;
  // how long this one should be: its ice time, or as long as the last practice they planned
  const usual = iceMin ?? data.plans.filter((p) => p.id !== plan.id && p.items.length > 3).sort((a, b) => b.updatedAt - a.updatedAt).map((p) => p.iceMinutes ?? planMinutes(p))[0] ?? 60;
  const canFill = plan.items.length > 0 && !isOver(plan) && !plan.items.some((i) => i.rotate) && usual - plan.items.reduce((a, i) => a + i.minutes, 0) >= 10;
  const useAgain = () => {
    const season = seasonOn(data.seasons, today());
    const slot = season && openSlots(season, data.plans, today(), addDays(today(), 60))[0];
    const c = copyPlan(plan, { date: slot?.date ?? today(1), start: slot?.slot.start, seasonId: slot ? season.id : undefined }, uid);
    store.savePlan(c);
    toast(`Copied to ${fmtDate(c.date)}`);
    go(`plan/${c.id}`);
  };

  // the practice leads; date, group and ice are one tap away (open on a blank plan)
  const metaOpen = metaPick ?? plan.items.length === 0;

  const doShare = async () => {
    const custom = plan.items.flatMap((i) => [i.drillId, ...(i.stations ?? [])]).map((x) => store.drillById(x)).filter((d) => d && !isBank(d)) as NonNullable<ReturnType<typeof store.drillById>>[];
    setShare(await shareLink({ kind: 'plan', plan, drills: custom }));
  };

  // third time through a drill, offer the next step up, unless it's already in the notes
  const harder = (d: Drill, it: PlanItem) => {
    if (isOver(plan) || it.rotate || d.category === 'warmup' || d.category === 'cooldown') return undefined;
    const up = stepUp(d, store.history.get(d.id));
    return up && !it.notes?.includes(up) ? up : undefined;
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
          {data.settings.modules.sharing && <button className="btn btn-ghost" onClick={doShare}><Icon name="qr" /><span className="hide-sm">Share</span></button>}
          <button className="btn btn-ghost" onClick={() => go(`print/${plan.id}`)}><Icon name="print" /><span className="hide-sm">Print</span></button>
          <button className="btn btn-ghost" onClick={useAgain} disabled={!plan.items.length}><Icon name="copy" /><span className={past ? '' : 'hide-sm'}>Use again</span></button>
          {past
            ? <button className="btn btn-dark" onClick={() => setReview(true)} disabled={!plan.items.length}><Icon name="star" />{plan.reviewedAt ? 'Change review' : 'How did it go?'}</button>
            : <button className="btn btn-dark" onClick={() => go(`run/${plan.id}`)} disabled={!plan.items.length}><Icon name="whistle" />Run practice</button>}
        </div>
      </div>

      <button className={'plan-meta-summary card' + (metaOpen ? ' open' : '')} onClick={() => setMetaOpen(!metaOpen)} aria-expanded={metaOpen}>
        <span><b>{fmtDate(plan.date)} · {fmtTime(plan.start)}</b> · {teamOfPlan(data.seasons, plan) ?? ageName(plan.age)} · {groupLabel(plan.players, plan.goalies)} · {plan.ice === 'full' ? 'Full ice' : plan.ice === 'half' ? 'Half ice' : 'One zone'}{plan.focus && plan.focus !== plan.name ? ` · ${plan.focus}` : ''}</span>
        <span className="meta-change">{metaOpen ? 'Done' : 'Change'}<Icon name={metaOpen ? 'up' : 'edit'} size={18} /></span>
      </button>
      <div className={'plan-meta card' + (metaOpen ? ' open' : '')}>
        <label>Date<input type="date" value={plan.date} onChange={(e) => e.target.value && save({ date: e.target.value })} /></label>
        <label>Start<input type="time" value={plan.start} onChange={(e) => e.target.value && save({ start: e.target.value })} /></label>
        <label>Age<select value={plan.age} onChange={(e) => save({ age: e.target.value as AgeGroup })}>{AGE_GROUPS.map((a) => <option key={a} value={a}>{ageName(a)}</option>)}</select></label>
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
              {iceMin !== undefined && total !== iceMin && total > 0 && <button className={'ice-left' + (total > iceMin ? ' over' : '')} onClick={() => { const before = plan; const next = fitMinutes(plan.items, iceMin); const sum = next.reduce((a, i) => a + i.minutes, 0); setItems(next); toast(sum === iceMin ? `Fit to ${iceMin} minutes` : `Now ${sum} minutes. ${sum > iceMin ? 'Take a drill out to get shorter.' : 'Add a drill to fill it.'}`, { label: 'Undo', run: () => store.savePlan(before) }); }}>{total > iceMin ? `${total - iceMin} min over` : `${iceMin - total} min left`}<b>Fit to {iceMin}</b></button>}
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => setRebuild(true)}><Icon name="wand" size={16} />Rebuild</button>
          </div>
          <div className="mini-bar big" aria-hidden="true">
            {plan.items.map((i) => {
              const d = store.drillById(i.drillId);
              if (i.rotate) return drillIds(i).map((x) => { const s = store.drillById(x); return <span key={i.id + x} style={{ flex: perStation(i), background: s ? catInfo(s.category).color : '#ccc' }} />; });
              return <span key={i.id} style={{ flex: i.minutes, background: d ? catInfo(d.category).color : '#ccc' }} />;
            })}
          </div>
          <FixBar plan={plan} misfits={bad} />
          {plan.items.length === 0 && <Empty title="No drills yet"><p>Add drills from the library, or press Rebuild and get a full practice.</p></Empty>}
          <ol className="items">
            {plan.items.map((it, idx) => {
              const d = drillIn(plan, it, 0, store.drillById);
              const startAt = clock;
              clock += it.minutes;
              const isSel = it.id === selected;
              return (
                <li key={it.id} className={'item' + (isSel ? ' on' : '') + (openId === it.id ? ' open' : '') + (dragId === it.id ? ' dragging' : '')}>
                  <span className="grip" aria-hidden="true"
                    onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setOpenId(null); setDragId(it.id); }}
                    onPointerMove={(e) => { if (dragId === it.id) dragTo(it.id, e.clientY); }}
                    onPointerUp={() => setDragId(null)} onPointerCancel={() => setDragId(null)}><Icon name="grip" size={18} /></span>
                  <button className="item-main" onClick={() => { setSelected(it.id); setStationIdx(0); if (it.rotate) return; if (d && window.matchMedia('(max-width: 1000px)').matches) setSheet(planDrills.indexOf(d)); }}>
                    <span className="item-time">{addMinutes(plan.start, startAt)}</span>
                    <span className="item-bar" style={{ background: d ? catInfo(d.category).color : '#ccc' }} />
                    {d && !it.rotate && <DrillThumb drill={asPlanned(d, plan.goalies)} accent={data.settings.accent} />}
                    {it.rotate ? (
                      <span className="item-text">
                        <b>{drillIds(it).length} stations, {fmtMin(perStation(it))} each</b>
                        <span className="muted">{groupsLabel(plan.players, drillIds(it).length)}</span>
                      </span>
                    ) : <span className="item-text">
                      <b>{d?.name ?? 'Missing drill'}</b>
                      <span className="muted">{d && <CatTag c={d.category} />}{(it.stations?.length ?? 0) > 0 && ` + ${it.stations!.length} station${it.stations!.length > 1 ? 's' : ''}`}{it.rating === 'hit' ? ' Loved it' : it.rating === 'flop' ? ' Flopped' : ''}</span>
                      {bad.get(it.id) && <span className="misfit">{bad.get(it.id)}</span>}
                      {d && !bad.get(it.id) && setupNote(d, plan.players, plan.goalies, plan.ice) && <span className="ends">{setupNote(d, plan.players, plan.goalies, plan.ice)}</span>}
                      {d && !bad.get(it.id) && harder(d, it) && <span className="step-up"><Icon name="bolt" size={14} /><span>Step it up: {harder(d, it)}</span></span>}
                    </span>}
                  </button>
                  <button className="item-min" onClick={() => { setSelected(it.id); setOpenId(openId === it.id ? null : it.id); }} aria-expanded={openId === it.id} aria-label={`Change ${it.rotate ? 'the stations' : d?.name ?? 'this drill'}, ${it.minutes} minutes`}>{it.minutes} min<Icon name="down" size={16} /></button>
                  {it.rotate && (
                    <div className="item-stations">
                      <p className="muted">On the whistle, everyone moves one spot over. {sharedIceNote(drillIds(it).length, plan.ice)}</p>
                      <StationList plan={plan} item={it} on={isSel && !window.matchMedia('(max-width: 1000px)').matches ? stationIdx : undefined}
                        onOpen={(k) => { setSelected(it.id); setStationIdx(k); const s = drillIn(plan, it, k, store.drillById); if (s && window.matchMedia('(max-width: 1000px)').matches) setSheet(planDrills.indexOf(s)); }}
                        onSwap={(k) => { setSwapId(it.id); setSwapStation(k); }}
                        bad={(k) => bad.get(`${it.id}:${k}`)}
                        onLead={(k, name) => updItem(it.id, { leads: drillIds(it).map((_, i) => (i === k ? name : it.leads?.[i] ?? '')) })}
                        onRemove={openId === it.id ? (k) => { setStations(it, drillIds(it).filter((_, i) => i !== k), it.leads?.filter((_, i) => i !== k)); setStationIdx(0); } : undefined} />
                    </div>
                  )}
                  {openId === it.id && <div className="item-controls">
                    {it.rotate
                      ? <label className="per-station">Each station<Stepper value={Math.round(perStation(it))} min={3} max={20} suffix="′" onChange={(v) => updItem(it.id, { minutes: v * drillIds(it).length })} /></label>
                      : <Stepper value={it.minutes} min={1} max={45} suffix="′" onChange={(v) => updItem(it.id, { minutes: v })} />}
                    <div className="item-move">
                      {!it.rotate && <button className="btn btn-ghost btn-sm swap-btn" onClick={() => { setSelected(it.id); setSwapId(it.id); }} aria-label={`Swap ${d?.name ?? 'this drill'} for another`}><Icon name="swap" size={18} />Swap</button>}
                      <button className="btn btn-ghost btn-icon" onClick={() => move(idx, -1)} disabled={idx === 0} aria-label="Move up"><Icon name="up" size={18} /></button>
                      <button className="btn btn-ghost btn-icon" onClick={() => move(idx, 1)} disabled={idx === plan.items.length - 1} aria-label="Move down"><Icon name="down" size={18} /></button>
                      <button className="btn btn-ghost btn-icon" onClick={() => { const before = plan; setItems(plan.items.filter((x) => x.id !== it.id)); if (isSel) setSelected(null); toast(`Removed ${d?.name ?? 'the drill'}`, { label: 'Undo', run: () => store.savePlan(before) }); }} aria-label="Remove from plan"><Icon name="trash" size={18} /></button>
                    </div>
                  </div>}
                  {openId === it.id && (
                    <div className="item-extra">
                      {(it.rotate ? [] : it.stations ?? []).map((sid) => {
                        const sd = store.drillById(sid);
                        return (
                          <div key={sid} className="station">
                            <span>Station: <b>{sd?.name ?? sid}</b></span>
                            <button className="btn btn-ghost btn-icon" onClick={() => setStations(it, drillIds(it).filter((x) => x !== sid))} aria-label="Remove station"><Icon name="x" size={16} /></button>
                          </div>
                        );
                      })}
                      <button className="btn btn-ghost btn-sm" onClick={() => { setSwapId(it.id); setSwapStation(drillIds(it).length); }}><Icon name="plus" size={16} />{it.rotate ? 'Add a station' : 'Run another drill at the same time'}</button>
                      {(it.stations?.length ?? 0) > 0 && <label className="check"><input type="checkbox" checked={!!it.rotate} onChange={(e) => updItem(it.id, { rotate: e.target.checked || undefined })} />Groups rotate through these</label>}
                      {d && harder(d, it) && <button className="btn btn-ghost btn-sm" onClick={() => updItem(it.id, { notes: [it.notes, harder(d, it)].filter(Boolean).join('\n') })}><Icon name="bolt" size={16} />Run it the harder way this time</button>}
                      <textarea rows={2} placeholder="Notes for this block (groups, who's where, reminders)" value={it.notes ?? ''} onChange={(e) => updItem(it.id, { notes: e.target.value })} />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="add-row">
            <button className="btn btn-add" onClick={() => setPicker({})}><Icon name="plus" />Add drill</button>
            {canFill && <button className="btn btn-add" onClick={() => { const before = plan; setItems(fillAround(store.drills, data.plans, store.history, plan, usual, uid)); toast(`Filled out to ${usual} minutes. Yours are still in.`, { label: 'Undo', run: () => store.savePlan(before) }); }}><Icon name="wand" />Fill the other {usual - total} min</button>}
          </div>
          {gear.length > 0 && <p className="gear"><b>Bring:</b> {gear.join(' · ')}</p>}
          {goalieLine && <p className="goalie-line"><b>Goalies:</b> {goalieLine}{goalieLine.includes('Nothing for them') && <> <button className="link" onClick={() => setCrease(true)}>Crease work to run on the side</button></>}</p>}
          <label className="plan-notes">Practice notes<textarea rows={3} value={plan.notes ?? ''} onChange={(e) => save({ notes: e.target.value })} placeholder="Anything for the staff: lines, who's out, what to watch for." /></label>
        </section>

        <aside className="plan-side">
          {selDrill ? (
            <div className="card side-drill">
              <div className="side-head">
                <h2>{selDrill.name}</h2>
                <button className="btn btn-ghost btn-sm" onClick={() => go(`drill/${selDrill.id}`)}>Open<Icon name="right" size={16} /></button>
              </div>
              <DrillBoard drill={asPlanned(selDrill, sel?.rotate && plan.goalies !== undefined ? spots(drillIds(sel).length, plan.ice, plan.goalies)[stationIdx]?.goalies : plan.goalies)} accent={data.settings.accent} />
              <HistoryLine r={store.history.get(selDrill.id)} />
              <DrillNotes drillId={selDrill.id} />
              <DrillDetails d={selDrill} />
            </div>
          ) : (
            <div className="card side-drill"><p className="muted">Select a drill in the plan to see it here.</p></div>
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
          <button className="btn btn-ghost btn-sm danger" onClick={() => { const gone = plan; store.deletePlan(plan.id); go('plans'); toast('Practice deleted', { label: 'Undo', run: () => store.savePlan(gone) }); }}><Icon name="trash" size={16} />Delete plan</button>
        </aside>
      </div>

      {picker && (
        <Modal title={picker.station !== undefined ? 'Pick a station drill' : picker.replace ? 'Swap in a drill' : 'Add a drill'} onClose={() => setPicker(null)} wide>
          <DrillBrowser
            initial={pickerFilters()}
            onPick={(d) => {
              if (picker.replace) swapTo(picker.replace, d, picker.station);
              else {
                const it = { id: uid('i'), drillId: d.id, minutes: d.minutes };
                // new drills go before the cool-down
                const last = plan.items[plan.items.length - 1];
                const end = last && d.category !== 'cooldown' && store.drillById(last.drillId)?.category === 'cooldown' ? plan.items.length - 1 : plan.items.length;
                setItems([...plan.items.slice(0, end), it, ...plan.items.slice(end)]);
                setSelected(it.id);
              }
              if (!picker.replace) toast(`Added ${d.name}`);
              setPicker(null);
            }}
          />
        </Modal>
      )}
      {swapItem && <SwapDialog plan={plan} item={swapItem} station={swapStation} onSwap={(d) => swapTo(swapItem.id, d, swapStation)} onBrowse={() => { setPicker({ replace: swapItem.id, station: swapStation }); setSwapId(null); setSwapStation(undefined); }} onClose={() => { setSwapId(null); setSwapStation(undefined); }} />}
      {review && <ReviewDialog plan={plan} onClose={() => setReview(false)} />}
      {sheet !== null && planDrills[sheet] && <DrillSheet list={planDrills} index={sheet} onIndex={setSheet} onClose={() => setSheet(null)} inPlan goalies={plan.goalies} />}
      {crease && <DrillSheet list={creaseDrills} index={0} onIndex={() => undefined} onClose={() => setCrease(false)} inPlan />}
      {rebuild && <BuildDialog replacePlan={plan} onClose={() => setRebuild(false)} />}
      {share && <ShareDialog url={share} title="Send this plan" text={planText(plan, store.drillById, teamOn(data.settings))} photo={planDrills.some((d) => d.photo)} onClose={() => setShare(null)} />}
    </div>
  );
}

/** How much work the goalies get, and the longest stretch they'd stand around. */
function goalieLoad(plan: Plan, byId: (id: string) => Drill | undefined): string | undefined {
  if (!plan.goalies || !plan.items.length) return undefined;
  // in a rotation the goalies stay at the ends while the skaters move
  const busy = (i: PlanItem) => {
    const ids = drillIds(i);
    const where = i.rotate ? spots(ids.length, plan.ice, plan.goalies) : undefined;
    return ids.some((x, k) => (byId(x)?.goalies ?? 0) > 0 && (!where || where[k].goalies > 0));
  };
  const work = plan.items.filter(busy).reduce((a, i) => a + i.minutes, 0);
  let clock = 0, from = 0, run = 0, best = { from: 0, len: 0 };
  for (const i of plan.items) {
    if (busy(i)) run = 0;
    else { if (!run) from = clock; run += i.minutes; if (run > best.len) best = { from, len: run }; }
    clock += i.minutes;
  }
  const idle = best.len >= 10 ? ` Nothing for them ${addMinutes(plan.start, best.from)}–${addMinutes(plan.start, best.from + best.len)}.` : '';
  return work ? `shots in ${work} of ${planMinutes(plan)} minutes.${idle}` : `no shots in this practice. Swap in a drill that uses the net.`;
}
