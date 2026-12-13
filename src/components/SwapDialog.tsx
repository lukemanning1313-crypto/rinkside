import { useMemo, useState } from 'react';
import type { Drill, Plan, PlanItem } from '../model/types.ts';
import { alternatives } from '../model/autobuild.ts';
import { recentWeights } from '../model/planner.ts';
import { useStore } from '../store/store.tsx';
import { Icon } from './Icon.tsx';
import { DrillSheet } from './DrillSheet.tsx';
import { DrillThumb, Empty, HistoryLine, Modal, ageRange, catInfo, groupLabel, levelLabel } from './ui.tsx';
import { VIEWS } from '../model/rink.ts';

// Trade one drill in a plan for another of the same kind that fits the group.
export function SwapDialog({ plan, item, onSwap, onBrowse, onClose }: { plan: Plan; item: PlanItem; onSwap: (d: Drill) => void; onBrowse: () => void; onClose: () => void }) {
  const store = useStore();
  const [page, setPage] = useState(0);
  const [sheet, setSheet] = useState<number | null>(null);
  const current = store.drillById(item.drillId);
  const all = useMemo(
    () => alternatives(store.drills, current, { age: plan.age, players: plan.players, ice: plan.ice, goalies: plan.goalies, style: plan.style, recent: recentWeights(store.data.plans, plan.date, plan.id), history: store.history, seed: plan.items.indexOf(item) + 11 }, plan.items.map((i) => i.drillId)),
    [item.id],
  );
  const pages = Math.max(1, Math.ceil(all.length / 3));
  const show = all.slice((page % pages) * 3, (page % pages) * 3 + 3);
  return (
    <Modal title="Swap this drill" onClose={onClose}>
      <p className="muted review-sub">Instead of <b>{current?.name ?? 'the missing drill'}</b>{current ? `: other ${catInfo(current.category).label.toLowerCase()} drills that fit ${plan.age} and ${groupLabel(plan.players, plan.goalies)}.` : '.'}</p>
      {all.length === 0 && <Empty title="Nothing else of that kind fits">Pick from the whole library instead.</Empty>}
      <div className="swap-list">
        {show.map((d) => (
          <div key={d.id} className="swap">
            <button className="swap-main" onClick={() => setSheet(all.indexOf(d))} aria-label={`Look at ${d.name}`}>
              <DrillThumb drill={d} accent={store.data.settings.accent} />
              <span className="swap-text">
                <b>{d.name}</b>
                <span className="swap-sum">{d.summary}</span>
                <span className="swap-meta">{levelLabel(d)} · {ageRange(d)} · {d.minutes} min · {VIEWS[d.ice].label}</span>
                <HistoryLine r={store.history.get(d.id)} />
              </span>
            </button>
            <button className="btn btn-primary" onClick={() => onSwap(d)}>Use this</button>
          </div>
        ))}
      </div>
      <div className="row-actions">
        {all.length > 3 && <button className="btn" onClick={() => setPage(page + 1)}><Icon name="restart" size={18} />Show 3 others</button>}
        <button className="btn btn-ghost" onClick={onBrowse}>Pick from the whole library</button>
      </div>
      {sheet !== null && <DrillSheet list={all} index={sheet} onIndex={setSheet} onClose={() => setSheet(null)} onPick={onSwap} pickLabel="Use this one" />}
    </Modal>
  );
}
