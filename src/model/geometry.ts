import type { P } from './types.ts';

/** Dense polyline through control points. Two points stay straight; more become a Catmull-Rom curve. */
export function smooth(pts: P[], seg = 14): P[] {
  if (pts.length < 2) return pts.slice();
  const out: P[] = [];
  if (pts.length === 2) {
    for (let k = 0; k < seg; k++) {
      const s = k / seg;
      out.push([pts[0][0] + (pts[1][0] - pts[0][0]) * s, pts[0][1] + (pts[1][1] - pts[0][1]) * s]);
    }
    out.push(pts[1]);
    return out;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? pts[i + 1];
    for (let k = 0; k < seg; k++) {
      const s = k / seg, s2 = s * s, s3 = s2 * s;
      const f = (j: 0 | 1) =>
        0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * s + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * s2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * s3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function cumLengths(D: P[]): number[] {
  const L = [0];
  for (let i = 1; i < D.length; i++) L.push(L[i - 1] + Math.hypot(D[i][0] - D[i - 1][0], D[i][1] - D[i - 1][1]));
  return L;
}

export class Sampler {
  D: P[];
  L: number[];
  total: number;
  constructor(D: P[]) {
    this.D = D;
    this.L = cumLengths(D);
    this.total = this.L[this.L.length - 1] || 0;
  }
  atDist(s: number): P {
    const { D, L } = this;
    if (D.length === 1 || this.total === 0) return D[0];
    s = Math.max(0, Math.min(this.total, s));
    let lo = 1, hi = L.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (L[mid] < s) lo = mid + 1;
      else hi = mid;
    }
    const i = lo;
    const seg = L[i] - L[i - 1] || 1;
    const f = (s - L[i - 1]) / seg;
    return [D[i - 1][0] + (D[i][0] - D[i - 1][0]) * f, D[i - 1][1] + (D[i][1] - D[i - 1][1]) * f];
  }
  at(u: number): P {
    return this.atDist(u * this.total);
  }
  /** Unit direction of travel at fraction u */
  dir(u: number): P {
    const a = this.atDist(u * this.total - 0.8);
    const b = this.atDist(u * this.total + 0.8);
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  }
  resample(step: number): P[] {
    const n = Math.max(2, Math.round(this.total / step));
    const out: P[] = [];
    for (let k = 0; k <= n; k++) out.push(this.at(k / n));
    return out;
  }
}

function normalAt(D: P[], i: number): P {
  const a = D[Math.max(0, i - 1)], b = D[Math.min(D.length - 1, i + 1)];
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
  return [-dy / l, dx / l];
}

export function offsetPath(D: P[], d: number): P[] {
  return D.map((p, i) => {
    const n = normalAt(D, i);
    return [p[0] + n[0] * d, p[1] + n[1] * d];
  });
}

export function wavyPath(D: P[], amp = 0.95, wavelength = 4): P[] {
  const S = new Sampler(D);
  const R = S.resample(0.45);
  const step = S.total / Math.max(1, R.length - 1);
  return R.map((p, i) => {
    const n = normalAt(R, i);
    const fade = Math.min(1, (R.length - 1 - i) / 6, i / 4);
    const a = Math.sin(((i * step) / wavelength) * 2 * Math.PI) * amp * fade;
    return [p[0] + n[0] * a, p[1] + n[1] * a];
  });
}

export function hashTicks(D: P[], spacing = 3.6, half = 1.5): string {
  const R = new Sampler(D).resample(spacing);
  let d = '';
  for (let i = 1; i < R.length - 1; i++) {
    const n = normalAt(R, i);
    d += `M${f(R[i][0] - n[0] * half)} ${f(R[i][1] - n[1] * half)} L${f(R[i][0] + n[0] * half)} ${f(R[i][1] + n[1] * half)} `;
  }
  return d;
}

export function trimEnd(D: P[], len: number): P[] {
  const S = new Sampler(D);
  if (S.total <= len + 0.5) return D.slice();
  const keep = D.filter((_, i) => S.L[i] <= S.total - len);
  keep.push(S.atDist(S.total - len));
  return keep;
}

/** Triangle polygon points for an arrowhead at the end of D */
export function arrowHead(D: P[], size: number): string {
  const S = new Sampler(D);
  const e = D[D.length - 1];
  const b = S.atDist(Math.max(0, S.total - size));
  const dx = e[0] - b[0], dy = e[1] - b[1], l = Math.hypot(dx, dy) || 1;
  const ux = dx / l, uy = dy / l;
  const bx = e[0] - ux * size, by = e[1] - uy * size, w = size * 0.55;
  return [e[0], e[1], bx - uy * w, by + ux * w, bx + uy * w, by - ux * w].map(f).join(' ');
}

/** Short perpendicular bar at the end of D (hard stop) */
export function stopBar(D: P[], half = 2): string {
  const S = new Sampler(D);
  const e = D[D.length - 1];
  const [ux, uy] = S.dir(1);
  return `M${f(e[0] - uy * half)} ${f(e[1] + ux * half)} L${f(e[0] + uy * half)} ${f(e[1] - ux * half)}`;
}

export function toD(D: P[]): string {
  if (!D.length) return '';
  return 'M' + D.map((p) => f(p[0]) + ' ' + f(p[1])).join(' L');
}

/** Ramer-Douglas-Peucker: turn a hand-drawn stroke into a few control points */
export function simplify(pts: P[], eps: number): P[] {
  if (pts.length < 3) return pts.slice();
  const [a, b] = [pts[0], pts[pts.length - 1]];
  let idx = -1, max = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = distToSeg(pts[i], a, b);
    if (d > max) { max = d; idx = i; }
  }
  if (max > eps) {
    const left = simplify(pts.slice(0, idx + 1), eps);
    const right = simplify(pts.slice(idx), eps);
    return left.slice(0, -1).concat(right);
  }
  return [a, b];
}

export function distToSeg(p: P, a: P, b: P): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (!l2) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

export function distToPath(p: P, D: P[]): number {
  let m = Infinity;
  for (let i = 1; i < D.length; i++) m = Math.min(m, distToSeg(p, D[i - 1], D[i]));
  return m;
}

export const dist = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function f(v: number) {
  return v.toFixed(2);
}
