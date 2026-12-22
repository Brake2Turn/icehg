import { describe, expect, it } from 'vitest';
import { ViewFolder, simulate, type GameResult } from '../../../engine';
import { eventDb } from '../../../events';
import { makeCast } from '../../../engine/analysis/stats';
import { dist, R_ARENA } from './geometry';
import { motionParams, positionAt } from './positions';
import { buildTimeline } from './timeline';

function game(n: number, seed: number): GameResult {
  return simulate({ mode: n === 24 ? 'classic' : 'custom', pace: 'standard', seed, contestants: makeCast(n) }, eventDb);
}

const M = motionParams(1, 'standard', false);

describe('arena positions', () => {
  const g = game(24, 4242);
  const tl = buildTimeline(g.setup, g.log);

  it('keeps everyone inside the arena', () => {
    const folder = new ViewFolder(g.setup, g.log);
    for (let t = g.log[0]!.gameMinute; t <= g.endMinute; t += 37) {
      const v = folder.at(t);
      for (const id of tl.ids) {
        const p = positionAt(tl, v, id, t, M);
        expect(Math.hypot(p.x, p.y)).toBeLessThan(R_ARENA);
      }
    }
  });

  it('never moves the dead', () => {
    const end = new ViewFolder(g.setup, g.log).at(g.endMinute);
    const dead = tl.ids.filter((id) => !end.contestants[id]!.alive);
    expect(dead.length).toBe(23);
    for (const id of dead) {
      const died = end.contestants[id]!.deathMinute!;
      const a = positionAt(tl, end, id, died + 1, M);
      const b = positionAt(tl, end, id, g.endMinute, M);
      expect(dist(a, b)).toBe(0);
    }
  });

  it('walks people to each meeting before it appears', () => {
    const folder = new ViewFolder(g.setup, g.log);
    let checked = 0;
    for (const e of tl.events) {
      if (e.participants.length !== 2 || !tl.meets[e.participants[0]!]!.includes(e)) continue;
      const before = e.gameMinute - M.lead;
      const vb = folder.at(before);
      const [a, b] = e.participants as [string, string];
      // Skip people still mid-walk or mid-meeting when the lead-in starts.
      const apart = dist(positionAt(tl, vb, a, before, M), positionAt(tl, vb, b, before, M));
      const ve = folder.at(e.gameMinute);
      const together = dist(positionAt(tl, ve, a, e.gameMinute, M), positionAt(tl, ve, b, e.gameMinute, M));
      expect(together).toBeLessThanOrEqual(24.5);
      // Never further apart than the meeting spacing (people already standing close together stay close).
      expect(together).toBeLessThanOrEqual(Math.max(apart, 24) + 1e-6);
      checked++;
      if (checked > 120) break;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('shows someone between zones halfway through a walk', () => {
    const folder = new ViewFolder(g.setup, g.log);
    const id = tl.ids.find((x) => tl.journeys[x]!.length > 1)!;
    const j = tl.journeys[id]![1]!;
    const mid = (j.depart + j.arrive) / 2;
    const v = folder.at(mid);
    const p = positionAt(tl, v, id, mid, { lead: 0, hold: 0, relax: 0 });
    const start = positionAt(tl, folder.at(j.depart), id, j.depart, { lead: 0, hold: 0, relax: 0 });
    const endP = positionAt(tl, folder.at(j.arrive), id, j.arrive, { lead: 0, hold: 0, relax: 0 });
    expect(dist(p, start)).toBeGreaterThan(5);
    expect(dist(p, endP)).toBeGreaterThan(5);
  });

  it('converts lead time to game minutes and keeps it under a tick', () => {
    expect(motionParams(1, 'standard', false).lead).toBeCloseTo(5.6, 5);
    expect(motionParams(10, 'quick', false).lead).toBeLessThan(15);
    expect(motionParams(1, 'realtime', false).lead).toBeLessThan(0.1);
    expect(motionParams(5, 'standard', true).lead).toBe(0);
  });
});

describe('arena positions over many games', () => {
  it('has everyone at their meeting when it appears, even when meetings come close together', () => {
    for (const seed of [4242, 7, 99, 2026]) {
      const g = game(24, seed);
      const tl = buildTimeline(g.setup, g.log);
      const folder = new ViewFolder(g.setup, g.log);
      for (const speed of [0.5, 1, 4]) {
        const m = motionParams(speed, 'standard', false);
        for (const e of tl.events) {
          if (e.participants.length !== 2 || !tl.meets[e.participants[0]!]!.includes(e)) continue;
          const v = folder.at(e.gameMinute);
          const [a, b] = e.participants as [string, string];
          expect(dist(positionAt(tl, v, a, e.gameMinute, m), positionAt(tl, v, b, e.gameMinute, m))).toBeLessThanOrEqual(24.5);
        }
      }
    }
  });
});
