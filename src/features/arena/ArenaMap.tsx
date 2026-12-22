// The arena map (§7), drawn with the browser's 2D canvas.
// Everything you see comes from the revealed log: positions from positions.ts, state from the view,
// and short real-time effects (sparks, flashes, bubbles) triggered as each event appears.
import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { minuteOfDay, type EventEntry, type LogEntry, type Pace, type ViewState, type Visual, type ZoneId } from '../../../engine';
import { Avatar } from '../../components/Avatar';
import type { Person } from '../feed/person';
import { groupBadges } from '../feed/Roster';
import { START_MINUTE } from '../../../engine/tuning';
import { hash32, R_ARENA, rand01, zoneCentre, zonePath, type Vec } from './geometry';
import { makeSprite, paintArenaCanvas, WORLD_HALF, type Sprite } from './paint';
import { motionParams, positionAt } from './positions';
import { hazardKind, isMeeting, lastMidnight, type HazardKind, type Timeline } from './timeline';

export type ArenaHandle = {
  /** Point the camera at an event (where it happened). */
  focusEvent: (seq: number) => void;
  /** Point the camera at someone. */
  focusPerson: (id: string) => void;
  /** Show the whole arena. */
  fit: () => void;
};

type Props = {
  ref?: Ref<ArenaHandle>;
  tl: Timeline;
  log: LogEntry[];
  view: ViewState;
  revealed: number;
  people: Record<string, Person>;
  /** The current game minute, read every frame (smoother than the 10-a-second React updates). */
  getNow: () => number;
  speed: number;
  paused: boolean;
  pace: Pace;
  /** Pixels at the bottom covered by the feed sheet: the arena is fitted into the space above it. */
  bottomInset: number;
  follow: boolean;
  /** The user dragged or zoomed the map (turns "follow" off). */
  onUserMove: () => void;
  selected: string | null;
  onPick: (id: string) => void;
  reducedMotion: boolean;
};

type Fx =
  | { kind: 'spark' | 'legend'; start: number; dur: number; ids: string[] }
  | { kind: 'death' | 'hurt' | 'save' | 'bubble'; start: number; dur: number; id: string; icon?: Visual }
  | { kind: 'link'; start: number; dur: number; ids: string[]; colour: string }
  | { kind: 'hazard'; start: number; dur: number; zone: ZoneId; arena: boolean; hazard: HazardKind }
  | { kind: 'crate'; start: number; dur: number };

const HAZARD_RGB: Record<HazardKind, string> = {
  fire: '255,120,30',
  water: '60,140,255',
  acid: '150,230,90',
  fog: '225,225,120',
  mutts: '255,60,60',
  earth: '190,135,80',
  cold: '190,230,255',
  noise: '185,115,255',
  danger: '255,80,80',
};
const BUBBLE: Partial<Record<Visual, true>> = { cry: true, sleep: true, hide: true, forage: true, trap: true, loot: true };

function useLatest<T>(v: T) {
  const r = useRef(v);
  r.current = v;
  return r;
}

/** How dark it is (0 = day, 1 = night) and how much dawn/dusk colour there is. */
function sky(minute: number) {
  const h = minuteOfDay(minute) / 60;
  let night = 0;
  if (h >= 20 || h < 4) night = 1;
  else if (h >= 17) night = (h - 17) / 3;
  else if (h < 7) night = 1 - (h - 4) / 3;
  const dawn = Math.exp(-((h - 6) ** 2) / (2 * 0.8 ** 2));
  const dusk = Math.exp(-((h - 19) ** 2) / (2 * 0.9 ** 2));
  return { night, dawn, dusk };
}

const STARS = Array.from({ length: 90 }, (_, i) => ({ x: rand01(77, i * 3), y: rand01(77, i * 3 + 1), o: 0.3 + 0.7 * rand01(77, i * 3 + 2) }));

export function ArenaMap(props: Props) {
  const { ref } = props;
  const P = useLatest(props);
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  // Everything the drawing loop keeps between frames.
  const S = useRef({
    w: 0,
    h: 0,
    dpr: 1,
    cam: { x: 0, y: 0, zoom: 1 },
    target: { x: 0, y: 0, zoom: 1 },
    bg: null as HTMLCanvasElement | null,
    bgPx: 0,
    bgWanted: 0,
    bgTimer: 0 as number | ReturnType<typeof setTimeout>,
    sprites: new Map<string, Sprite>(),
    spritePx: 0,
    drawn: new Map<string, Vec>(),
    frozen: new Map<string, Vec>(),
    fx: [] as Fx[],
    anim: 0,
    lastFrame: 0,
    lastRevealed: props.revealed,
    pointers: new Map<number, { x: number; y: number }>(),
    gesture: null as null | { kind: 'pan'; sx: number; sy: number; cx: number; cy: number; moved: boolean; at: number } | { kind: 'pinch'; d0: number; z0: number; wx: number; wy: number },
    lastTap: 0,
    /** Opening shot: start zoomed in on the Cornucopia, pull back once the Bloodbath is over. */
    intro: 'unset' as 'unset' | 'on' | 'done',
    /** Markers drawn last frame, in screen pixels (for tapping). */
    visible: [] as { id: string; x: number; y: number }[],
  });

  const markerPx = () => (S.current.w >= 700 ? 38 : 34);
  const fitScale = () => {
    const s = S.current;
    return Math.max(0.05, Math.min(s.w, s.h - P.current.bottomInset) / (2 * R_ARENA + 36));
  };
  const scale = () => fitScale() * S.current.cam.zoom;
  const viewCentre = () => ({ x: S.current.w / 2, y: (S.current.h - P.current.bottomInset) / 2 });
  const toScreen = (p: Vec): Vec => {
    const s = S.current;
    const k = scale();
    const c = viewCentre();
    return { x: (p.x - s.cam.x) * k + c.x, y: (p.y - s.cam.y) * k + c.y };
  };
  const toWorld = (x: number, y: number): Vec => {
    const s = S.current;
    const k = scale();
    const c = viewCentre();
    return { x: (x - c.x) / k + s.cam.x, y: (y - c.y) / k + s.cam.y };
  };
  const clampCam = (c: { x: number; y: number; zoom: number }) => {
    c.zoom = Math.min(4.5, Math.max(1, c.zoom));
    const lim = R_ARENA * (1 - 1 / c.zoom) + 20;
    c.x = Math.max(-lim, Math.min(lim, c.x));
    c.y = Math.max(-lim, Math.min(lim, c.y));
  };
  const aim = (p: Vec, zoom: number) => {
    const t = S.current.target;
    t.x = p.x;
    t.y = p.y;
    t.zoom = Math.max(S.current.target.zoom, zoom);
    clampCam(t);
  };

  /** Where an event happened: the middle of the people in it, or the zone. */
  const eventSpot = (e: EventEntry): { at: Vec; zoom: number } => {
    const { tl, view, speed, pace, reducedMotion } = P.current;
    if (e.category === 'gamemaker' && e.scope === 'arena') return { at: { x: 0, y: 0 }, zoom: 1 };
    if (isMeeting(e)) {
      const m = motionParams(speed, pace, reducedMotion);
      const pts = e.participants.map((id) => positionAt(tl, view, id, e.gameMinute, m));
      return { at: { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length }, zoom: 2.4 };
    }
    if (e.participants.length === 1) {
      const id = e.participants[0]!;
      return { at: S.current.drawn.get(id) ?? S.current.frozen.get(id) ?? zoneCentre(e.zone), zoom: 2.4 };
    }
    return { at: zoneCentre(e.zone), zoom: 1.7 };
  };

  useImperativeHandle(ref, () => ({
    focusEvent: (seq) => {
      const e = P.current.tl.events.find((x) => x.seq === seq);
      if (!e) return;
      const { at, zoom } = eventSpot(e);
      S.current.intro = 'done';
      S.current.target.zoom = 1;
      aim(at, zoom);
    },
    focusPerson: (id) => {
      const p = S.current.drawn.get(id) ?? S.current.frozen.get(id);
      if (!p) return;
      S.current.intro = 'done';
      S.current.target.zoom = 1;
      aim(p, 2.4);
    },
    fit: () => {
      S.current.intro = 'done';
      Object.assign(S.current.target, { x: 0, y: 0, zoom: 1 });
    },
  }));

  // New events: start their effects (and point the camera there when following).
  useEffect(() => {
    const s = S.current;
    const prev = s.lastRevealed;
    s.lastRevealed = props.revealed;
    if (props.revealed <= prev) return;
    let fresh = props.log.slice(prev, props.revealed).filter((e): e is EventEntry => e.kind === 'event');
    // A big jump (skipping ahead): only animate the last few.
    if (fresh.length > 8) fresh = fresh.slice(-4);
    const now = performance.now();
    const badges = groupBadges(props.view);
    for (const e of fresh) {
      const deaths = e.patches.filter((p) => p.p === 'death').map((p) => (p as { id: string }).id);
      const hurt = e.patches.filter((p) => p.p === 'health' && p.v !== 'healthy').map((p) => (p as { id: string }).id);
      if (e.category === 'gamemaker' && e.visual === 'hazard') {
        s.fx.push({ kind: 'hazard', start: now, dur: 2800, zone: e.zone, arena: e.scope === 'arena', hazard: hazardKind(e.templateId) });
      }
      if (e.templateId === 'gm.feast_drop') s.fx.push({ kind: 'crate', start: now, dur: 1600 });
      if (isMeeting(e) && (e.visual === 'fight' || e.visual === 'ambush' || e.visual === 'betrayal' || e.tags?.includes('fight'))) {
        s.fx.push({ kind: 'spark', start: now, dur: 950, ids: e.participants });
      }
      if (e.tags?.includes('groupFormed') || (e.visual === 'huddle' && isMeeting(e))) {
        const g = props.view.contestants[e.participants[0]!]?.groupId;
        s.fx.push({ kind: 'link', start: now, dur: 2400, ids: e.participants, colour: (g && badges[g]?.colour) || '#5b9dff' });
      }
      for (const id of deaths) s.fx.push({ kind: 'death', start: now, dur: 1500, id });
      for (const id of hurt) if (!deaths.includes(id)) s.fx.push({ kind: 'hurt', start: now, dur: 1100, id });
      for (const [, saved] of e.saves ?? []) s.fx.push({ kind: 'save', start: now, dur: 1500, id: saved });
      if (!isMeeting(e) && e.participants.length === 1 && BUBBLE[e.visual]) s.fx.push({ kind: 'bubble', start: now, dur: 2600, id: e.participants[0]!, icon: e.visual });
      if (e.rarity === 'legendary') s.fx.push({ kind: 'legend', start: now, dur: 1900, ids: e.participants });
    }
    const last = fresh[fresh.length - 1];
    if (last && props.follow) {
      const { at, zoom } = eventSpot(last);
      Object.assign(s.target, { x: at.x, y: at.y, zoom: Math.max(zoom, 1) });
      clampCam(s.target);
    }
  }, [props.revealed]);

  // Sprites for everyone (initials first, photos when loaded).
  useEffect(() => {
    const s = S.current;
    s.sprites.clear();
  }, [props.people]);

  // Size, drawing loop and gestures.
  useEffect(() => {
    const el = canvas.current!;
    const box = wrap.current!;
    const ctx = el.getContext('2d')!;
    const s = S.current;
    let raf = 0;

    const resize = () => {
      const r = box.getBoundingClientRect();
      s.dpr = Math.min(3, window.devicePixelRatio || 1);
      s.w = Math.max(1, r.width);
      s.h = Math.max(1, r.height);
      el.width = Math.round(s.w * s.dpr);
      el.height = Math.round(s.h * s.dpr);
      el.style.width = `${s.w}px`;
      el.style.height = `${s.h}px`;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(box);
    resize();

    const ensureBackground = () => {
      const need = (WORLD_HALF * 2) * scale() * s.dpr;
      const steps = [640, 960, 1280, 1700, 2200];
      const want = steps.find((x) => x >= need) ?? steps[steps.length - 1]!;
      if (s.bg && (want === s.bgPx || (want < s.bgPx && want >= s.bgPx / 2))) return;
      if (s.bgWanted === want) return;
      s.bgWanted = want;
      clearTimeout(s.bgTimer as number);
      const paint = () => {
        s.bg = paintArenaCanvas(want, P.current.tl.ids.length);
        s.bgPx = want;
        s.bgWanted = 0;
      };
      if (!s.bg) paint();
      else s.bgTimer = setTimeout(paint, 180);
    };
    // Repaint once the display font has loaded, so the zone names use it.
    void document.fonts?.ready.then(() => {
      s.bg = null;
      s.bgWanted = 0;
    });

    const spriteFor = (id: string): Sprite => {
      const px = Math.round(markerPx() * s.dpr);
      if (s.spritePx !== px) {
        s.sprites.clear();
        s.spritePx = px;
      }
      let sp = s.sprites.get(id);
      if (!sp) {
        const person = P.current.people[id];
        sp = makeSprite(person?.name ?? '?', person?.photo, px, (ready) => s.sprites.set(id, ready));
        s.sprites.set(id, sp);
      }
      return sp;
    };

    const frame = (wall: number) => {
      raf = requestAnimationFrame(frame);
      const p = P.current;
      const dt = Math.min(0.1, s.lastFrame ? (wall - s.lastFrame) / 1000 : 0.016);
      s.lastFrame = wall;
      if (!p.paused) s.anim += dt * Math.min(p.speed, 2);
      const t = p.getNow();
      const view = p.view;
      if (s.intro === 'unset') {
        s.intro = t < START_MINUTE + 40 && !p.follow ? 'on' : 'done';
        if (s.intro === 'on') {
          Object.assign(s.target, { x: 0, y: 0, zoom: 2.1 });
          Object.assign(s.cam, s.target);
        }
      } else if (s.intro === 'on' && t >= START_MINUTE + 40) {
        s.intro = 'done';
        Object.assign(s.target, { x: 0, y: 0, zoom: 1 });
      }
      const m = motionParams(p.speed, p.pace, p.reducedMotion);
      const cache = new Map();

      // Camera eases toward its target.
      const ease = 1 - Math.exp(-dt / 0.22);
      s.cam.x += (s.target.x - s.cam.x) * ease;
      s.cam.y += (s.target.y - s.cam.y) * ease;
      s.cam.zoom += (s.target.zoom - s.cam.zoom) * ease;
      ensureBackground();

      // Who's on the map: everyone alive, plus the dead until the next Fallen screen.
      const lm = lastMidnight(p.tl, t);
      const cutoff = lm ? lm.gameMinute : -Infinity;
      const onMap = p.tl.ids.filter((id) => {
        const c = view.contestants[id];
        return c && (c.alive || (c.deathMinute ?? 0) >= cutoff);
      });

      // Target positions
      const k = scale();
      const targets = new Map<string, Vec>();
      for (const id of onMap) {
        const c = view.contestants[id]!;
        if (!c.alive) {
          if (!s.frozen.has(id)) s.frozen.set(id, s.drawn.get(id) ?? positionAt(p.tl, view, id, t, m, cache));
          continue;
        }
        const q = positionAt(p.tl, view, id, t, m, cache);
        if (!p.reducedMotion) {
          const ph = (hash32(id) % 1000) / 159;
          q.x += 4 * Math.sin(s.anim * 0.9 + ph);
          q.y += 4 * Math.cos(s.anim * 0.7 + ph * 1.3);
        }
        targets.set(id, q);
      }
      // Spread markers a little so photos don't sit exactly on top of each other.
      const minD = (markerPx() * 0.78) / k;
      const live = [...targets.entries()];
      for (let it = 0; it < 2; it++) {
        for (let i = 0; i < live.length; i++) {
          for (let j = i + 1; j < live.length; j++) {
            const a = live[i]![1];
            const b = live[j]![1];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            if (d >= minD) continue;
            const push = (minD - d) / 2;
            const ux = d > 1e-6 ? dx / d : Math.cos(i + j);
            const uy = d > 1e-6 ? dy / d : Math.sin(i + j);
            a.x -= ux * push;
            a.y -= uy * push;
            b.x += ux * push;
            b.y += uy * push;
          }
        }
      }
      const follow = 1 - Math.exp(-dt / 0.12);
      for (const [id, q] of targets) {
        const d = s.drawn.get(id);
        if (!d) s.drawn.set(id, { ...q });
        else {
          d.x += (q.x - d.x) * follow;
          d.y += (q.y - d.y) * follow;
        }
      }
      for (const id of s.drawn.keys()) if (!targets.has(id)) s.drawn.delete(id);
      const posOf = (id: string) => s.drawn.get(id) ?? s.frozen.get(id);

      // ---------------------------------------------------------------- draw
      const W = el.width;
      const H = el.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#07090d';
      ctx.fillRect(0, 0, W, H);
      const c = viewCentre();
      const dpr = s.dpr;
      // world transform
      const setWorld = () => ctx.setTransform(k * dpr, 0, 0, k * dpr, (c.x - s.cam.x * k) * dpr, (c.y - s.cam.y * k) * dpr);
      setWorld();
      if (s.bg) ctx.drawImage(s.bg, -WORLD_HALF, -WORLD_HALF, WORLD_HALF * 2, WORLD_HALF * 2);

      const { night, dawn, dusk } = sky(t);
      // Closed zones
      for (const cl of p.tl.closures) {
        if (cl.minute > t) continue;
        ctx.save();
        ctx.beginPath();
        zonePath(ctx, cl.zone);
        ctx.clip();
        ctx.fillStyle = cl.kind === 'water' ? 'rgba(10,30,60,0.72)' : 'rgba(30,10,4,0.74)';
        ctx.fillRect(-WORLD_HALF, -WORLD_HALF, WORLD_HALF * 2, WORLD_HALF * 2);
        ctx.strokeStyle = cl.kind === 'water' ? 'rgba(80,150,255,0.28)' : 'rgba(255,110,40,0.3)';
        ctx.lineWidth = 6;
        for (let x = -WORLD_HALF; x < WORLD_HALF; x += 26) {
          ctx.beginPath();
          ctx.moveTo(x, -WORLD_HALF);
          ctx.lineTo(x + WORLD_HALF, WORLD_HALF);
          ctx.stroke();
        }
        ctx.restore();
        const zc = zoneCentre(cl.zone);
        ctx.font = '600 18px Oswald, "Arial Narrow", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = cl.kind === 'water' ? 'rgba(150,200,255,0.85)' : 'rgba(255,170,110,0.9)';
        ctx.fillText(cl.kind === 'water' ? 'FLOODED' : 'BURNT OUT', zc.x, zc.y);
      }
      // The feast table
      if (p.tl.feast && t >= p.tl.feast.from && t < p.tl.feast.to) {
        ctx.fillStyle = '#6b4a22';
        ctx.fillRect(-28, 34, 56, 16);
        ctx.fillStyle = '#e3b74c';
        for (let i = 0; i < 5; i++) ctx.fillRect(-24 + i * 10, 28, 7, 7);
      }
      // Hazards washing over a zone (or the whole arena)
      const now = performance.now();
      for (const f of s.fx) {
        if (f.kind !== 'hazard') continue;
        const e = (now - f.start) / f.dur;
        if (e < 0 || e > 1) continue;
        ctx.save();
        ctx.beginPath();
        if (f.arena) ctx.arc(0, 0, R_ARENA, 0, Math.PI * 2);
        else zonePath(ctx, f.zone);
        ctx.clip();
        ctx.fillStyle = `rgba(${HAZARD_RGB[f.hazard]},${0.5 * Math.sin(Math.PI * e)})`;
        ctx.fillRect(-WORLD_HALF, -WORLD_HALF, WORLD_HALF * 2, WORLD_HALF * 2);
        ctx.restore();
      }
      // Light: night, dawn and dusk over the arena
      ctx.beginPath();
      ctx.arc(0, 0, R_ARENA + 6, 0, Math.PI * 2);
      if (night > 0) {
        ctx.fillStyle = `rgba(6,12,38,${0.5 * night})`;
        ctx.fill();
      }
      if (dawn > 0.02) {
        ctx.fillStyle = `rgba(255,140,60,${0.16 * dawn})`;
        ctx.fill();
      }
      if (dusk > 0.02) {
        ctx.fillStyle = `rgba(140,60,170,${0.2 * dusk})`;
        ctx.fill();
      }

      // Screen space from here: markers keep the same size when you zoom.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (night > 0.05) {
        const arenaC = toScreen({ x: 0, y: 0 });
        const rr = (R_ARENA + 24) * k;
        for (const st of STARS) {
          const x = st.x * s.w;
          const y = st.y * s.h;
          if (Math.hypot(x - arenaC.x, y - arenaC.y) < rr) continue;
          ctx.fillStyle = `rgba(255,255,255,${st.o * night})`;
          ctx.fillRect(x, y, 1.4, 1.4);
        }
      }

      const size = markerPx();
      const half = size / 2;
      const badges = groupBadges(view);
      // Links between people who just teamed up (under the markers)
      for (const f of s.fx) {
        if (f.kind !== 'link') continue;
        const e = (now - f.start) / f.dur;
        if (e < 0 || e > 1) continue;
        const pts = f.ids.map(posOf).filter(Boolean).map((q) => toScreen(q!));
        ctx.strokeStyle = f.colour;
        ctx.globalAlpha = 1 - e;
        ctx.lineWidth = 3;
        ctx.beginPath();
        pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
        if (pts.length > 2) ctx.closePath();
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      const shake = (id: string) => {
        for (const f of s.fx) {
          if (f.kind !== 'spark' || !f.ids.includes(id)) continue;
          const e = (now - f.start) / f.dur;
          if (e >= 0 && e < 0.5) return Math.sin(now / 18 + hash32(id)) * 2.5 * (1 - e * 2);
        }
        return 0;
      };

      const order = onMap
        .map((id) => ({ id, q: posOf(id), alive: view.contestants[id]!.alive }))
        .filter((x): x is { id: string; q: Vec; alive: boolean } => !!x.q)
        .sort((a, b) => (a.alive === b.alive ? a.q.y - b.q.y : a.alive ? 1 : -1));
      // Bring the selected person to the front.
      const si = order.findIndex((x) => x.id === p.selected);
      if (si >= 0) order.push(order.splice(si, 1)[0]!);

      s.visible = [];
      const labels: { name: string; x: number; y: number; alive: boolean; first: boolean }[] = [];
      for (const { id, q, alive } of order) {
        const sc = toScreen(q);
        const x = sc.x + shake(id);
        const y = sc.y;
        if (x < -size || y < -size || x > s.w + size || y > s.h + size) continue;
        s.visible.push({ id, x, y });
        const vc = view.contestants[id]!;
        const sp = spriteFor(id);
        // shadow
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.beginPath();
        ctx.ellipse(x, y + half - 1, half * 0.8, 3.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = alive ? 1 : 0.6;
        ctx.drawImage(alive ? sp.alive : sp.dead, x - half, y - half, size, size);
        const badge = vc.groupId ? badges[vc.groupId] : undefined;
        ctx.beginPath();
        ctx.arc(x, y, half, 0, Math.PI * 2);
        if (!alive) {
          ctx.strokeStyle = 'rgba(120,120,130,0.9)';
          ctx.lineWidth = 2;
        } else if (badge) {
          ctx.strokeStyle = badge.colour;
          ctx.lineWidth = 3;
        } else {
          ctx.strokeStyle = 'rgba(255,255,255,0.85)';
          ctx.lineWidth = 2;
        }
        ctx.stroke();
        if (alive && vc.health !== 'healthy') {
          const pulse = 0.5 + 0.5 * Math.sin(now / (vc.health === 'critical' ? 140 : 260));
          ctx.beginPath();
          ctx.arc(x, y, half + 3.5, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(255,80,80,${0.35 + 0.55 * pulse})`;
          ctx.lineWidth = vc.health === 'critical' ? 3 : 2;
          ctx.stroke();
        }
        if (!alive) {
          ctx.strokeStyle = '#ff5a5f';
          ctx.lineWidth = 3;
          const r = half * 0.55;
          ctx.beginPath();
          ctx.moveTo(x - r, y - r);
          ctx.lineTo(x + r, y + r);
          ctx.moveTo(x + r, y - r);
          ctx.lineTo(x - r, y + r);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        if (view.victor === id) {
          ctx.beginPath();
          ctx.arc(x, y, half + 5 + Math.sin(now / 300) * 1.5, 0, Math.PI * 2);
          ctx.strokeStyle = '#f7dc8a';
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        if (p.selected === id) {
          ctx.beginPath();
          ctx.arc(x, y, half + 6 + Math.sin(now / 220) * 2, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(247,220,138,0.95)';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        // Alliance letter (top left) and district number (bottom right)
        if (alive && badge) {
          ctx.fillStyle = badge.colour;
          ctx.beginPath();
          ctx.arc(x - half + 3, y - half + 3, 7, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0b0d12';
          ctx.font = '700 9px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badge.letter, x - half + 3, y - half + 3.5);
        }
        const district = p.people[id]?.district;
        if (district) {
          ctx.fillStyle = 'rgba(11,13,18,0.9)';
          ctx.beginPath();
          ctx.arc(x + half - 3, y + half - 3, 7.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = 'rgba(227,183,76,0.9)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = '#f7dc8a';
          ctx.font = '700 8.5px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(district), x + half - 3, y + half - 2.5);
        }
        if (s.cam.zoom >= 1.9 || p.selected === id) labels.push({ name: p.people[id]?.name ?? '', x, y: y + half + 4, alive, first: p.selected === id });
      }
      // Names under the markers when zoomed in, skipping any that would overlap one already drawn.
      ctx.font = '600 11px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.lineWidth = 3;
      const placed: { l: number; r: number; t: number; b: number }[] = [];
      labels.sort((a, b) => Number(b.first) - Number(a.first) || Number(b.alive) - Number(a.alive) || a.y - b.y);
      for (const lb of labels) {
        const w = ctx.measureText(lb.name).width + 4;
        const box = { l: lb.x - w / 2, r: lb.x + w / 2, t: lb.y, b: lb.y + 13 };
        if (!lb.first && placed.some((o) => box.l < o.r && box.r > o.l && box.t < o.b && box.b > o.t)) continue;
        placed.push(box);
        ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.strokeText(lb.name, lb.x, lb.y);
        ctx.fillStyle = lb.alive ? '#f2f4f8' : '#9aa0ad';
        ctx.fillText(lb.name, lb.x, lb.y);
      }

      // Effects over the markers
      const alivePos = (id: string) => {
        const q = posOf(id);
        return q ? toScreen(q) : null;
      };
      const centreOf = (ids: string[]) => {
        const pts = ids.map(alivePos).filter((q): q is Vec => !!q);
        if (!pts.length) return null;
        return { x: pts.reduce((a, q) => a + q.x, 0) / pts.length, y: pts.reduce((a, q) => a + q.y, 0) / pts.length };
      };
      for (const f of s.fx) {
        const e = (now - f.start) / f.dur;
        if (e < 0 || e > 1) continue;
        if (f.kind === 'spark') {
          const at = centreOf(f.ids);
          if (!at) continue;
          ctx.lineWidth = 2.5;
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2 + hash32(f.ids.join()) * 0.001;
            const r0 = 8 + e * 22;
            const r1 = 14 + e * 36;
            ctx.strokeStyle = i % 2 ? `rgba(255,210,122,${1 - e})` : `rgba(255,100,60,${1 - e})`;
            ctx.beginPath();
            ctx.moveTo(at.x + Math.cos(a) * r0, at.y + Math.sin(a) * r0);
            ctx.lineTo(at.x + Math.cos(a) * r1, at.y + Math.sin(a) * r1);
            ctx.stroke();
          }
        } else if (f.kind === 'legend') {
          const at = centreOf(f.ids);
          if (!at) continue;
          ctx.beginPath();
          ctx.arc(at.x, at.y, 24 + e * 80, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(247,220,138,${1 - e})`;
          ctx.lineWidth = 4;
          ctx.stroke();
        } else if (f.kind === 'death' || f.kind === 'hurt' || f.kind === 'save') {
          const at = alivePos(f.id);
          if (!at) continue;
          const col = f.kind === 'death' ? '255,77,79' : f.kind === 'hurt' ? '255,154,60' : '61,219,230';
          if (f.kind === 'death' && e < 0.35) {
            ctx.beginPath();
            ctx.arc(at.x, at.y, half + 4, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255,60,60,${0.55 * (1 - e / 0.35)})`;
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(at.x, at.y, half + 4 + e * (f.kind === 'death' ? 34 : 18), 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${col},${1 - e})`;
          ctx.lineWidth = f.kind === 'death' ? 4 : 3;
          ctx.stroke();
        } else if (f.kind === 'bubble') {
          const at = alivePos(f.id);
          if (!at) continue;
          const a = e < 0.12 ? e / 0.12 : e > 0.85 ? (1 - e) / 0.15 : 1;
          drawBubble(ctx, at.x, at.y - half - 20, f.icon!, a);
        } else if (f.kind === 'crate') {
          const at = toScreen({ x: 0, y: 40 });
          const drop = e < 0.5 ? 1 - (e / 0.5) ** 2 : 0;
          ctx.globalAlpha = Math.min(1, e * 4);
          ctx.fillStyle = '#e3b74c';
          ctx.fillRect(at.x - 9, at.y - 60 * drop - 9, 18, 18);
          ctx.strokeStyle = '#6b4a10';
          ctx.lineWidth = 2;
          ctx.strokeRect(at.x - 9, at.y - 60 * drop - 9, 18, 18);
          ctx.globalAlpha = 1;
        }
      }
      s.fx = s.fx.filter((f) => now - f.start < f.dur);
    };
    raf = requestAnimationFrame(frame);

    // ------------------------------------------------------------------ gestures
    const local = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return { x: ev.clientX - r.left, y: ev.clientY - r.top };
    };
    const hit = (x: number, y: number): string | null => {
      const reach = markerPx() / 2 + 6;
      let best: string | null = null;
      let bd = Infinity;
      // Later markers are drawn on top, so prefer them when two overlap.
      for (let i = s.visible.length - 1; i >= 0; i--) {
        const m = s.visible[i]!;
        const d = Math.hypot(m.x - x, m.y - y);
        if (d < reach && d < bd - 4) {
          bd = d;
          best = m.id;
        }
      }
      return best;
    };
    const down = (ev: PointerEvent) => {
      el.setPointerCapture(ev.pointerId);
      const q = local(ev);
      s.pointers.set(ev.pointerId, q);
      if (s.pointers.size === 1) {
        s.gesture = { kind: 'pan', sx: q.x, sy: q.y, cx: s.target.x, cy: s.target.y, moved: false, at: performance.now() };
      } else if (s.pointers.size === 2) {
        const [a, b] = [...s.pointers.values()] as [Vec, Vec];
        const mid = toWorld((a.x + b.x) / 2, (a.y + b.y) / 2);
        s.gesture = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), z0: s.target.zoom, wx: mid.x, wy: mid.y };
      }
    };
    const move = (ev: PointerEvent) => {
      if (!s.pointers.has(ev.pointerId)) return;
      const q = local(ev);
      s.pointers.set(ev.pointerId, q);
      const g = s.gesture;
      if (!g) return;
      if (g.kind === 'pan' && s.pointers.size === 1) {
        const dx = q.x - g.sx;
        const dy = q.y - g.sy;
        if (!g.moved && Math.hypot(dx, dy) > 7) {
          g.moved = true;
          s.intro = 'done';
          P.current.onUserMove();
        }
        if (g.moved) {
          const k = scale();
          s.target.x = g.cx - dx / k;
          s.target.y = g.cy - dy / k;
          clampCam(s.target);
          s.cam.x = s.target.x;
          s.cam.y = s.target.y;
        }
      } else if (g.kind === 'pinch' && s.pointers.size === 2) {
        const [a, b] = [...s.pointers.values()] as [Vec, Vec];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        s.target.zoom = g.z0 * (d / Math.max(1, g.d0));
        clampCam(s.target);
        s.cam.zoom = s.target.zoom;
        // keep the pinched point under the fingers
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const k = scale();
        const c = viewCentre();
        s.target.x = g.wx - (mid.x - c.x) / k;
        s.target.y = g.wy - (mid.y - c.y) / k;
        clampCam(s.target);
        s.cam.x = s.target.x;
        s.cam.y = s.target.y;
        s.intro = 'done';
        P.current.onUserMove();
      }
    };
    const up = (ev: PointerEvent) => {
      const g = s.gesture;
      const q = local(ev);
      s.pointers.delete(ev.pointerId);
      if (g?.kind === 'pan' && !g.moved && performance.now() - g.at < 450) {
        const now = performance.now();
        const id = hit(q.x, q.y);
        if (id) P.current.onPick(id);
        else if (now - s.lastTap < 320) Object.assign(s.target, { x: 0, y: 0, zoom: 1 });
        s.lastTap = id ? 0 : now;
      }
      if (s.pointers.size === 0) s.gesture = null;
      else if (s.pointers.size === 1) {
        const [only] = [...s.pointers.values()] as [Vec];
        s.gesture = { kind: 'pan', sx: only.x, sy: only.y, cx: s.target.x, cy: s.target.y, moved: true, at: 0 };
      }
    };
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const r = el.getBoundingClientRect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      const before = toWorld(x, y);
      s.target.zoom *= Math.exp(-ev.deltaY * 0.0015);
      clampCam(s.target);
      s.cam.zoom = s.target.zoom;
      const k = scale();
      const c = viewCentre();
      s.target.x = before.x - (x - c.x) / k;
      s.target.y = before.y - (y - c.y) / k;
      clampCam(s.target);
      s.cam.x = s.target.x;
      s.cam.y = s.target.y;
      s.intro = 'done';
      P.current.onUserMove();
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      clearTimeout(s.bgTimer as number);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
    };
  }, []);

  return (
    <div ref={wrap} className="absolute inset-0 overflow-hidden select-none">
      <canvas ref={canvas} className="absolute inset-0 touch-none" aria-label="Arena map" role="img" />
    </div>
  );
}

/** The Fallen rail (§7): small faces of everyone who has been on a Fallen screen. */
export function FallenRail({ tl, view, t, people, onPick }: { tl: Timeline; view: ViewState; t: number; people: Record<string, Person>; onPick: (id: string) => void }) {
  const lm = lastMidnight(tl, t);
  if (!lm) return null;
  const fallen = tl.ids
    .map((id) => view.contestants[id]!)
    .filter((c) => !c.alive && (c.deathMinute ?? Infinity) < lm.gameMinute)
    .sort((a, b) => (a.deathMinute ?? 0) - (b.deathMinute ?? 0));
  if (!fallen.length) return null;
  return (
    <div className="glass rounded-full pl-2.5 pr-1.5 py-1 flex items-center gap-1.5 max-w-full overflow-x-auto no-scrollbar">
      <span className="text-[10px] uppercase tracking-[0.2em] text-mute shrink-0">Fallen</span>
      {fallen.map((c) => (
        <button key={c.id} onClick={() => onPick(c.id)} className="shrink-0 opacity-75 active:opacity-100" aria-label={people[c.id]?.name}>
          <Avatar name={people[c.id]?.name ?? '?'} photo={people[c.id]?.photo} size={24} dead />
        </button>
      ))}
    </div>
  );
}

function drawBubble(ctx: CanvasRenderingContext2D, x: number, y: number, icon: Visual, alpha: number) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const w = 30;
  const h = 22;
  ctx.fillStyle = 'rgba(242,244,248,0.95)';
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, 8);
  ctx.moveTo(x - 4, y + h / 2 - 0.5);
  ctx.lineTo(x, y + h / 2 + 5);
  ctx.lineTo(x + 4, y + h / 2 - 0.5);
  ctx.fill();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  switch (icon) {
    case 'cry':
      ctx.fillStyle = '#3d8bff';
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.bezierCurveTo(5, -1, 5, 6, 0, 6);
      ctx.bezierCurveTo(-5, 6, -5, -1, 0, -7);
      ctx.fill();
      break;
    case 'sleep':
      ctx.fillStyle = '#4a5068';
      ctx.font = '700 11px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('z z', 0, 1);
      break;
    case 'hide':
      ctx.strokeStyle = '#4a5068';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 4.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-8, 6);
      ctx.lineTo(8, -6);
      ctx.stroke();
      break;
    case 'forage':
      ctx.fillStyle = '#3d9a55';
      ctx.beginPath();
      ctx.ellipse(0, 0, 8, 4, -0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e8f5ea';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-6, 4);
      ctx.lineTo(6, -4);
      ctx.stroke();
      break;
    case 'trap':
      ctx.strokeStyle = '#8a5a2a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.moveTo(-6, 0);
      ctx.lineTo(6, 0);
      ctx.moveTo(0, -6);
      ctx.lineTo(0, 6);
      ctx.stroke();
      break;
    default:
      ctx.fillStyle = '#a87a1c';
      ctx.fillRect(-6, -5, 12, 10);
      ctx.strokeStyle = '#6b4a10';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-6, -5, 12, 10);
      ctx.beginPath();
      ctx.moveTo(-6, -1);
      ctx.lineTo(6, -1);
      ctx.stroke();
  }
  ctx.restore();
}

