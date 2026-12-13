import { useEffect, useState } from 'react';
import { get as idbGet } from 'idb-keyval';
import type { PracticeNote } from '../model/types.ts';
import { uid, useStore } from '../store/store.tsx';
import { Icon } from './Icon.tsx';
import { fmtDate, toast } from './ui.tsx';

// What the coach noticed about a drill comes back every time the drill does. That's how one season pays into the next.

export function AudioNote({ k }: { k: string }) {
  const [url, setUrl] = useState<string>();
  const [gone, setGone] = useState(false);
  useEffect(() => {
    let u: string | undefined;
    idbGet(k).then((b: Blob | undefined) => { if (b) { u = URL.createObjectURL(b); setUrl(u); } else setGone(true); }).catch(() => setGone(true));
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [k]);
  if (gone) return <span className="muted">This recording isn’t on this device.</span>;
  return url ? <audio controls src={url} /> : null;
}

export const dayOf = (at: number) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const notesFor = (notes: PracticeNote[], drillId: string) => notes.filter((n) => n.drillId === drillId).sort((a, b) => b.at - a.at);

export function DrillNotes({ drillId, add }: { drillId: string; add?: boolean }) {
  const store = useStore();
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  if (!store.data.settings.modules.notes) return null;
  const mine = notesFor(store.data.notes, drillId);
  if (!mine.length && !add) return null;
  const save = () => {
    const t = text.trim();
    if (!t) return;
    store.update((s) => ({ ...s, notes: [{ id: uid('n'), drillId, at: Date.now(), text: t }, ...s.notes] }));
    setText('');
    toast('Saved. You’ll see it every time this drill comes up.');
  };
  return (
    <section className="drill-notes">
      <h3>Your notes</h3>
      {mine.length > 0 && (
        <ul>
          {(all ? mine : mine.slice(0, 3)).map((n) => (
            <li key={n.id}><span className="when">{fmtDate(dayOf(n.at))}</span><div>{n.text}{n.audioKey && <AudioNote k={n.audioKey} />}</div></li>
          ))}
        </ul>
      )}
      {mine.length > 3 && !all && <button className="link" onClick={() => setAll(true)}>Show all {mine.length}</button>}
      {add && (
        <form onSubmit={(e) => { e.preventDefault(); save(); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Note for next time" aria-label="Add a note to this drill" />
          <button className="btn" disabled={!text.trim()}><Icon name="check" size={18} />Save</button>
        </form>
      )}
    </section>
  );
}
