import { drawnFor } from '../model/solo.ts';
import { placed } from '../model/place.ts';
import { useEffect, useMemo, useState } from 'react';
import type { AgeGroup, Category, Drill, IceArea, Level } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES, LEVELS } from '../model/types.ts';
import { VIEWS } from '../model/rink.ts';
import { bothEnds, drawnSkaters, goalieFit, iceFits, sizeFit } from '../model/fit.ts';
import type { DrillRecord, History } from '../model/history.ts';
import { isUntouched } from '../model/setups.ts';
import { searchScore } from '../model/search.ts';
import { ageName } from '../model/region.ts';
import { useStore, isBank } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { ShowBoard } from '../components/ShowBoard.tsx';
import { Icon } from '../components/Icon.tsx';
import { CatTag, DrillThumb, Empty, Tag, ageRange, fmtDate, levelLabel } from '../components/ui.tsx';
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
  const q = f.q.trim();
  const found = drills.filter((d) => {
    if (f.cat !== 'all' && d.category !== f.cat) return false;
    if (f.age !== 'all' && !d.ages.includes(f.age)) return false;
    // "half ice" means what fits on half ice, so one-zone drills count too
    if (f.ice === 'half' || f.ice === 'zone' ? !iceFits(d, f.ice) : f.ice !== 'all' && d.ice !== f.ice) return false;
    if (f.players && !sizeFit(d, f.players, f.ice === 'all' || f.ice === 'full' ? 'full' : d.ice, f.goalies < 0 ? undefined : f.goalies)) return false;
    if (f.level !== 'all' && d.level !== f.level) return false;
    if (f.goalies >= 0 && goalieFit(d, f.goalies) === 'no') return false;
    if (f.only === 'favorites' && !favorites.includes(d.id)) return false;
    if (f.only === 'mine' && isBank(d)) return false;
    if (f.only === 'loved' && !(history.get(d.id)?.hits)) return false;
    if (f.only === 'new' && history.has(d.id)) return false;
    return !q || searchScore(d, q) > 0;
  });
  return q ? found.sort((a, b) => searchScore(b, q) - searchScore(a, q)) : found;
}

/** With a group size set, drills built closest to that size and age come first, with the kinds of drill mixed so the top isn't ten of the same. */
export function sortForGroup(list: Drill[], n: number, goalies = -1, history?: History, age?: AgeGroup): Drill[] {
  // what flopped with this group goes to the bottom, what they loved moves up a little
  const taste = (d: Drill) => { const r = history?.get(d.id); return !r ? 0 : r.flops > r.hits ? 60 : r.hits > r.flops ? -2 : 0; };
  if (!n && goalies < 0) return history?.size ? [...list].sort((a, b) => Math.max(0, taste(a)) - Math.max(0, taste(b))) : list;
  // no goalie: drills that never needed one first. With goalies: the ones that give them shots first.
  const net = (d: Drill) => (goalies < 0 ? 0 : goalies === 0 ? (d.goalies ? 6 : 0) : goalieFit(d, goalies) === 'adapt' ? 4 : d.goalies ? 0 : 3);
  const fit = (d: Drill) => taste(d) + net(d) + (n ? (d.players.max < n ? 40 : 0) + (n - d.players.min) + Math.max(0, d.players.max - n) / 4 - (d.tags.includes(`${n} skaters`) ? 10 : 0) - (drawnSkaters(d) === n ? 6 : 0) : 0);
  const at = age ? AGE_GROUPS.indexOf(age) : -1;
  const old = (d: Drill) => (at < 0 ? 0 : Math.min(...d.ages.map((a) => Math.abs(AGE_GROUPS.indexOf(a) - at))) * 8);
  const seen = new Map<Category, number>();
  return list.map((d) => ({ d, w: fit(d) + old(d) })).sort((a, b) => a.w - b.w)
    .map((x) => { const k = seen.get(x.d.category) ?? 0; seen.set(x.d.category, k + 1); return { d: x.d, w: x.w + k * 2 }; })
    .sort((a, b) => a.w - b.w).map((x) => x.d);
}

// The library remembers its filters while the app is open (and across reloads in the same tab).
const FILTER_KEY = 'rinkside:filters';
function loadFilters(): Filters | null {
  try { const s = sessionStorage.getItem(FILTER_KEY); return s ? { ...NO_FILTERS, ...JSON.parse(s) } : null; } catch { return null; }
}

const firstCat = (): Partial<Filters> => { const c = sessionStorage.getItem('rinkside:open-cat'); sessionStorage.removeItem('rinkside:open-cat'); return c ? { cat: c as Category } : {}; };

/** Open the library on one kind of drill, keeping the coach's other filters. */
export function openLibrary(cat: Category) {
  const f = loadFilters();
  if (f) sessionStorage.setItem(FILTER_KEY, JSON.stringify({ ...f, q: '', cat }));
  else sessionStorage.setItem('rinkside:open-cat', cat);
  go('drills');
}

export function DrillBrowser({ onPick, initial, pickLabel, persist }: { onPick?: (d: Drill) => void; initial?: Partial<Filters>; pickLabel?: string; persist?: boolean }) {
  const store = useStore();
  const groupSize = store.data.settings.groupSize ?? 0;
  const [f, setF] = useState<Filters>(() => (persist && loadFilters()) || { ...NO_FILTERS, players: groupSize, goalies: store.data.settings.goalies ?? -1, ...(persist ? firstCat() : {}), ...initial });
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<number | null>(null);
  useEffect(() => { if (persist) sessionStorage.setItem(FILTER_KEY, JSON.stringify(f)); }, [f, persist]);
  const active = (f.age !== 'all' ? 1 : 0) + (f.ice !== 'all' ? 1 : 0) + (f.players ? 1 : 0) + (f.goalies >= 0 ? 1 : 0) + (f.level !== 'all' ? 1 : 0) + (f.only !== 'all' ? 1 : 0);
  const list = useMemo(() => ((found) => (f.q.trim() ? found : sortForGroup(found, f.players, f.goalies, store.history, f.age === 'all' ? store.data.settings.defaultAge : f.age)))(filterDrills(store.drills, f, store.data.favorites, store.history)).map((d) => drawnFor(d, f.players)).map((d) => (f.ice === 'all' ? d : placed(d, f.ice))), [store.drills, f, store.data.favorites, store.history, store.data.settings.defaultAge]);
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
          <Icon name="sliders" size={18} />Filters{active ? <span className="badge">{active}</span> : null}
        </button>
        <div className="filter-selects">
        <select value={f.age} onChange={(e) => set('age', e.target.value as Filters['age'])} aria-label="Age">
          <option value="all">All ages</option>
          {AGE_GROUPS.map((a) => <option key={a} value={a}>{ageName(a)}</option>)}
        </select>
        <select value={f.ice} onChange={(e) => set('ice', e.target.value as Filters['ice'])} aria-label="Ice">
          <option value="all">Any ice</option>
          {(Object.keys(VIEWS) as IceArea[]).map((a) => <option key={a} value={a}>{a === 'half' ? 'Fits half ice' : a === 'zone' ? 'Fits one zone' : VIEWS[a].label}</option>)}
        </select>
        <select value={f.players} onChange={(e) => set('players', Number(e.target.value))} aria-label="Players available">
          <option value={0}>Any group size</option>
          {[...new Set([1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, groupSize, f.players].filter(Boolean))].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} skater{n === 1 ? '' : 's'}</option>)}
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
        </div>
      </div>
      <div className="chips cat-chips">
        <button className={'chip' + (f.cat === 'all' ? ' on' : '')} onClick={() => set('cat', 'all')}>All</button>
        {CATEGORIES.filter((c) => f.cat === c.id || store.drills.some((d) => d.category === c.id)).map((c) => (
          <button key={c.id} className={'chip' + (f.cat === c.id ? ' on' : '')} onClick={() => set('cat', c.id)}>{c.label}</button>
        ))}
      </div>
      <p className="muted count">{list.length} drill{list.length === 1 ? '' : 's'}{f.players || f.goalies >= 0 ? ` that work with ${f.players ? `${f.players} skater${f.players === 1 ? '' : 's'}` : ''}${f.players && f.goalies >= 0 ? ' and ' : ''}${f.goalies === 0 ? 'no goalie' : f.goalies === 1 ? 'a goalie' : f.goalies === 2 ? '2 goalies' : ''}${f.q.trim() ? '' : ', best fits first'}` : ''}{active > 0 && <button className="clear-filters" onClick={() => setF((x) => ({ ...NO_FILTERS, q: x.q, cat: x.cat }))}>Clear filters</button>}</p>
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
                    {f.players > 0 && bothEnds(d, f.players, 'full', f.goalies < 0 ? undefined : f.goalies) && <Tag>Both ends</Tag>}
                    {!isBank(d) && <Tag>Mine</Tag>}
                  </div>
                  <span className="drill-facts">{ageRange(d)} · {d.minutes} min{f.players ? '' : ` · ${d.players.min === d.players.max ? d.players.min : `${d.players.min}–${d.players.max}`} skaters`}{d.goalies ? (d.noGoalie ? '' : ' · needs a goalie') : ''}</span>
                  <RunMark r={store.history.get(d.id)} />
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

/** What this coach already knows about the drill, right on the card. */
function RunMark({ r }: { r?: DrillRecord }) {
  if (!r) return null;
  const net = r.hits - r.flops;
  return (
    <span className={'run-mark' + (net > 0 ? ' good' : net < 0 ? ' bad' : '')}>
      {net > 0 ? 'They loved it' : net < 0 ? 'Fell flat' : `Run ${r.runs === 1 ? 'once' : `${r.runs} times`}`} · {fmtDate(r.last).replace(/^\w+,?\s/, '')}
    </span>
  );
}

export function DrillsScreen() {
  const store = useStore();
  const [board, setBoard] = useState(false);
  // Opened the editor and drew nothing? Don't leave a blank drill behind.
  useEffect(() => { store.data.customDrills.filter(isUntouched).forEach((d) => store.deleteDrill(d.id)); }, [store.ready]);
  return (
    <div className="page">
      <div className="page-head">
        <h1>Drills</h1>
        <div className="head-actions">
          <button className="btn btn-ghost" onClick={() => setBoard(true)} aria-label="Whiteboard"><Icon name="marker" /><span className="hide-sm">Whiteboard</span></button>
          <button className="btn btn-primary" onClick={() => { const d = blankDrill(store.data.settings.goalies ?? 1, store.data.settings.defaultAge); store.saveDrill(d); go(`drill/${d.id}/edit`); }}>
            <Icon name="plus" />Draw a drill
          </button>
        </div>
      </div>
      <DrillBrowser persist />
      {board && <ShowBoard accent={store.data.settings.accent} onClose={() => setBoard(false)} />}
    </div>
  );
}
