// Arena geometry in world units (§7): a circle of radius R_ARENA centred on (0, 0), y pointing down.
// The Cornucopia is a plaza in the middle; the eight outer zones are wedges around it in RING order.
import { RING, type ZoneId } from '../../../engine';

export type Vec = { x: number; y: number };

export const R_ARENA = 480;
export const R_PLAZA = 150;
export const R_RING_IN = 165;
export const R_RING_OUT = 462;
/** Where tributes stand when the gong sounds. */
export const R_PEDESTAL = 136;
export const WEDGE = (Math.PI * 2) / RING.length;

export const polar = (r: number, th: number): Vec => ({ x: r * Math.cos(th), y: r * Math.sin(th) });
export const lerp = (a: number, b: number, s: number) => a + (b - a) * s;
export const lerpVec = (a: Vec, b: Vec, s: number): Vec => ({ x: lerp(a.x, b.x, s), y: lerp(a.y, b.y, s) });
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smoothstep = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
/** Ease in and out, for walking between zones. */
export const easeInOut = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(x));

/** Centre angle of an outer zone's wedge (Forest at the top, then clockwise). */
export function zoneAngle(z: ZoneId): number {
  return -Math.PI / 2 + RING.indexOf(z) * WEDGE;
}

/** FNV-1a: a stable number from a string. Display-only randomness; the engine has its own RNG. */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A stable pseudo-random number in [0, 1) for (seed, k). */
export function rand01(seed: number, k: number): number {
  let t = (seed + Math.imul(k + 1, 0x6d2b79f5)) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A spot inside a zone, chosen by `seed` (same seed, same spot). */
export function zonePoint(z: ZoneId, seed: number): Vec {
  const u = rand01(seed, 1);
  const v = rand01(seed, 2);
  if (z === 'cornucopia') return polar(55 + u * 70, v * Math.PI * 2);
  const r0 = R_RING_IN + 30;
  const r1 = R_RING_OUT - 36;
  const r = Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * u);
  return polar(r, zoneAngle(z) + (v - 0.5) * (WEDGE - 0.22));
}

export function zoneCentre(z: ZoneId): Vec {
  if (z === 'cornucopia') return { x: 0, y: 0 };
  return polar((R_RING_IN + R_RING_OUT) / 2, zoneAngle(z));
}

/** Pedestal positions around the Cornucopia at the gong. */
export function pedestal(i: number, n: number): Vec {
  return polar(R_PEDESTAL, -Math.PI / 2 + (i * Math.PI * 2) / Math.max(1, n));
}

/** A point along a walk from a to b. Walks between two outer zones follow the ring; anything via the Cornucopia goes straight. */
export function travelPoint(a: Vec, b: Vec, from: ZoneId, to: ZoneId, s: number): Vec {
  if (from !== 'cornucopia' && to !== 'cornucopia') {
    const ra = Math.hypot(a.x, a.y);
    const rb = Math.hypot(b.x, b.y);
    const ta = Math.atan2(a.y, a.x);
    let d = Math.atan2(b.y, b.x) - ta;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return polar(lerp(ra, rb, s), ta + d * s);
  }
  return lerpVec(a, b, s);
}

/** The outline of a zone (wedge or plaza), as a path on a 2D context in world units. */
export function zonePath(ctx: CanvasPath, z: ZoneId) {
  if (z === 'cornucopia') {
    ctx.moveTo(R_PLAZA, 0);
    ctx.arc(0, 0, R_PLAZA, 0, Math.PI * 2);
    return;
  }
  const a = zoneAngle(z);
  const a0 = a - WEDGE / 2;
  const a1 = a + WEDGE / 2;
  ctx.moveTo(R_PLAZA * Math.cos(a0), R_PLAZA * Math.sin(a0));
  ctx.arc(0, 0, R_ARENA, a0, a1);
  ctx.arc(0, 0, R_PLAZA, a1, a0, true);
  ctx.closePath();
}
