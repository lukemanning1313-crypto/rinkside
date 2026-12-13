import type { Category, Drill, IceArea, Level, LineKind, ObjectKind, P, Plan, PlanItem, TokenKind } from '../model/types.ts';
import { AGE_GROUPS, CATEGORIES, LEVELS } from '../model/types.ts';

// A link or a backup file can come from anywhere. Before it's drawn or saved, every position has to be a number,
// every kind one we know, and every list a list. Otherwise a bad link could break the library, or worse.

const num = (v: unknown, or = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : or);
const str = (v: unknown, or = ''): string => (typeof v === 'string' ? v : or);
const opt = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
const rows = (v: unknown): any[] => list(v).filter((x) => x && typeof x === 'object');
const texts = (v: unknown): string[] => list(v).filter((x) => typeof x === 'string');
const oneOf = <T extends string>(all: readonly T[], v: unknown, or: T): T => (all.includes(v as T) ? (v as T) : or);

const ICE: IceArea[] = ['full', 'half', 'zone', 'neutral'];
const TOKENS: TokenKind[] = ['player', 'opponent', 'goalie', 'coach'];
const OBJECTS: ObjectKind[] = ['puck', 'cone', 'net', 'tire', 'pucks'];
const LINES: LineKind[] = ['skate', 'carry', 'backward', 'pass', 'shot'];

export function cleanDrill(d: Drill): Drill {
  if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !d.id) throw new Error('not a drill');
  const steps = texts(d.steps);
  const g = d.game && typeof d.game === 'object' ? d.game : undefined;
  return {
    ...d,
    name: str(d.name, 'Drill'), summary: str(d.summary),
    category: oneOf<Category>(CATEGORIES.map((c) => c.id), d.category, 'puck-skills'),
    ages: list(d.ages).filter((a) => AGE_GROUPS.includes(a)),
    level: oneOf<Level>(LEVELS.map((l) => l.id), d.level, 'core'),
    minutes: num(d.minutes, 10), ice: oneOf(ICE, d.ice, 'half'),
    players: { min: num(d.players?.min, 1), max: num(d.players?.max, 20) }, goalies: num(d.goalies),
    noGoalie: opt(d.noGoalie), why: opt(d.why), link: opt(d.link), photo: opt(d.photo),
    equipment: texts(d.equipment), coachingPoints: texts(d.coachingPoints), progressions: texts(d.progressions), tags: texts(d.tags),
    steps: steps.length ? steps : ['Step 1'],
    tokens: rows(d.tokens).filter((t) => TOKENS.includes(t.kind)).map((t) => ({ ...t, id: str(t.id), label: str(t.label), x: num(t.x), y: num(t.y) })),
    objects: rows(d.objects).filter((o) => OBJECTS.includes(o.kind)).map((o) => ({ ...o, id: str(o.id), x: num(o.x), y: num(o.y), rot: o.rot === undefined || o.rot === null ? undefined : num(o.rot) })),
    lines: rows(d.lines).filter((l) => LINES.includes(l.kind)).map((l) => ({
      ...l, id: str(l.id), step: num(l.step), actor: opt(l.actor), puck: opt(l.puck), delay: typeof l.delay === 'number' ? num(l.delay) : undefined,
      pts: list(l.pts).filter(Array.isArray).map((p): P => [num(p[0]), num(p[1])]),
    })).filter((l) => l.pts.length > 1),
    game: g && { ...g, teams: str(g.teams), area: str(g.area), scoring: str(g.scoring), rounds: str(g.rounds), constraints: texts(g.constraints), twist: opt(g.twist) },
  };
}

export function cleanPlan(p: Plan): Plan {
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(str(p.date))) throw new Error('not a practice');
  return {
    ...p,
    name: str(p.name, 'Practice'), start: /^\d\d:\d\d$/.test(str(p.start)) ? p.start : '17:00', focus: str(p.focus),
    age: oneOf(AGE_GROUPS, p.age, '12U'), ice: oneOf(ICE, p.ice, 'half'), players: num(p.players, 8),
    goalies: typeof p.goalies === 'number' ? num(p.goalies) : undefined, notes: opt(p.notes), review: opt(p.review), updatedAt: num(p.updatedAt),
    items: rows(p.items).filter((i) => typeof i.drillId === 'string').map((i): PlanItem => ({
      ...i, id: str(i.id, i.drillId), minutes: num(i.minutes, 8), notes: opt(i.notes), stations: Array.isArray(i.stations) ? texts(i.stations) : undefined,
      leads: Array.isArray(i.leads) ? (i.leads.map(opt) as string[]) : undefined,
    })),
  };
}
