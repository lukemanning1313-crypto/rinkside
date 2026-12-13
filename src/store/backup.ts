import { get as idbGet, set as idbSet } from 'idb-keyval';
import { today } from '../model/dates.ts';
import type { Data } from './store.tsx';
import { normalize } from './store.tsx';
import { cleanDrill, cleanPlan } from './clean.ts';

// Everything on this device in one file: plans, seasons, drills, notes, the voice recordings and photos.
type Backup = Partial<Data> & { audio?: Record<string, string>; photos?: Record<string, string> };

const toText = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b); });

/** iPads sometimes refuse the first read after waking up. */
async function read(k: string): Promise<Blob | undefined> {
  for (let tries = 0; tries < 3; tries++) {
    const b = await idbGet<Blob>(k).catch(() => undefined);
    if (b) return b;
    await new Promise((ok) => setTimeout(ok, 200));
  }
  return undefined;
}

/** `missing` counts photos and voice notes that wouldn't open, so nobody thinks they're in the file. */
export async function makeBackup(data: Data): Promise<{ file: File; missing: number }> {
  let missing = 0;
  const audio: Record<string, string> = {};
  for (const n of data.notes) {
    if (!n.audioKey) continue;
    const b = await read(n.audioKey);
    if (b) audio[n.audioKey] = await toText(b); else missing++;
  }
  const photos: Record<string, string> = {};
  for (const d of data.customDrills) {
    if (!d.photo) continue;
    const b = await read(d.photo);
    if (b) photos[d.photo] = await toText(b); else missing++;
  }
  const out: Backup = { ...data, ...(Object.keys(audio).length ? { audio } : {}), ...(Object.keys(photos).length ? { photos } : {}) };
  return { file: new File([JSON.stringify(out, null, 1)], `rinkside-backup-${today()}.json`, { type: 'application/json' }), missing };
}

/** Reads a backup without touching anything; `apply` puts the recordings back and returns the data to save. */
export async function readBackup(file: File): Promise<{ apply: () => Promise<Data> }> {
  const { audio, photos, ...rest } = JSON.parse(await file.text()) as Backup;
  if (!Array.isArray(rest.plans)) throw new Error('not a backup');
  rest.plans = rest.plans.map(cleanPlan);
  rest.customDrills = (rest.customDrills ?? []).map(cleanDrill);
  if (rest.settings?.accent && !/^#[0-9a-f]{3,8}$/i.test(rest.settings.accent)) delete (rest.settings as Partial<typeof rest.settings>).accent;
  return {
    apply: async () => {
      for (const [k, v] of Object.entries(audio ?? {})) {
        // only our own recordings, whatever else the file claims
        if (k.startsWith('audio:') && v.startsWith('data:')) await idbSet(k, await (await fetch(v)).blob());
      }
      for (const [k, v] of Object.entries(photos ?? {})) {
        if (k.startsWith('photo:') && v.startsWith('data:image/')) await idbSet(k, await (await fetch(v)).blob());
      }
      return normalize(rest);
    },
  };
}
