// Building blocks for the 3D yard: cached rounded geometry and soft plastic materials,
// instanced boxes, canvas-painted decals, selection outlines and floating tags.

import * as THREE from 'three';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useUI, useLive } from '@/state/store';
import { getLang } from '@/i18n';
import type { ComponentProps, ReactNode, RefObject } from 'react';
import type { ThreeElements, ThreeEvent } from '@react-three/fiber';
import type { Sel } from '@/sim/types';

export type Vec3 = [x: number, y: number, z: number];
type MeshProps = ThreeElements['mesh'];
/** A mesh's own props, less the ones a primitive here sets itself. */
type Rest = Omit<MeshProps, 'geometry' | 'material' | 'position' | 'rotation'>;

/* ---------- geometry ---------- */

const geos = new Map<string, THREE.BufferGeometry>();
function cached<G extends THREE.BufferGeometry>(key: string, make: () => G): G {
  let g = geos.get(key) as G | undefined;
  if (!g) { g = make(); geos.set(key, g); }
  return g;
}

export const BOX = new THREE.BoxGeometry(1, 1, 1);
export const rbox = (w: number, h: number, d: number, r = 0.1): RoundedBoxGeometry => cached(`rb|${w}|${h}|${d}|${r}`, () =>
  new RoundedBoxGeometry(w, h, d, 3, Math.max(0.005, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001))));
export const cyl = (r: number, l: number, seg = 28): THREE.CylinderGeometry => cached(`cy|${r}|${l}|${seg}`, () => new THREE.CylinderGeometry(r, r, l, seg));
export const cone = (r: number, l: number, seg = 20): THREE.ConeGeometry => cached(`cn|${r}|${l}|${seg}`, () => new THREE.ConeGeometry(r, l, seg));
export const ball = (r: number, sw = 24, sh = 18): THREE.SphereGeometry => cached(`sp|${r}|${sw}`, () => new THREE.SphereGeometry(r, sw, sh));

// A sheet of corrugated metal standing in the XY plane, ribs running along Y.
export const corrugated = (w: number, l: number, pitch = 0.5, amp = 0.055): THREE.PlaneGeometry => cached(`co|${w.toFixed(2)}|${l.toFixed(2)}|${pitch}`, () => {
  const ribs = Math.max(1, Math.round(w / pitch));
  const g = new THREE.PlaneGeometry(w, l, ribs * 6, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, amp * Math.cos((p.getX(i) / w + 0.5) * ribs * Math.PI * 2));
  g.computeVertexNormals();
  return g;
});

const tinted = <G extends THREE.BufferGeometry>(g: G, v: number): G => {
  const n = g.attributes.position.count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(v), 3));
  return g;
};
const part = (w: number, h: number, d: number, r: number, x: number, y: number, z: number, shade: number): THREE.BufferGeometry => tinted(new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z), shade);

// One wooden pallet (deck boards on three runners), origin at ground level.
export const palletGeo = (() => {
  const parts: THREE.BufferGeometry[] = [];
  for (const x of [-0.5, 0, 0.5]) parts.push(part(0.14, 0.09, 1.2, 0.012, x, 0.045, 0, 0.8));
  for (const z of [-0.5, -0.25, 0, 0.25, 0.5]) parts.push(part(1.2, 0.045, 0.2, 0.01, 0, 0.112, z, 1));
  return mergeGeometries(parts);
})();
export const PALLET_H = 0.135;

// Eight taped cartons, 2 × 2 × 2. The vertex shade keeps the carton body a little darker than its tape.
export const cartonLoadGeo = (() => {
  const parts: THREE.BufferGeometry[] = [];
  for (let l = 0; l < 2; l++) for (const x of [-0.295, 0.295]) for (const z of [-0.295, 0.295]) {
    const y = 0.26 + l * 0.525;
    parts.push(part(0.57, 0.51, 0.57, 0.035, x, y, z, l ? 0.84 : 0.8));
    parts.push(part(0.13, 0.012, 0.572, 0.004, x, y + 0.256, z, 1));                        // tape across the top
    parts.push(part(0.13, 0.2, 0.012, 0.004, x, y + 0.16, z + (z > 0 ? 0.286 : -0.286), 1)); // and down the outer face
  }
  return mergeGeometries(parts);
})();
export const LOAD_H = 1.06;

// Eight stacking crates with rims.
export const crateLoadGeo = (() => {
  const parts: THREE.BufferGeometry[] = [];
  for (let l = 0; l < 2; l++) for (const x of [-0.3, 0.3]) for (const z of [-0.3, 0.3]) {
    const y = l * 0.525;
    parts.push(part(0.53, 0.44, 0.53, 0.05, x, y + 0.22, z, 0.82));
    parts.push(part(0.585, 0.085, 0.585, 0.03, x, y + 0.46, z, 1));
  }
  return mergeGeometries(parts);
})();

/* ---------- materials ---------- */

export interface MatOptions { rough?: number; metal?: number; glow?: number; vertex?: boolean; side?: THREE.Side }
const mats = new Map<string, THREE.MeshStandardMaterial>();
// Soft, slightly glossy plastic. Pass { rough, metal, glow, vertex } to vary it.
export function mat(c?: string, { rough = 0.62, metal = 0, glow = 0, vertex = false, side }: MatOptions = {}): THREE.MeshStandardMaterial {
  const key = `${c}|${rough}|${metal}|${glow}|${vertex}|${side ?? ''}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal, vertexColors: vertex });
    if (glow) { m.emissive = new THREE.Color(c); m.emissiveIntensity = glow; }
    if (side) m.side = side;
    mats.set(key, m);
  }
  return m;
}
// Lighter (f > 1) or darker (f < 1) version of a '#rrggbb' colour, as a CSS string.
export const shade = (c: string, f: number): string => {
  const mix = (i: number): number => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return Math.round(255 * Math.min(1, f > 1 ? v + (1 - v) * (f - 1) : v * f));
  };
  return `rgb(${mix(1)}, ${mix(3)}, ${mix(5)})`;
};
const flats = new Map<string, THREE.MeshBasicMaterial>();
export function flat(c: string): THREE.MeshBasicMaterial {
  let m = flats.get(c);
  if (!m) { m = new THREE.MeshBasicMaterial({ color: c }); flats.set(c, m); }
  return m;
}

/* ---------- primitives ---------- */

// Rounded box. s = size, p = position, c = colour, r = corner radius.
export function R({ s, p, c, r = 0.1, m, shadow = true, ...rest }: { s: Vec3; p?: Vec3; c?: string; r?: number; m?: THREE.Material; shadow?: boolean } & Rest) {
  return (
    <mesh geometry={rbox(s[0], s[1], s[2], r)} material={m ?? mat(c)} position={p}
      castShadow={shadow} receiveShadow dispose={null} {...rest} />
  );
}
// Cylinder along Y by default; axis="x" | "z" lays it down.
export function Cyl({ r, l, p, c, m, axis = 'y', seg, shadow = true, ...rest }: { r: number; l: number; p?: Vec3; c?: string; m?: THREE.Material; axis?: 'x' | 'y' | 'z'; seg?: number; shadow?: boolean } & Rest) {
  const rot: Vec3 = axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
  return (
    <mesh geometry={cyl(r, l, seg)} material={m ?? mat(c)} position={p} rotation={rot}
      castShadow={shadow} receiveShadow dispose={null} {...rest} />
  );
}
export function Ball({ r, p, c, m, shadow = true, ...rest }: { r: number; p?: Vec3; c?: string; m?: THREE.Material; shadow?: boolean } & Rest) {
  return <mesh geometry={ball(r)} material={m ?? mat(c)} position={p} castShadow={shadow} receiveShadow dispose={null} {...rest} />;
}

// Many boxes in one draw call. items: [{ x, y, z, w, h, d }]
export interface BoxItem { x: number; y: number; z: number; w: number; h: number; d: number }
export function Boxes({ items, c, lit = false, shadow = false }: { items: BoxItem[]; c: string; lit?: boolean; shadow?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    items.forEach((it, i) => {
      m.compose(p.set(it.x, it.y, it.z), q, s.set(it.w, it.h, it.d));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    // a new colour or shading makes a new mesh (it is an argument of the mesh), which starts with every box
    // at the origin: so the boxes are placed again whenever those change, not only when the list does
  }, [items, c, lit]);
  if (!items.length) return null;
  return (
    <instancedMesh ref={ref} args={[BOX, lit ? mat(c) : flat(c), items.length]} frustumCulled={false}
      castShadow={shadow} receiveShadow={lit} dispose={null} />
  );
}

// Dashes around a rectangle on the ground, as items for <Boxes>.
export function dashRect(x0: number, z0: number, x1: number, z1: number, y = 0.012, dash = 0.62, gap = 0.44, w = 0.11): BoxItem[] {
  const out: BoxItem[] = [];
  const run = (a: number, b: number, fixed: number, alongX: boolean): void => {
    const len = b - a;
    const n = Math.max(1, Math.round((len + gap) / (dash + gap)));
    const step = len / n;
    for (let i = 0; i < n; i++) {
      const c = a + step * (i + 0.5);
      out.push(alongX ? { x: c, y, z: fixed, w: step - gap, h: 0.02, d: w } : { x: fixed, y, z: c, w, h: 0.02, d: step - gap });
    }
  };
  run(x0, x1, z0, true); run(x0, x1, z1, true); run(z0, z1, x0, false); run(z0, z1, x1, false);
  return out;
}

/* ---------- canvas-painted decals ---------- */

export const FONT = '"Inter", "IBM Plex Sans Arabic", "Segoe UI", system-ui, sans-serif';

// The face the painted labels use (Arabic has its own). Labels painted before it has arrived are
// painted again when it does; once it is there, nothing is painted twice.
const labelFace = (): [font: string, sample: string] => (getLang() === 'ar' ? ['700 64px "IBM Plex Sans Arabic"', 'رصيف'] : ['700 64px "Inter"', 'Bay']);
const fontLoaded = (): boolean => { try { return !document.fonts || document.fonts.check(...labelFace()); } catch { return true; } };
function useFontsReady(): boolean {
  const [ready, setReady] = useState(fontLoaded);
  useEffect(() => {
    if (ready) return undefined;
    let on = true;
    document.fonts.load(...labelFace()).then(() => on && setReady(true)).catch(() => {});
    return () => { on = false; };
  }, [ready]);
  return ready;
}

// The WareTrack cube mark, drawn into a 2D canvas. s is the cube's edge length in pixels.
export function drawCube(g: CanvasRenderingContext2D, cx: number, cy: number, s: number, top: string, left: string, right: string): void {
  const dx = s * 0.866, dy = s * 0.5;
  const poly = (pts: [x: number, y: number][], fill: string): void => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(cx + x, cy + y) : g.moveTo(cx + x, cy + y)));
    g.closePath(); g.fillStyle = fill; g.fill();
  };
  poly([[0, -s], [dx, -dy], [0, 0], [-dx, -dy]], top);
  poly([[-dx, -dy], [0, 0], [0, s], [-dx, dy]], left);
  poly([[dx, -dy], [0, 0], [0, s], [dx, dy]], right);
}

// A plane showing whatever `draw(ctx, w, h)` paints. size is in metres, px is canvas pixels per metre.
export function Decal({ draw, deps = [], size, px = 96, opacity = 1, ...props }: { draw: (g: CanvasRenderingContext2D, w: number, h: number) => void; deps?: unknown[]; size: [w: number, h: number]; px?: number; opacity?: number } & MeshProps) {
  const ready = useFontsReady();
  const tex = useMemo(() => {
    const cv = document.createElement('canvas');
    cv.width = Math.round(size[0] * px); cv.height = Math.round(size[1] * px);
    const g = cv.getContext('2d');
    if (g) draw(g, cv.width, cv.height);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }, [ready, size[0], size[1], px, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => tex.dispose(), [tex]);
  return (
    <mesh {...props}>
      <planeGeometry args={size} />
      <meshStandardMaterial map={tex} transparent opacity={opacity} roughness={0.7} depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
    </mesh>
  );
}

/* ---------- selection ---------- */

// Rounded outline on the ground around the selected or hovered object.
export function Outline({ w, d, c, y = 0.05, t = 0.16, r = 0.6 }: { w: number; d: number; c: string; y?: number; t?: number; r?: number }) {
  const geo = useMemo(() => {
    const rr = (W: number, D: number, rad: number): THREE.Shape => {
      const s = new THREE.Shape();
      const x = -W / 2, z = -D / 2;
      s.moveTo(x + rad, z); s.lineTo(x + W - rad, z); s.quadraticCurveTo(x + W, z, x + W, z + rad);
      s.lineTo(x + W, z + D - rad); s.quadraticCurveTo(x + W, z + D, x + W - rad, z + D);
      s.lineTo(x + rad, z + D); s.quadraticCurveTo(x, z + D, x, z + D - rad);
      s.lineTo(x, z + rad); s.quadraticCurveTo(x, z, x + rad, z);
      return s;
    };
    const outer = rr(w + t * 2, d + t * 2, r + t);
    outer.holes.push(rr(w, d, r));
    return new THREE.ShapeGeometry(outer, 8);
  }, [w, d, t, r]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <group position={[0, y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh geometry={geo} material={flat(c)} />
      <mesh>
        <planeGeometry args={[w, d]} />
        <meshBasicMaterial color={c} transparent opacity={0.1} depthWrite={false} />
      </mesh>
    </group>
  );
}

// HTML pinned to a point in the scene. drei's <Html> re-creates its React root if its DOM parent
// changes, which races under React 19, so it gets one fixed parent from the start.
export const OverlayHost = createContext<RefObject<HTMLElement> | undefined>(undefined);
export function Float({ children, z = 10, ...props }: { children: ReactNode; z?: number } & Omit<ComponentProps<typeof Html>, 'portal' | 'zIndexRange' | 'children'>) {
  const portal = useContext(OverlayHost);
  return (
    <Html portal={portal} center zIndexRange={[z, 0]} style={{ pointerEvents: 'none' }} {...props}>
      {children}
    </Html>
  );
}

// Floating name tag. `text` is a function so the tag stays live without re-rendering its parent.
export function Tag({ y, text, selected }: { y: number; text: () => string; selected?: boolean }) {
  const label = useLive(text);
  return (
    <Float position={[0, y, 0]} z={20}>
      <div className={`tag${selected ? ' tag--sel' : ''}`}>{label}</div>
    </Float>
  );
}

// Click / hover wiring shared by every selectable object. id === null selects the depot itself.
export interface Pick {
  selected: boolean; hovered: boolean;
  handlers: { onClick: (e: ThreeEvent<MouseEvent>) => void; onPointerOver: (e: ThreeEvent<PointerEvent>) => void; onPointerOut: () => void };
}
export function usePick(type: Sel['type'] | 'depot', id: string | null): Pick {
  const key = `${type}:${id}`;
  const selected = useUI((s) => s.selKey === key);
  const hovered = useUI((s) => s.hover === key);
  const handlers = useMemo(() => ({
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (e.delta > 6) return; // that was a camera drag, not a click
      useUI.getState().select(id == null || type === 'depot' ? null : { type, id });
    },
    onPointerOver: (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); if (!useUI.getState().drag) useUI.getState().setHover(key); },
    onPointerOut: () => { if (useUI.getState().hover === key) useUI.getState().setHover(null); },
  }), [type, id, key]);
  return { selected, hovered, handlers };
}

export const lerpAngle = (a: number, b: number, k: number): number => {
  const d = ((((b - a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return a + d * k;
};
