// Per-contestant indexes over the game log, built once per game, so the map can work out
// where everyone is at any moment without re-reading the whole log every frame.
import type { EventEntry, GameSetup, LogEntry, MidnightEntry, ZoneId } from '../../../engine';

export type Journey = { depart: number; arrive: number; from: ZoneId; to: ZoneId };

export type HazardKind = 'fire' | 'water' | 'acid' | 'fog' | 'mutts' | 'earth' | 'cold' | 'noise' | 'danger';

export type Timeline = {
  ids: string[];
  order: Record<string, number>;
  /** Every journey each contestant makes, in time order. */
  journeys: Record<string, Journey[]>;
  /** Events where two or more people meet (they walk to each other first), per contestant, in time order. */
  meets: Record<string, EventEntry[]>;
  midnights: MidnightEntry[];
  events: EventEntry[];
  /** Zones the Gamemakers have closed: when, and how (fire or flood). */
  closures: { zone: ZoneId; minute: number; kind: 'fire' | 'water' }[];
  /** The feast table at the Cornucopia: from the drop until the feast is over. */
  feast: { from: number; to: number } | null;
};

/** Events that bring people together on the map (not Gamemaker events, which hit a whole zone). */
export function isMeeting(e: EventEntry): boolean {
  return e.participants.length >= 2 && e.category !== 'gamemaker' && e.visual !== 'hazard';
}

const HAZARD_WORDS: [RegExp, HazardKind][] = [
  [/fire|flame|heat|lightning/, 'fire'],
  [/acid|bad_water/, 'acid'],
  [/flood|storm|rain/, 'water'],
  [/fog|gas|smoke/, 'fog'],
  [/mutt/, 'mutts'],
  [/rock|sink|quake/, 'earth'],
  [/cold|snow|ice/, 'cold'],
  [/screech|noise/, 'noise'],
];

export function hazardKind(templateId: string): HazardKind {
  for (const [re, k] of HAZARD_WORDS) if (re.test(templateId)) return k;
  return 'danger';
}

export function buildTimeline(setup: GameSetup, log: LogEntry[]): Timeline {
  const ids = setup.contestants.map((c) => c.id);
  const order = Object.fromEntries(ids.map((id, i) => [id, i]));
  const journeys: Timeline['journeys'] = Object.fromEntries(ids.map((id) => [id, []]));
  const meets: Timeline['meets'] = Object.fromEntries(ids.map((id) => [id, []]));
  const midnights: MidnightEntry[] = [];
  const events: EventEntry[] = [];
  const closures: Timeline['closures'] = [];
  let feastFrom: number | null = null;
  let feastTo: number | null = null;

  for (const e of log) {
    if (e.kind === 'move') {
      for (const id of e.who) journeys[id]?.push({ depart: e.gameMinute, arrive: e.arriveMinute, from: e.from, to: e.to });
    } else if (e.kind === 'midnight') {
      midnights.push(e);
    } else if (e.kind === 'event') {
      events.push(e);
      if (isMeeting(e)) for (const id of e.participants) meets[id]?.push(e);
      for (const p of e.patches) {
        if (p.p === 'close') closures.push({ zone: p.zone, minute: e.gameMinute, kind: /flood|water/.test(e.templateId) ? 'water' : 'fire' });
        if (p.p === 'feast' && p.v === 'done' && feastFrom !== null && feastTo === null) feastTo = e.gameMinute;
      }
      if (e.templateId === 'gm.feast_drop' && feastFrom === null) feastFrom = e.gameMinute;
    }
    // Patches on non-event entries (a feast ending quietly, say) still count.
    if (e.kind !== 'event') for (const p of e.patches) if (p.p === 'feast' && p.v === 'done' && feastFrom !== null && feastTo === null) feastTo = e.gameMinute;
  }
  const end = log.length ? log[log.length - 1]!.gameMinute : 0;
  return {
    ids,
    order,
    journeys,
    meets,
    midnights,
    events,
    closures,
    feast: feastFrom === null ? null : { from: feastFrom, to: feastTo ?? Math.min(end, feastFrom + 120) },
  };
}

/** Index of the last item whose `key` is <= t, or -1. Items must be sorted by key. */
export function lastAtOrBefore<T>(items: T[], t: number, key: (x: T) => number): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (key(items[mid]!) <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** The latest midnight at or before t (game minute), or null before the first one. */
export function lastMidnight(tl: Timeline, t: number): MidnightEntry | null {
  const i = lastAtOrBefore(tl.midnights, t, (m) => m.gameMinute);
  return i >= 0 ? tl.midnights[i]! : null;
}
