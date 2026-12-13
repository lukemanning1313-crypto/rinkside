import { useEffect, useRef, useState } from 'react';
import type { Drill } from '../model/types.ts';
import { DrillBoard } from './DrillBoard.tsx';
import { Icon } from './Icon.tsx';
import { ShareDialog } from './ShareDialog.tsx';
import { asPlanned } from '../model/fit.ts';
import { ShowBoard } from './ShowBoard.tsx';
import { DrillNotes } from './DrillNotes.tsx';
import { HistoryLine, toast } from './ui.tsx';
import { isBank, useStore } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { shareLink } from '../store/share.ts';
import { AddToPlan, DrillDetails, copyDrill } from '../screens/DrillScreen.tsx';

// A drill as a pop-up card over the library: scroll it, flip to the next one, close and land where you were.
export function DrillSheet({ list, index, onIndex, onClose, onPick, pickLabel, inPlan, goalies }: {
  /** Goalies at the practice it's opened from: none means an open net in the drawing. */
  goalies?: number;
  list: Drill[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  onPick?: (d: Drill) => void;
  pickLabel?: string;
  /** Opened from a practice that already has these drills. */
  inPlan?: boolean;
}) {
  const store = useStore();
  const d = list[index];
  const [addTo, setAddTo] = useState(false);
  const [share, setShare] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const showing = useRef(false);
  showing.current = show;
  const body = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const pushed = useRef(false);

  // The phone's back button / swipe-back closes the card instead of leaving the library.
  useEffect(() => {
    history.pushState({ rinksideSheet: true }, '');
    pushed.current = true;
    // with the full-screen board up, "back" is the board's to handle
    const onPop = () => { if (showing.current) return; pushed.current = false; onClose(); };
    window.addEventListener('popstate', onPop);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('popstate', onPop); document.body.style.overflow = ''; };
  }, []);
  const close = () => (pushed.current ? history.back() : onClose());
  const leaveTo = (path: string) => { pushed.current = false; history.replaceState(null, ''); go(path); };

  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [index]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (addTo || share || show) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight' && index < list.length - 1) onIndex(index + 1);
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [index, list.length, addTo, share, show]);

  if (!d) return null;
  const fav = store.data.favorites.includes(d.id);
  const edit = () => {
    if (isBank(d)) {
      // the original, not the version redrawn for one skater or half ice
      const c = copyDrill(store.drillById(d.id) ?? d);
      store.saveDrill(c);
      toast('Copied to My drills. Edit away.');
      leaveTo(`drill/${c.id}/edit`);
    } else leaveTo(`drill/${d.id}/edit`);
  };

  return (
    <div className="sheet-back" onClick={close}>
      <div className="sheet" role="dialog" aria-label={d.name} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <span className="sheet-grab" aria-hidden="true" />
          <button className="btn btn-ghost btn-icon" onClick={() => onIndex(index - 1)} disabled={index === 0} aria-label="Previous drill"><Icon name="left" /></button>
          <div className="sheet-title">
            <h2>{d.name}</h2>
            <span className="muted">{index + 1} of {list.length}</span>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={() => onIndex(index + 1)} disabled={index === list.length - 1} aria-label="Next drill"><Icon name="right" /></button>
          <button className="btn btn-ghost btn-icon" onClick={close} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div
          className="sheet-body"
          ref={body}
          onTouchStart={(e) => { const t = e.touches[0]; touch.current = { x: t.clientX, y: t.clientY }; }}
          onTouchEnd={(e) => {
            const s = touch.current; touch.current = null;
            if (!s || (e.target as HTMLElement).closest('svg, input')) return;
            const t = e.changedTouches[0]; const dx = t.clientX - s.x; const dy = t.clientY - s.y;
            if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
              if (dx < 0 && index < list.length - 1) onIndex(index + 1);
              if (dx > 0 && index > 0) onIndex(index - 1);
            }
          }}
        >
          <DrillBoard key={d.id} drill={asPlanned(d, goalies)} accent={store.data.settings.accent} autoPlay loop />
          <div className="sheet-actions">
            {onPick ? (
              <button className="btn btn-primary" onClick={() => { onPick(d); close(); }}><Icon name="plus" />{pickLabel ?? 'Add'}</button>
            ) : inPlan ? (
              <button className="btn btn-dark" onClick={() => setShow(true)}><Icon name="expand" />Show the players</button>
            ) : (
              <button className="btn btn-primary" onClick={() => setAddTo(true)}><Icon name="plus" />Add to plan</button>
            )}
            <button className={'btn btn-ghost' + (fav ? ' fav' : '')} onClick={() => store.toggleFavorite(d.id)} aria-label={fav ? 'Remove from favorites' : 'Add to favorites'}><Icon name="star" filled={fav} /><span className="hide-sm">{fav ? 'Saved' : 'Favorite'}</span></button>
            {!inPlan && <button className="btn btn-ghost" onClick={() => setShow(true)} aria-label="Show the players, full screen"><Icon name="expand" /><span className="hide-sm">Show players</span></button>}
            {!onPick && <button className="btn btn-ghost" onClick={edit}><Icon name="edit" /><span className="hide-sm">{isBank(d) ? 'Copy & edit' : 'Edit'}</span></button>}
            {!onPick && store.data.settings.modules.sharing && <button className="btn btn-ghost" onClick={async () => setShare(await shareLink({ kind: 'drill', drill: store.drillById(d.id) ?? d }))} aria-label="Share"><Icon name="share" /></button>}
          </div>
          <HistoryLine r={store.history.get(d.id)} />
          <DrillNotes drillId={d.id} />
          <DrillDetails d={d} />
        </div>
      </div>
      {show && <ShowBoard drill={asPlanned(d, goalies)} accent={store.data.settings.accent} onClose={() => setShow(false)} />}
      {addTo && <div onClick={(e) => e.stopPropagation()}><AddToPlan drill={d} onClose={() => setAddTo(false)} leave={leaveTo} /></div>}
      {share && <div onClick={(e) => e.stopPropagation()}><ShareDialog url={share} title={`Share “${d.name}”`} photo={!!d.photo} onClose={() => setShare(null)} /></div>}
    </div>
  );
}
