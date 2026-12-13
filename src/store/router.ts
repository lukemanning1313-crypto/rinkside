import { useEffect, useState } from 'react';

// Hash routes so the app works from any static host and from a file on the iPad.
export type Route =
  | { name: 'plans' }
  | { name: 'calendar' }
  | { name: 'plan'; id: string }
  | { name: 'drills' }
  | { name: 'drill'; id: string; edit?: boolean }
  | { name: 'run'; id: string }
  | { name: 'print'; id: string }
  | { name: 'settings' }
  | { name: 'roster' }
  | { name: 'season' }
  | { name: 'seasonprint'; id: string }
  | { name: 'notes' }
  | { name: 'import'; payload: string };

export function parse(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  const [a, b, c] = h.split('/');
  switch (a) {
    case 'plan': return b ? { name: 'plan', id: b } : { name: 'plans' };
    case 'calendar': return { name: 'calendar' };
    case 'drills': return { name: 'drills' };
    case 'drill': return b ? { name: 'drill', id: b, edit: c === 'edit' } : { name: 'drills' };
    case 'run': return b ? { name: 'run', id: b } : { name: 'plans' };
    case 'print': return b ? { name: 'print', id: b } : { name: 'plans' };
    case 'settings': return { name: 'settings' };
    case 'roster': return { name: 'roster' };
    case 'season': return b === 'print' && c ? { name: 'seasonprint', id: c } : { name: 'season' };
    case 'notes': return { name: 'notes' };
    case 'import': return { name: 'import', payload: h.slice('import/'.length) };
    default: return { name: 'plans' };
  }
}

export function go(path: string) {
  window.location.hash = '#/' + path.replace(/^\//, '');
}

export function useRoute(): Route {
  const [r, setR] = useState<Route>(() => parse(window.location.hash));
  useEffect(() => {
    const on = () => {
      setR(parse(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return r;
}
