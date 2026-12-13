import { useStore } from './store/store.tsx';
import { go, useRoute } from './store/router.ts';
import type { Route } from './store/router.ts';
import { Icon } from './components/Icon.tsx';
import { ToastHost } from './components/ui.tsx';
import { PlansScreen } from './screens/PlansScreen.tsx';
import { PlanScreen } from './screens/PlanScreen.tsx';
import { DrillsScreen } from './screens/DrillsScreen.tsx';
import { DrillScreen } from './screens/DrillScreen.tsx';
import { RunScreen } from './screens/RunScreen.tsx';
import { PrintScreen } from './screens/PrintScreen.tsx';
import { ImportScreen, NotesScreen, RosterScreen, SettingsScreen } from './screens/ModuleScreens.tsx';
import { SeasonScreen } from './screens/SeasonScreen.tsx';

function tabOf(r: Route): string {
  if (r.name === 'plans' || r.name === 'plan') return 'plans';
  if (r.name === 'drills' || r.name === 'drill') return 'drills';
  return r.name;
}

export function App() {
  const route = useRoute();
  const { data, ready } = useStore();
  const m = data.settings.modules;
  const tabs = [
    { id: 'plans', label: 'Practices', icon: 'list' },
    { id: 'season', label: 'Season', icon: 'calendar' },
    { id: 'drills', label: 'Drills', icon: 'rink' },
    ...(m.roster ? [{ id: 'roster', label: 'Roster', icon: 'users' }] : []),
    ...(m.notes ? [{ id: 'notes', label: 'Notes', icon: 'notes' }] : []),
    { id: 'settings', label: 'Settings', icon: 'settings' },
  ];
  const active = tabOf(route);
  const chromeless = route.name === 'run' || route.name === 'print';

  let screen;
  switch (route.name) {
    case 'plans': screen = <PlansScreen />; break;
    case 'plan': screen = <PlanScreen id={route.id} />; break;
    case 'drills': screen = <DrillsScreen />; break;
    case 'drill': screen = <DrillScreen id={route.id} edit={route.edit} />; break;
    case 'run': screen = <RunScreen id={route.id} />; break;
    case 'print': screen = <PrintScreen id={route.id} />; break;
    case 'settings': screen = <SettingsScreen />; break;
    case 'roster': screen = <RosterScreen />; break;
    case 'season': screen = <SeasonScreen />; break;
    case 'notes': screen = <NotesScreen />; break;
    case 'import': screen = <ImportScreen payload={route.payload} />; break;
  }

  if (chromeless) return <>{ready && screen}<ToastHost /></>;

  return (
    <div className="shell">
      <header className="topbar">
        <button className="brand" onClick={() => go('plans')} aria-label="Rinkside home">
          <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true"><rect x="1" y="1" width="28" height="28" rx="8" fill="#1D2433" /><rect x="9" y="6" width="2.5" height="18" fill="var(--accent)" /><rect x="18.5" y="6" width="2.5" height="18" fill="var(--accent)" /><rect x="14" y="6" width="2" height="18" fill="#D7263D" /></svg>
          <span>RINKSIDE</span>
        </button>
        <nav className="tabs-top" aria-label="Main">
          {tabs.map((t) => (
            <a key={t.id} href={`#/${t.id}`} className={t.id === active ? 'on' : ''} aria-current={t.id === active ? 'page' : undefined}>{t.label}</a>
          ))}
        </nav>
        <span className="team-pill">{data.settings.teamName}</span>
      </header>
      <main className="main">{ready && screen}</main>
      <nav className="tabs-bottom" aria-label="Main">
        {tabs.map((t) => (
          <a key={t.id} href={`#/${t.id}`} className={t.id === active ? 'on' : ''} aria-current={t.id === active ? 'page' : undefined}>
            <Icon name={t.icon} size={22} />
            <span>{t.label}</span>
          </a>
        ))}
      </nav>
      <ToastHost />
    </div>
  );
}
