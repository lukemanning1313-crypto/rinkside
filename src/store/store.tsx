import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { get, set } from 'idb-keyval';
import type { Attendance, Drill, Plan, Player, PracticeNote, Season, SeasonWeek, Settings } from '../model/types.ts';
import { buildHistory } from '../model/history.ts';
import type { History } from '../model/history.ts';
import { defaultAgeNames, defaultUnits, metricDrill, setAgeNames } from '../model/region.ts';
import { drillBank } from '../data/drills/index.ts';

// Everything lives on this device (IndexedDB). No account, no server. Shaped so a cloud store can replace it later.

export interface Data {
  customDrills: Drill[];
  favorites: string[];
  plans: Plan[];
  players: Player[];
  notes: PracticeNote[];
  attendance: Attendance[];
  /** Weekly themes */
  season: SeasonWeek[];
  seasons: Season[];
  settings: Settings;
  /** Changes with every save, so a second open tab can tell its copy is old. */
  rev?: string;
}

/** What an unnamed team is called until the coach names it. */
export const DEFAULT_TEAM = 'My group';

/** The team's name for anything printed or sent. Nothing at all beats "My group" at the top of a practice sheet. */
export const teamOn = (s: Settings) => (s.teamName === DEFAULT_TEAM ? '' : s.teamName.trim());

export const DEFAULT_SETTINGS: Settings = {
  teamName: DEFAULT_TEAM,
  accent: '#1F4FD8',
  defaultAge: '10U',
  modules: { roster: false, season: false, notes: true, sharing: true },
};

const EMPTY: Data = {
  customDrills: [],
  favorites: [],
  plans: [],
  players: [],
  notes: [],
  attendance: [],
  season: [],
  seasons: [],
  settings: DEFAULT_SETTINGS,
};

/** Fills in anything an older save or backup doesn't have yet. */
export function normalize(saved: Partial<Data>): Data {
  return { ...EMPTY, ...saved, settings: { ...DEFAULT_SETTINGS, ...saved.settings, modules: { ...DEFAULT_SETTINGS.modules, ...saved.settings?.modules } } };
}

const KEY = 'rinkside:data:v1';

/** iPads sometimes refuse the first try at opening storage, right after the app wakes up. */
async function load(): Promise<Partial<Data> | undefined> {
  for (let tries = 0; ; tries++) {
    try { return await get<Partial<Data>>(KEY); } catch (e) {
      if (tries >= 4) throw e;
      await new Promise((ok) => setTimeout(ok, 250 * (tries + 1)));
    }
  }
}

interface Store {
  ready: boolean;
  /** What went wrong with storage, if anything: it wouldn't open, or the last change didn't save. */
  trouble?: 'load' | 'save';
  data: Data;
  drills: Drill[];
  drillById: (id: string) => Drill | undefined;
  /** Every drill this coach has run, how often and how it went. */
  history: History;
  update: (fn: (d: Data) => Data) => void;
  saveDrill: (d: Drill) => void;
  deleteDrill: (id: string) => void;
  savePlan: (p: Plan) => void;
  deletePlan: (id: string) => void;
  toggleFavorite: (id: string) => void;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data>(EMPTY);
  const [ready, setReady] = useState(false);
  const [trouble, setTrouble] = useState<Store['trouble']>();
  const saveTimer = useRef<number | undefined>(undefined);
  const latest = useRef(data);
  latest.current = data;
  /** The copy that's safely on the device. Nothing is written unless it has changed since. */
  const stored = useRef<Data>(EMPTY);
  const rev = useRef<string | undefined>(undefined);
  const channel = useRef<BroadcastChannel | undefined>(undefined);

  // Only a copy that was really read (or a device that really has none) may be saved over. A failed read never looks like an empty app.
  useEffect(() => {
    let on = true;
    load().then((saved) => {
      if (!on) return;
      if (saved) { const d = normalize(saved); stored.current = d; rev.current = d.rev; setData(d); }
      setReady(true);
    }, () => { if (on) setTrouble('load'); });
    return () => { on = false; };
  }, []);

  const save = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    const d = latest.current;
    if (d === stored.current) return;
    const before = stored.current;
    const was = rev.current;
    stored.current = d;
    rev.current = uid('r');
    set(KEY, { ...d, rev: rev.current }).then(
      () => { setTrouble(undefined); channel.current?.postMessage('saved'); },
      () => {
        if (stored.current === d) { stored.current = before; rev.current = was; }
        setTrouble('save');
        saveTimer.current = window.setTimeout(save, 2000);
      },
    );
  }, []);

  useEffect(() => {
    if (!ready) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(save, 250);
  }, [data, ready, save]);

  // Leaving the app right after a change (locking the phone, switching apps) must not lose it. Coming back,
  // take what another tab saved in the meantime: a tab left open for days must never write its old copy over new work.
  useEffect(() => {
    if (!ready) return;
    const catchUp = async () => {
      const saved = await get<Partial<Data>>(KEY).catch(() => undefined);
      if (!saved || saved.rev === rev.current || latest.current !== stored.current) return;
      const d = normalize(saved);
      stored.current = d; rev.current = d.rev; setData(d);
    };
    const onSeen = () => { if (document.visibilityState === 'hidden') save(); else void catchUp(); };
    document.addEventListener('visibilitychange', onSeen);
    window.addEventListener('pageshow', onSeen);
    if ('BroadcastChannel' in window) { channel.current = new BroadcastChannel('rinkside'); channel.current.onmessage = () => void catchUp(); }
    return () => { document.removeEventListener('visibilitychange', onSeen); window.removeEventListener('pageshow', onSeen); channel.current?.close(); channel.current = undefined; };
  }, [ready, save]);

  useEffect(() => {
    document.documentElement.style.setProperty('--accent', data.settings.accent);
  }, [data.settings.accent]);

  const update = useCallback((fn: (d: Data) => Data) => setData((d) => fn(d)), []);

  setAgeNames(data.settings.ageNames ?? defaultAgeNames());
  const units = data.settings.units ?? defaultUnits();
  const bank = useMemo(() => (units === 'm' ? drillBank.map(metricDrill) : drillBank), [units]);

  const all = useMemo(() => {
    const custom = data.customDrills;
    return [...custom, ...bank.filter((b) => !custom.some((c) => c.id === b.id))];
  }, [data.customDrills, bank]);
  const drills = useMemo(() => all.filter((d) => !d.removed), [all]);

  const byId = useMemo(() => new Map(all.map((d) => [d.id, d])), [all]);

  const history = useMemo(() => buildHistory(data.plans), [data.plans]);

  const store: Store = {
    ready,
    trouble,
    data,
    drills,
    history,
    drillById: (id) => byId.get(id),
    update,
    saveDrill: (d) =>
      update((s) => ({
        ...s,
        customDrills: [{ ...d, source: 'custom', removed: undefined, updatedAt: Date.now() }, ...s.customDrills.filter((x) => x.id !== d.id)],
      })),
    // a drill that's in a practice leaves the library but stays in that practice
    deleteDrill: (id) => update((s) => {
      const used = s.plans.some((p) => p.items.some((i) => i.drillId === id || i.stations?.includes(id)));
      return { ...s, customDrills: used ? s.customDrills.map((x) => (x.id === id ? { ...x, removed: true } : x)) : s.customDrills.filter((x) => x.id !== id) };
    }),
    savePlan: (p) => update((s) => ({ ...s, plans: [{ ...p, updatedAt: Date.now() }, ...s.plans.filter((x) => x.id !== p.id)] })),
    deletePlan: (id) => update((s) => ({ ...s, plans: s.plans.filter((x) => x.id !== id) })),
    toggleFavorite: (id) =>
      update((s) => ({ ...s, favorites: s.favorites.includes(id) ? s.favorites.filter((x) => x !== id) : [...s.favorites, id] })),
  };

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

export function uid(prefix = ''): string {
  return prefix + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
}

export function isBank(d: Drill): boolean {
  return d.source !== 'custom';
}
