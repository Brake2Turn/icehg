// Pop-up updates over the map (§8.2): up to three at a time, a gap between them, and a "+N events" chip
// for everything that isn't shown (on Fast, only the big moments pop up).
import { useEffect, useRef, useState } from 'react';
import type { EventEntry, LogEntry } from '../../../engine';
import { Avatar } from '../../components/Avatar';
import type { ToastLevel } from '../../store/settings';
import { BORDER, TEXT } from './Feed';
import { NameText } from './NameText';
import type { Outcome } from './outcomes';
import type { Person } from './person';

type Toast = { e: EventEntry; at: number };

/** Big moments: deaths, betrayals, saves, alliances, Gamemaker events and legendary moments. */
export function isMajor(e: EventEntry, o?: Outcome): boolean {
  if (e.severity === 'major' || e.severity === 'lethal' || e.rarity === 'legendary' || e.category === 'gamemaker') return true;
  return !!o?.border && o.border !== 'green' && o.border !== 'orange';
}

export function Toasts({
  log,
  revealed,
  outcomes,
  people,
  nameOf,
  speed,
  level,
  hidden,
  compact,
  onFocus,
  onOpenFeed,
}: {
  log: LogEntry[];
  revealed: number;
  outcomes: Map<number, Outcome>;
  people: Record<string, Person>;
  nameOf: (id: string) => string;
  speed: number;
  level: ToastLevel;
  hidden: boolean;
  /** Phones: two at a time, two lines each, so they don't cover the map. */
  compact: boolean;
  onFocus: (seq: number) => void;
  onOpenFeed: () => void;
}) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [more, setMore] = useState(0);
  const queue = useRef<EventEntry[]>([]);
  const last = useRef(revealed);
  const lastShown = useRef(0);
  const moreAt = useRef(0);
  /** Fast playback (4x): only the big moments pop up. */
  const fast = speed > 1;

  useEffect(() => {
    const prev = last.current;
    last.current = revealed;
    if (revealed <= prev || level === 'off') return;
    const fresh = log.slice(prev, revealed).filter((e): e is EventEntry => e.kind === 'event');
    if (!fresh.length) return;
    let skipped = 0;
    if (fresh.length > 10) skipped = fresh.length; // a big jump: just count them
    else
      for (const e of fresh) {
        if (level === 'major' || fast ? isMajor(e, outcomes.get(e.seq)) : true) queue.current.push(e);
        else skipped++;
      }
    // Don't fall behind: anything waiting too long is counted instead.
    while (queue.current.length > 4) {
      queue.current.shift();
      skipped++;
    }
    if (skipped) {
      setMore((m) => m + skipped);
      moreAt.current = Date.now();
    }
  }, [revealed]);

  useEffect(() => {
    const gap = fast ? 450 : 750;
    const life = fast ? 3000 : 4200;
    const id = setInterval(() => {
      const now = Date.now();
      setToasts((ts) => {
        let next = ts.filter((x) => now - x.at < life);
        if (queue.current.length && now - lastShown.current >= gap) {
          lastShown.current = now;
          next = [...next, { e: queue.current.shift()!, at: now }].slice(compact ? -2 : -3);
        }
        return next.length === ts.length && next.every((x, i) => x === ts[i]) ? ts : next;
      });
      if (moreAt.current && now - moreAt.current > 4500) {
        moreAt.current = 0;
        setMore(0);
      }
    }, 200);
    return () => clearInterval(id);
  }, [fast, compact]);

  if (hidden || level === 'off') return null;
  return (
    <div className="flex flex-col items-center gap-1.5 pointer-events-none">
      {toasts.map(({ e }) => {
        const o = outcomes.get(e.seq);
        const edge = o?.border ? `${BORDER[o.border]} border-[1.5px]` : e.rarity === 'legendary' ? 'border-gold border-[1.5px]' : '';
        const faces = e.category === 'gamemaker' ? [] : e.participants.slice(0, 3);
        return (
          <button
            key={e.seq}
            onClick={() => onFocus(e.seq)}
            className={`pointer-events-auto glass rounded-xl px-3 ${compact ? 'py-1.5' : 'py-2'} w-full max-w-[440px] text-left flex gap-2.5 items-start rise shadow-lg ${edge} ${
              e.category === 'gamemaker' ? 'hazard !py-2.5' : ''
            } ${e.rarity === 'legendary' ? 'legendary' : ''}`}
          >
            {faces.length > 0 && (
              <div className="flex -space-x-2 shrink-0 pt-0.5">
                {faces.map((id) => (
                  <Avatar key={id} name={people[id]?.name ?? '?'} photo={people[id]?.photo} size={22} />
                ))}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className={`${compact ? 'text-[13px] line-clamp-2' : 'text-[13.5px] line-clamp-3'} leading-snug`}>
                <NameText text={e.text} nameOf={nameOf} />
              </div>
              {o && o.summary[0] && <div className={`text-[11.5px] font-semibold mt-0.5 ${o.summary[0].tone ? TEXT[o.summary[0].tone] : 'text-mute'}`}>{o.summary[0].text}</div>}
            </div>
          </button>
        );
      })}
      {more > 0 && (
        <button onClick={onOpenFeed} className="pointer-events-auto glass rounded-full px-3 py-1 text-xs text-mute">
          +{more} more event{more === 1 ? '' : 's'} in the feed
        </button>
      )}
    </div>
  );
}
