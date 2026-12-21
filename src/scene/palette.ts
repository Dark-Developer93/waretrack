// The yard's colours and light: day, night, and the hour in between. Object colours stay; light and
// ground change.

import * as THREE from 'three';
import { createContext, useContext } from 'react';
import type { Prefs } from '@/state/prefs';

export interface Palette {
  bg: string; bgRain: string; rain: string; road: string; paint: string; mark: string; shadow: string; shadowO: number;
  wall: string; roof: string; roofEdge: string; ridge: string; trim: string; slab: string;
  inside: string; glow: string; glowI: number; window: string; windowGlow: number; lamp: string; skylight: string;
  select: string; sky: string; ground: string; hemi: number; sun: string; sunI: number; env: number; ao: string;
}
type PaletteName = 'light' | 'dark' | 'dusk';

const LIGHT: Palette = {
  bg: '#eef0fb', bgRain: '#dde2ee', rain: '#8fa2dc', road: '#e1e5f6', paint: '#f5c64a', mark: '#ffffff', shadow: '#4656c8', shadowO: 0.19,
  wall: '#3d70ee', roof: '#4a7df6', roofEdge: '#2c56c6', ridge: '#7099ff', trim: '#f8f9fe', slab: '#f1f3fb',
  inside: '#2b3160', glow: '#ffd7a3', glowI: 16, window: '#243061', windowGlow: 0, lamp: '#fff4cf', skylight: '#b9d0ff',
  select: '#2f6bff', sky: '#ffffff', ground: '#d5dcff', hemi: 1.15, sun: '#fff7ec', sunI: 2.6, env: 0.5, ao: '#33409e',
};
const DARK: Palette = {
  bg: '#0f1528', bgRain: '#0b101f', rain: '#7f93cf', road: '#182042', paint: '#b3923c', mark: '#8e99c4', shadow: '#000000', shadowO: 0.42,
  wall: '#3d70ee', roof: '#4a7df6', roofEdge: '#2c56c6', ridge: '#7099ff', trim: '#f8f9fe', slab: '#f1f3fb',
  inside: '#2b3160', glow: '#ffd08a', glowI: 42, window: '#ffd98a', windowGlow: 1.1, lamp: '#ffe7a0', skylight: '#ffe2a6',
  select: '#8fb2ff', sky: '#a3b6f0', ground: '#151b36', hemi: 0.42, sun: '#c6d3ff', sunI: 0.95, env: 0.16, ao: '#000000',
};
// The hour either side of sunrise and sunset: low warm sun, long shadows, lamps coming on.
const DUSK: Palette = {
  ...LIGHT,
  bg: '#f3ddd6', bgRain: '#d9cdd4', road: '#e6d5dc', mark: '#fff6ee', shadow: '#5a3fa3', shadowO: 0.25,
  glowI: 30, window: '#8d6f78', windowGlow: 0.55, lamp: '#ffe9b0', skylight: '#ffdcae',
  sky: '#ffd9c4', ground: '#cdbbe3', hemi: 0.88, sun: '#ffab6e', sunI: 2.15, env: 0.4, ao: '#3b2f8c',
};
const PALETTES: Record<PaletteName, Palette> = { light: LIGHT, dark: DARK, dusk: DUSK };

const mixColor = new THREE.Color(), mixTo = new THREE.Color();
function mix(a: Palette, b: Palette, k: number): Palette {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const out: Record<string, string | number> = {};
  for (const key of Object.keys(a) as (keyof Palette)[]) {
    const from = a[key], to = b[key];
    out[key] = typeof from === 'number' ? from + ((to as number) - from) * k
      : `#${mixColor.set(from).lerp(mixTo.set(to), k).getHexString()}`;
  }
  return out as unknown as Palette; // every key of a palette has just been filled in
}

// Which two palettes the yard is between at a given hour, and how far along (in tenths), as one word:
// "dusk|dark|4". A word, so that a view can tell cheaply whether the sky has changed.
export function skyAt(time: number, pref: Prefs['light']): string {
  if (pref === 'day') return 'light|light|0';
  if (pref === 'night') return 'dark|dark|0';
  const h = (((time / 3600) % 24) + 24) % 24;
  const seg = (from: number, to: number, a: PaletteName, b: PaletteName): string => `${a}|${b}|${Math.round(((h - from) / (to - from)) * 10)}`;
  if (h >= 7.5 && h < 17.5) return 'light|light|0';
  if (h >= 17.5 && h < 19) return seg(17.5, 19, 'light', 'dusk');
  if (h >= 19 && h < 21) return seg(19, 21, 'dusk', 'dark');
  if (h >= 5 && h < 6) return seg(5, 6, 'dark', 'dusk');
  if (h >= 6 && h < 7.5) return seg(6, 7.5, 'dusk', 'light');
  return 'dark|dark|0';
}
// The colours for a sky as skyAt() names it.
export function paletteOf(sky: string): Palette {
  const [a, b, k] = sky.split('|') as [PaletteName, PaletteName, string];
  return mix(PALETTES[a], PALETTES[b], Number(k) / 10);
}

export const Pal = createContext<Palette>(LIGHT);
export const usePal = (): Palette => useContext(Pal);
