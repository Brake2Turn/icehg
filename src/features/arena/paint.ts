// Drawing the arena (§7): a procedurally painted background (painted once per zoom level and cached),
// and pre-rendered circular photo sprites for the markers.
import { RING, ZONES, type ZoneId } from '../../../engine';
import { polar, rand01, R_ARENA, R_PEDESTAL, R_PLAZA, R_RING_OUT, WEDGE, zoneAngle, zoneCentre, zonePath, type Vec } from './geometry';

type Ring = Exclude<ZoneId, 'cornucopia'>;
type Ctx = CanvasRenderingContext2D;

/** Half-width of the painted world (arena plus a margin for the force field). */
export const WORLD_HALF = R_ARENA + 34;

const BASE: Record<Ring, [string, string]> = {
  forest: ['#21492a', '#14311b'],
  river: ['#2e5532', '#203f25'],
  lake: ['#32593b', '#23432b'],
  swamp: ['#3a4828', '#28331d'],
  meadow: ['#66873a', '#4d6a2b'],
  cliffs: ['#615950', '#463f39'],
  caves: ['#38343e', '#25222a'],
  ruins: ['#726856', '#575042'],
};

function rng(seed: number) {
  let k = 0;
  return () => rand01(seed, k++);
}

/** A random point inside a zone's wedge (uniform-ish), for decorations. */
function wedgePoint(z: Ring, r: () => number, pad = 6): Vec {
  const r0 = R_PLAZA + pad;
  const r1 = R_ARENA - pad;
  const rad = Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * r());
  return polar(rad, zoneAngle(z) + (r() - 0.5) * (WEDGE - 0.04));
}

function withZone(ctx: Ctx, z: ZoneId, fn: () => void) {
  ctx.save();
  ctx.beginPath();
  zonePath(ctx, z);
  ctx.clip();
  fn();
  ctx.restore();
}

function blob(ctx: Ctx, x: number, y: number, r: number, fill: string) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function paintForest(ctx: Ctx, r: () => number) {
  for (let i = 0; i < 120; i++) {
    const p = wedgePoint('forest', r);
    const s = 7 + r() * 8;
    blob(ctx, p.x + 2.5, p.y + 3.5, s, 'rgba(0,0,0,0.32)');
    blob(ctx, p.x, p.y, s, r() < 0.5 ? '#2b6436' : '#245538');
    blob(ctx, p.x - s * 0.3, p.y - s * 0.3, s * 0.45, 'rgba(70,140,80,0.55)');
  }
}

function paintRiver(ctx: Ctx, r: () => number) {
  const a = zoneAngle('river');
  const pts: Vec[] = [];
  for (let rad = R_PLAZA - 10; rad <= R_ARENA + 20; rad += 12) pts.push(polar(rad, a + 0.17 * Math.sin(rad / 42) + 0.05));
  const stroke = (w: number, c: string) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.lineWidth = w;
    ctx.strokeStyle = c;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  };
  stroke(40, 'rgba(120,150,90,0.35)');
  stroke(30, '#1f5a83');
  stroke(18, '#2f7fb0');
  stroke(3, 'rgba(255,255,255,0.22)');
  for (let i = 0; i < 70; i++) {
    const p = wedgePoint('river', r);
    ctx.fillStyle = 'rgba(110,160,80,0.5)';
    ctx.fillRect(p.x, p.y, 1.6, 5);
  }
}

function paintLake(ctx: Ctx, r: () => number) {
  const c = zoneCentre('lake');
  const a = zoneAngle('lake');
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.ellipse(10, 0, 100, 66, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150,180,130,0.45)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(10, 0, 92, 58, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#21608e';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -6, 58, 34, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2f7cb3';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.ellipse(-20 + r() * 60, -20 + r() * 40, 10 + r() * 8, 2.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  for (let i = 0; i < 16; i++) {
    const p = wedgePoint('lake', r, 14);
    blob(ctx, p.x, p.y, 3 + r() * 3, '#5f6f5a');
  }
}

function paintSwamp(ctx: Ctx, r: () => number) {
  for (let i = 0; i < 26; i++) {
    const p = wedgePoint('swamp', r, 14);
    const w = 12 + r() * 18;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, w, w * (0.45 + r() * 0.2), r() * Math.PI, 0, Math.PI * 2);
    ctx.fillStyle = '#25342b';
    ctx.fill();
    ctx.strokeStyle = 'rgba(95,110,55,0.8)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(120,135,70,0.85)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 90; i++) {
    const p = wedgePoint('swamp', r);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + (r() - 0.5) * 3, p.y - 6 - r() * 4);
    ctx.stroke();
  }
}

function paintMeadow(ctx: Ctx, r: () => number) {
  ctx.strokeStyle = 'rgba(140,175,80,0.8)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 260; i++) {
    const p = wedgePoint('meadow', r);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + (r() - 0.5) * 4, p.y - 4 - r() * 3);
    ctx.stroke();
  }
  for (let i = 0; i < 40; i++) {
    const p = wedgePoint('meadow', r);
    blob(ctx, p.x, p.y, 1.6, r() < 0.5 ? '#efe07a' : '#f4f1e8');
  }
}

function paintCliffs(ctx: Ctx, r: () => number) {
  const a = zoneAngle('cliffs');
  for (let i = 0; i < 10; i++) {
    const rad = R_PLAZA + 25 + i * 30 + r() * 10;
    const span = WEDGE * 0.9;
    ctx.beginPath();
    for (let s = 0; s <= 14; s++) {
      const th = a - span / 2 + (s / 14) * span;
      const p = polar(rad + (s % 2 ? 6 : -4) + r() * 5, th);
      if (s) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    }
    ctx.strokeStyle = '#38322d';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(150,140,128,0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const p = wedgePoint('cliffs', r);
    blob(ctx, p.x + 1.5, p.y + 2, 4 + r() * 4, 'rgba(0,0,0,0.3)');
    blob(ctx, p.x, p.y, 4 + r() * 4, '#6f665c');
  }
}

function paintCaves(ctx: Ctx, r: () => number) {
  for (let i = 0; i < 8; i++) {
    const p = wedgePoint('caves', r, 30);
    const w = 16 + r() * 10;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, w, w * 0.7, 0, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = '#100e14';
    ctx.fill();
    ctx.strokeStyle = '#5b5662';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  for (let i = 0; i < 30; i++) {
    const p = wedgePoint('caves', r);
    blob(ctx, p.x, p.y, 2 + r() * 3, '#4a4651');
  }
}

function paintRuins(ctx: Ctx, r: () => number) {
  for (let i = 0; i < 15; i++) {
    const p = wedgePoint('ruins', r, 22);
    const w = 18 + r() * 22;
    const h = 12 + r() * 16;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(r() * Math.PI);
    ctx.strokeStyle = '#4b4437';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-w / 2, -h / 2);
    ctx.lineTo(w / 2, -h / 2);
    ctx.lineTo(w / 2, h * (r() - 0.2));
    ctx.moveTo(-w / 2, -h / 2);
    ctx.lineTo(-w / 2, h / 2);
    ctx.lineTo(-w / 2 + w * r() * 0.6, h / 2);
    ctx.stroke();
    ctx.restore();
  }
  for (let i = 0; i < 12; i++) {
    const p = wedgePoint('ruins', r);
    blob(ctx, p.x + 1.5, p.y + 2, 4.5, 'rgba(0,0,0,0.3)');
    blob(ctx, p.x, p.y, 4.5, '#968c77');
  }
}

const DECOR: Record<Ring, (ctx: Ctx, r: () => number) => void> = {
  forest: paintForest,
  river: paintRiver,
  lake: paintLake,
  swamp: paintSwamp,
  meadow: paintMeadow,
  cliffs: paintCliffs,
  caves: paintCaves,
  ruins: paintRuins,
};

function paintHorn(ctx: Ctx) {
  ctx.save();
  ctx.translate(4, 0);
  const g = ctx.createLinearGradient(-40, -30, 40, 30);
  g.addColorStop(0, '#f7dc8a');
  g.addColorStop(0.55, '#e3b74c');
  g.addColorStop(1, '#8f6514');
  ctx.beginPath();
  ctx.moveTo(-36, -24);
  ctx.quadraticCurveTo(8, -38, 38, -10);
  ctx.quadraticCurveTo(54, 4, 46, 16);
  ctx.quadraticCurveTo(38, 8, 28, 10);
  ctx.quadraticCurveTo(0, 6, -36, 24);
  ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = g;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(90,60,10,0.6)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // ridges
  ctx.strokeStyle = 'rgba(120,80,15,0.45)';
  for (const x of [-18, 0, 16, 30]) {
    ctx.beginPath();
    ctx.moveTo(x, -28 + Math.abs(x) * 0.2);
    ctx.quadraticCurveTo(x + 4, 0, x - 2, 20 - Math.abs(x) * 0.25);
    ctx.stroke();
  }
  // the mouth, with supplies spilling out
  ctx.beginPath();
  ctx.ellipse(-36, 0, 9, 24, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2b1f07';
  ctx.fill();
  const packs: [number, number, string][] = [
    [-52, -14, '#7a5a3a'],
    [-58, 6, '#4f6a3a'],
    [-48, 18, '#8a3a2a'],
    [-66, -4, '#3a4f6a'],
  ];
  for (const [x, y, c] of packs) {
    ctx.fillStyle = c;
    ctx.fillRect(x - 5, y - 4, 10, 8);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.strokeRect(x - 5, y - 4, 10, 8);
  }
  ctx.restore();
}

/**
 * Paint the whole arena into `ctx`, which must already be transformed so that world (0, 0) is the centre
 * and one unit is one world unit. `pedestals` is the number of tributes.
 */
export function paintArena(ctx: Ctx, pedestals: number) {
  // Outside the arena
  ctx.fillStyle = '#07090d';
  ctx.fillRect(-WORLD_HALF, -WORLD_HALF, WORLD_HALF * 2, WORLD_HALF * 2);

  for (const z of RING as Ring[]) {
    withZone(ctx, z, () => {
      const [a, b] = BASE[z];
      const g = ctx.createRadialGradient(0, 0, R_PLAZA, 0, 0, R_ARENA);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      ctx.fillStyle = g;
      ctx.fillRect(-WORLD_HALF, -WORLD_HALF, WORLD_HALF * 2, WORLD_HALF * 2);
      DECOR[z](ctx, rng(0x1cec + RING.indexOf(z) * 977));
    });
  }

  // Zone borders
  for (const z of RING) {
    const a0 = zoneAngle(z) - WEDGE / 2;
    const p0 = polar(R_PLAZA, a0);
    const p1 = polar(R_ARENA, a0);
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y);
    ctx.lineTo(p1.x, p1.y);
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // The Cornucopia plaza
  withZone(ctx, 'cornucopia', () => {
    const g = ctx.createRadialGradient(0, 0, 10, 0, 0, R_PLAZA);
    g.addColorStop(0, '#b9ab84');
    g.addColorStop(1, '#857a5c');
    ctx.fillStyle = g;
    ctx.fillRect(-R_PLAZA, -R_PLAZA, R_PLAZA * 2, R_PLAZA * 2);
    ctx.strokeStyle = 'rgba(80,70,50,0.35)';
    ctx.lineWidth = 1;
    for (let rad = 30; rad < R_PLAZA; rad += 24) {
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
  for (let i = 0; i < pedestals; i++) {
    const p = polar(R_PEDESTAL, -Math.PI / 2 + (i * Math.PI * 2) / Math.max(1, pedestals));
    blob(ctx, p.x, p.y + 1.5, 8, 'rgba(0,0,0,0.3)');
    blob(ctx, p.x, p.y, 8, '#d2c7a6');
    ctx.strokeStyle = '#8c8062';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, R_PLAZA, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 6;
  ctx.stroke();
  paintHorn(ctx);

  // The force field around the edge
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, R_ARENA + 3, 0, Math.PI * 2);
  ctx.shadowColor = 'rgba(110,200,255,0.8)';
  ctx.shadowBlur = 22;
  ctx.strokeStyle = 'rgba(110,200,255,0.35)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(190,230,255,0.55)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // Zone names
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '600 19px Oswald, "Arial Narrow", Impact, sans-serif';
  for (const z of RING) {
    const p = polar(R_RING_OUT - 22, zoneAngle(z));
    const label = ZONES[z].label.toUpperCase();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(label, p.x, p.y);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText(label, p.x, p.y);
  }
}

/** Paint the arena into a new canvas of `px` × `px` pixels. */
export function paintArenaCanvas(px: number, pedestals: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const ctx = c.getContext('2d')!;
  const s = px / (WORLD_HALF * 2);
  ctx.setTransform(s, 0, 0, s, px / 2, px / 2);
  paintArena(ctx, pedestals);
  return c;
}

// ------------------------------------------------------------------ marker sprites

export type Sprite = { alive: HTMLCanvasElement; dead: HTMLCanvasElement };

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || '?'
  );
}

function circleCanvas(px: number, draw: (ctx: Ctx) => void): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = px;
  c.height = px;
  const ctx = c.getContext('2d')!;
  ctx.save();
  ctx.beginPath();
  ctx.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2);
  ctx.clip();
  draw(ctx);
  ctx.restore();
  return c;
}

function greyscale(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  try {
    const img = ctx.getImageData(0, 0, c.width, c.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const y = 0.3 * d[i]! + 0.59 * d[i + 1]! + 0.11 * d[i + 2]!;
      d[i] = d[i + 1] = d[i + 2] = y * 0.8;
    }
    ctx.putImageData(img, 0, 0);
  } catch {
    // A photo from somewhere that blocks reading pixels: just darken it instead.
    ctx.fillStyle = 'rgba(30,32,40,0.6)';
    ctx.fillRect(0, 0, c.width, c.height);
  }
  return c;
}

function initialsSprite(name: string, px: number): HTMLCanvasElement {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return circleCanvas(px, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, px, px);
    g.addColorStop(0, `hsl(${h} 45% 38%)`);
    g.addColorStop(1, `hsl(${(h + 40) % 360} 45% 24%)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, px, px);
    ctx.fillStyle = '#f2f4f8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.round(px * 0.42)}px Oswald, "Arial Narrow", Impact, sans-serif`;
    ctx.fillText(initialsOf(name), px / 2, px / 2 + px * 0.03);
  });
}

/** A marker sprite: the initials straight away, swapped for the photo once it has loaded. */
export function makeSprite(name: string, photo: string | undefined, px: number, onReady: (s: Sprite) => void): Sprite {
  const base = initialsSprite(name, px);
  const sprite: Sprite = { alive: base, dead: greyscale(base) };
  if (photo) {
    const img = new Image();
    img.onload = () => {
      const c = circleCanvas(px, (ctx) => {
        const s = Math.max(px / img.width, px / img.height);
        const w = img.width * s;
        const h = img.height * s;
        ctx.drawImage(img, (px - w) / 2, (px - h) / 2, w, h);
      });
      onReady({ alive: c, dead: greyscale(c) });
    };
    img.src = photo;
  }
  return sprite;
}
