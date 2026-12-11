import type { Drill, Plan } from '../model/types.ts';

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
  return JSON.parse(await inflate(fromB64Url(s))) as Payload;
}

export async function shareLink(p: Payload): Promise<string> {
  const base = window.location.href.split('#')[0];
  return `${base}#/import/${await encodePayload(p)}`;
}

export function isLocalHost(): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) || window.location.protocol === 'file:';
}
