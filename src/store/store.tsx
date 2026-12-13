import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { get, set } from 'idb-keyval';
import type { Attendance, Drill, Plan, Player, PracticeNote, Season, SeasonWeek, Settings } from '../model/types.ts';
import { buildHistory } from '../model/history.ts';
import type { History } from '../model/history.ts';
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
}

export const DEFAULT_SETTINGS: Settings = {
  teamName: 'My group',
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

interface Store {
  ready: boolean;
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
  const saveTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    get(KEY)
      .then((saved: Partial<Data> | undefined) => {
        if (saved) setData(normalize(saved));
      })
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => { void set(KEY, data); }, 250);
  }, [data, ready]);

  useEffect(() => {
    document.documentElement.style.setProperty('--accent', data.settings.accent);
  }, [data.settings.accent]);

  const update = useCallback((fn: (d: Data) => Data) => setData((d) => fn(d)), []);

  const drills = useMemo(() => {
    const custom = data.customDrills;
    return [...custom, ...drillBank.filter((b) => !custom.some((c) => c.id === b.id))];
  }, [data.customDrills]);

  const byId = useMemo(() => new Map(drills.map((d) => [d.id, d])), [drills]);

  const history = useMemo(() => buildHistory(data.plans), [data.plans]);

  const store: Store = {
    ready,
    data,
    drills,
    history,
    drillById: (id) => byId.get(id),
    update,
    saveDrill: (d) =>
      update((s) => ({
        ...s,
        customDrills: [{ ...d, source: 'custom', updatedAt: Date.now() }, ...s.customDrills.filter((x) => x.id !== d.id)],
      })),
    deleteDrill: (id) => update((s) => ({ ...s, customDrills: s.customDrills.filter((x) => x.id !== id) })),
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
