import { useEffect, useMemo, useState } from 'react';
import type { AgeGroup, Category, Drill, IceArea, Level } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES, LEVELS } from '../model/types.ts';
import { VIEWS } from '../model/rink.ts';
import { bothEnds, drawnSkaters, goalieFit, sizeFit } from '../model/fit.ts';
import type { History } from '../model/history.ts';
import { useStore, isBank } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { Icon } from '../components/Icon.tsx';
import { CatTag, DrillThumb, Empty, Tag, ageRange, levelLabel } from '../components/ui.tsx';
import { blankDrill } from './DrillScreen.tsx';
import { DrillSheet } from '../components/DrillSheet.tsx';

export interface Filters {
  q: string;
  cat: Category | 'all';
  age: AgeGroup | 'all';
  ice: IceArea | 'all';
  players: number;
  /** -1 = don't care */
  goalies: number;
  level: Level | 'all';
  only: 'all' | 'favorites' | 'mine' | 'loved' | 'new';
}

export const NO_FILTERS: Filters = { q: '', cat: 'all', age: 'all', ice: 'all', players: 0, goalies: -1, level: 'all', only: 'all' };

export function filterDrills(drills: Drill[], f: Filters, favorites: string[], history: History): Drill[] {
  const q = f.q.trim().toLowerCase();
  return drills.filter((d) => {
    if (f.cat !== 'all' && d.category !== f.cat) return false;
    if (f.age !== 'all' && !d.ages.includes(f.age)) return false;
    if (f.ice !== 'all' && d.ice !== f.ice) return false;
    if (f.players && !sizeFit(d, f.players, f.ice === 'all' || f.ice === 'full' ? 'full' : d.ice)) return false;
    if (f.level !== 'all' && d.level !== f.level) return false;
    if (f.goalies >= 0 && goalieFit(d, f.goalies) === 'no') return false;
    if (f.only === 'favorites' && !favorites.includes(d.id)) return false;
    if (f.only === 'mine' && isBank(d)) return false;
    if (f.only === 'loved' && !(history.get(d.id)?.hits)) return false;
    if (f.only === 'new' && history.has(d.id)) return false;
    if (q && !(d.name + ' ' + d.summary + ' ' + d.tags.join(' ')).toLowerCase().includes(q)) return false;
    return true;
  });
}

/** With a group size set, drills built closest to that size come first. */
export function sortForGroup(list: Drill[], n: number, goalies = -1): Drill[] {
  if (!n && goalies < 0) return list;
  // no goalie: drills that never needed one first. With goalies: the ones that give them shots first.
  const net = (d: Drill) => (goalies < 0 ? 0 : goalies === 0 ? (d.goalies ? 6 : 0) : goalieFit(d, goalies) === 'adapt' ? 4 : d.goalies ? 0 : 3);
  const fit = (d: Drill) => net(d) + (n ? (d.players.max < n ? 40 : 0) + (n - d.players.min) + Math.max(0, d.players.max - n) / 4 - (d.tags.includes(`${n} skaters`) ? 10 : 0) - (drawnSkaters(d) === n ? 6 : 0) : 0);
  return [...list].sort((a, b) => fit(a) - fit(b));
}

// The library remembers its filters while the app is open (and across reloads in the same tab).
const FILTER_KEY = 'rinkside:filters';
function loadFilters(): Filters | null {
  try { const s = sessionStorage.getItem(FILTER_KEY); return s ? { ...NO_FILTERS, ...JSON.parse(s) } : null; } catch { return null; }
}

export function DrillBrowser({ onPick, initial, pickLabel, persist }: { onPick?: (d: Drill) => void; initial?: Partial<Filters>; pickLabel?: string; persist?: boolean }) {
  const store = useStore();
  const groupSize = store.data.settings.groupSize ?? 0;
  const [f, setF] = useState<Filters>(() => (persist && loadFilters()) || { ...NO_FILTERS, players: groupSize, goalies: store.data.settings.goalies ?? -1, ...initial });
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<number | null>(null);
  useEffect(() => { if (persist) sessionStorage.setItem(FILTER_KEY, JSON.stringify(f)); }, [f, persist]);
  const active = (f.age !== 'all' ? 1 : 0) + (f.ice !== 'all' ? 1 : 0) + (f.players ? 1 : 0) + (f.goalies >= 0 ? 1 : 0) + (f.level !== 'all' ? 1 : 0) + (f.only !== 'all' ? 1 : 0);
  const list = useMemo(() => sortForGroup(filterDrills(store.drills, f, store.data.favorites, store.history), f.players, f.goalies), [store.drills, f, store.data.favorites, store.history]);
  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((x) => ({ ...x, [k]: v }));
  const accent = store.data.settings.accent;
  return (
    <div className="browser">
      <div className={'filters' + (open ? ' open' : '')}>
        <label className="search">
          <Icon name="search" size={18} />
          <input placeholder="Search drills" value={f.q} onChange={(e) => set('q', e.target.value)} aria-label="Search drills" />
        </label>
        <button className={'btn btn-ghost filter-toggle' + (active ? ' has' : '')} onClick={() => setOpen(!open)} aria-expanded={open}>
          <Icon name="settings" size={18} />Filters{active ? <span className="badge">{active}</span> : null}
        </button>
        <div className="filter-selects">
        <select value={f.age} onChange={(e) => set('age', e.target.value as Filters['age'])} aria-label="Age">
          <option value="all">All ages</option>
          {AGE_GROUPS.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <select value={f.ice} onChange={(e) => set('ice', e.target.value as Filters['ice'])} aria-label="Ice">
          <option value="all">Any ice</option>
          {(Object.keys(VIEWS) as IceArea[]).map((a) => <option key={a} value={a}>{VIEWS[a].label}</option>)}
        </select>
        <select value={f.players} onChange={(e) => set('players', Number(e.target.value))} aria-label="Players available">
          <option value={0}>Any group size</option>
          {[...new Set([2, 3, 4, 5, 6, 8, 10, 12, 15, 20, groupSize].filter(Boolean))].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} skaters</option>)}
        </select>
        <select value={f.goalies} onChange={(e) => set('goalies', Number(e.target.value))} aria-label="Goalies">
          <option value={-1}>Goalie or not</option>
          <option value={0}>No goalie</option>
          <option value={1}>1 goalie</option>
          <option value={2}>2 goalies</option>
        </select>
        <select value={f.level} onChange={(e) => set('level', e.target.value as Filters['level'])} aria-label="Level">
          <option value="all">Any level</option>
          {LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
        <select value={f.only} onChange={(e) => set('only', e.target.value as Filters['only'])} aria-label="Show">
          <option value="all">All drills</option>
          <option value="favorites">Favorites</option>
          <option value="mine">My drills</option>
          <option value="loved">Drills they loved</option>
          <option value="new">Not run yet</option>
        </select>
        {active > 0 && <button className="btn btn-ghost btn-sm clear-filters" onClick={() => setF((x) => ({ ...NO_FILTERS, q: x.q, cat: x.cat }))}>Clear</button>}
        </div>
      </div>
      <div className="chips cat-chips">
        <button className={'chip' + (f.cat === 'all' ? ' on' : '')} onClick={() => set('cat', 'all')}>All</button>
        {CATEGORIES.filter((c) => f.cat === c.id || store.drills.some((d) => d.category === c.id)).map((c) => (
          <button key={c.id} className={'chip' + (f.cat === c.id ? ' on' : '')} onClick={() => set('cat', c.id)}>{c.label}</button>
        ))}
      </div>
      <p className="muted count">{list.length} drill{list.length === 1 ? '' : 's'}{f.players || f.goalies >= 0 ? ` that work with ${f.players ? `${f.players} skaters` : ''}${f.players && f.goalies >= 0 ? ' and ' : ''}${f.goalies === 0 ? 'no goalie' : f.goalies === 1 ? 'a goalie' : f.goalies === 2 ? '2 goalies' : ''}, best fits first` : ''}</p>
      {list.length === 0 ? (
        <Empty title="No drills match">Loosen a filter, or draw your own.</Empty>
      ) : (
        <div className="drill-grid">
          {list.map((d) => (
            <article key={d.id} className="drill-card">
              <button className="drill-card-main" onClick={() => setSheet(list.indexOf(d))}>
                <DrillThumb drill={d} accent={accent} />
                <div className="drill-card-body">
                  <div className="drill-card-title">
                    <h3>{d.name}</h3>
                    {store.data.favorites.includes(d.id) && <span className="fav-dot" aria-label="Favorite"><Icon name="star" size={14} filled /></span>}
                  </div>
                  <div className="meta-row">
                    <CatTag c={d.category} />
                    {d.level !== 'core' && <Tag>{levelLabel(d)}</Tag>}
                    {f.players > 0 && bothEnds(d, f.players, 'full') && <Tag>Both ends</Tag>}
                    {!isBank(d) && <Tag>Mine</Tag>}
                  </div>
                  <span className="drill-facts">{ageRange(d)} · {d.minutes} min · {f.players ? (drawnSkaters(d) === f.players ? `drawn for ${f.players}` : `works with ${f.players}`) : `${d.players.min === d.players.max ? d.players.min : `${d.players.min}–${d.players.max}`} skaters`}{d.goalies ? (d.noGoalie ? '' : ' · needs a goalie') : ''}</span>
                </div>
              </button>
              {onPick && (
                <div className="drill-card-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => setSheet(list.indexOf(d))}>Preview</button>
                  <button className="btn btn-primary btn-sm" onClick={() => onPick(d)}><Icon name="plus" size={16} />{pickLabel ?? 'Add'}</button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {sheet !== null && list[sheet] && (
        <DrillSheet list={list} index={sheet} onIndex={setSheet} onClose={() => setSheet(null)} onPick={onPick} pickLabel={pickLabel} />
      )}
    </div>
  );
}

export function DrillsScreen() {
  const store = useStore();
  return (
    <div className="page">
      <div className="page-head">
        <h1>Drills</h1>
        <div className="head-actions">
          <button className="btn btn-primary" onClick={() => { const d = blankDrill(); store.saveDrill(d); go(`drill/${d.id}/edit`); }}>
            <Icon name="plus" />Draw a drill
          </button>
        </div>
      </div>
      <DrillBrowser persist />
    </div>
  );
}
