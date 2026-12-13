import { Photo, photoOnly } from '../components/DrillPhoto.tsx';
import type { Drill } from '../model/types.ts';
import type { Theme } from '../model/render.ts';
import { useState } from 'react';
import { ageName } from '../model/region.ts';
import { useStore, teamOn } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { drillSvg, teamTheme } from '../model/render.ts';
import { Icon } from '../components/Icon.tsx';
import { Segmented, addMinutes, ageRange, catInfo, fmtDate, groupLabel } from '../components/ui.tsx';
import { planMinutes } from './PlansScreen.tsx';
import { VIEWS } from '../model/rink.ts';
import { drillIn, drillIds, fmtMin, groupsLabel, perStation, sharedIceNote, spots } from '../model/stations.ts';
import { planGear } from '../model/gear.ts';
import { asPlanned, bothEndsNote, goalieNote } from '../model/fit.ts';

// One printable practice sheet: the plan at a glance, then each drill with its diagram and cues.
/** The drawing, or the coach's photo when that's all there is. */
const Ice = ({ d, theme, className }: { d: Drill; theme: Theme; className: string }) => (photoOnly(d)
  ? <div className={className}><Photo k={d.photo!} alt="" /></div>
  : <div className={className} dangerouslySetInnerHTML={{ __html: drillSvg(d, { theme }) }} />);

export function PrintScreen({ id }: { id: string }) {
  const store = useStore();
  const [card, setCard] = useState(() => localStorage.getItem('rinkside:print') !== 'full');
  const pick = (v: string) => { setCard(v === 'card'); localStorage.setItem('rinkside:print', v); };
  const plan = store.data.plans.find((p) => p.id === id);
  if (!store.ready) return null;
  if (!plan) return <div className="page"><p>Plan not found.</p></div>;
  const accent = store.data.settings.accent;
  const theme = teamTheme(accent);
  const gear = planGear(plan, store.drillById);
  let clock = 0;
  return (
    <div className="print-page">
      <div className="print-actions no-print">
        <button className="btn btn-ghost" onClick={() => go(`plan/${plan.id}`)}><Icon name="left" />Back</button>
        <Segmented label="What to print" value={card ? 'card' : 'full'} onChange={pick} options={[{ id: 'card', label: 'One-page card' }, { id: 'full', label: 'Full plan' }]} />
        <button className="btn btn-primary" onClick={() => window.print()}><Icon name="print" />Print or save as PDF</button>
      </div>
      <header className="print-head">
        <div>
          <p className="eyebrow">{[teamOn(store.data.settings), ageName(plan.age), groupLabel(plan.players, plan.goalies)].filter(Boolean).join(' · ')}</p>
          <h1>{plan.name}</h1>
          <p>{fmtDate(plan.date)} · {addMinutes(plan.start, 0)}–{addMinutes(plan.start, planMinutes(plan))} · {planMinutes(plan)} min{plan.focus && plan.focus !== plan.name ? ` · Focus: ${plan.focus}` : ''}</p>
        </div>
      </header>
      {card ? (
        <div className={'bench' + (plan.items.length > 8 ? ' bench-many' : '')}>
          {plan.items.map((it) => {
            const d = drillIn(plan, it, 0, store.drillById);
            const at = clock;
            clock += it.minutes;
            if (!d) return null;
            if (it.rotate) {
              const ids = drillIds(it);
              const where = spots(ids.length, plan.ice, plan.goalies ?? 1);
              return (
                <section key={it.id} className="bench-row bench-rotation">
                  <div className="bench-time"><b>{addMinutes(plan.start, at)}</b><span>{it.minutes} min</span></div>
                  <div className="bench-text">
                    <h2>{ids.length} stations, {fmtMin(perStation(it))} each</h2>
                    <p className="bench-note">{groupsLabel(plan.players, ids.length)}. Switch at {ids.slice(1).map((_, k) => addMinutes(plan.start, Math.round(at + perStation(it) * (k + 1)))).join(', ')}. {sharedIceNote(ids.length, plan.ice)}</p>
                    {it.notes && <p className="print-notes">{it.notes}</p>}
                  </div>
                  <div className={'bench-stations n' + ids.length}>
                    {ids.map((x, k) => {
                      const s = drillIn(plan, it, k, store.drillById);
                      return s && (
                        <div key={x}>
                          <span className="station-where">{where[k].where}{it.leads?.[k] && <b>{it.leads[k]}</b>}</span>
                          <Ice className="bench-ice" d={asPlanned(s, plan.goalies === undefined ? undefined : where[k].goalies)} theme={theme} />
                          <b>{s.name}</b>
                          <p>{s.coachingPoints[0]}</p>
                          {goalieNote(s, plan.goalies === undefined ? undefined : where[k].goalies) && <p className="bench-note">{goalieNote(s, plan.goalies === undefined ? undefined : where[k].goalies)}</p>}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            }
            const ends = bothEndsNote(d, plan.players, plan.ice, plan.goalies);
            const net = goalieNote(d, plan.goalies, ends ? 2 : 1);
            return (
              <section key={it.id} className="bench-row">
                <div className="bench-time"><b>{addMinutes(plan.start, at)}</b><span>{it.minutes} min</span></div>
                <Ice className="bench-ice" d={asPlanned(d, plan.goalies)} theme={theme} />
                <div className="bench-text">
                  <h2>{d.name}</h2>
                  {(ends || net) && <p className="bench-note">{[ends && `${ends}.`, net].filter(Boolean).join(' ')}</p>}
                  <ul>{d.coachingPoints.slice(0, 2).map((c, i) => <li key={i}>{c}</li>)}</ul>
                  {it.stations?.length ? <p>With: {it.stations.map((x) => store.drillById(x)?.name).join(', ')}</p> : null}
                  {it.notes && <p className="print-notes">{it.notes}</p>}
                </div>
              </section>
            );
          })}
        </div>
      ) : <table className="print-summary">
        <thead><tr><th>Time</th><th>Drill</th><th>Min</th><th>Type</th></tr></thead>
        <tbody>
          {plan.items.map((it) => {
            const d = store.drillById(it.drillId);
            const at = clock;
            clock += it.minutes;
            return (
              <tr key={it.id}>
                <td>{addMinutes(plan.start, at)}</td>
                <td>{it.rotate ? `${drillIds(it).length} stations: ` : ''}{d?.name}{it.stations?.length ? ` + ${it.stations.map((s) => store.drillById(s)?.name).join(it.rotate ? ' + ' : ', ')}` : ''}</td>
                <td>{it.minutes}</td>
                <td>{it.rotate ? 'Stations' : d ? catInfo(d.category).label : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>}
      {gear.length > 0 && <p className="gear"><b>Bring:</b> {gear.join(' · ')}</p>}
      {plan.notes && <p className="print-notes"><b>Notes:</b> {plan.notes}</p>}
      {!card && <div className="print-drills">
        {plan.items.flatMap((it, n) => [it.drillId, ...(it.stations ?? [])].map((did, k) => {
          const d = drillIn(plan, it, k, store.drillById);
          if (!d) return null;
          const spot = it.rotate ? spots(drillIds(it).length, plan.ice, plan.goalies ?? 1)[k] : undefined;
          const ends = spot ? undefined : bothEndsNote(d, plan.players, plan.ice, plan.goalies);
          const net = goalieNote(d, spot && plan.goalies !== undefined ? spot.goalies : plan.goalies, ends ? 2 : 1);
          return (
            <section key={it.id + did} className="print-drill">
              <h2><span>{n + 1}{k || it.rotate ? String.fromCharCode(97 + k) : ''}</span>{d.name} <small>{spot ? `${spot.where}${it.leads?.[k] ? ` · ${it.leads[k]}` : ''} · ${fmtMin(perStation(it))}` : `${it.minutes} min`} · {VIEWS[d.ice].label} · {ageRange(d)}</small></h2>
              <Ice className={'print-diagram' + (d.ice === 'zone' || d.ice === 'neutral' ? ' small' : '')} d={asPlanned(d, spot && plan.goalies !== undefined ? spot.goalies : plan.goalies)} theme={theme} />
              {ends && <p><b>{ends}.</b></p>}
              {net && <p><b>{net}</b></p>}
              <p>{d.summary}</p>
              {d.game && <p><b>Rules:</b> {d.game.scoring} {d.game.rounds} {d.game.constraints.join(' ')}</p>}
              {d.game?.twist && <p><b>Twist:</b> {d.game.twist}</p>}
              <ul>{d.coachingPoints.map((c, i) => <li key={i}>{c}</li>)}</ul>
              {it.notes && <p className="print-notes">{it.notes}</p>}
            </section>
          );
        }))}
      </div>}
    </div>
  );
}
