import type { IceArea } from './types.ts';

// NHL-standard sheet in feet. Youth rinks vary; the drawing is a reference, not a survey.
export const RINK = {
  w: 200,
  h: 85,
  corner: 28,
  goalLine: [11, 189],
  blue: [75, 125],
  red: 100,
  zoneDots: [
    [31, 20.5], [31, 64.5], [169, 20.5], [169, 64.5],
  ] as [number, number][],
  neutralDots: [
    [80, 20.5], [80, 64.5], [120, 20.5], [120, 64.5],
  ] as [number, number][],
  circleR: 15,
};

export const VIEWS: Record<IceArea, { x0: number; x1: number; label: string }> = {
  full: { x0: 0, x1: 200, label: 'Full ice' },
  half: { x0: 100, x1: 200, label: 'Half ice' },
  zone: { x0: 125, x1: 200, label: 'One zone' },
  neutral: { x0: 75, x1: 125, label: 'Neutral zone' },
};

export function viewBox(area: IceArea, pad = 3): string {
  const v = VIEWS[area];
  return `${v.x0 - pad} ${-pad} ${v.x1 - v.x0 + pad * 2} ${RINK.h + pad * 2}`;
}

export function aspect(area: IceArea, pad = 3): number {
  const v = VIEWS[area];
  return (RINK.h + pad * 2) / (v.x1 - v.x0 + pad * 2);
}

/** Is (x, y) on the ice, at least `margin` feet inside the boards (rounded corners included)? */
export function insideRink(x: number, y: number, margin = 0): boolean {
  const r = RINK.corner;
  if (x < margin || x > RINK.w - margin || y < margin || y > RINK.h - margin) return false;
  const cx = x < r ? r : x > RINK.w - r ? RINK.w - r : x;
  const cy = y < r ? r : y > RINK.h - r ? RINK.h - r : y;
  if (cx === x || cy === y) return true;
  return Math.hypot(x - cx, y - cy) <= r - margin;
}

export function insideView(area: IceArea, x: number, slack = 2): boolean {
  const v = VIEWS[area];
  return x >= v.x0 - slack && x <= v.x1 + slack;
}
