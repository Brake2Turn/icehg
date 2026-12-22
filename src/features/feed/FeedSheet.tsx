// The feed as a bottom sheet over the map on phones (§8.3): peek / half / full, drag or tap the handle.
import { useRef, useState, type PointerEvent, type ReactNode } from 'react';

export type SheetSize = 'peek' | 'half' | 'full';
/** Height of the sheet when it's just peeking (the latest event shows). */
export const PEEK = 150;

export function FeedSheet({ size, onSize, children, label }: { size: SheetSize; onSize: (s: SheetSize) => void; children: ReactNode; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y0: number; h0: number; moved: boolean; t0: number; parentH: number } | null>(null);
  const [dragH, setDragH] = useState<number | null>(null);

  const heightFor = (s: SheetSize, parentH: number) => (s === 'peek' ? PEEK : s === 'half' ? Math.round(parentH * 0.52) : parentH - 10);

  const down = (ev: PointerEvent) => {
    const parentH = box.current?.parentElement?.getBoundingClientRect().height ?? 600;
    (ev.target as Element).setPointerCapture(ev.pointerId);
    drag.current = { y0: ev.clientY, h0: heightFor(size, parentH), moved: false, t0: performance.now(), parentH };
  };
  const move = (ev: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dy = ev.clientY - d.y0;
    if (Math.abs(dy) > 6) d.moved = true;
    if (d.moved) setDragH(Math.max(PEEK - 40, Math.min(d.parentH - 10, d.h0 - dy)));
  };
  const up = (ev: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (!d.moved) {
      onSize(size === 'peek' ? 'half' : 'peek');
      setDragH(null);
      return;
    }
    const h = d.h0 - (ev.clientY - d.y0);
    const v = (d.y0 - ev.clientY) / Math.max(1, performance.now() - d.t0); // px/ms, up is positive
    const opts: SheetSize[] = ['peek', 'half', 'full'];
    let pick = opts.reduce((best, s) => (Math.abs(heightFor(s, d.parentH) - h) < Math.abs(heightFor(best, d.parentH) - h) ? s : best), 'peek' as SheetSize);
    if (v > 0.6) pick = h > heightFor('half', d.parentH) ? 'full' : 'half';
    if (v < -0.6) pick = h < heightFor('half', d.parentH) ? 'peek' : 'half';
    onSize(pick);
    setDragH(null);
  };

  const style =
    dragH !== null
      ? { height: dragH }
      : { height: size === 'peek' ? PEEK : size === 'half' ? '52%' : 'calc(100% - 10px)', transition: 'height 220ms ease' };

  return (
    <div ref={box} className="absolute left-0 right-0 bottom-0 z-20 flex flex-col rounded-t-2xl bg-ink-2/95 backdrop-blur-md border border-white/10 border-b-0 shadow-[0_-8px_30px_rgba(0,0,0,0.45)]" style={style}>
      <div
        className="h-7 shrink-0 flex items-center justify-center touch-none cursor-grab"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        role="button"
        aria-label={size === 'peek' ? 'Show more of the feed' : 'Show less of the feed'}
      >
        <div className="w-10 h-1.5 rounded-full bg-white/25" />
        <div className="absolute right-4 text-[10px] uppercase tracking-[0.2em] text-mute">{label}</div>
      </div>
      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
    </div>
  );
}
