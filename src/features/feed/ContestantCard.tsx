// The contestant card (§8.5): who they are, how they're doing, and how they feel about everyone.
import { useState, type ReactNode } from 'react';
import { affinityLabel, formatGameTime, ITEM_LABEL, WEAPON_LABEL, type EventEntry, type LogEntry, type Trait, type Traits, type ViewState } from '../../../engine';
import { Avatar } from '../../components/Avatar';
import { Sheet } from '../../components/Sheet';
import { DISTRICTS } from '../setup/districts';
import { NameText } from './NameText';
import { listNames } from './outcomes';
import type { Person } from './person';
import { groupBadges } from './Roster';

const TRAITS: [Trait, string][] = [
  ['strength', 'Strength'],
  ['stealth', 'Stealth'],
  ['cunning', 'Cunning'],
  ['survival', 'Survival'],
  ['loyalty', 'Loyalty'],
  ['ruthlessness', 'Ruthlessness'],
];
const HEALTH: Record<string, string> = { healthy: 'Healthy', wounded: 'Injured', critical: 'Badly hurt' };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function ContestantCard({
  id,
  view,
  people,
  traits,
  saves,
  log,
  onClose,
  onFollow,
}: {
  id: string;
  view: ViewState;
  people: Record<string, Person>;
  traits: Record<string, Traits>;
  saves: Record<string, number>;
  log: LogEntry[];
  onClose: () => void;
  /** Show only this person's events in the feed. */
  onFollow: (id: string) => void;
}) {
  const [side, setSide] = useState<'theirs' | 'others'>('theirs');
  const p = people[id]!;
  const c = view.contestants[id]!;
  const nameOf = (x: string) => people[x]?.name ?? '?';
  const badges = groupBadges(view);
  const group = c.groupId ? view.groups[c.groupId] : undefined;
  const badge = c.groupId ? badges[c.groupId] : undefined;
  const t = traits[id];
  const death = c.deathEventSeq !== null ? (log.find((e) => e.seq === c.deathEventSeq) as EventEntry | undefined) : undefined;

  const others = Object.keys(view.contestants).filter((x) => x !== id);
  const feel = (x: string) => (side === 'theirs' ? view.affinity[id]?.[x] : view.affinity[x]?.[id]) ?? 0;
  const likes = others.filter((x) => feel(x) > 0).sort((a, b) => feel(b) - feel(a)).slice(0, 3);
  const dislikes = others.filter((x) => feel(x) < 0).sort((a, b) => feel(a) - feel(b)).slice(0, 3);

  const status = c.alive ? HEALTH[c.health] : c.killedBy ? `Killed by ${nameOf(c.killedBy)}` : 'Dead';
  const district = p.district ? `District ${p.district} · ${DISTRICTS[p.district - 1]?.industry}` : null;

  const relRow = (x: string) => {
    const v = feel(x);
    const dead = !view.contestants[x]?.alive;
    return (
      <li key={x} className={`flex items-center gap-2.5 ${dead ? 'opacity-55' : ''}`}>
        <Avatar name={nameOf(x)} photo={people[x]?.photo} size={28} dead={dead} />
        <div className="w-20 truncate text-sm">{nameOf(x)}</div>
        <div className="flex-1 h-2 rounded-full bg-white/8 relative overflow-hidden">
          <div className="absolute top-0 bottom-0 left-1/2 w-px bg-white/25" />
          <div
            className={`absolute top-0 bottom-0 rounded-full ${v >= 0 ? 'bg-chip-green' : 'bg-chip-red'}`}
            style={v >= 0 ? { left: '50%', width: `${v / 2}%` } : { right: '50%', width: `${-v / 2}%` }}
          />
        </div>
        <div className={`w-[5.75rem] shrink-0 whitespace-nowrap text-right text-[11px] tabular-nums ${v >= 20 ? 'text-chip-green' : v <= -20 ? 'text-chip-red' : 'text-mute'}`}>
          {affinityLabel(v)} {v > 0 ? `+${v}` : v}
        </div>
      </li>
    );
  };

  return (
    <Sheet
      title={p.name}
      onClose={onClose}
      footer={
        <button className="btn btn-gold w-full mb-1" onClick={() => onFollow(id)}>
          Show only {p.name}'s events
        </button>
      }
    >
      <div className="flex items-center gap-4">
        <Avatar name={p.name} photo={p.photo} size={68} dead={!c.alive} ring={badge?.colour} />
        <div className="min-w-0">
          {district && <div className="text-xs text-mute uppercase tracking-widest">{district}</div>}
          <div className={`font-semibold ${c.alive ? (c.health === 'healthy' ? 'text-chip-green' : 'text-chip-orange') : 'text-chip-red'}`}>{status}</div>
          {!c.alive && c.deathMinute !== null && <div className="text-xs text-mute">{formatGameTime(c.deathMinute)}</div>}
          {view.victor === id && <div className="legendary-tag mt-1">Victor</div>}
        </div>
      </div>

      {death && (
        <div className="mt-3 rounded-xl bg-white/5 px-3 py-2 text-sm leading-snug">
          <div className="text-[10px] uppercase tracking-[0.2em] text-mute mb-1">How it happened</div>
          <NameText text={death.text} nameOf={nameOf} />
        </div>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <Fact label="Kills" value={c.kills.length ? `${c.kills.length}: ${listNames(c.kills.map(nameOf))}` : 'None'} />
        <Fact label="Saves" value={saves[id] ? String(saves[id]) : 'None'} />
        <Fact label="Weapon" value={c.weapon === 'none' ? 'None' : cap(WEAPON_LABEL[c.weapon])} />
        <Fact label="Carrying" value={c.items.length ? cap(c.items.map((i) => ITEM_LABEL[i]).join(', ')) : 'Nothing'} />
        <div className="col-span-2">
          <Fact
            label="Alliance"
            value={
              group && badge ? (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-4 h-4 rounded text-[10px] font-bold inline-flex items-center justify-center text-ink" style={{ background: badge.colour }}>
                    {badge.letter}
                  </span>
                  with {listNames(group.members.filter((m) => m !== id).map(nameOf))}
                </span>
              ) : (
                'On their own'
              )
            }
          />
        </div>
      </dl>

      {t && (
        <section className="mt-4">
          <h3 className="text-xs uppercase tracking-[0.2em] text-mute mb-2">Traits</h3>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
            {TRAITS.map(([k, label]) => (
              <div key={k} className="flex items-center gap-2 text-xs">
                <div className="w-20 text-mute">{label}</div>
                <div className="flex-1 h-1.5 rounded-full bg-white/8 overflow-hidden">
                  <div className="h-full bg-gold rounded-full" style={{ width: `${t[k] * 10}%` }} />
                </div>
                <div className="w-4 text-right tabular-nums">{t[k]}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-5">
        <div className="flex items-center gap-2 mb-2">
          <h3 className="text-xs uppercase tracking-[0.2em] text-mute flex-1">Relationships</h3>
          <div className="flex rounded-lg border border-line overflow-hidden text-xs">
            <button className={`px-2.5 py-1 ${side === 'theirs' ? 'bg-gold text-ink font-semibold' : 'text-mute'}`} onClick={() => setSide('theirs')}>
              How they feel
            </button>
            <button className={`px-2.5 py-1 ${side === 'others' ? 'bg-gold text-ink font-semibold' : 'text-mute'}`} onClick={() => setSide('others')}>
              What others think
            </button>
          </div>
        </div>
        <div className="text-xs text-chip-green mb-1">{side === 'theirs' ? 'Likes most' : 'Liked most by'}</div>
        {likes.length ? <ul className="flex flex-col gap-1.5 mb-3">{likes.map(relRow)}</ul> : <div className="text-sm text-mute mb-3">Nobody.</div>}
        <div className="text-xs text-chip-red mb-1">{side === 'theirs' ? 'Dislikes most' : 'Disliked most by'}</div>
        {dislikes.length ? <ul className="flex flex-col gap-1.5">{dislikes.map(relRow)}</ul> : <div className="text-sm text-mute">Nobody.</div>}
      </section>
    </Sheet>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-[0.2em] text-mute">{label}</dt>
      <dd className="leading-snug">{value}</dd>
    </div>
  );
}
