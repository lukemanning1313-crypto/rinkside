import { useMemo, useState } from 'react';
import type { AgeGroup, Category, Drill, IceArea } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES } from '../model/types.ts';
import { VIEWS } from '../model/rink.ts';
import { useStore, isBank } from '../store/store.tsx';
import { go } from '../store/router.ts';
import { Icon } from '../components/Icon.tsx';
import { CatTag, DrillThumb, Empty, Tag, ageRange } from '../components/ui.tsx';
import { blankDrill } from './DrillScreen.tsx';

export interface Filters {
  q: string;
  cat: Category | 'all';
  age: AgeGroup | 'all';
  ice: IceArea | 'all';
  players: number;
  only: 'all' | 'favorites' | 'mine';
}

export const NO_FILTERS: Filters = { q: '', cat: 'all', age: 'all', ice: 'all', players: 0, only: 'all' };

export function filterDrills(drills: Drill[], f: Filters, favorites: string[]): Drill[] {
  const q = f.q.trim().toLowerCase();
  return drills.filter((d) => {
    if (f.cat !== 'all' && d.category !== f.cat) return false;
    if (f.age !== 'all' && !d.ages.includes(f.age)) return false;
    if (f.ice !== 'all' && d.ice !== f.ice) return false;
    if (f.players && d.players.min > f.players) return false;
    if (f.only === 'favorites' && !favorites.includes(d.id)) return false;
    if (f.only === 'mine' && isBank(d)) return false;
    if (q && !(d.name + ' ' + d.summary + ' ' + d.tags.join(' ')).toLowerCase().includes(q)) return false;
    return true;
  });
}

export function DrillBrowser({ onPick, initial, pickLabel }: { onPick?: (d: Drill) => void; initial?: Partial<Filters>; pickLabel?: string }) {
  const store = useStore();
  const [f, setF] = useState<Filters>({ ...NO_FILTERS, ...initial });
  const [open, setOpen] = useState(false);
  const active = (f.age !== 'all' ? 1 : 0) + (f.ice !== 'all' ? 1 : 0) + (f.players ? 1 : 0) + (f.only !== 'all' ? 1 : 0);
  const list = useMemo(() => filterDrills(store.drills, f, store.data.favorites), [store.drills, f, store.data.favorites]);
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
          {[3, 4, 5, 6, 8, 10, 12, 15, 20].map((n) => <option key={n} value={n}>Works with {n}</option>)}
        </select>
        <select value={f.only} onChange={(e) => set('only', e.target.value as Filters['only'])} aria-label="Show">
          <option value="all">All drills</option>
          <option value="favorites">Favorites</option>
          <option value="mine">My drills</option>
        </select>
        {active > 0 && <button className="btn btn-ghost btn-sm clear-filters" onClick={() => setF((x) => ({ ...NO_FILTERS, q: x.q, cat: x.cat }))}>Clear</button>}
        </div>
      </div>
      <div className="chips cat-chips">
        <button className={'chip' + (f.cat === 'all' ? ' on' : '')} onClick={() => set('cat', 'all')}>All</button>
        {CATEGORIES.map((c) => (
          <button key={c.id} className={'chip' + (f.cat === c.id ? ' on' : '')} onClick={() => set('cat', c.id)}>{c.label}</button>
        ))}
      </div>
      <p className="muted count">{list.length} drill{list.length === 1 ? '' : 's'}</p>
      {list.length === 0 ? (
        <Empty title="No drills match">Loosen a filter, or draw your own.</Empty>
      ) : (
        <div className="drill-grid">
          {list.map((d) => (
            <article key={d.id} className="drill-card">
              <button className="drill-card-main" onClick={() => (onPick ? onPick(d) : go(`drill/${d.id}`))}>
                <DrillThumb drill={d} accent={accent} />
                <div className="drill-card-body">
                  <div className="drill-card-title">
                    <h3>{d.name}</h3>
                    {store.data.favorites.includes(d.id) && <span className="fav-dot" aria-label="Favorite"><Icon name="star" size={14} filled /></span>}
                  </div>
                  <div className="meta-row">
                    <CatTag c={d.category} />
                    <Tag>{ageRange(d)}</Tag>
                    <Tag>{d.minutes}′</Tag>
                    {!isBank(d) && <Tag>Mine</Tag>}
                  </div>
                </div>
              </button>
              {onPick && (
                <div className="drill-card-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => window.open(`#/drill/${d.id}`, '_blank')}>Preview</button>
                  <button className="btn btn-primary btn-sm" onClick={() => onPick(d)}><Icon name="plus" size={16} />{pickLabel ?? 'Add'}</button>
                </div>
              )}
            </article>
          ))}
        </div>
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
      <DrillBrowser />
    </div>
  );
}
