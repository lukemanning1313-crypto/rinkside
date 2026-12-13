import { useStore } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { drillSvg, WHITEBOARD } from '../model/render.ts';
import { Icon } from '../components/Icon.tsx';
import { addMinutes, fmtTime, ageRange, catInfo, fmtDate, groupLabel } from '../components/ui.tsx';
import { planMinutes } from './PlansScreen.tsx';
import { VIEWS } from '../model/rink.ts';
import { gearFor } from '../model/gear.ts';
import { bothEnds, bothEndsNote, goalieNote } from '../model/fit.ts';

// One printable practice sheet: the plan at a glance, then each drill with its diagram and cues.
export function PrintScreen({ id }: { id: string }) {
  const store = useStore();
  const plan = store.data.plans.find((p) => p.id === id);
  if (!store.ready) return null;
  if (!plan) return <div className="page"><p>Plan not found.</p></div>;
  const accent = store.data.settings.accent;
  const theme = { ...WHITEBOARD, team: accent, pass: accent };
  const gear = gearFor(plan.items.flatMap((i) => [i.drillId, ...(i.stations ?? [])]).map((x) => store.drillById(x)).filter((d) => !!d));
  let clock = 0;
  return (
    <div className="print-page">
      <div className="print-actions no-print">
        <button className="btn btn-ghost" onClick={() => go(`plan/${plan.id}`)}><Icon name="left" />Back</button>
        <button className="btn btn-primary" onClick={() => window.print()}><Icon name="print" />Print or save as PDF</button>
      </div>
      <header className="print-head">
        <div>
          <p className="eyebrow">{store.data.settings.teamName} · {plan.age} · {groupLabel(plan.players, plan.goalies)}</p>
          <h1>{plan.name}</h1>
          <p>{fmtDate(plan.date)} · {addMinutes(plan.start, 0)}–{addMinutes(plan.start, planMinutes(plan))} · {planMinutes(plan)} min{plan.focus ? ` · Focus: ${plan.focus}` : ''}</p>
        </div>
      </header>
      <table className="print-summary">
        <thead><tr><th>Time</th><th>Drill</th><th>Min</th><th>Type</th></tr></thead>
        <tbody>
          {plan.items.map((it) => {
            const d = store.drillById(it.drillId);
            const at = clock;
            clock += it.minutes;
            return (
              <tr key={it.id}>
                <td>{addMinutes(plan.start, at)}</td>
                <td>{d?.name}{it.stations?.length ? ` + ${it.stations.map((s) => store.drillById(s)?.name).join(', ')}` : ''}</td>
                <td>{it.minutes}</td>
                <td>{d ? catInfo(d.category).label : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {gear.length > 0 && <p className="gear"><b>Bring:</b> {gear.join(' · ')}</p>}
      {plan.notes && <p className="print-notes"><b>Notes:</b> {plan.notes}</p>}
      <div className="print-drills">
        {plan.items.flatMap((it, n) => [it.drillId, ...(it.stations ?? [])].map((did, k) => {
          const d = store.drillById(did);
          if (!d) return null;
          return (
            <section key={it.id + did} className="print-drill">
              <h2><span>{n + 1}{k ? String.fromCharCode(97 + k) : ''}</span>{d.name} <small>{it.minutes} min · {VIEWS[d.ice].label} · {ageRange(d)}</small></h2>
              <div className="print-diagram" dangerouslySetInnerHTML={{ __html: drillSvg(d, { theme }) }} />
              {bothEndsNote(d, plan.players, plan.ice) && <p><b>{bothEndsNote(d, plan.players, plan.ice)}.</b></p>}
              {goalieNote(d, plan.goalies, bothEnds(d, plan.players, plan.ice) ? 2 : 1) && <p><b>{goalieNote(d, plan.goalies, bothEnds(d, plan.players, plan.ice) ? 2 : 1)}</b></p>}
              <p>{d.summary}</p>
              {d.game && <p><b>Rules:</b> {d.game.scoring} {d.game.rounds} {d.game.constraints.join(' ')}</p>}
              {d.game?.twist && <p><b>Twist:</b> {d.game.twist}</p>}
              <ul>{d.coachingPoints.map((c, i) => <li key={i}>{c}</li>)}</ul>
              {it.notes && <p className="print-notes">{it.notes}</p>}
            </section>
          );
        }))}
      </div>
    </div>
  );
}
