import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { Drill } from '../model/types.ts';
import { DrillBoard } from './DrillBoard.tsx';
import { Icon } from './Icon.tsx';

// Hold the tablet up to the group: just the drawing, as big as it goes, playing on a loop.
export function ShowBoard({ drill, accent, onClose }: { drill: Drill; accent: string; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, []);
  return createPortal(
    <div className="show" role="dialog" aria-label={`${drill.name}, full screen`}>
      <div className="show-head">
        <h1>{drill.name}</h1>
        <button className="btn btn-lg" onClick={onClose}><Icon name="x" />Close</button>
      </div>
      <DrillBoard drill={drill} accent={accent} autoPlay loop />
    </div>,
    document.body,
  );
}
