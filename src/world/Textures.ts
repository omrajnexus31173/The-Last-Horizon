/**
 * Original procedural texture set. All maps are generated at runtime with the
 * Canvas 2D API, which keeps the build self-contained (no external art with
 * unclear licensing) and lets texture resolution scale with the quality preset.
 */
import {
  CanvasTexture,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from 'three';
import type { BuildingStyle } from './CityLayout';
import { Rng } from '../core/Utils';

const cache = new Map<string, Texture>();

const canvas = (size: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return [c, ctx];
};

const finish = (c: HTMLCanvasElement, key: string, repeat = true): Texture => {
  const tex = new CanvasTexture(c);
  if (repeat) {
    tex.wrapS = RepeatWrapping;
    tex.wrapT = RepeatWrapping;
  }
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
};

const noise = (ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number, rng: Rng, dark = true): void => {
  ctx.save();
  for (let i = 0; i < w * h * 0.06; i++) {
    const v = dark ? 0 : 255;
    ctx.fillStyle = `rgba(${v},${v},${v},${rng.range(0, alpha)})`;
    ctx.fillRect(rng.range(0, w), rng.range(0, h), rng.range(1, 3), rng.range(1, 3));
  }
  ctx.restore();
};

/** Window grid painter used by every facade style. */
function windows(
  ctx: CanvasRenderingContext2D,
  rng: Rng,
  cols: number,
  rows: number,
  x0: number,
  y0: number,
  w: number,
  h: number,
  frame: string,
  glassTop: string,
  glassBottom: string,
  litChance: number,
  litColor: string,
  emissiveCtx?: CanvasRenderingContext2D,
): void {
  const cw = w / cols;
  const ch = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const gx = x0 + c * cw + cw * 0.13;
      const gy = y0 + r * ch + ch * 0.16;
      const gw = cw * 0.74;
      const gh = ch * 0.6;
      const grad = ctx.createLinearGradient(gx, gy, gx + gw * 0.4, gy + gh);
      grad.addColorStop(0, glassTop);
      grad.addColorStop(1, glassBottom);
      ctx.fillStyle = frame;
      ctx.fillRect(gx - 2, gy - 2, gw + 4, gh + 4);
      ctx.fillStyle = grad;
      ctx.fillRect(gx, gy, gw, gh);
      // Reflection streak.
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(gx, gy + gh * 0.75);
      ctx.lineTo(gx + gw * 0.6, gy);
      ctx.lineTo(gx + gw, gy);
      ctx.lineTo(gx + gw, gy + gh * 0.2);
      ctx.closePath();
      ctx.fill();
      if (emissiveCtx && rng.chance(litChance)) {
        emissiveCtx.fillStyle = litColor;
        emissiveCtx.fillRect(gx, gy, gw, gh);
        emissiveCtx.fillStyle = 'rgba(0,0,0,0.35)';
        emissiveCtx.fillRect(gx, gy + gh * 0.55, gw, gh * 0.45);
      }
    }
  }
}

export function facadeTextures(style: BuildingStyle, quality: 'low' | 'medium' | 'high'): {
  map: Texture;
  emissive: Texture;
  tile: { w: number; h: number };
} {
  const key = `facade_${style}_${quality}`;
  const emissiveKey = `${key}_e`;
  if (cache.has(key) && cache.has(emissiveKey)) {
    return {
      map: cache.get(key)!,
      emissive: cache.get(emissiveKey)!,
      tile: tileFor(style),
    };
  }
  const size = quality === 'low' ? 256 : 512;
  const [c, ctx] = canvas(size);
  const [ec, ectx] = canvas(size);
  ectx.fillStyle = '#000';
  ectx.fillRect(0, 0, size, size);
  const rng = new Rng(style.length * 977 + 13);

  if (style === 'glass' || style === 'landmark') {
    const dark = style === 'landmark' ? '#151d22' : '#1d282e';
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, size, size);
    const top = style === 'landmark' ? '#2e3f49' : '#33474f';
    const bottom = style === 'landmark' ? '#1a252c' : '#22303a';
    windows(ctx, rng, 6, 4, 0, 0, size, size, style === 'landmark' ? '#0d1216' : '#263239', top, bottom, 0.3, '#ffd9a0', ectx);
    for (let x = 0; x < size; x += size / 6) {
      ctx.fillStyle = 'rgba(10,14,18,0.55)';
      ctx.fillRect(x, 0, 2, size);
    }
    if (style === 'landmark') {
      ctx.fillStyle = 'rgba(255,176,72,0.5)';
      ctx.fillRect(2, 0, 2, size);
      ctx.fillRect(size - 6, 0, 2, size);
    }
  } else if (style === 'concrete') {
    ctx.fillStyle = '#8d8e8a';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += size / 8) {
      ctx.fillStyle = 'rgba(0,0,0,0.07)';
      ctx.fillRect(0, y, size, 2);
    }
    // Vertical panel seams.
    for (let x = 0; x < size; x += size / 4) {
      ctx.fillStyle = 'rgba(0,0,0,0.1)';
      ctx.fillRect(x, 0, 2, size);
    }
    windows(ctx, rng, 4, 3, 0, size * 0.06, size, size * 0.9, '#4a4a46', '#6c828c', '#37444b', 0.28, '#ffcf94', ectx);
    noise(ctx, size, size, 0.06, rng);
  } else if (style === 'brick') {
    ctx.fillStyle = '#7d5346';
    ctx.fillRect(0, 0, size, size);
    const bw = size / 16;
    const bh = size / 32;
    for (let row = 0; row < 32; row++) {
      for (let col = -1; col < 17; col++) {
        const offset = row % 2 === 0 ? 0 : bw / 2;
        const shade = rng.range(-14, 14);
        ctx.fillStyle = `rgb(${118 + shade},${78 + shade * 0.8},${66 + shade * 0.7})`;
        ctx.fillRect(col * bw + offset + 1, row * bh + 1, bw - 2, bh - 2);
      }
    }
    windows(ctx, rng, 3, 2, size * 0.08, size * 0.1, size * 0.84, size * 0.8, '#d8d2c2', '#53646d', '#2f3c42', 0.34, '#ffca86', ectx);
  } else {
    // Industrial: corrugated metal + high strip windows.
    ctx.fillStyle = '#5d666b';
    ctx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 8) {
      ctx.fillStyle = x % 16 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)';
      ctx.fillRect(x, 0, 4, size);
    }
    windows(ctx, rng, 5, 1, 0, size * 0.1, size, size * 0.22, '#33383b', '#6f858f', '#2b363c', 0.18, '#ffd9a0', ectx);
    ctx.fillStyle = 'rgba(30,34,36,0.55)';
    ctx.fillRect(0, size * 0.48, size, size * 0.1);
    ctx.fillStyle = 'rgba(140,96,60,0.35)';
    for (let i = 0; i < 12; i++) {
      ctx.fillRect(rng.range(0, size), rng.range(size * 0.5, size), rng.range(2, 20), rng.range(2, 6));
    }
    noise(ctx, size, size, 0.08, rng);
  }

  return {
    map: finish(c, key),
    emissive: finish(ec, emissiveKey),
    tile: tileFor(style),
  };
}

const tileFor = (style: BuildingStyle): { w: number; h: number } => {
  if (style === 'glass' || style === 'landmark') return { w: 9, h: 15 };
  if (style === 'industrial') return { w: 12, h: 8 };
  if (style === 'brick') return { w: 8, h: 6.5 };
  return { w: 10, h: 9 };
};

export function roofTexture(): Texture {
  const key = 'roof';
  if (cache.has(key)) return cache.get(key)!;
  const size = 256;
  const [c, ctx] = canvas(size);
  const rng = new Rng(4242);
  ctx.fillStyle = '#4a4c4d';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 9000; i++) {
    const v = rng.range(-22, 22);
    ctx.fillStyle = `rgba(${120 + v},${120 + v},${118 + v},0.4)`;
    ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(1, 4), rng.range(1, 4));
  }
  ctx.strokeStyle = 'rgba(20,20,20,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(0, (i * size) / 4);
    ctx.lineTo(size, (i * size) / 4);
    ctx.stroke();
  }
  return finish(c, key);
}

export function asphaltTexture(quality: 'low' | 'medium' | 'high'): Texture {
  const key = `asphalt_${quality}`;
  if (cache.has(key)) return cache.get(key)!;
  const size = quality === 'low' ? 128 : 256;
  const [c, ctx] = canvas(size);
  const rng = new Rng(7788);
  ctx.fillStyle = '#3a3c3e';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 26; i++) {
    const v = rng.range(-26, 26);
    ctx.fillStyle = `rgba(${58 + v},${60 + v},${62 + v},0.6)`;
    ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(1, 3), rng.range(1, 3));
  }
  for (let i = 0; i < 8; i++) {
    ctx.strokeStyle = 'rgba(20,20,20,0.18)';
    ctx.lineWidth = rng.range(0.5, 1.5);
    ctx.beginPath();
    let x = rng.range(0, size);
    let y = rng.range(0, size);
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += rng.range(-24, 24);
      y += rng.range(-24, 24);
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return finish(c, key);
}

export function concreteTexture(quality: 'low' | 'medium' | 'high'): Texture {
  const key = `concrete_${quality}`;
  if (cache.has(key)) return cache.get(key)!;
  const size = quality === 'low' ? 128 : 256;
  const [c, ctx] = canvas(size);
  const rng = new Rng(9911);
  ctx.fillStyle = '#9b9a94';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < size * 30; i++) {
    const v = rng.range(-18, 18);
    ctx.fillStyle = `rgba(${150 + v},${149 + v},${143 + v},0.55)`;
    ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(1, 3), rng.range(1, 3));
  }
  ctx.strokeStyle = 'rgba(70,70,66,0.4)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.stroke();
  return finish(c, key);
}

export function shopfrontTexture(): { map: Texture; emissive: Texture } {
  const key = 'shopfront';
  const ekey = 'shopfront_e';
  if (cache.has(key) && cache.has(ekey)) {
    return { map: cache.get(key)!, emissive: cache.get(ekey)! };
  }
  const size = 512;
  const [c, ctx] = canvas(size);
  const [ec, ectx] = canvas(size);
  ectx.fillStyle = '#000';
  ectx.fillRect(0, 0, size, size);
  const rng = new Rng(5150);

  ctx.fillStyle = '#2b2d2e';
  ctx.fillRect(0, 0, size, size);
  // Two storefront bays per tile.
  for (let bay = 0; bay < 2; bay++) {
    const x = bay * (size / 2) + 12;
    const w = size / 2 - 24;
    ctx.fillStyle = '#1d2124';
    ctx.fillRect(x, size * 0.28, w, size * 0.72);
    const g = ctx.createLinearGradient(x, size * 0.28, x + w, size * 0.95);
    g.addColorStop(0, '#5f7d84');
    g.addColorStop(1, '#26363c');
    ctx.fillStyle = g;
    ctx.fillRect(x + 8, size * 0.34, w - 16, size * 0.58);
    ectx.fillStyle = rng.chance(0.5) ? 'rgba(255,196,120,0.85)' : 'rgba(150,200,210,0.7)';
    ectx.fillRect(x + 8, size * 0.34, w - 16, size * 0.58);
    // Display silhouettes.
    ctx.fillStyle = 'rgba(20,24,26,0.55)';
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(x + 20 + i * (w / 4), size * 0.6, w / 8, size * 0.3);
    }
    // Sign band.
    ctx.fillStyle = '#14181a';
    ctx.fillRect(x, size * 0.16, w, size * 0.1);
    const signColor = ['#f0b45a', '#d7e3e6', '#c98b62', '#8fb8c0'][bay % 4];
    ctx.fillStyle = signColor;
    ctx.globalAlpha = 0.9;
    ctx.fillRect(x + w * 0.15, size * 0.185, w * 0.7, size * 0.05);
    ctx.globalAlpha = 1;
    ectx.fillStyle = 'rgba(255,190,110,0.55)';
    ectx.fillRect(x + w * 0.15, size * 0.185, w * 0.7, size * 0.05);
  }
  // Awning strip.
  ctx.fillStyle = '#3a2f28';
  ctx.fillRect(0, size * 0.26, size, size * 0.03);
  return { map: finish(c, key), emissive: finish(ec, ekey) };
}

export function waterNormalTexture(): Texture {
  const key = 'waternorm';
  if (cache.has(key)) return cache.get(key)!;
  const size = 256;
  const [c, ctx] = canvas(size);
  const rng = new Rng(3311);
  ctx.fillStyle = '#8080ff';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const r = rng.range(4, 22);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(160,160,255,0.5)');
    g.addColorStop(1, 'rgba(128,128,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  cache.set(key, tex);
  return tex;
}

export function particleTexture(color = '255,255,255'): Texture {
  const key = `particle_${color}`;
  if (cache.has(key)) return cache.get(key)!;
  const size = 64;
  const [c, ctx] = canvas(size);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, `rgba(${color},1)`);
  g.addColorStop(0.4, `rgba(${color},0.6)`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new CanvasTexture(c);
  cache.set(key, tex);
  return tex;
}

export function disposeTextureCache(): void {
  for (const tex of cache.values()) tex.dispose();
  cache.clear();
}

export interface SignOptions {
  bg?: string;
  fg?: string;
  accent?: string;
  font?: string;
  sub?: string;
  width?: number;
  height?: number;
}

/** Crisp text signage generated on a canvas (used for shop / transit signs). */
export function signTexture(text: string, options: SignOptions = {}): Texture {
  const key = `sign_${text}_${options.sub ?? ''}_${options.fg ?? ''}_${options.bg ?? ''}`;
  if (cache.has(key)) return cache.get(key)!;
  const w = 512;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.fillStyle = options.bg ?? '#12171a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = options.accent ?? '#3a4448';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.fillStyle = options.fg ?? '#f2ede2';
  ctx.font = `${options.sub ? '700 52px' : '700 62px'} ${options.font ?? 'Helvetica Neue, Arial, sans-serif'}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = options.sub ? 'middle' : 'middle';
  ctx.fillText(text, w / 2, options.sub ? h * 0.42 : h * 0.52);
  if (options.sub) {
    ctx.fillStyle = options.accent ?? '#d8a95f';
    ctx.font = '500 24px Helvetica Neue, Arial, sans-serif';
    ctx.fillText(options.sub.toUpperCase(), w / 2, h * 0.76);
  }
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  cache.set(key, tex);
  return tex;
}
