// The 3D yard. Every component here reads the same site object the HUD reads;
// moving things (trucks, forklifts, pallets) copy their state from it each frame.

import * as THREE from 'three';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { MapControls, Environment, Lightformer, PerformanceMonitor } from '@react-three/drei';
import { EffectComposer, N8AO, TiltShift2, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { world, useUI, useLive, cameraApi, sendToBay, pinForklift, dragPos } from '@/state/store';
import { game, upgradeByKey, nextTier } from '@/game';
import { t, msg, isRtl } from '@/i18n';
import { usePrefs, calm } from '@/state/prefs';
import { KINDS } from '@/sim/data';
import { TRUCK_L, PITCH } from '@/sim/layout';
import { shipState, forkliftState, bayState, stockState, conditionTone, bayNo } from '@/sim/select';
import { raining, free } from '@/sim/engine';
import { serviceDue, condition } from '@/sim/fleet';
import { effect } from '@/sim/upgrades';
import { Icon } from '@/ui/icons';
import { isCold, cordoned } from '@/sim/goods';
import {
  BOX, R, Cyl, Boxes, Decal, FONT, Outline, Tag, Float, OverlayHost, usePick, mat, corrugated, dashRect, lerpAngle,
  palletGeo, cartonLoadGeo, crateLoadGeo, PALLET_H, LOAD_H,
} from './kit';
import {
  Hall, Annex, Signs, Tree, Shrub, Container, Bollard, TrafficCone, LampPost, GateModel, TruckModel, ForkliftModel, PinSprite, DOOR_W, DOOR_H,
} from './models';
import { Pal, usePal, skyAt, paletteOf } from './palette';
import type { ReactNode } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import type * as Sim from '@/sim/types';
import type { Drag } from '@/state/store';
import type { BoxItem, Vec3 } from './kit';

/** What is used here of the camera controls drei keeps in the store (MapControls, makeDefault). */
interface Controls {
  target: THREE.Vector3; enabled: boolean;
  update: () => void;
  addEventListener: (type: 'start', listener: () => void) => void;
  removeEventListener: (type: 'start', listener: () => void) => void;
}
const useControls = (): Controls | null => useThree((s) => s.controls) as Controls | null;
/** Where the camera is, or is going: what it looks at, from how far, and from which side. */
interface View { target: THREE.Vector3; r: number; theta: number; phi: number }
interface Spot { x: number; y: number; z: number }

const HALL_H = 6.4;

// The canvas is mounted once and never re-rendered from outside. Everything inside it subscribes
// to the store directly, so a site switch or a theme change only touches the 3D tree.
export default memo(function Scene() {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const overlay = useMemo(() => (host ? { current: host } : undefined), [host]);
  useEffect(() => useUI.subscribe((s) => {
    if (host) host.style.cursor = s.drag ? 'grabbing' : s.hover ? 'pointer' : 'grab';
  }), [host]);
  return (
    <div ref={setHost} className="stage-canvas" style={{ cursor: 'grab' }}>
      {host && (
        <Canvas shadows="percentage" dpr={[1, 1.75]} camera={{ fov: 24, near: 2, far: 900, position: [90, 80, 120] }}
          gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.NeutralToneMapping }}
          onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; }}
          onPointerMissed={() => useUI.getState().select(null)}>
          <OverlayHost.Provider value={overlay}>
            <Yard />
          </OverlayHost.Provider>
        </Canvas>
      )}
    </div>
  );
});

function Yard() {
  const light = usePrefs((p) => p.light);
  const sky = useLive(() => skyAt(world.t, light));
  const P = useMemo(() => paletteOf(sky), [sky]);
  const epoch = useUI((s) => s.epoch);
  const site = world.sites[useUI((s) => s.siteIdx)];
  const rain = useLive(() => raining(site, world.t));
  const heat = useUI((s) => s.heat && s.tool === 'insights');
  const inside = useUI((s) => s.inside);
  // Shades over the staging zones: for good once the yard canopy is bought, or as temporary covers for one
  // shower. The list is read live, so a bay built later gets its shade too.
  const fixed = useLive(() => !!site.up.canopy);
  const racking = useLive(() => site.up.racking);
  const shaded = useLive(() => (site.up.canopy || (rain && site.covered) ? site.bays.filter((b) => !b.locked).map((b) => b.id).join() : ''));
  // Full effects by default. If the device cannot hold a decent frame rate, first drop the pixel ratio,
  // then the post-processing. Settings → Graphics pins it either way ("#hq" on the address pins full quality too).
  const [tier, setTier] = useState(0);
  const setDpr = useThree((s) => s.setDpr);
  const quality = usePrefs((p) => p.quality);
  const pinned = quality !== 'auto' || (typeof location !== 'undefined' && location.hash === '#hq');
  const step = quality === 'low' ? 2 : pinned ? 0 : tier; // 0: everything · 1: fewer pixels · 2: no post-processing
  const fx = step < 2;
  useEffect(() => { const own = window.devicePixelRatio || 1; setDpr(step === 0 ? Math.min(own, 1.75) : step === 1 ? 1 : Math.min(own, 1.25)); }, [step, setDpr]);
  return (
    <Pal.Provider value={P}>
      <color attach="background" args={[rain ? P.bgRain : P.bg]} />
      <PerformanceMonitor onDecline={() => { if (!pinned) setTier((n) => Math.min(2, n + 1)); }} />
      <Lights dim={rain ? 0.72 : 1} fixed={light !== 'clock'} />
      <MapControls makeDefault enableDamping dampingFactor={0.1} minDistance={34} maxDistance={340} minPolarAngle={0.32} maxPolarAngle={1.36} />
      <CameraRig site={site} />
      <group key={`${epoch}:${site.id}`}>
        <Ground site={site} />
        {rain && <Rain />}
        {shaded && site.bays.filter((b) => shaded.split(',').includes(b.id)).map((b) => <Canopy key={b.id} x={b.x} fixed={fixed} />)}
        <Depot site={site} cut={inside} />
        {inside && <Interior site={site} />}
        <Scenery site={site} />
        <Gates site={site} />
        <Storage site={site} />
        <PalletLayer key={racking} site={site} />
        {site.bays.map((bay) => <Bay key={bay.id} site={site} bay={bay} />)}
        <Forklifts site={site} />
        <Trucks site={site} />
        <DamagePins site={site} />
        {heat && <Heat site={site} />}
        <Pops site={site} />
        <DragLayer site={site} />
      </group>
      {fx && (
        <EffectComposer multisampling={4}>
          <N8AO halfRes aoRadius={2.6} distanceFalloff={1.4} intensity={2.3} color={P.ao} quality="medium" />
          <TiltShift2 blur={0.09} taper={0.7} samples={8} />
          <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        </EffectComposer>
      )}
    </Pal.Provider>
  );
}

function Lights({ dim = 1, fixed = false }: { dim?: number; fixed?: boolean }) {
  const P = usePal();
  const ref = useRef<THREE.DirectionalLight>(null);
  useLayoutEffect(() => {
    ref.current?.target.position.set(0, 0, 8);
    ref.current?.target.updateMatrixWorld();
  }, []);
  // The sun (and at night the moon) swings round the yard over the day, so shadows turn and lengthen.
  useFrame(() => {
    const a = fixed ? 0 : (2 * Math.PI * (world.t / 3600 - 13)) / 24;
    const az = -0.98 + 0.78 * Math.sin(a), el = 0.72 + 0.2 * Math.cos(a);
    ref.current?.position.set(110 * Math.sin(az) * Math.cos(el), 110 * Math.sin(el), 8 + 110 * Math.cos(az) * Math.cos(el));
  });
  return (
    <>
      <hemisphereLight args={[P.sky, P.ground, P.hemi * (dim < 1 ? 0.9 : 1)]} />
      <directionalLight ref={ref} position={[-58, 78, 52]} intensity={P.sunI * dim} color={P.sun}
        castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0003} shadow-normalBias={0.06} shadow-radius={5}>
        <orthographicCamera attach="shadow-camera" args={[-84, 84, 84, -84, 1, 320]} />
      </directionalLight>
      {/* a small studio set-up rendered once into the environment map, for soft reflections */}
      <Environment resolution={128} frames={1} environmentIntensity={P.env}>
        <color attach="background" args={['#dfe5ff']} />
        <Lightformer form="rect" intensity={3} color="#ffffff" position={[0, 12, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[30, 30, 1]} />
        <Lightformer form="rect" intensity={1.6} color="#fff1dd" position={[-14, 4, 8]} rotation={[0, Math.PI / 2.4, 0]} scale={[16, 8, 1]} />
        <Lightformer form="rect" intensity={1.1} color="#cfdcff" position={[14, 3, -6]} rotation={[0, -Math.PI / 2, 0]} scale={[16, 8, 1]} />
      </Environment>
    </>
  );
}

// Frames the site when it is first shown and drives the camera buttons. Otherwise the camera is the user's.
function CameraRig({ site }: { site: Sim.Site }) {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera; // the canvas is given one (see Scene)
  const controls = useControls();
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const wide = size.width >= 1000;
  const sized = size.width > 0 && size.height > 0;
  const goal = useRef<View | null>(null);

  // Shift the picture into the part of the screen the HUD leaves free.
  useEffect(() => {
    if (!sized) return;
    // nudged towards the side the narrower panels are on, which swaps in a right-to-left layout
    if (wide) camera.setViewOffset(size.width, size.height, isRtl() ? -80 : 80, 26, size.width, size.height);
    else camera.clearViewOffset();
  }, [camera, size.width, size.height, wide, sized]);

  const home = (): View => {
    const aspect = size.width / size.height;
    const room = wide ? (size.width - 570) / size.width : 1;
    // from the westernmost storage area in use to the easternmost: the areas for special goods lie further out
    const xs = site.skus.map((k) => site.L.stores[k.store].x), hw = site.L.hw;
    const west = Math.min(-hw - 17, ...xs) - 9, east = Math.max(hw + 17, ...xs) + 9;
    const r = ((east - west) * (wide ? 0.82 : 0.66)) / (2 * Math.tan((camera.fov * Math.PI) / 360) * aspect * room);
    return { target: new THREE.Vector3((west + east) / 2 + 2, 1, 7), r: Math.min(300, Math.max(110, r)), theta: 0.66, phi: 0.97 };
  };
  const now = (c: Controls): View => {
    const off = camera.position.clone().sub(c.target);
    const r = off.length();
    return { target: c.target.clone(), r, theta: Math.atan2(off.x, off.z), phi: Math.acos(off.y / r) };
  };
  const place = (c: Controls, g: View): void => {
    c.target.copy(g.target);
    camera.position.set(
      g.target.x + g.r * Math.sin(g.phi) * Math.sin(g.theta),
      g.target.y + g.r * Math.cos(g.phi),
      g.target.z + g.r * Math.sin(g.phi) * Math.cos(g.theta),
    );
    c.update();
  };

  useEffect(() => {
    if (!controls || !sized) return;
    goal.current = null;
    place(controls, home());
    // by the site's name, not the object: scrubbing through the past puts a new copy of the same yard
    // on screen at every step, and the view has to stay where the player put it
  }, [site.id, controls, sized, wide]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!controls) return;
    const stop = (): void => { goal.current = null; };
    controls.addEventListener('start', stop);
    const from = (): View => goal.current ?? now(controls);
    cameraApi.zoom = (dir) => { const g = from(); goal.current = { ...g, r: Math.min(300, Math.max(38, g.r * (dir > 0 ? 0.76 : 1.3))) }; };
    cameraApi.rotate = (dir) => { const g = from(); goal.current = { ...g, theta: g.theta + dir * Math.PI / 6 }; };
    cameraApi.home = () => { goal.current = home(); };
    // where a point of the yard is on the page, for anything in the HUD that has to point at the scene
    cameraApi.project = (x, y, z) => {
      const v = new THREE.Vector3(x, y, z).project(camera);
      const r = gl.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    cameraApi.inside = (on) => { goal.current = on ? { target: new THREE.Vector3(0, 1.5, -5), r: Math.min(home().r, Math.max(64, site.L.hw * 3.6)), theta: 0.34, phi: 0.66 } : home(); };
    cameraApi.focus = (x, z) => { const g = from(); goal.current = { ...g, target: new THREE.Vector3(x, 1, z), r: Math.min(g.r, 92) }; };
    return () => controls.removeEventListener('start', stop);
  }); // re-bound every render so the closures see the current site and size

  useFrame((_, dt) => {
    const g = goal.current;
    if (!g || !controls) return;
    const c = now(controls);
    const k = calm() ? 1 : 1 - Math.exp(-dt * 7); // with less motion asked for, the view is simply there
    const next = {
      target: c.target.lerp(g.target, k),
      r: c.r + (g.r - c.r) * k,
      theta: lerpAngle(c.theta, g.theta, k),
      phi: c.phi + (g.phi - c.phi) * k,
    };
    place(controls, next);
    if (Math.abs(g.r - next.r) < 0.05 && Math.abs(lerpAngle(next.theta, g.theta, 1) - next.theta) < 0.002 && next.target.distanceTo(g.target) < 0.02) goal.current = null;
  });
  return null;
}

/* ---------- ground ---------- */

function Ground({ site }: { site: Sim.Site }) {
  const P = usePal();
  const L = site.L;
  const plots = useLive(() => `${site.bays.map((b) => +b.locked).join('')}${site.forklifts.length}:${site.skus.length}`);
  // `plots` is a signature of what is built: the site object is changed in place, so it alone would never re-run this
  const lines = useMemo(() => {
    const yellow: BoxItem[] = [], white: BoxItem[] = [];
    for (const bay of site.bays) {
      const paint = bay.locked ? white : yellow; // a plot not built yet is only pegged out
      paint.push(...dashRect(bay.x - 2.4, 2.9, bay.x + 2.4, 11.1));                 // staging zone
      paint.push(...dashRect(bay.x - 1.95, 14.2, bay.x + 1.95, 14.2 + TRUCK_L + 0.5)); // truck bay
    }
    for (const sku of site.skus) { const st = L.stores[sku.store]; if (st.type === 'floor' && !st.cls) white.push(...dashRect(st.x - 2.7, st.z - 2.7, st.x + 2.7, st.z + 2.7)); }
    const fleet = site.forklifts.length;
    white.push(...dashRect(-L.hw - 6.1, 0.7, -L.hw - 3.1, L.park(Math.min(fleet, 4) - 1).z + 1.9));
    if (fleet > 4) white.push(...dashRect(-L.hw - 9.2, 2.05, -L.hw - 6.2, L.park(fleet - 1).z + 1.9));
    for (const h of L.holds) white.push(...dashRect(h.x - 1.95, 14.2, h.x + 1.95, 14.2 + TRUCK_L + 0.5));
    for (let x = -330; x < 330; x += 7.5) white.push({ x, y: 0.012, z: L.zRoad, w: 3.2, h: 0.02, d: 0.17 });
    return { yellow, white };
  }, [site, L, plots]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, L.zRoad]}>
        <planeGeometry args={[720, 9.4]} />
        <meshBasicMaterial color={P.road} />
      </mesh>
      <Decal size={[4.2, 0.9]} px={80} opacity={0.9} position={[L.holds[1].x, 0.014, 27.5]} rotation={[-Math.PI / 2, 0, 0]} deps={[P.mark]}
        draw={(g, w, h) => {
          g.fillStyle = P.mark; g.font = `800 ${h * 0.7}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(t('WAITING'), w / 2, h * 0.56);
        }} />
      <Boxes key={`y${plots}`} items={lines.yellow} c={P.paint} />
      <Boxes key={`w${plots}`} items={lines.white} c={P.mark} />
      {/* the ground itself is the background colour; this plane only catches shadows */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
        <planeGeometry args={[900, 900]} />
        <shadowMaterial color={P.shadow} transparent opacity={P.shadowO} />
      </mesh>
    </group>
  );
}

/* ---------- depot building ---------- */

function Depot({ site, cut }: { site: Sim.Site; cut: boolean }) {
  const P = usePal();
  const L = site.L;
  const { hovered, handlers } = usePick('depot', null);
  const doors = useMemo(() => site.bays.map((b) => b.x), [site]);
  return (
    <group {...handlers}>
      <Hall x0={-L.hw + 2.5} x1={L.hw - 6} z0={-24} z1={-12.4} H={HALL_H + 1.9} rise={2.3} P={P} interior={false} />
      <Hall x0={-L.hw} x1={L.hw} z0={-13} z1={0} H={HALL_H} rise={2.4} doors={doors} P={P} extras cut={cut} />
      <Annex x={-L.hw - 2.8} z={-5.5} P={P} />
      {!cut && <Signs site={site} H={HALL_H} />}
      {site.bays.map((bay) => (
        <group key={bay.id}>
          {!cut && <Decal size={[0.5, 0.34]} px={150} position={[bay.x, DOOR_H + 0.2, 0.19]} deps={[bay.n]}
            draw={(g, w, h) => {
              g.fillStyle = '#2f6bff'; g.font = `800 ${h * 0.86}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
              g.fillText(String(bay.n), w / 2, h * 0.56);
            }} />}
          <Bollard x={bay.x - DOOR_W / 2 - 0.85} z={0.9} />
          <Bollard x={bay.x + DOOR_W / 2 + 0.85} z={0.9} />
          {!cut && <Shutter bay={bay} />}
        </group>
      ))}
      {hovered && <group position={[0, HALL_H + 3, -6]}><Tag y={3.4} text={() => `${site.name} · ${site.id}`} /></group>}
    </group>
  );
}

// A dock door stays shut while its bay is not built yet, or while the door is jammed.
function Shutter({ bay }: { bay: Sim.Bay }) {
  const state = useLive(() => (bay.locked ? 'locked' : bay.closedUntil > world.t ? 'jam' : 'open'));
  if (state === 'open') return null;
  const h = DOOR_H - 0.45;
  return (
    <group position={[bay.x, 0, 0]}>
      <mesh geometry={corrugated(h, DOOR_W - 0.1, 0.42, 0.045)} material={mat('#cdd4e8', { rough: 0.5, side: THREE.DoubleSide })}
        position={[0, h / 2 + 0.05, -0.08]} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow dispose={null} />
      {state === 'jam' && (
        <>
          <R s={[3.6, 0.22, 0.22]} p={[0, 0.98, 1.7]} c="#f2793a" r={0.06} />
          <R s={[0.16, 1, 0.16]} p={[-1.6, 0.5, 1.7]} c="#232a47" r={0.04} />
          <R s={[0.16, 1, 0.16]} p={[1.6, 0.5, 1.7]} c="#232a47" r={0.04} />
          <group position={[0, 0, 1.2]}><Bob y={5.4}><PinSprite color="#e5484d" size={2.5} /></Bob></group>
        </>
      )}
    </group>
  );
}

// A shade over a staging zone: a light tarp for the length of a shower, or the bought canopy, which stays.
const tarp = new THREE.MeshStandardMaterial({ color: '#cfe0ff', transparent: true, opacity: 0.6, roughness: 0.3 });
const roofing = new THREE.MeshStandardMaterial({ color: '#8fb2ff', transparent: true, opacity: 0.42, roughness: 0.25 });
function Canopy({ x, fixed }: { x: number; fixed: boolean }) {
  return (
    <group position={[x, 0, 7]}>
      <mesh geometry={BOX} material={fixed ? roofing : tarp} scale={[5.5, 0.1, 9]} position={[0, 3.75, 0]} castShadow={!fixed} dispose={null} />
      {fixed && <mesh geometry={BOX} material={mat('#5c84f0', { rough: 0.4 })} scale={[5.7, 0.16, 0.16]} position={[0, 3.75, 4.5]} dispose={null} />}
      {fixed && <mesh geometry={BOX} material={mat('#5c84f0', { rough: 0.4 })} scale={[5.7, 0.16, 0.16]} position={[0, 3.75, -4.5]} dispose={null} />}
      {[[-2.6, -4.3], [2.6, -4.3], [-2.6, 4.3], [2.6, 4.3]].map(([px, pz]) => <Cyl key={`${px}${pz}`} r={0.07} l={3.75} p={[px, 1.87, pz]} c="#c9d0e6" seg={10} />)}
    </group>
  );
}

function Rain() {
  const P = usePal();
  const ref = useRef<THREE.InstancedMesh>(null);
  const N = 900;
  const drops = useMemo(() => Array.from({ length: N }, (_, i) => ({
    x: ((i * 97) % 1300) / 10 - 62, z: ((i * 57) % 900) / 10 - 34, y: ((i * 31) % 300) / 10, v: 26 + (i % 7) * 2,
  })), []);
  const material = useMemo(() => new THREE.MeshBasicMaterial({ color: P.rain, transparent: true, opacity: 0.55, depthWrite: false }), [P.rain]);
  useFrame((_, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.12));
    const p = new THREE.Vector3(), s = new THREE.Vector3(0.035, 0.95, 0.035);
    const step = Math.min(dt, 0.05);
    drops.forEach((d, i) => {
      d.y -= d.v * step; if (d.y < 0) d.y += 30;
      mesh.setMatrixAt(i, m.compose(p.set(d.x + d.y * 0.12, d.y, d.z), q, s));
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[BOX, material, N]} frustumCulled={false} dispose={null} />;
}

function Scenery({ site }: { site: Sim.Site }) {
  const { hw } = site.L;
  const trees = useMemo(() => {
    const out: { x: number; z: number; s: number; tone: number }[] = [];
    let i = 0;
    for (let x = -hw - 26; x <= hw + 30; x += 6.8) out.push({ x: x + ((i * 37) % 5) * 0.5, z: -31 - ((i * 53) % 7) * 0.7, s: 0.95 + ((i * 29) % 6) * 0.07, tone: i++ });
    for (const z of [-17, -5, 9]) out.push({ x: -hw - 27 - (i % 2) * 2.5, z, s: 1 + (i % 3) * 0.08, tone: i++ });
    for (const z of [-20, -12, 20]) out.push({ x: hw + 27 + (i % 2) * 2, z, s: 1 + (i % 3) * 0.08, tone: i++ });
    for (let x = -hw - 40; x <= hw + 10; x += 15.5) out.push({ x: x + (i % 3), z: 47 + (i % 4), s: 1.05, tone: i++ });
    return out;
  }, [hw]);
  const P = usePal();
  const h0 = site.L.holds[0], h2 = site.L.holds[2];
  return (
    <group>
      <LampPost x={-hw - 8.6} z={14.2} rot={0.5} P={P} />
      <LampPost x={hw + 26} z={15.4} rot={-1.2} P={P} /> {/* clear of the cross lane, which runs out to the storage areas at the east end */}
      <TrafficCone x={h0.x - 2.6} z={h0.z + 6.6} />
      <TrafficCone x={h2.x + 2.6} z={h2.z + 6.6} />
      <TrafficCone x={-hw - 6.6} z={0.3} />
      {trees.map((tree) => <Tree key={`${tree.x}|${tree.z}`} {...tree} />)}
      <Shrub x={-hw - 21} z={12} />
      <Shrub x={hw + 34} z={14} s={1.2} />
      <Shrub x={hw - 1} z={-27.5} s={1.1} />
      <Container x={-hw - 10.2} z={-9.2} rot={0.1} c="#17a797" name="TIDELINE" />
      <Container x={-hw - 13.8} z={-8.6} rot={0.1} c="#2d4391" />
      <Container x={-hw - 10.6} z={-9.8} y={2.62} rot={0.22} c="#eef1fb" />
    </group>
  );
}

/* ---------- the gates ---------- */

// How far out the gates stand from the hall's ends: clear of a truck swinging into the last waiting bay
// at the east end, and of the forklift park at the west end.
const GATE_IN = 25, GATE_OUT = 17;

// The yard's road has a gate at each end. Trucks come in from the east and leave to the west, and the
// barrier goes up ahead of each one. The yard does not make trucks queue at a barrier: the time a gate
// costs is the paperwork a finished truck waits for on its bay, which is what the paperless gate cuts.
function Gates({ site }: { site: Sim.Site }) {
  const tier = useLive(() => site.up.gate);
  const { hw } = site.L;
  return (
    <>
      <Gate site={site} x={hw + GATE_IN} way="in" tier={tier} />
      <Gate site={site} x={-hw - GATE_OUT} way="out" tier={tier} />
    </>
  );
}

function Gate({ site, x, way, tier }: { site: Sim.Site; x: number; way: 'in' | 'out'; tier: number }) {
  const P = usePal();
  const arm = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);
  useFrame((_, dt) => {
    const g = arm.current;
    if (!g) return;
    // up for any truck on the road near the gate; from further away the faster the clock runs
    const reach = 12 + 6 * Math.max(1, useUI.getState().speed);
    const up = site.trucks.some((tr) => Math.abs(tr.z - site.L.zRoad) < 1.5 && Math.abs(tr.x - x) < reach);
    const want = up ? -1.45 : 0;
    g.rotation.x = calm() ? want : g.rotation.x + (want - g.rotation.x) * (1 - Math.exp(-dt * 9));
  });
  return (
    <group position={[x, 0, site.L.zRoad]}
      onPointerOver={(e) => { e.stopPropagation(); setHovered(true); }} onPointerOut={() => setHovered(false)}>
      <GateModel P={P} tier={tier} arm={arm} label={way === 'in' ? t('IN') : t('OUT')} />
      {hovered && (
        <group position={[0, 0, -7]}>
          <Tag y={4.4} text={() => (way === 'in' ? t('Gate in') : t('Gate out · {n} s of paperwork for each truck', { n: effect(site, 'gate') }))} />
        </group>
      )}
    </group>
  );
}

/* ---------- storage and pallets ---------- */

const RACK_BAY = 2.6;
// High-bay racking shows: the racks gain a level at tiers 1 and 3, the floor blocks a layer at tiers 2 and 4.
const rackLevels = (tier: number): number[] => Array.from({ length: 3 + (tier >= 1 ? 1 : 0) + (tier >= 3 ? 1 : 0) }, (_, i) => 0.03 + i * 1.925);
const rackTop = (tier: number): number => rackLevels(tier).length * 1.925 + 0.03;
const floorLayers = (tier: number): number => 2 + (tier >= 2 ? 1 : 0) + (tier >= 4 ? 1 : 0);

// Where the pallets of a storage area stand, in fill order.
function storeSlots(store: Sim.StoreDef, tier = 0): Spot[] {
  const out: Spot[] = [];
  if (store.type === 'rack') {
    for (const y of rackLevels(tier)) for (let b = 0; b < 4; b++) for (const dz of [0.66, 1.94]) out.push({ x: store.x, y, z: store.z0 + b * RACK_BAY + dz });
  } else {
    for (let layer = 0; layer < floorLayers(tier); layer++) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      out.push({ x: store.x + i * 1.52, y: layer * (PALLET_H + LOAD_H), z: store.z + j * 1.52 });
    }
  }
  return out;
}
const shown = (sku: Sim.Sku, cap: number): number => Math.max(1, Math.min(cap, Math.round((sku.pallets / sku.capacity) * cap)));

function Storage({ site }: { site: Sim.Site }) {
  const L = site.L;
  const tier = useLive(() => site.up.racking);
  const frames = useMemo(() => {
    const posts: BoxItem[] = [], beams: BoxItem[] = [];
    const top = rackTop(tier);
    for (const st of L.stores) {
      if (st.type !== 'rack') continue;
      for (const side of [-0.6, 0.6]) {
        for (let b = 0; b <= 4; b++) posts.push({ x: st.x + side, y: (top + 0.1) / 2, z: st.z0 + b * RACK_BAY, w: 0.12, h: top + 0.1, d: 0.12 });
        for (const y of [...rackLevels(tier).slice(1), top]) beams.push({ x: st.x + side, y: y - 0.09, z: st.z0 + 2 * RACK_BAY, w: 0.09, h: 0.15, d: 4 * RACK_BAY });
      }
    }
    return { posts, beams };
  }, [L, tier]);
  return (
    <group>
      <Boxes key={`p${tier}`} items={frames.posts} c="#5568ad" lit shadow />
      <Boxes key={`b${tier}`} items={frames.beams} c="#f28b3d" lit shadow />
      {site.skus.map((sku) => <Store key={sku.id} site={site} sku={sku} tier={tier} />)}
      {site.skus.filter((sku) => sku.cls).map((sku) => <SpecialArea key={sku.id} store={L.stores[sku.store]} />)}
    </group>
  );
}

// The marked-out place for goods that need special handling: a coloured border and its name on the ground.
const AREA: Record<Sim.GoodsClass, [color: string, label: string]> = { chilled: ['#3aa6d8', msg('COLD STORE')], fragile: ['#d9668a', msg('FRAGILE')], hazmat: ['#e0a100', msg('HAZMAT')] };
function SpecialArea({ store }: { store: Sim.StoreDef }) {
  if (!store.cls || store.type !== 'floor') return null; // special goods are kept in a floor block of their own
  const [color, label] = AREA[store.cls];
  return (
    <group position={[store.x, 0, store.z]}>
      <Outline w={6.1} d={6.1} c={color} r={0.5} t={0.2} />
      <Decal size={[5.6, 0.8]} px={80} opacity={0.95} position={[0, 0.014, -3.7]} rotation={[-Math.PI / 2, 0, 0]} deps={[color]}
        draw={(g, w, h) => {
          g.fillStyle = color; g.font = `800 ${h * 0.7}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(t(label), w / 2, h * 0.56);
        }} />
    </group>
  );
}

function Store({ site, sku, tier }: { site: Sim.Site; sku: Sim.Sku; tier: number }) {
  const P = usePal();
  const st = site.L.stores[useLive(() => sku.store)]; // a product can be moved to another storage area
  const { selected, hovered, handlers } = usePick('sku', sku.id);
  const low = useLive(() => sku.pallets <= sku.low);
  const rack = st.type === 'rack';
  const center: Vec3 = st.type === 'rack' ? [st.x, 0, st.z0 + 2 * RACK_BAY] : [st.x, 0, st.z];
  const [w, h, d] = rack ? [1.7, rackTop(tier) + 0.1, 4 * RACK_BAY + 0.4] : [5, 0.2 + floorLayers(tier) * 1.2, 5];
  return (
    <group position={center}>
      <mesh position={[0, h / 2, 0]} {...handlers}>
        <boxGeometry args={[w, h, d]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {(selected || hovered) && <Outline w={w + 0.5} d={d + 0.5} c={P.select} />}
      {low && <Bob y={h + 0.5}><PinSprite color="#f08a2c" size={2.3} /></Bob>}
      {(selected || hovered) && (
        <Tag y={h + (low ? 4.2 : 1.6)} selected={selected}
          text={() => t('{name} · {pallets} pallets · {label}', { name: t(sku.name), pallets: sku.pallets, label: stockState(sku).label })} />
      )}
    </group>
  );
}

// Every pallet standing in the yard, in three draw calls. Rebuilt only when something actually moved.
interface PalletSpot extends Spot { kind: Sim.PalletKind | null }
function PalletLayer({ site }: { site: Sim.Site }) {
  const pallets = useRef<THREE.InstancedMesh>(null), cartons = useRef<THREE.InstancedMesh>(null), crates = useRef<THREE.InstancedMesh>(null);
  const drawn = useRef('');
  const slots = useMemo(() => site.L.stores.map((st) => storeSlots(st, site.up.racking)), [site]); // remounted when the racking grows
  const fixed = useMemo(() => {
    // stock glimpsed through the dock doors
    const out: PalletSpot[] = [];
    site.bays.forEach((bay, i) => {
      for (const dx of [-1.05, 1.05]) for (const layer of [0, 1]) {
        if (layer && (i + (dx > 0 ? 1 : 0)) % 3 === 0) continue;
        out.push({ x: bay.x + dx, y: 0.16 + layer * (PALLET_H + LOAD_H), z: -1.45, kind: (i + (dx > 0 ? 1 : 0)) % 2 ? 'kraft' : 'carton' });
      }
    });
    for (let i = 0; i < 7; i++) out.push({ x: -site.L.hw - 11.4, y: i * PALLET_H, z: 9.6, kind: null });
    for (let i = 0; i < 4; i++) out.push({ x: -site.L.hw - 11.3, y: i * PALLET_H, z: 8.1, kind: null });
    return out;
  }, [site]);
  const MAX = fixed.length + site.bays.length * 8 + slots.reduce((n, s) => n + s.length, 0);

  useFrame(() => {
    const all = pallets.current, boxes = cartons.current, tubs = crates.current;
    if (!all || !boxes || !tubs) return;
    const standing = (s: Sim.Slot): boolean => s.state === 'full' || s.state === 'claimed' || s.state === 'damaged';
    const sig = site.bays.map((b) => b.slots.map((s) => (standing(s) && s.kind ? s.kind[1] : '.')).join('')).join('|')
      + site.skus.map((k) => `${k.store}:${shown(k, slots[k.store].length)}`).join();
    if (sig === drawn.current) return;
    drawn.current = sig;

    const items: PalletSpot[] = [...fixed];
    for (const bay of site.bays) bay.slots.forEach((s, i) => {
      if (standing(s)) items.push({ x: bay.geo.slots[i].x, y: 0, z: bay.geo.slots[i].z, kind: s.kind });
    });
    for (const sku of site.skus) {
      const list = slots[sku.store];
      for (let i = 0, n = shown(sku, list.length); i < n; i++) items.push({ ...list[i], kind: sku.kind });
    }

    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    let nc = 0, nk = 0;
    items.forEach((it, i) => {
      const h = Math.abs(Math.round(it.x * 31 + it.z * 17 + it.y * 7));
      q.setFromAxisAngle(up, (h % 4) * (Math.PI / 2) + ((h % 5) - 2) * 0.012);
      m.compose(p.set(it.x, it.y, it.z), q, one);
      all.setMatrixAt(i, m);
      if (!it.kind) return; // an empty pallet
      m.compose(p.set(it.x, it.y + PALLET_H, it.z), q, one);
      const mesh = it.kind === 'crate' ? tubs : boxes;
      const n = it.kind === 'crate' ? nk++ : nc++;
      mesh.setMatrixAt(n, m);
      mesh.setColorAt(n, col.set(KINDS[it.kind]).offsetHSL(0, 0, ((h % 7) - 3) * 0.008));
    });
    all.count = items.length; boxes.count = nc; tubs.count = nk;
    for (const mesh of [all, boxes, tubs]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  const common = { frustumCulled: false, castShadow: true, receiveShadow: true, dispose: null };
  return (
    <>
      <instancedMesh ref={pallets} args={[palletGeo, mat('#d2a56d', { vertex: true, rough: 0.8 }), MAX]} {...common} />
      <instancedMesh ref={cartons} args={[cartonLoadGeo, mat('#ffffff', { vertex: true, rough: 0.68 }), MAX]} {...common} />
      <instancedMesh ref={crates} args={[crateLoadGeo, mat('#ffffff', { vertex: true, rough: 0.5 }), MAX]} {...common} />
    </>
  );
}

/* ---------- bays ---------- */

function Bob({ y, children }: { y: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (g.current) g.current.position.y = calm() ? y : y + Math.sin(clock.elapsedTime * 2.2) * 0.16; });
  return <group ref={g} position={[0, y, 0]}>{children}</group>;
}

function Bay({ site, bay }: { site: Sim.Site; bay: Sim.Bay }) {
  const P = usePal();
  const { selected, hovered, handlers } = usePick('bay', bay.id);
  const staged = useLive(() => bay.slots.filter((s) => s.state === 'full' || s.state === 'claimed').length);
  const rush = useLive(() => bay.rush);
  const locked = useLive(() => bay.locked);
  const cold = useLive(() => isCold(site, bay));
  const shut = useLive(() => !bay.shipmentId && cordoned(site, bay));
  const tint = rush ? 0.2 : selected ? 0.16 : hovered ? 0.1 : 0;
  const tintColor = rush ? '#f08a2c' : P.select;
  if (locked) return <Plot site={site} bay={bay} />;
  return (
    <group position={[bay.x, 0, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 7]} {...handlers}>
        <planeGeometry args={[4.8, 8.2]} />
        <meshBasicMaterial color={tintColor} transparent opacity={tint} depthWrite={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 14.2 + (TRUCK_L + 0.5) / 2]} {...handlers}>
        <planeGeometry args={[3.9, TRUCK_L + 0.5]} />
        <meshBasicMaterial color={tintColor} transparent opacity={tint} depthWrite={false} />
      </mesh>
      <Decal size={[3.2, 0.9]} px={80} opacity={0.95} position={[0, 0.014, 27.5]} rotation={[-Math.PI / 2, 0, 0]} deps={[bay.n, P.paint]}
        draw={(g, w, h) => {
          g.fillStyle = P.paint; g.font = `800 ${h * 0.7}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(t('BAY {n}', { n: bay.n }), w / 2, h * 0.56);
        }} />
      {cold && <group position={[0, 0, 7]}><Outline w={5.6} d={8.9} c="#3aa6d8" r={0.5} t={0.16} /></group>}
      {shut && <><TrafficCone x={-1.2} z={15.4} /><TrafficCone x={1.2} z={15.4} /><TrafficCone x={0} z={17.2} /></>}
      {staged > 0 && <group position={[0, 0, 7]}><Bob y={2.0}><PinSprite color={P.select === '#2f6bff' ? '#2f6bff' : '#5f8fff'} /></Bob></group>}
      {(selected || hovered) && (
        <group position={[0, 0, 7]}>
          <Tag y={staged > 0 ? 6 : 3} selected={selected} text={() => {
            const st = bayState(site, bay, world.t);
            return t('Bay {n} · {label}{a}', { n: bay.n, label: st.label, a: st.n ? ` ${st.k}/${st.n}` : '' });
          }} />
        </group>
      )}
    </group>
  );
}

// The plot kept free for one more bay.
function Plot({ site, bay }: { site: Sim.Site; bay: Sim.Bay }) {
  const P = usePal();
  const [hovered, setHovered] = useState(false);
  const price = useLive(() => nextTier(site.id, upgradeByKey.bay)?.cost ?? '');
  const forSale = useLive(() => !game.run); // a challenge is played with the yard as it stands
  const open = (e: ThreeEvent<MouseEvent>): void => { e.stopPropagation(); if (e.delta <= 6) useUI.getState().setTool('shop'); };
  return (
    <group position={[bay.x, 0, 0]}>
      {forSale && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 14.6]} onClick={open}
          onPointerOver={(e) => { e.stopPropagation(); setHovered(true); useUI.getState().setHover('plot'); }}
          onPointerOut={() => { setHovered(false); useUI.getState().setHover(null); }}>
          <planeGeometry args={[4.8, 24]} />
          <meshBasicMaterial color={P.select} transparent opacity={hovered ? 0.1 : 0} depthWrite={false} />
        </mesh>
      )}
      <Decal size={[4.4, 0.9]} px={80} opacity={0.9} position={[0, 0.014, 27.5]} rotation={[-Math.PI / 2, 0, 0]} deps={[P.mark]}
        draw={(g, w, h) => {
          g.fillStyle = P.mark; g.font = `800 ${h * 0.66}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
          g.fillText(t('RESERVED'), w / 2, h * 0.56);
        }} />
      {forSale && (
        <Float position={[0, 2.4, 9]} z={8}>
          <div className="pricetag">{t('Build bay {n}', { n: bay.n })}<b>{price}</b></div>
        </Float>
      )}
    </group>
  );
}

// A pin over every pallet that is waiting for a decision or being repacked.
function DamagePins({ site }: { site: Sim.Site }) {
  const sig = useLive(() => site.bays.map((b) => b.slots.map((s) => (s.state === 'damaged' ? 'x' : '.')).join('')).join('|'));
  if (!sig.includes('x')) return null;
  return site.bays.flatMap((bay) => bay.slots.map((s, i) => (s.state === 'damaged' ? (
    <group key={`${bay.id}${i}`} position={[bay.geo.slots[i].x, 0, bay.geo.slots[i].z]}><Bob y={1.6}><PinSprite color="#f08a2c" size={1.9} /></Bob></group>
  ) : null)));
}

// Moving things take their position from the simulation, which steps 30 times a second at 1×.
// Easing towards it keeps the motion smooth at any frame rate; a big jump is taken at once.
function ease(o: THREE.Object3D, x: number, z: number, dt: number): void {
  const dx = x - o.position.x, dz = z - o.position.z;
  if (dx * dx + dz * dz > 40) { o.position.x = x; o.position.z = z; return; }
  const k = 1 - Math.exp(-dt * 22);
  o.position.x += dx * k; o.position.z += dz * k;
}

/* ---------- inside the hall: reserve stock on racks along the back wall, one block per product ---------- */

const IN_LEVELS = [0.2, 2.15, 4.1];
function Interior({ site }: { site: Sim.Site }) {
  const P = usePal();
  const L = site.L;
  const blocks = useMemo(() => {
    const inner = 2 * L.hw - 3, each = inner / site.skus.length;
    return site.skus.map((sku, i) => {
      const cols = Math.max(2, Math.floor((each - 1.6) / 1.4));
      return { sku, x: -L.hw + 1.5 + each * (i + 0.5), cols, w: cols * 1.4, places: cols * IN_LEVELS.length * 2 };
    });
  }, [site, L]);
  // how many places are filled follows the real stock level of each product
  const fill = useLive(() => blocks.map((b) => Math.round((b.sku.pallets / b.sku.capacity) * b.places)).join());
  const racks = useMemo(() => {
    const frames: BoxItem[] = [], beams: BoxItem[] = [], bases: BoxItem[] = [], loads: BoxItem[][] = blocks.map(() => []), lanes: BoxItem[] = [];
    const counts = fill.split(',').map(Number);
    blocks.forEach((b, i) => {
      for (const z of [-12.05, -10.75, -9.4]) for (let c = 0; c <= b.cols; c += 2) frames.push({ x: b.x - b.w / 2 + Math.min(c, b.cols) * 1.4, y: 3.05, z, w: 0.12, h: 6.1, d: 0.12 });
      for (const z of [-12.05, -10.75, -9.4]) for (const y of [...IN_LEVELS.slice(1), 6.05]) beams.push({ x: b.x, y: y - 0.12, z, w: b.w, h: 0.14, d: 0.1 });
      let n = 0;
      for (const y of IN_LEVELS) for (const z of [-11.4, -10.08]) for (let c = 0; c < b.cols; c++) {
        if (n++ >= counts[i]) continue;
        const x = b.x - b.w / 2 + 0.7 + c * 1.4;
        bases.push({ x, y: y + 0.07, z, w: 1.16, h: 0.14, d: 1.02 });
        loads[i].push({ x, y: y + 0.14 + 0.52, z, w: 1.06, h: 1.04, d: 0.94 });
      }
    });
    for (const bay of site.bays) if (!bay.locked) for (const dx of [-2.3, 2.3]) lanes.push({ x: bay.x + dx, y: 0.17, z: -4.4, w: 0.12, h: 0.02, d: 7.2 });
    return { frames, beams, bases, loads, lanes };
  }, [blocks, fill, site]);
  return (
    <group>
      <Boxes items={racks.lanes} c={P.paint} />
      <Boxes items={racks.frames} c="#5568ad" lit shadow />
      <Boxes items={racks.beams} c="#f28b3d" lit shadow />
      <Boxes key={`b${racks.bases.length}`} items={racks.bases} c="#d2a56d" lit shadow />
      {blocks.map((b, i) => <Boxes key={`${b.sku.id}:${racks.loads[i].length}`} items={racks.loads[i]} c={KINDS[b.sku.kind]} lit shadow />)}
      {blocks.map((b) => <InteriorBlock key={b.sku.id} block={b} />)}
    </group>
  );
}

function InteriorBlock({ block }: { block: { sku: Sim.Sku; x: number; w: number } }) {
  const P = usePal();
  const { sku, x, w } = block;
  const { selected, hovered, handlers } = usePick('sku', sku.id);
  return (
    <group position={[x, 0, -10.75]}>
      <mesh position={[0, 3.05, 0]} {...handlers}>
        <boxGeometry args={[w + 0.3, 6.1, 3]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {(selected || hovered) && <Outline w={w + 0.7} d={3.4} c={P.select} y={0.2} />}
      {(selected || hovered) && <Tag y={7.6} selected={selected} text={() => `${t(sku.name)} · ${Math.round((100 * sku.pallets) / sku.capacity)}% · ${stockState(sku).label}`} />}
    </group>
  );
}

/* ---------- where forklifts spend their time, painted on the ground ---------- */

const HEAT_RAMP: [r: number, g: number, b: number][] = [[255, 214, 64], [255, 140, 40], [232, 62, 62]];
function Heat({ site }: { site: Sim.Site }) {
  const { x0, z0, cell, cols, rows } = site.L.heat;
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = cols; c.height = rows;
    const tx = new THREE.CanvasTexture(c);
    tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearFilter; tx.generateMipmaps = false;
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }, [cols, rows]);
  useEffect(() => () => tex.dispose(), [tex]);
  const stamp = useLive(() => Math.floor(world.t / 20));
  useEffect(() => {
    const heat = site.an.heat;
    let max = 0;
    for (let i = 0; i < heat.length; i++) if (heat[i] > max) max = heat[i];
    const g = (tex.image as HTMLCanvasElement).getContext('2d');
    if (!g) return;
    const img = g.createImageData(cols, rows);
    for (let i = 0; i < heat.length; i++) {
      const v = max > 0 ? Math.sqrt(heat[i] / max) : 0; // square root, so quieter paths still show
      const k = Math.min(1.999, v * 2), a = HEAT_RAMP[Math.floor(k)], b = HEAT_RAMP[Math.floor(k) + 1], f = k % 1;
      img.data[i * 4] = a[0] + (b[0] - a[0]) * f;
      img.data[i * 4 + 1] = a[1] + (b[1] - a[1]) * f;
      img.data[i * 4 + 2] = a[2] + (b[2] - a[2]) * f;
      img.data[i * 4 + 3] = v < 0.04 ? 0 : 60 + 170 * v;
    }
    g.putImageData(img, 0, 0);
    tex.needsUpdate = true;
  }, [site, tex, stamp, cols, rows]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x0 + (cols * cell) / 2, 0.04, z0 + (rows * cell) / 2]}>
      <planeGeometry args={[cols * cell, rows * cell]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

/* ---------- direct control: drag a truck or a forklift onto a bay ---------- */

const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const groundHit = new THREE.Vector3();
type DragType = Drag['type'];
interface Press { type: DragType; id: string; pointer: number; x: number; y: number; on: boolean }
const press: { cur: Press | null } = { cur: null }; // the pointer that went down on something draggable, before and during the drag
const OK = '#12a150';

// A waiting truck goes to a free bay; a forklift goes to a bay that has work.
const canDrop = (site: Sim.Site, type: DragType, bay: Sim.Bay, now: number): boolean => (type === 'truck' ? free(site, bay, now) : !!bay.shipmentId && !bay.locked);
function bayUnder(site: Sim.Site, type: DragType, x: number, z: number): string | null {
  if (z < 1 || z > 29) return null;
  const bay = site.bays.find((b) => Math.abs(x - b.x) <= PITCH / 2);
  return bay && canDrop(site, type, bay, world.t) ? bay.id : null;
}

// Pointer handlers that make an object draggable. `can` says whether it may be dragged right now.
// A press that never moves stays an ordinary click; the camera is held still from the press on.
function useDrag(site: Sim.Site, type: DragType, id: string, can: () => boolean) {
  const controls = useControls();
  return useMemo(() => ({
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      if (e.button > 0 || press.cur || useUI.getState().replay != null || !can()) return;
      e.stopPropagation();
      (e.target as Element).setPointerCapture(e.pointerId);
      press.cur = { type, id, pointer: e.pointerId, x: e.clientX, y: e.clientY, on: false };
      if (controls) controls.enabled = false;
    },
    onPointerMove: (e: ThreeEvent<PointerEvent>) => {
      const p = press.cur;
      if (!p || p.id !== id || p.type !== type || p.pointer !== e.pointerId) return;
      if (!e.ray.intersectPlane(GROUND, groundHit)) return;
      dragPos.x = groundHit.x; dragPos.z = groundHit.z;
      if (!p.on) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 7) return;
        p.on = true;
        useUI.setState({ drag: { type, id }, dropBay: null, hover: null });
      }
      const bay = bayUnder(site, type, groundHit.x, groundHit.z);
      if (useUI.getState().dropBay !== bay) useUI.setState({ dropBay: bay });
    },
  }), [site, type, id, controls]); // eslint-disable-line react-hooks/exhaustive-deps
}

// Ends every drag (drop, cancel, Escape) and draws where the thing can go while one is on.
function DragLayer({ site }: { site: Sim.Site }) {
  const controls = useControls();
  const drag = useUI((s) => s.drag);
  const dropBay = useUI((s) => s.dropBay);
  const open = useLive(() => (drag ? site.bays.filter((b) => canDrop(site, drag.type, b, world.t)).map((b) => b.id).join() : ''));
  useEffect(() => {
    const end = (drop: boolean): void => {
      press.cur = null;
      if (controls) controls.enabled = true;
      const s = useUI.getState();
      if (!s.drag) return;
      if (drop && s.dropBay) (s.drag.type === 'truck' ? sendToBay : pinForklift)(s.drag.id, s.dropBay);
      useUI.setState({ drag: null, dropBay: null });
    };
    const cancel = (): void => end(false);
    const mine = (e: PointerEvent): boolean => !press.cur || e.pointerId === press.cur.pointer;
    const up = (e: PointerEvent): void => { if (mine(e)) end(true); };
    const down = (e: PointerEvent): void => { if (!mine(e)) cancel(); }; // a second finger: this is a pinch now, not a drop
    const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') cancel(); };
    window.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', key);
      cancel();
    };
  }, [controls]);
  if (!drag) return null;
  const ids = open ? open.split(',') : [];
  return (
    <>
      {site.bays.filter((b) => ids.includes(b.id)).map((b) => <DropZone key={b.id} bay={b} type={drag.type} on={dropBay === b.id} />)}
      <DragGhost site={site} drag={drag} bay={dropBay ? site.bayById[dropBay] : null} none={ids.length === 0} />
    </>
  );
}

function DropZone({ bay, type, on }: { bay: Sim.Bay; type: DragType; on: boolean }) {
  // trucks land on the truck slot, forklifts on the staging zone in front of the door
  const [w, d, z] = type === 'truck' ? [3.9, TRUCK_L + 0.5, 14.2 + (TRUCK_L + 0.5) / 2] : [4.8, 8.2, 7];
  return (
    <group position={[bay.x, 0, z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <planeGeometry args={[w, d]} />
        <meshBasicMaterial color={OK} transparent opacity={on ? 0.42 : 0.17} depthWrite={false} />
      </mesh>
      <Outline w={w + 0.5} d={d + 0.5} c={OK} r={0.8} t={on ? 0.24 : 0.12} />
    </group>
  );
}

function DragGhost({ site, drag, bay, none }: { site: Sim.Site; drag: Drag; bay: Sim.Bay | null; none: boolean }) {
  const P = usePal();
  const ring = useRef<THREE.Group>(null), line = useRef<THREE.Mesh>(null);
  const c = bay ? OK : P.select;
  useFrame(() => {
    const src = drag.type === 'truck' ? site.trucks.find((tr) => tr.shipmentId === drag.id) : site.forklifts.find((f) => f.id === drag.id);
    if (!src || !ring.current || !line.current) return;
    ring.current.position.set(dragPos.x, 0, dragPos.z);
    const dx = dragPos.x - src.x, dz = dragPos.z - src.z;
    line.current.position.set(src.x + dx / 2, 0.05, src.z + dz / 2);
    line.current.rotation.y = Math.atan2(dx, dz);
    line.current.scale.z = Math.max(0.01, Math.hypot(dx, dz));
  });
  const text = bay
    ? t('To bay {n}', { n: bay.n })
    : none ? (drag.type === 'truck' ? t('No free bay right now') : t('No bay has work right now'))
    : (drag.type === 'truck' ? t('Drop on a free bay') : t('Drop on a busy bay'));
  return (
    <>
      <mesh ref={line}>
        <boxGeometry args={[0.2, 0.02, 1]} />
        <meshBasicMaterial color={c} transparent opacity={0.75} depthWrite={false} />
      </mesh>
      <group ref={ring} position={[dragPos.x, 0, dragPos.z]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
          <ringGeometry args={[0.95, 1.3, 40]} />
          <meshBasicMaterial color={c} transparent opacity={0.9} depthWrite={false} />
        </mesh>
        <Float position={[0, 3.4, 0]} z={40}>
          <div className={`tag tag--drag${bay ? ' tag--drop' : ''}`}>{text}</div>
        </Float>
      </group>
    </>
  );
}

/* ---------- trucks ---------- */

function Trucks({ site }: { site: Sim.Site }) {
  useLive(() => site.trucks.map((tr) => tr.id).join());
  return site.trucks.map((tr) => <Truck key={tr.id} site={site} truck={tr} />);
}

function Truck({ site, truck }: { site: Sim.Site; truck: Sim.Truck }) {
  const P = usePal();
  const L = site.L;
  const g = useRef<THREE.Group>(null);
  const { selected, hovered, handlers } = usePick('shipment', truck.shipmentId);
  // a truck without a bay can be dragged onto one, with autopilot on or off
  const drag = useDrag(site, 'truck', truck.shipmentId, () => {
    const sh = site.shipById.get(truck.shipmentId);
    return !!sh && !sh.bayId && !sh.ev.departed;
  });
  const yourCall = useLive(() => !site.auto && truck.state === 'holding');
  const vip = useLive(() => !!site.shipById.get(truck.shipmentId)?.vip);
  useLayoutEffect(() => { const o = g.current; if (o) { o.rotation.y = truck.th; o.position.set(truck.x, 0, truck.z); } }, [truck]);
  useFrame((_, dt) => {
    const o = g.current;
    if (!o) return;
    ease(o, truck.x, truck.z, dt);
    o.rotation.y = lerpAngle(o.rotation.y, truck.th, 1 - Math.exp(-dt * 3.4 * useUI.getState().speed));
    // trucks grow in far up the road and shrink out at the far end instead of popping
    const edge = Math.min(truck.age / 50, (truck.x - L.exitX) / 8);
    o.scale.setScalar(Math.min(1, Math.max(0.001, edge)));
  });
  return (
    <group ref={g} {...handlers} {...drag}>
      <TruckModel carrier={truck.carrier} lamp={P.lamp} />
      {yourCall && <Bob y={4.6}><PinSprite color="#f08a2c" size={2.6} /></Bob>}
      {vip && !yourCall && <Bob y={4.6}><PinSprite color="#f5b82e" size={2.4} /></Bob>}
      {yourCall && !selected && <Outline w={3.5} d={TRUCK_L + 0.9} c="#f08a2c" r={1} />}
      {(selected || hovered) && <Outline w={3.5} d={TRUCK_L + 0.9} c={P.select} r={1} />}
      {(selected || hovered) && (
        <Tag y={6.3} selected={selected} text={() => {
          const sh = site.shipById.get(truck.shipmentId);
          return sh ? `${truck.id} · ${shipState(site, sh, world.t).label}` : truck.id;
        }} />
      )}
    </group>
  );
}

// "+60 XP" rising from where something was just scored.
function Pops({ site }: { site: Sim.Site }) {
  useLive(() => game.pops.map((p) => p.id).join());
  return game.pops.filter((p) => p.site === site.id).map((p) => (
    <Float key={p.id} position={[p.x, 5.2, p.z]} z={30}>
      <div className="xp">
        {p.stars > 0 && <span className="xp__stars">{'★'.repeat(p.stars)}<i>{'★'.repeat(3 - p.stars)}</i></span>}
        {p.text}
      </div>
    </Float>
  ));
}

/* ---------- forklifts ---------- */

function Forklifts({ site }: { site: Sim.Site }) {
  useLive(() => site.forklifts.length);
  return site.forklifts.map((fl) => <Forklift key={fl.id} site={site} fl={fl} />);
}


function Forklift({ site, fl }: { site: Sim.Site; fl: Sim.Forklift }) {
  const P = usePal();
  const g = useRef<THREE.Group>(null);
  const { selected, hovered, handlers } = usePick('forklift', fl.id);
  const drag = useDrag(site, 'forklift', fl.id, () => !fl.downUntil && !fl.serviceUntil && !fl.serviceWanted);
  const load = useLive(() => fl.load);
  const loadN = useLive(() => fl.loadN);
  const down = useLive(() => !!fl.downUntil);
  const care = useLive(() => (fl.serviceUntil ? 2 : serviceDue(fl) ? 1 : 0)); // 2: being serviced, 1: due and not booked in yet
  const heavy = useLive(() => site.up.forks > 0);
  const left = useLive(() => condition(fl)), tone = useLive(() => conditionTone(fl));
  const bars = usePrefs((p) => p.bars);
  useLayoutEffect(() => { const o = g.current; if (o) { o.rotation.y = fl.th; o.position.set(fl.x, 0, fl.z); } }, [fl]);
  useFrame((_, dt) => {
    const o = g.current;
    if (!o) return;
    ease(o, fl.x, fl.z, dt);
    o.rotation.y = lerpAngle(o.rotation.y, fl.th, 1 - Math.exp(-dt * 8 * useUI.getState().speed));
  });
  return (
    <group ref={g} {...handlers} {...drag}>
      <ForkliftModel load={load} n={loadN} tone={fl.idx} heavy={heavy} />
      {/* its condition, readable from across the yard: the same number and colours as in the lists and its own panel */}
      {bars && (
        <Float position={[0, 3.25, 0]} z={5}>
          <div className={`flbar flbar--${tone}`} aria-hidden="true"><Icon name="wrench" size={10} /><i><b style={{ width: `${left}%` }} /></i></div>
        </Float>
      )}
      {down && <Bob y={3.9}><PinSprite color="#e5484d" size={2.3} /></Bob>}
      {!down && care > 0 && <Bob y={3.9}><PinSprite color={care === 2 ? '#2f6bff' : '#f08a2c'} size={care === 2 ? 2.3 : 1.7} /></Bob>}
      {(selected || hovered) && <group position={[0, 0, 0.3]}><Outline w={2.3} d={4.4} c={P.select} r={0.7} t={0.13} /></group>}
      {(selected || hovered) && <Tag y={4.6} selected={selected} text={() => `${fl.id} · ${forkliftState(site, fl).label}${fl.pin ? ` · ${t('sent to bay {n}', { n: bayNo(fl.pin) })}` : ''}`} />}
    </group>
  );
}
