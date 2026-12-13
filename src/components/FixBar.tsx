import type { Plan } from '../model/types.ts';
import { GONE, planMisfits, repairItems } from '../model/autobuild.ts';
import { recentWeights } from '../model/planner.ts';
import { uid, useStore } from '../store/store.tsx';
import { Icon } from './Icon.tsx';
import { groupLabel, toast } from './ui.tsx';

/** A kid called in sick, or you only got half the ice: says how many drills stopped working and swaps just those. */
export function FixBar({ plan, misfits }: { plan: Plan; misfits: Map<string, string> }) {
  const store = useStore();
  const n = misfits.size;
  if (!n) return null;
  const repair = () => {
    const items = repairItems(store.drills, plan, store.drillById, { age: plan.age, players: plan.players, goalies: plan.goalies, ice: plan.ice, style: plan.style, recent: recentWeights(store.data.plans, plan.date, plan.id), history: store.history }, () => uid('i'));
    const left = planMisfits({ ...plan, items }, store.drillById).size;
    store.savePlan({ ...plan, items });
    toast(left ? `Swapped what we could. ${left} still ${left === 1 ? 'needs' : 'need'} your call.` : `Now it all works with ${groupLabel(plan.players, plan.goalies)}`, { label: 'Undo', run: () => store.savePlan(plan) });
  };
  return (
    <div className="fix-bar" role="status">
      <span><b>{[...misfits.values()].every((x) => x === GONE) ? (n === 1 ? '1 drill was deleted.' : `${n} drills were deleted.`) : `${n === 1 ? '1 drill doesn’t' : `${n} drills don’t`} work with ${groupLabel(plan.players, plan.goalies)}.`}</b> The rest of the plan stays as it is.</span>
      <button className="btn btn-dark" onClick={repair}><Icon name="swap" size={18} />{n === 1 ? 'Swap it' : 'Swap them'}</button>
    </div>
  );
}
