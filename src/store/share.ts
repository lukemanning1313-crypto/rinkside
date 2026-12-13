import type { Drill, Plan } from '../model/types.ts';
import { cleanDrill, cleanPlan } from './clean.ts';

// Sharing without a server: the plan (and any custom drills it uses) travels inside the link itself,
// compressed. Bank drills travel by id because every copy of the app already has them.

export type Payload = { kind: 'plan'; plan: Plan; drills: Drill[] } | { kind: 'drill'; drill: Drill };

async function deflate(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function inflate(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return await new Response(stream).text();
}

function toB64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64Url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export async function encodePayload(p: Payload): Promise<string> {
  return toB64Url(await deflate(JSON.stringify(p)));
}

export async function decodePayload(s: string): Promise<Payload> {
  const p = JSON.parse(await inflate(fromB64Url(s))) as Payload;
  if (p.kind === 'drill') return { kind: 'drill', drill: cleanDrill(p.drill) };
  if (p.kind === 'plan') return { kind: 'plan', plan: cleanPlan(p.plan), drills: (Array.isArray(p.drills) ? p.drills : []).map(cleanDrill) };
  throw new Error('not one of ours');
}

/** What goes in a link: the practice, not how it went. Reviews and ratings stay with the coach who made them. */
export function forSharing(p: Payload): Payload {
  if (p.kind === 'drill') return { kind: 'drill', drill: tidy(p.drill) };
  const { review: _r, reviewedAt: _a, cancelled: _c, seasonId: _s, ...plan } = p.plan;
  return {
    kind: 'plan',
    plan: { ...plan, items: plan.items.map(({ rating: _x, stationRatings: _y, ...i }) => i) },
    drills: [...new Map(p.drills.map((d) => [d.id, tidy(d)])).values()],
  };
}

/** Hand-drawn points carry a dozen decimals; a tenth of a foot is plenty, and the QR code stays easy to scan. */
const tidy = (d: Drill): Drill => JSON.parse(JSON.stringify({ ...d, removed: undefined, photo: undefined }, (_k, v) => (typeof v === 'number' ? Math.round(v * 10) / 10 : v))) as Drill;

/** A practice that's already here keeps its own review and ratings when a newer copy arrives. */
export function mergeShared(incoming: Plan, mine?: Plan): Plan {
  if (!mine) return incoming;
  return {
    ...incoming, review: mine.review, reviewedAt: mine.reviewedAt, seasonId: mine.seasonId,
    items: incoming.items.map((i) => { const old = mine.items.find((x) => x.id === i.id && x.drillId === i.drillId); return old ? { ...i, rating: old.rating, stationRatings: old.stationRatings } : i; }),
  };
}

const sorted = (x: unknown): unknown => (Array.isArray(x) ? x.map(sorted) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, sorted(v)])) : x);
const same = (a: object, b: object) => JSON.stringify(sorted({ ...a, updatedAt: 0, source: '' })) === JSON.stringify(sorted({ ...b, updatedAt: 0, source: '' }));

/** Does this device already have what's in the link? "changed" = it's here, but the coach has worked on it since. */
export function compareShared(p: Payload, plans: Plan[], custom: Drill[]): 'new' | 'same' | 'changed' {
  const drills = p.kind === 'drill' ? [p.drill] : p.drills;
  const here = drills.map((d) => [d, custom.find((x) => x.id === d.id)] as const).filter((x): x is readonly [Drill, Drill] => !!x[1]);
  const drillsSame = here.every(([d, mine]) => same(d, tidy(mine)));
  if (p.kind === 'drill') return !here.length ? 'new' : drillsSame ? 'same' : 'changed';
  const mine = plans.find((x) => x.id === p.plan.id);
  if (!mine) return drillsSame ? 'new' : 'changed';
  const a = forSharing({ kind: 'plan', plan: mine, drills: [] }) as Extract<Payload, { kind: 'plan' }>;
  const b = forSharing({ kind: 'plan', plan: p.plan, drills: [] }) as Extract<Payload, { kind: 'plan' }>;
  return drillsSame && same(a.plan, b.plan) ? 'same' : 'changed';
}

/** The part after #/import/ in a link someone pasted, if it is one of ours. */
export const linkPayload = (text: string): string | undefined => /#\/import\/([\w-]{20,})/.exec(text)?.[1];

export async function shareLink(p: Payload): Promise<string> {
  const base = window.location.href.split('#')[0];
  return `${base}#/import/${await encodePayload(forSharing(p))}`;
}

export function isLocalHost(): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) || window.location.protocol === 'file:';
}

/** Hand the coach a file. On a phone or iPad that's the share sheet (AirDrop, Files, Messages); on a computer it downloads. False if they backed out. */
export async function saveFile(file: File): Promise<boolean> {
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch { return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return true;
}
