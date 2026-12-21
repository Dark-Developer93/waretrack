// The things that stand in the yard: the warehouse, trucks, forklifts, containers, trees, pins.
// All built from rounded boxes and cylinders so everything shares the same soft, toy-like look.

import * as THREE from 'three';
import { useEffect, useMemo } from 'react';
import { CARRIERS, KINDS } from '@/sim/data';
import {
  R, Cyl, Ball, Decal, FONT, drawCube, shade, mat, flat, corrugated, ball, cone, BOX,
  palletGeo, cartonLoadGeo, crateLoadGeo, PALLET_H, LOAD_H,
} from './kit';
import type { RefObject } from 'react';
import type { ThreeElements } from '@react-three/fiber';
import type { PalletKind, Site } from '@/sim/types';
import type { Palette } from './palette';

const INK = '#232a47';
const TYRE = '#1d2238';
const HUB = '#d9deee';
const GLASS = mat('#1b2444', { rough: 0.12, metal: 0.2 });
const STEEL = '#aeb6cf';

export const DOOR_W = 4.4;
export const DOOR_H = 4.3;
const BASE = 0.9; // white plinth band under the blue cladding

/* ---------- warehouse ---------- */

const gableGeo = (d: number, rise: number, t: number): THREE.ExtrudeGeometry => {
  const s = new THREE.Shape();
  s.moveTo(-d / 2, 0); s.lineTo(d / 2, 0); s.lineTo(0, rise); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false });
};

function Cladding({ w, h, ...props }: { w: number; h: number } & ThreeElements['mesh']) {
  return <mesh geometry={corrugated(w, h, 0.8, 0.06)} castShadow receiveShadow dispose={null} {...props} />;
}

// A gabled hall: blue corrugated walls and roof on a white plinth, with open dock doors on the front.
// `cut` takes the roof off and lowers the front wall, for looking inside.
export function Hall({ x0, x1, z0, z1, H, rise, doors = [], P, interior = true, extras = false, cut = false }: {
  x0: number; x1: number; z0: number; z1: number; H: number; rise: number; doors?: number[]; P: Palette; interior?: boolean; extras?: boolean; cut?: boolean;
}) {
  const W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const t = 0.36;
  const slope = Math.hypot(D / 2, rise) + 0.7;
  const ang = Math.atan2(rise, D / 2);
  const wall = mat(P.wall, { rough: 0.5 });
  const clad = mat(P.wall, { rough: 0.42, side: THREE.DoubleSide });
  const roof = mat(P.roof, { rough: 0.38, side: THREE.DoubleSide });
  const trim = mat(P.trim, { rough: 0.5 });
  const gable = useMemo(() => gableGeo(D, rise, t), [D, rise]);
  useEffect(() => () => gable.dispose(), [gable]); // made for this hall, so it goes with it
  const segs = useMemo(() => {
    const edges = [x0, ...doors.flatMap((d) => [d - DOOR_W / 2, d + DOOR_W / 2]), x1];
    const out: [from: number, to: number][] = [];
    for (let i = 0; i < edges.length; i += 2) out.push([edges[i], edges[i + 1]]);
    return out;
  }, [x0, x1, doors]);
  const cladH = H - BASE;
  const cladY = BASE + cladH / 2;
  const Hf = cut ? BASE + 0.25 : H; // height of the front wall

  return (
    <group>
      <R s={[W + 0.7, 0.16, D + 0.7]} p={[cx, 0.08, cz]} c={P.slab} r={0.06} />

      {/* back and side walls */}
      <R s={[W, H, t]} p={[cx, H / 2, z0 + t / 2]} m={wall} r={0.04} />
      {[[x0, -1], [x1, 1]].map(([x, dir]) => (
        <group key={dir}>
          <R s={[t, H, D]} p={[x - dir * t / 2, H / 2, cz]} m={wall} r={0.04} />
          <Cladding w={D - 0.1} h={cladH} material={clad} position={[x + dir * 0.03, cladY, cz]} rotation={[0, dir * Math.PI / 2, 0]} />
          <R s={[t + 0.16, BASE, D + 0.12]} p={[x - dir * t / 2, BASE / 2, cz]} m={trim} r={0.05} />
          <mesh geometry={gable} material={wall} position={[x - (dir > 0 ? t : 0), H, cz]} rotation={[0, Math.PI / 2, 0]} castShadow receiveShadow dispose={null} />
        </group>
      ))}

      {/* front wall, broken by the dock doors */}
      {segs.map(([a, b]) => (
        <group key={a}>
          <R s={[b - a, Hf, t]} p={[(a + b) / 2, Hf / 2, z1 - t / 2]} m={wall} r={0.04} />
          {!cut && <Cladding w={b - a - 0.06} h={cladH} material={clad} position={[(a + b) / 2, cladY, z1 + 0.03]} />}
          <R s={[b - a + 0.1, BASE, t + 0.16]} p={[(a + b) / 2, BASE / 2, z1 - t / 2]} m={trim} r={0.05} />
        </group>
      ))}
      {cut && doors.map((d) => (
        <group key={d} position={[d, 0, z1 - t / 2]}>
          <R s={[0.36, Hf + 0.25, t + 0.34]} p={[-DOOR_W / 2 - 0.02, (Hf + 0.25) / 2, 0]} m={trim} r={0.08} />
          <R s={[0.36, Hf + 0.25, t + 0.34]} p={[DOOR_W / 2 + 0.02, (Hf + 0.25) / 2, 0]} m={trim} r={0.08} />
        </group>
      ))}
      {!cut && doors.map((d) => (
        <group key={d} position={[d, 0, z1 - t / 2]}>
          <R s={[DOOR_W, H - DOOR_H, t]} p={[0, DOOR_H + (H - DOOR_H) / 2, 0]} m={wall} r={0.04} />
          <Cladding w={DOOR_W} h={H - DOOR_H - 0.3} material={clad} position={[0, DOOR_H + 0.3 + (H - DOOR_H - 0.3) / 2, t / 2 + 0.03]} />
          {/* frame and the rolled-up shutter */}
          <R s={[0.36, DOOR_H + 0.2, t + 0.34]} p={[-DOOR_W / 2 - 0.02, (DOOR_H + 0.2) / 2, 0]} m={trim} r={0.08} />
          <R s={[0.36, DOOR_H + 0.2, t + 0.34]} p={[DOOR_W / 2 + 0.02, (DOOR_H + 0.2) / 2, 0]} m={trim} r={0.08} />
          <R s={[DOOR_W + 0.76, 0.4, t + 0.34]} p={[0, DOOR_H + 0.2, 0]} m={trim} r={0.1} />
          <R s={[DOOR_W - 0.3, 0.62, 0.3]} p={[0, DOOR_H - 0.3, -0.02]} c="#c9d0e6" r={0.14} />
          <pointLight color={P.glow} intensity={P.glowI} distance={11} decay={1.6} position={[0, 3.3, -1.2]} />
        </group>
      ))}

      {/* what you see through the doors */}
      {interior && !cut && <R s={[W - 2 * t - 0.2, H - 0.4, D - 2.8]} p={[cx, 0.2 + (H - 0.4) / 2, z0 + t + (D - 2.8) / 2]} c={P.inside} r={0.02} shadow={false} />}

      {/* roof: two corrugated slopes, ridge cap, white eaves */}
      {!cut && [1, -1].map((dir) => (
        <group key={dir} position={[cx, H + rise / 2 + 0.1, cz + dir * D / 4]} rotation={[dir * ang, 0, 0]}>
          <R s={[W + 1.1, 0.2, slope]} p={[0, 0, dir * 0.2]} c={P.roofEdge} r={0.06} />
          <mesh geometry={corrugated(W + 1.1, slope, 1.05, 0.1)} material={roof} position={[0, 0.17, dir * 0.2]} rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow dispose={null} />
          <R s={[W + 1.2, 0.2, 0.26]} p={[0, -0.02, dir * (slope / 2 + 0.24)]} m={trim} r={0.08} />
          {dir > 0 && extras && [-0.27, 0.27].map((f) => (
            <R key={f} s={[2.6, 0.1, slope * 0.42]} p={[f * W, 0.27, 0.3]} m={mat(P.skylight, { rough: 0.15, glow: P.windowGlow * 0.5 })} r={0.04} shadow={false} />
          ))}
        </group>
      ))}
      {!cut && <R s={[W + 1.2, 0.26, 0.9]} p={[cx, H + rise + 0.26, cz]} c={P.ridge} r={0.12} />}
      {!cut && extras && [-0.33, 0, 0.33].map((f) => (
        <group key={f} position={[cx + f * W, H + rise + 0.38, cz]}>
          <R s={[0.9, 0.5, 0.9]} p={[0, 0.25, 0]} c={P.trim} r={0.1} />
          <R s={[1.2, 0.14, 1.2]} p={[0, 0.56, 0]} c={P.trim} r={0.06} />
        </group>
      ))}
    </group>
  );
}

// The low office wing beside the hall.
export function Annex({ x, z, P }: { x: number; z: number; P: Palette }) {
  return (
    <group position={[x, 0, z]}>
      <R s={[5.6, 3.7, 8]} p={[0, 1.85, 0]} c={P.trim} r={0.14} />
      <R s={[6, 0.3, 8.4]} p={[0, 3.82, 0]} c={P.roof} r={0.12} />
      <R s={[1.25, 2.3, 0.1]} p={[1.4, 1.2, 4.02]} c={P.wall} r={0.06} />
      <R s={[2.3, 1.0, 0.08]} p={[-1.2, 2.0, 4.02]} m={mat(P.window, { rough: 0.15, glow: P.windowGlow })} r={0.06} />
      <R s={[0.08, 1.0, 3.4]} p={[-2.82, 2.0, 0.6]} m={mat(P.window, { rough: 0.15, glow: P.windowGlow })} r={0.04} />
      <R s={[2.2, 0.14, 1.1]} p={[1.4, 2.72, 4.5]} c={P.roof} r={0.05} />
    </group>
  );
}

// Round logo badge and the site code plate on the front wall.
export function Signs({ site, H }: { site: Site; H: number }) {
  const { hw } = site.L;
  return (
    <>
      <Cyl r={1.05} l={0.14} axis="z" p={[0, DOOR_H + (H - DOOR_H) / 2 + 0.25, 0.1]} c="#ffffff" seg={48} />
      <Decal size={[1.9, 1.9]} px={120} position={[0, DOOR_H + (H - DOOR_H) / 2 + 0.25, 0.18]}
        draw={(g, w, h) => drawCube(g, w / 2, h / 2 + 2, w * 0.27, '#7ba3ff', '#2f6bff', '#1b49c9')} />
      <R s={[3, 1.0, 0.1]} p={[hw - 2.5, 3.1, 0.12]} c="#ffffff" r={0.05} />
      <Decal size={[2.8, 0.9]} px={110} position={[hw - 2.5, 3.1, 0.18]} deps={[site.id]}
        draw={(g, w, h) => {
          g.fillStyle = '#2f6bff'; g.font = `700 ${h * 0.62}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(site.id, w / 2, h * 0.54);
        }} />
    </>
  );
}

/* ---------- yard furniture ---------- */

export function Tree({ x, z, s = 1, tone = 0 }: { x: number; z: number; s?: number; tone?: number }) {
  const leaf = ['#45c486', '#37b578', '#5bcf95'][tone % 3];
  return (
    <group position={[x, 0, z]} scale={s}>
      <Cyl r={0.2} l={2} p={[0, 1, 0]} c="#b58d63" seg={12} />
      <mesh geometry={ball(1, 28, 20)} material={mat(leaf, { rough: 0.75 })} position={[0, 3.5, 0]} scale={[1.3, 1.95, 1.3]} castShadow receiveShadow dispose={null} />
    </group>
  );
}

export function Shrub({ x, z, s = 1 }: { x: number; z: number; s?: number }) {
  return (
    <group position={[x, 0, z]} scale={s}>
      <Ball r={0.8} p={[0, 0.55, 0]} c="#49c589" />
      <Ball r={0.6} p={[0.75, 0.42, 0.2]} c="#3ab87b" />
    </group>
  );
}

export function Container({ x, z, y = 0, rot = 0, c, name }: { x: number; z: number; y?: number; rot?: number; c: string; name?: string }) {
  const side = mat(c, { rough: 0.45, side: THREE.DoubleSide });
  return (
    <group position={[x, y, z]} rotation={[0, rot, 0]}>
      <R s={[2.5, 2.6, 6.2]} p={[0, 1.3, 0]} c={c} r={0.07} />
      {[-1, 1].map((dir) => (
        <mesh key={dir} geometry={corrugated(5.9, 2.2, 0.5, 0.05)} material={side} position={[dir * 1.27, 1.3, 0]} rotation={[0, dir * Math.PI / 2, 0]} castShadow receiveShadow dispose={null} />
      ))}
      <R s={[0.08, 2.3, 0.06]} p={[0, 1.3, 3.11]} c={INK} r={0.02} />
      <R s={[0.06, 1.9, 0.08]} p={[-0.5, 1.3, 3.13]} c={STEEL} r={0.02} />
      <R s={[0.06, 1.9, 0.08]} p={[0.5, 1.3, 3.13]} c={STEEL} r={0.02} />
      {name && (
        <Decal size={[4.2, 0.9]} px={90} position={[1.33, 1.5, 0]} rotation={[0, Math.PI / 2, 0]} deps={[name]}
          draw={(g, w, h) => {
            g.fillStyle = '#ffffff'; g.font = `800 ${h * 0.7}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(name, w / 2, h * 0.55);
          }} />
      )}
    </group>
  );
}

export function Bollard({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <Cyl r={0.15} l={1.05} p={[0, 0.52, 0]} c="#f5c64a" seg={16} />
      <Cyl r={0.155} l={0.2} p={[0, 0.72, 0]} c={INK} seg={16} shadow={false} />
      <Ball r={0.15} p={[0, 1.05, 0]} c="#f5c64a" shadow={false} />
    </group>
  );
}

export function TrafficCone({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <R s={[0.5, 0.06, 0.5]} p={[0, 0.03, 0]} c="#f2793a" r={0.02} />
      <mesh geometry={cone(0.19, 0.66)} material={mat('#f2793a')} position={[0, 0.38, 0]} castShadow dispose={null} />
      <Cyl r={0.125} l={0.11} p={[0, 0.36, 0]} c="#ffffff" seg={16} shadow={false} />
    </group>
  );
}

export function LampPost({ x, z, rot = 0, P }: { x: number; z: number; rot?: number; P: Palette }) {
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      <Cyl r={0.2} l={0.5} p={[0, 0.25, 0]} c="#c9d0e6" seg={14} />
      <Cyl r={0.09} l={7.4} p={[0, 3.7, 0]} c="#c9d0e6" seg={12} />
      <R s={[0.12, 0.12, 1.7]} p={[0, 7.3, 0.75]} c="#c9d0e6" r={0.05} />
      <R s={[0.42, 0.14, 0.85]} p={[0, 7.26, 1.55]} c={INK} r={0.06} />
      <R s={[0.3, 0.05, 0.66]} p={[0, 7.17, 1.55]} m={mat(P.lamp, { glow: 0.5 + P.windowGlow })} r={0.02} shadow={false} />
    </group>
  );
}

/* ---------- the gates ---------- */

const ROAD_HALF = 4.7;   // the road is 9.4 m wide
const ARM_PIECES = 8, ARM_PIECE = 1.3;
const wire = new THREE.MeshStandardMaterial({ color: '#aeb6cf', transparent: true, opacity: 0.38, roughness: 0.5, side: THREE.DoubleSide });

// A stretch of wire fence running along z from z0 to z1.
function Fence({ z0, z1 }: { z0: number; z1: number }) {
  const len = Math.abs(z1 - z0), mid = (z0 + z1) / 2, posts = Math.max(2, Math.round(len / 2.6) + 1);
  return (
    <group>
      <mesh geometry={BOX} material={wire} scale={[0.04, 1.7, len]} position={[0, 1.05, mid]} dispose={null} />
      <R s={[0.09, 0.09, len]} p={[0, 1.95, mid]} c={STEEL} r={0.03} shadow={false} />
      {Array.from({ length: posts }, (_, i) => <Cyl key={i} r={0.07} l={2.1} p={[0, 1.05, z0 + ((z1 - z0) * i) / (posts - 1)]} c={STEEL} seg={10} />)}
    </group>
  );
}

// A gate across the yard's road. Origin on the road's centre line; the building is towards -z, and trucks
// come through heading towards -x. There is a cabin on the building side, a barrier arm (`arm` is the
// part that turns, for the scene to raise and lower) and a fence running off on both sides.
// `tier` is the paperless gate upgrade: from its first tier a scanning gantry stands over the lane, so
// nobody has to step out with a clipboard; at the second it has cameras and a signal of its own.
export function GateModel({ P, tier, arm, label }: { P: Palette; tier: number; arm: RefObject<THREE.Group | null>; label: string }) {
  const pivot = -ROAD_HALF - 0.6, glass = mat(P.window, { rough: 0.15, glow: P.windowGlow });
  const scan = tier >= 2 ? '#3ddc84' : '#35d0ba';
  return (
    <group>
      {/* the line to stop at, a truck's length before the barrier */}
      <mesh geometry={BOX} material={flat(P.mark)} scale={[0.34, 0.02, ROAD_HALF * 2 - 0.8]} position={[2.2, 0.014, 0]} dispose={null} />

      {/* barrier: a post with the arm's pivot on it, and a rest for the arm's far end */}
      <R s={[0.9, 0.2, 0.9]} p={[0, 0.1, pivot]} c={P.slab} r={0.06} />
      <R s={[0.52, 1.25, 0.52]} p={[0, 0.72, pivot]} c="#f5c64a" r={0.12} />
      <R s={[0.56, 0.16, 0.56]} p={[0, 1.38, pivot]} c={INK} r={0.06} shadow={false} />
      <R s={[0.9, 0.2, 0.9]} p={[0, 0.1, -pivot]} c={P.slab} r={0.06} />
      <R s={[0.22, 1.0, 0.22]} p={[0, 0.6, -pivot]} c={INK} r={0.06} />
      <R s={[0.4, 0.14, 0.3]} p={[0, 1.02, -pivot]} c={INK} r={0.05} shadow={false} />
      <group ref={arm} position={[0, 1.16, pivot]}>
        <R s={[0.36, 0.4, 1.0]} p={[0, 0, -0.45]} c={INK} r={0.08} />
        {Array.from({ length: ARM_PIECES }, (_, i) => (
          <R key={i} s={[0.13, 0.17, ARM_PIECE]} p={[0, 0, 0.3 + ARM_PIECE * (i + 0.5)]} c={i % 2 ? '#ffffff' : '#e5484d'} r={0.05} />
        ))}
        <Ball r={0.13} p={[0, -0.02, 0.3 + ARM_PIECE * ARM_PIECES]} m={mat('#ff5a5a', { glow: 0.7 })} shadow={false} />
      </group>

      {/* the gate cabin */}
      <group position={[0, 0, pivot - 2.6]}>
        <R s={[3.1, 0.18, 3.0]} p={[0, 0.09, 0]} c={P.slab} r={0.05} />
        <R s={[2.7, 2.6, 2.5]} p={[0, 1.45, 0]} c={P.trim} r={0.14} />
        <R s={[3.2, 0.24, 3.0]} p={[0, 2.86, 0.1]} c={P.roof} r={0.1} />
        <R s={[1.9, 0.95, 0.08]} p={[0.1, 1.85, 1.26]} m={glass} r={0.05} shadow={false} />
        <R s={[0.08, 0.95, 1.5]} p={[1.36, 1.85, 0.2]} m={glass} r={0.04} shadow={false} />
        <R s={[0.08, 2.0, 0.9]} p={[-1.36, 1.2, -0.2]} c={P.wall} r={0.05} shadow={false} />
        <R s={[0.6, 0.08, 0.34]} p={[0, 2.7, 1.42]} m={mat(P.lamp, { glow: 0.5 + P.windowGlow })} r={0.03} shadow={false} />
        {/* which way the gate is for, on a board over the roof where the barrier does not hide it */}
        <R s={[2.3, 0.78, 0.14]} p={[0, 3.42, 1.2]} c={P.wall} r={0.06} />
        <R s={[0.1, 0.5, 0.1]} p={[-0.8, 3.1, 1.2]} c={INK} r={0.03} shadow={false} />
        <R s={[0.1, 0.5, 0.1]} p={[0.8, 3.1, 1.2]} c={INK} r={0.03} shadow={false} />
        <Decal size={[2.1, 0.62]} px={120} position={[0, 3.42, 1.276]} deps={[label]}
          draw={(g, w, h) => {
            g.fillStyle = '#ffffff'; g.font = `800 ${h * 0.8}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(label, w / 2, h * 0.56);
          }} />
      </group>

      {/* the fence the gate is in */}
      <Fence z0={-pivot + 0.5} z1={-pivot + 7} />
      <Fence z0={pivot - 4.2} z1={pivot - 8.4} />

      {/* paperless: plates and loads are read as the truck rolls under the gantry */}
      {tier >= 1 && (
        <group position={[5.2, 0, 0]}>
          {[-1, 1].map((side) => (
            <group key={side} position={[0, 0, side * (ROAD_HALF + 1.1)]}>
              <R s={[0.9, 0.2, 0.9]} p={[0, 0.1, 0]} c={P.slab} r={0.06} />
              <R s={[0.36, 6.1, 0.36]} p={[0, 3.15, 0]} c="#c9d0e6" r={0.08} />
              {tier >= 2 && <Ball r={0.17} p={[0, 6.36, 0]} m={mat(scan, { glow: 1.1 })} shadow={false} />}
            </group>
          ))}
          <R s={[0.5, 0.5, ROAD_HALF * 2 + 2.9]} p={[0, 6.05, 0]} c={P.wall} r={0.12} />
          {/* the scanner: a strip of light on the side the trucks come from, and one looking down at the lane */}
          <R s={[0.06, 0.18, ROAD_HALF * 2 - 0.2]} p={[0.27, 6.05, 0]} m={mat(scan, { glow: 1 })} r={0.03} shadow={false} />
          <R s={[0.16, 0.1, ROAD_HALF * 2 - 0.6]} p={[0, 5.76, 0]} m={mat(scan, { glow: 1 })} r={0.04} shadow={false} />
          {tier >= 2 && [-2.4, 2.4].map((z) => (
            <group key={z} position={[-0.1, 5.5, z]}>
              <R s={[0.5, 0.3, 0.3]} p={[0, 0, 0]} c={INK} r={0.06} shadow={false} />
              <Cyl r={0.09} l={0.12} axis="x" p={[-0.3, 0, 0]} m={GLASS} seg={12} shadow={false} />
            </group>
          ))}
        </group>
      )}
    </group>
  );
}

// A pallet with its load, as ordinary meshes (used on forklift forks).
export function PalletLoad({ kind, ...props }: { kind: PalletKind } & ThreeElements['group']) {
  const load = kind === 'crate' ? crateLoadGeo : cartonLoadGeo;
  return (
    <group {...props}>
      <mesh geometry={palletGeo} material={mat('#d2a56d', { vertex: true, rough: 0.8 })} castShadow receiveShadow dispose={null} />
      <mesh geometry={load} material={mat(KINDS[kind], { vertex: true, rough: 0.68 })} position={[0, PALLET_H, 0]} castShadow receiveShadow dispose={null} />
    </group>
  );
}

/* ---------- vehicles ---------- */

function Wheel({ x, z, r = 0.55, w = 0.44 }: { x: number; z: number; r?: number; w?: number }) {
  return (
    <group position={[x, r, z]}>
      <Cyl r={r} l={w} axis="x" c={TYRE} m={mat(TYRE, { rough: 0.85 })} />
      <Cyl r={r * 0.5} l={w + 0.04} axis="x" c={HUB} seg={18} shadow={false} />
    </group>
  );
}

// Forward is +z. Origin on the ground under the middle of the vehicle; 11.6 m long.
export function TruckModel({ carrier, lamp }: { carrier: number; lamp: string }) {
  const k = CARRIERS[carrier];
  const body = mat(k.trailer, { rough: 0.42 });
  const cab = mat(k.cab, { rough: 0.38 });
  return (
    <group>
      {/* trailer */}
      <R s={[2.3, 0.24, 8.1]} p={[0, 1.0, -1.65]} c={INK} r={0.06} />
      <R s={[2.5, 2.8, 8.3]} p={[0, 2.5, -1.65]} m={body} r={0.2} />
      <R s={[2.54, 0.3, 8.0]} p={[0, 1.34, -1.65]} c={k.ink} r={0.08} shadow={false} />
      <R s={[0.05, 2.4, 0.04]} p={[0, 2.5, -5.8]} c="#c5cbe0" r={0.01} shadow={false} />
      <R s={[2.2, 0.14, 0.2]} p={[0, 0.72, -5.7]} c={INK} r={0.05} />
      <R s={[0.34, 0.16, 0.06]} p={[-0.95, 1.2, -5.8]} m={mat('#ff5a5a', { glow: 0.6 })} r={0.03} shadow={false} />
      <R s={[0.34, 0.16, 0.06]} p={[0.95, 1.2, -5.8]} m={mat('#ff5a5a', { glow: 0.6 })} r={0.03} shadow={false} />
      {[-1, 1].map((dir) => (
        <Decal key={dir} size={[6.4, 1.5]} px={72} position={[dir * 1.262, 2.75, -1.65]} rotation={[0, dir * Math.PI / 2, 0]} deps={[carrier]}
          draw={(g, w, h) => {
            drawCube(g, h * 0.62, h * 0.53, h * 0.3, shade(k.ink, 1.5), k.ink, shade(k.ink, 0.72));
            g.fillStyle = k.ink; g.font = `700 ${h * 0.5}px ${FONT}`; g.textBaseline = 'middle';
            g.fillText(k.name, h * 1.18, h * 0.56);
          }} />
      ))}
      {/* cab */}
      <R s={[2.2, 0.3, 3.4]} p={[0, 0.9, 3.9]} c={INK} r={0.08} />
      <R s={[2.46, 2.3, 2.45]} p={[0, 2.05, 4.5]} m={cab} r={0.36} />
      <R s={[2.3, 0.75, 1.7]} p={[0, 3.3, 4.12]} m={cab} r={0.3} />
      <R s={[2.12, 0.92, 0.14]} p={[0, 2.5, 5.68]} m={GLASS} r={0.07} shadow={false} />
      <R s={[0.14, 0.8, 1.15]} p={[-1.18, 2.5, 4.85]} m={GLASS} r={0.06} shadow={false} />
      <R s={[0.14, 0.8, 1.15]} p={[1.18, 2.5, 4.85]} m={GLASS} r={0.06} shadow={false} />
      <R s={[1.7, 0.56, 0.12]} p={[0, 1.42, 5.7]} c={INK} r={0.06} shadow={false} />
      <R s={[2.5, 0.44, 0.42]} p={[0, 0.78, 5.62]} c="#e7eaf5" r={0.16} />
      <R s={[0.44, 0.22, 0.1]} p={[-0.86, 1.08, 5.74]} m={mat(lamp, { glow: 0.9 })} r={0.05} shadow={false} />
      <R s={[0.44, 0.22, 0.1]} p={[0.86, 1.08, 5.74]} m={mat(lamp, { glow: 0.9 })} r={0.05} shadow={false} />
      <R s={[0.14, 0.52, 0.24]} p={[-1.42, 2.62, 5.28]} c={INK} r={0.05} />
      <R s={[0.14, 0.52, 0.24]} p={[1.42, 2.62, 5.28]} c={INK} r={0.05} />
      <Cyl r={0.33} l={1.3} axis="z" p={[-0.98, 0.82, 3.05]} c={STEEL} m={mat(STEEL, { rough: 0.3, metal: 0.4 })} seg={18} />
      <Cyl r={0.33} l={1.3} axis="z" p={[0.98, 0.82, 3.05]} c={STEEL} m={mat(STEEL, { rough: 0.3, metal: 0.4 })} seg={18} />
      {[4.75, 2.0, -3.7, -4.95].map((z) => (
        <group key={z}><Wheel x={-1.06} z={z} /><Wheel x={1.06} z={z} /></group>
      ))}
    </group>
  );
}

// Forward is +z. Origin on the ground between the wheels. `load` is a product kind or null; `n` pallets of it, stacked.
// `heavy` is the double pallet handler: a wider carriage with four forks, in its own colour, carrying two stacks side by side.
export function ForkliftModel({ load, n = 1, tone = 0, heavy = false }: { load: PalletKind | null; n?: number; tone?: number; heavy?: boolean }) {
  const paint = heavy ? ['#ee6a3a', '#ee6a3a', '#e2572f', '#ee6a3a'][tone % 4] : ['#f6b92b', '#f6b92b', '#f59a2e', '#f6b92b'][tone % 4];
  const stacks: [x: number, pallets: number][] = n > 2 ? [[-0.64, Math.ceil(n / 2)], [0.64, Math.floor(n / 2)]] : [[0, n]];
  const vest = ['#f2793a', '#2f6bff', '#f2793a', '#19a79b'][tone % 4];
  return (
    <group>
      <group scale={1.22}>
        <R s={[1.22, 0.78, 1.95]} p={[0, 0.74, -0.2]} c={paint} r={0.2} />
        <R s={[1.26, 0.96, 0.72]} p={[0, 0.82, -1.05]} c={paint} r={0.3} />
        <R s={[1.28, 0.2, 2.0]} p={[0, 0.42, -0.25]} c={INK} r={0.08} />
        <R s={[0.95, 0.4, 0.36]} p={[0, 1.24, 0.42]} c={INK} r={0.1} />
        {/* driver */}
        <R s={[0.62, 0.2, 0.6]} p={[0, 1.2, -0.5]} c={INK} r={0.08} />
        <R s={[0.5, 0.66, 0.36]} p={[0, 1.6, -0.52]} c={vest} r={0.14} />
        <Ball r={0.2} p={[0, 2.1, -0.5]} c="#f1c7a2" />
        <mesh geometry={ball(1, 28, 20)} material={mat('#ffffff', { rough: 0.4 })} position={[0, 2.19, -0.5]} scale={[0.235, 0.15, 0.25]} castShadow dispose={null} />
        {/* overhead guard */}
        {[[-0.54, 0.5], [0.54, 0.5], [-0.54, -1.0], [0.54, -1.0]].map(([x, z]) => (
          <R key={`${x}${z}`} s={[0.09, 1.42, 0.09]} p={[x, 1.8, z]} c={INK} r={0.03} />
        ))}
        <R s={[1.24, 0.09, 1.66]} p={[0, 2.52, -0.25]} c={INK} r={0.04} />
        <Cyl r={0.09} l={0.14} p={[0.4, 2.63, -0.85]} m={mat('#ff9f2e', { glow: 1.1 })} seg={12} shadow={false} />
        {/* mast, carriage, forks */}
        <R s={[0.13, 2.7, 0.16]} p={[-0.42, 1.45, 0.86]} c={INK} r={0.04} />
        <R s={[0.13, 2.7, 0.16]} p={[0.42, 1.45, 0.86]} c={INK} r={0.04} />
        <R s={[0.95, 0.1, 0.12]} p={[0, 2.72, 0.86]} c={INK} r={0.03} />
        <R s={[heavy ? 2.0 : 1.0, 0.62, 0.1]} p={[0, 0.56, 0.98]} c={INK} r={0.04} />
        {heavy && [-0.84, 0.84].map((x) => <R key={x} s={[0.15, 0.06, 1.3]} p={[x, 0.15, 1.62]} c={STEEL} m={mat(STEEL, { rough: 0.35, metal: 0.5 })} r={0.02} />)}
        <R s={[0.15, 0.06, 1.3]} p={[-0.32, 0.15, 1.62]} c={STEEL} m={mat(STEEL, { rough: 0.35, metal: 0.5 })} r={0.02} />
        <R s={[0.15, 0.06, 1.3]} p={[0.32, 0.15, 1.62]} c={STEEL} m={mat(STEEL, { rough: 0.35, metal: 0.5 })} r={0.02} />
        <Wheel x={-0.62} z={0.45} r={0.36} w={0.3} />
        <Wheel x={0.62} z={0.45} r={0.36} w={0.3} />
        <Wheel x={-0.56} z={-0.9} r={0.3} w={0.28} />
        <Wheel x={0.56} z={-0.9} r={0.3} w={0.28} />
      </group>
      {load && stacks.map(([x, k]) => Array.from({ length: k }, (_, i) => (
        <PalletLoad key={`${x}:${i}`} kind={load} position={[x, 0.24 + i * (PALLET_H + LOAD_H + 0.02), 1.95]} />
      )))}
    </group>
  );
}

/* ---------- map pin ---------- */

const pinTextures = new Map<string, THREE.CanvasTexture>();
function pinTexture(color: string): THREE.CanvasTexture {
  const made = pinTextures.get(color);
  if (made) return made;
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 168;
  const g = cv.getContext('2d')!; // a 2D context is only refused to a canvas that already has another kind
  g.shadowColor = 'rgba(30, 50, 140, 0.35)'; g.shadowBlur = 10; g.shadowOffsetY = 5;
  g.beginPath();
  g.moveTo(64, 156);
  g.bezierCurveTo(64, 120, 14, 104, 14, 62);
  g.arc(64, 62, 50, Math.PI, 0);
  g.bezierCurveTo(114, 104, 64, 120, 64, 156);
  g.fillStyle = color; g.fill();
  g.shadowColor = 'transparent';
  g.beginPath(); g.arc(64, 62, 21, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  pinTextures.set(color, t);
  return t;
}

export function PinSprite({ color = '#2f6bff', size = 2.6, ...props }: { color?: string; size?: number } & ThreeElements['sprite']) {
  return (
    <sprite scale={[size * 0.76, size, 1]} center={[0.5, 0.06]} {...props}>
      <spriteMaterial map={pinTexture(color)} transparent depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

