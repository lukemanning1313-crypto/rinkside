import type { Plan, PlanItem } from '../model/types.ts';
import { drillIn, drillIds, spots } from '../model/stations.ts';
import { asPlanned, goalieNote } from '../model/fit.ts';
import { useStore } from '../store/store.tsx';
import { CatTag, DrillThumb } from './ui.tsx';
import { Icon } from './Icon.tsx';

/** The stations in a rotation, each with its spot on the ice. */
export function StationList({ plan, item, onOpen, onSwap, onRemove, onLead, on, groupFor, bad }: {
  plan: Plan; item: PlanItem; onOpen: (index: number) => void; onSwap?: (index: number) => void;
  /** While the block is open for changes, each station can go instead of swap. */
  onRemove?: (index: number) => void;
  /** Say which coach runs a station. */
  onLead?: (index: number, name: string) => void;
  /** Highlight one (the bench screen's current pick). */
  on?: number;
  /** Who's there right now, e.g. "Group 2". */
  groupFor?: (index: number) => string;
  /** Why a station no longer fits the group. */
  bad?: (index: number) => string | undefined;
}) {
  const store = useStore();
  const ids = drillIds(item);
  const where = spots(ids.length, plan.ice, plan.goalies ?? 1);
  const staff = onLead ? [...new Set(store.data.plans.flatMap((p) => p.items.flatMap((i) => i.leads ?? [])).map((x) => x.trim()).filter(Boolean))].sort() : [];
  return (
    <>
    <ul className="station-list">
      {ids.map((id, k) => {
        const d = drillIn(plan, item, k, store.drillById);
        const net = d && goalieNote(d, plan.goalies === undefined ? undefined : where[k].goalies);
        return (
          <li key={id} className={'station-card' + (on === k ? ' on' : '')}>
            <button className="station-open" onClick={() => onOpen(k)} aria-pressed={on === undefined ? undefined : on === k} aria-label={`${where[k].where}: ${d?.name ?? 'missing drill'}`}>
              {d && <DrillThumb drill={asPlanned(d, plan.goalies === undefined ? undefined : where[k].goalies)} accent={store.data.settings.accent} />}
              <span className="station-text">
                <span className="station-where">{where[k].where}{groupFor ? <b>{groupFor(k)}</b> : null}</span>
                <b className="station-name">{d?.name ?? 'Missing drill'}</b>
                {groupFor && item.leads?.[k] && <span className="station-lead"><Icon name="whistle" size={14} />{item.leads[k]}</span>}
                {!groupFor && d && <CatTag c={d.category} />}
                {bad?.(k) ? <span className="misfit">{bad(k)}</span> : !groupFor && net && <span className="ends">{net}</span>}
              </span>
            </button>
            {onLead && <label className="lead-edit"><Icon name="whistle" size={15} /><input list="staff" value={item.leads?.[k] ?? ''} onChange={(e) => onLead(k, e.target.value)} placeholder="Which coach?" aria-label={`Coach at ${where[k].where}`} maxLength={30} /></label>}
            {onRemove ? <button className="btn btn-ghost btn-icon" onClick={() => onRemove(k)} aria-label={`Remove ${d?.name ?? 'this station'}`} title="Remove this station"><Icon name="x" size={18} /></button> : onSwap && <button className="btn btn-ghost btn-icon" onClick={() => onSwap(k)} aria-label={`Swap ${d?.name ?? 'this station'}`}><Icon name="swap" size={18} /></button>}
          </li>
        );
      })}
    </ul>
    {staff.length > 0 && <datalist id="staff">{staff.map((x) => <option key={x} value={x} />)}</datalist>}
    </>
  );
}
