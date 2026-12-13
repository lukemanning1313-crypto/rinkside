import { useState } from 'react';
import type { Plan, Rating } from '../model/types.ts';
import { useStore } from '../store/store.tsx';
import { Icon } from './Icon.tsx';
import { DrillThumb, Modal, fmtDate, toast } from './ui.tsx';

export const RATINGS: { id: Rating; label: string; icon: string }[] = [
  { id: 'hit', label: 'Loved it', icon: 'star' },
  { id: 'ok', label: 'Fine', icon: 'check' },
  { id: 'flop', label: 'Flopped', icon: 'x' },
];

// Thirty seconds after practice. These taps are what make next month's (and next year's) practices better.
export function ReviewDialog({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const store = useStore();
  const [ratings, setRatings] = useState<Record<string, Rating | undefined>>(() => Object.fromEntries(plan.items.map((i) => [i.id, i.rating])));
  const [text, setText] = useState(plan.review ?? '');
  const notes = store.data.notes.filter((n) => n.planId === plan.id && n.text);
  const save = (cancelled?: boolean) => {
    store.savePlan({
      ...plan,
      items: plan.items.map((i) => ({ ...i, rating: cancelled ? undefined : ratings[i.id] })),
      review: text.trim() || undefined,
      cancelled: cancelled || undefined,
      reviewedAt: Date.now(),
    });
    toast(cancelled ? "Marked as called off. It won't count." : 'Saved. Your next practices will lean on this.');
    onClose();
  };
  return (
    <Modal title="How did it go?" onClose={onClose}>
      <p className="muted review-sub">{plan.name} · {fmtDate(plan.date)}. Tap what stood out and skip the rest. The practice builder brings back what they loved and drops what flopped.</p>
      <div className="review">
        {plan.items.map((it) => {
          const d = store.drillById(it.drillId);
          if (!d) return null;
          return (
            <div key={it.id} className="review-row">
              <DrillThumb drill={d} accent={store.data.settings.accent} />
              <b>{d.name}</b>
              <div className="rate" role="group" aria-label={`How did ${d.name} go?`}>
                {RATINGS.map((r) => (
                  <button key={r.id} className={`rate-${r.id}` + (ratings[it.id] === r.id ? ' on' : '')} aria-pressed={ratings[it.id] === r.id} onClick={() => setRatings((x) => ({ ...x, [it.id]: x[it.id] === r.id ? undefined : r.id }))}>
                    <Icon name={r.icon} size={18} filled={r.id === 'hit' && ratings[it.id] === 'hit'} />{r.label}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {notes.length > 0 && <div className="review-notes"><h3>Your notes from the bench</h3><ul>{notes.map((n) => <li key={n.id}>{n.text}</li>)}</ul></div>}
      <div className="form">
        <label>Remember for next time<textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Start the battle game earlier, they were gassed by the end." /></label>
      </div>
      <div className="row-actions review-actions">
        <button className="btn btn-primary btn-lg" onClick={() => save()}><Icon name="check" />Save</button>
        {!plan.reviewedAt && <button className="btn btn-ghost" onClick={() => save(true)}>Practice was called off</button>}
      </div>
    </Modal>
  );
}
