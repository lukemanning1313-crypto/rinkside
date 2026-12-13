import { useMemo, useSyncExternalStore } from 'react';
import type { Drill } from '../model/types.ts';
import { flipDrill } from '../model/flip.ts';

// Which drills the coach has turned to the other wall. Card, full screen and bench all follow it; a fresh start forgets it.
const turned = new Set<string>();
const watching = new Set<() => void>();
const watch = (f: () => void) => { watching.add(f); return () => { watching.delete(f); }; };

export function turn(id: string) {
  if (!turned.delete(id)) turned.add(id);
  watching.forEach((f) => f());
}

export const useTurned = (id?: string) => useSyncExternalStore(watch, () => !!id && turned.has(id));

/** The drill the way it's being shown right now: as drawn, or off the other wall. */
export function useSide<T extends Drill | undefined>(d: T): T {
  const on = useTurned(d?.id);
  return useMemo(() => (on && d ? (flipDrill(d) as T) : d), [on, d]);
}
