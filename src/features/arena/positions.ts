// Where each contestant is drawn at a given game minute (§7). Pure functions, so they can be tested:
// - at rest: their own spot in their zone, or around their alliance's spot
// - travelling: walking between zones (along the ring, or straight via the Cornucopia)
// - before a meeting: walking to meet the others, arriving as the event appears; then lingering, then drifting back
// - dead: frozen where they died
import { GAME_MIN_PER_SEC, TICK_MIN } from '../../../engine/tuning';
import type { EventEntry, Pace, ViewState, ZoneId } from '../../../engine';
import { easeInOut, hash32, lerpVec, pedestal, polar, rand01, smoothstep, travelPoint, zonePoint, type Vec } from './geometry';
import { lastAtOrBefore, type Timeline } from './timeline';

/** All in game minutes. */
export type MotionParams = { lead: number; hold: number; relax: number };

/**
 * How far ahead people start walking to an event, how long they stay together, and how long they take to drift apart.
 * Set in real seconds (§7: start ~3 s early) and converted to game minutes for the current pace and speed.
 * Shorter in real time at higher speeds, and never longer than a tick so meetings don't blur together.
 */
export function motionParams(speed: number, pace: Pace, reducedMotion: boolean): MotionParams {
  if (reducedMotion) return { lead: 0, hold: 0, relax: 0 };
  const gps = GAME_MIN_PER_SEC[pace] * Math.max(speed, 0.1);
  const k = 1 / Math.sqrt(Math.max(1, speed));
  const cap = TICK_MIN * 0.9;
  return { lead: Math.min(cap, 2.8 * k * gps), hold: Math.min(cap, 2.2 * k * gps), relax: Math.min(cap, 1.4 * k * gps) };
}

/** Where someone rests in a zone. `stint` is the minute they arrived (null = never moved yet). */
export function restSpot(tl: Timeline, view: ViewState, id: string, zone: ZoneId, stint: number | null): Vec {
  if (stint === null && zone === 'cornucopia') return pedestal(tl.order[id] ?? 0, tl.ids.length);
  const c = view.contestants[id];
  const g = c?.groupId ? view.groups[c.groupId] : undefined;
  if (g && g.members.length > 1) {
    const anchor = zonePoint(zone, hash32(`${g.id}|${zone}`));
    const n = g.members.length;
    const k = Math.max(0, g.members.indexOf(id));
    const spin = rand01(hash32(g.id), 3) * Math.PI * 2;
    const off = polar(13 + 3 * n, spin + (k * Math.PI * 2) / n);
    return { x: anchor.x + off.x, y: anchor.y + off.y };
  }
  return zonePoint(zone, hash32(`${id}|${zone}|${stint ?? 0}`));
}

/** Position ignoring meetings: resting, or walking between zones. */
export function basePosition(tl: Timeline, view: ViewState, id: string, t: number): Vec {
  const js = tl.journeys[id] ?? [];
  const i = lastAtOrBefore(js, t, (j) => j.depart);
  if (i < 0) return restSpot(tl, view, id, 'cornucopia', null);
  const j = js[i]!;
  if (t < j.arrive) {
    const prevStint = i > 0 ? js[i - 1]!.arrive : null;
    const a = restSpot(tl, view, id, j.from, prevStint);
    const b = restSpot(tl, view, id, j.to, j.arrive);
    return travelPoint(a, b, j.from, j.to, easeInOut((t - j.depart) / Math.max(1, j.arrive - j.depart)));
  }
  return restSpot(tl, view, id, j.to, j.arrive);
}

export type SlotCache = Map<number, Map<string, Vec>>;

/** Where each participant stands for a meeting: around the middle of where they all were. */
export function meetSlots(tl: Timeline, view: ViewState, e: EventEntry, cache?: SlotCache): Map<string, Vec> {
  const hit = cache?.get(e.seq);
  if (hit) return hit;
  const ids = e.participants;
  const bases = ids.map((p) => basePosition(tl, view, p, e.gameMinute));
  const c = bases.reduce((a, b) => ({ x: a.x + b.x / bases.length, y: a.y + b.y / bases.length }), { x: 0, y: 0 });
  const out = new Map<string, Vec>();
  if (ids.length === 2) {
    let dx = bases[0]!.x - bases[1]!.x;
    let dy = bases[0]!.y - bases[1]!.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) {
      dx = 1;
      dy = 0;
    } else {
      dx /= d;
      dy /= d;
    }
    out.set(ids[0]!, { x: c.x + dx * 12, y: c.y + dy * 12 });
    out.set(ids[1]!, { x: c.x - dx * 12, y: c.y - dy * 12 });
  } else {
    const spin = rand01(e.seq, 7) * Math.PI * 2;
    ids.forEach((id, k) => {
      const off = polar(12 + 2.5 * ids.length, spin + (k * Math.PI * 2) / ids.length);
      out.set(id, { x: c.x + off.x, y: c.y + off.y });
    });
  }
  cache?.set(e.seq, out);
  return out;
}

/** Where to draw someone at game minute t (before wander and spacing, which are cosmetic). */
export function positionAt(tl: Timeline, view: ViewState, id: string, t: number, m: MotionParams, cache?: SlotCache): Vec {
  const c = view.contestants[id];
  // The dead never move: everything is worked out at the moment they died.
  if (c && !c.alive && c.deathMinute !== null && t > c.deathMinute) t = c.deathMinute;
  let p = basePosition(tl, view, id, t);
  if (m.lead <= 0 && m.hold <= 0) return p; // reduced motion: no walking to meetings
  const list = tl.meets[id] ?? [];
  const i = lastAtOrBefore(list, t, (e) => e.gameMinute);
  const prev = i >= 0 ? list[i]! : null;
  const next = i + 1 < list.length ? list[i + 1]! : null;
  // Two meetings close together: finish the first one, then walk straight on to the next.
  const gap = prev && next ? next.gameMinute - prev.gameMinute : Infinity;
  const hold = Math.min(m.hold, gap / 2);
  const lead = Math.min(m.lead, gap - hold);
  const relax = Math.min(m.relax, Math.max(0, gap - hold - lead));
  const leadStart = next && lead > 0 ? next.gameMinute - lead : Infinity;
  if (prev) {
    // How much they're still standing at the last meeting at minute x (1 = there, 0 = back at their spot).
    const stay = (x: number) => {
      const since = x - prev.gameMinute;
      if (since <= hold) return 1;
      if (relax <= 0 || since >= hold + relax) return 0;
      return 1 - smoothstep((since - hold) / relax);
    };
    // Once they set off for the next meeting, they walk from wherever they were at that moment.
    const s = stay(Math.min(t, leadStart));
    if (s > 0) p = lerpVec(p, meetSlots(tl, view, prev, cache).get(id)!, s);
  }
  if (next && t >= leadStart) p = lerpVec(p, meetSlots(tl, view, next, cache).get(id)!, smoothstep((t - leadStart) / lead));
  return p;
}
