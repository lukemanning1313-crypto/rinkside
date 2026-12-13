import { useEffect, useRef, useState } from 'react';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import type { Drill } from '../model/types.ts';
import { uid } from '../store/store.tsx';
import { Icon } from './Icon.tsx';
import { toast } from './ui.tsx';

// Coaches save drills as whiteboard photos and links to videos long before they draw them.
// The picture is kept on the device next to the voice notes; a link to a video is just a link.

/** Only a photo so far, nothing drawn: the photo stands in for the drawing everywhere. */
export const photoOnly = (d: Drill): boolean => !!d.photo && d.lines.length === 0;

const urls = new Map<string, Promise<string | undefined>>();
const load = (k: string) => {
  if (!urls.has(k)) {
    const once = () => idbGet<Blob>(k).catch(() => undefined);
    // an iPad can refuse the first read after waking up; a miss is never remembered, so a restored photo shows up
    urls.set(k, once().then(async (b) => b ?? (await new Promise((ok) => setTimeout(ok, 400)), once())).then((b) => { if (b) return URL.createObjectURL(b); urls.delete(k); return undefined; }));
  }
  return urls.get(k)!;
};

export function Photo({ k, alt, className }: { k: string; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null>();
  useEffect(() => { let on = true; void load(k).then((u) => { if (on) setUrl(u ?? null); }); return () => { on = false; }; }, [k]);
  if (url === null) return <span className={`muted photo-gone ${className ?? ''}`}>This photo isn’t on this device.</span>;
  return url ? <img className={className} src={url} alt={alt} /> : <span className={className} />;
}

/** Phone photos are 4 MB. 1600 pixels is sharp on an iPad and a tenth of the size. */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('no image'))), 'image/jpeg', 0.82));
}

/** Opens the camera or the photo library and hands back the key of the saved picture. */
export function PhotoButton({ onPhoto, className, children }: { onPhoto: (key: string) => void; className: string; children: React.ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  // the coach may keep typing while the photo saves: hand it to the drill as it is by then
  const latest = useRef(onPhoto);
  latest.current = onPhoto;
  return (
    <>
      <button type="button" className={className} disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Adding…' : children}</button>
      <input ref={input} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = '';
        if (!f) return;
        setBusy(true);
        try { const k = uid('photo:'); await idbSet(k, await shrink(f)); latest.current(k); } catch { toast("That photo didn't open. Try a JPEG or a screenshot."); }
        setBusy(false);
      }} />
    </>
  );
}

/** "instagram.com/reel/…" typed or pasted. Anything that isn't a web address is ignored. */
export function webLink(text?: string): URL | undefined {
  const t = text?.trim();
  if (!t) return undefined;
  try { const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u : undefined; } catch { return undefined; }
}

/** What the coach saved with the drill: the video, and the photo when there's a drawing too. */
export function DrillExtras({ d }: { d: Drill }) {
  const link = webLink(d.link);
  if (!link && (!d.photo || photoOnly(d))) return null;
  return (
    <div className="extras">
      {link && <a className="btn" href={link.href} target="_blank" rel="noopener noreferrer"><Icon name="play" size={18} filled />Watch the video<span className="muted">{link.hostname.replace(/^(www|m)\./, '')}</span></a>}
      {d.photo && !photoOnly(d) && <Photo k={d.photo} alt={`Photo of ${d.name}`} className="extras-photo" />}
    </div>
  );
}
