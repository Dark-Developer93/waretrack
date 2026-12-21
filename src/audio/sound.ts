// Everything the page makes heard, synthesised with Web Audio so there is nothing to download: short
// effects for what happens, and the yard itself in the background (see ambience.ts).
//
// Browsers only let a page make sound after the visitor has touched it, so the audio context is
// created on the first click or key press, and anything asked for before that is simply skipped.
//
//   effects ──► fx (Settings: Effects) ──┐
//                                         ├──► destination
//   ambience ─► bed (Settings: Yard) ────┘

import { usePrefs } from '@/state/prefs';
import { createAmbience } from './ambience';
import type { Ambience, YardScene } from './ambience';

export type { YardScene };

/** Everything that is built once there is an audio context to build it on. */
interface Rig { ctx: AudioContext; fx: GainNode; bed: GainNode; noise: AudioBuffer; yard: Ambience }
let rig: Rig | null = null;
let scene: YardScene | null = null; // what the yard last looked like, kept so the background can start in the right mood

// A slider reads 0 to 100; loudness is heard roughly as its square.
const level = (v: number, full: number): number => full * (v / 100) ** 2;
const FX_FULL = 0.86, BED_FULL = 1.3; // with the sliders where they start (80 and 70), effects are as loud as they always were and the yard sits well under them

// Build the two buses on an audio context. The page's own context comes through here, and so does an
// offline one when the sounds are measured (scripts cannot listen, but they can read a level).
export function mount(context: BaseAudioContext): void {
  // An offline context has everything used here; what it lacks (suspending and resuming by itself) is
  // only asked of the page's own.
  const ctx = context as AudioContext;
  const fx = ctx.createGain(), bed = ctx.createGain();
  fx.connect(ctx.destination); bed.connect(ctx.destination);
  const len = ctx.sampleRate * 2;
  const noise = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const yard = createAmbience(ctx, bed, noise);
  rig = { ctx, fx, bed, noise, yard };
  volumes(true);
  if (scene) yard.set(scene);
}
function volumes(now = false): void {
  if (!rig) return;
  const { ctx, fx, bed } = rig, p = usePrefs.getState();
  const to = (node: GainNode, v: number): void => { if (now) node.gain.value = v; else node.gain.setTargetAtTime(v, ctx.currentTime, 0.08); };
  to(fx, level(p.sfx, FX_FULL));
  to(bed, level(p.ambience, BED_FULL));
}

function start(): void {
  if (rig || !usePrefs.getState().sound) return;
  const AC = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  try { mount(new AC()); } catch { rig = null; }
}
export function unlockSound(): void {
  const go = (): void => { start(); const ctx = rig?.ctx; if (ctx?.state === 'suspended' && usePrefs.getState().sound && !document.hidden) ctx.resume().catch(() => {}); };
  window.addEventListener('pointerdown', go, { passive: true });
  window.addEventListener('keydown', go);
  // The yard stops while its tab is hidden, so its sounds stop with it; and with sound switched off the
  // whole context sleeps, background included.
  const wake = (): void => {
    const ctx = rig?.ctx;
    if (!ctx) return;
    if (document.hidden || !usePrefs.getState().sound) ctx.suspend().catch(() => {});
    else ctx.resume().catch(() => {});
  };
  document.addEventListener('visibilitychange', wake);
  usePrefs.subscribe(() => { volumes(); wake(); });
}

/* ---------- effects ---------- */

// One note: frequency f (gliding to `to`), starting `at` seconds from now, lasting d seconds.
interface NoteOptions { type?: OscillatorType; g?: number; to?: number | null; cut?: number }
interface BurstOptions { type?: BiquadFilterType; f?: number; to?: number | null; q?: number; g?: number; rise?: number }

function note(f: number, at: number, d: number, { type = 'sine', g = 0.16, to = null, cut = 0 }: NoteOptions = {}): void {
  if (!rig) return;
  const { ctx, fx } = rig, t0 = ctx.currentTime + at;
  const osc = ctx.createOscillator(), amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t0);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t0 + d);
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(g, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  let node: AudioNode = osc;
  if (cut) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; osc.connect(lp); node = lp; }
  node.connect(amp); amp.connect(fx);
  osc.start(t0); osc.stop(t0 + d + 0.03);
}
// A burst of noise through one filter: a hiss, a rumble, a click. `rise`: seconds to swell before it dies away.
function burst(at: number, d: number, { type = 'bandpass', f = 1000, to = null, q = 0.7, g = 0.1, rise = 0.01 }: BurstOptions = {}): void {
  if (!rig) return;
  const { ctx, fx, noise } = rig, t0 = ctx.currentTime + at;
  const src = ctx.createBufferSource(), filt = ctx.createBiquadFilter(), amp = ctx.createGain();
  src.buffer = noise; src.loop = true;
  filt.type = type; filt.Q.value = q;
  filt.frequency.setValueAtTime(f, t0);
  if (to) filt.frequency.exponentialRampToValueAtTime(to, t0 + d);
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(g, t0 + rise);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
  src.connect(filt); filt.connect(amp); amp.connect(fx);
  src.start(t0, Math.random() * 1.5); src.stop(t0 + d + 0.05);
}
const run = (notes: number[], step: number, d: number, opts?: NoteOptions): void => notes.forEach((f, i) => note(f, i * step, d, opts));

const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5, G6 = 1568;
const SOUNDS = {
  /* the interface */
  tick: () => note(900, 0, 0.05, { g: 0.05, to: 640 }),
  open: () => note(520, 0, 0.07, { g: 0.05, to: 820 }),
  close: () => note(820, 0, 0.07, { g: 0.05, to: 500 }),
  switch: () => run([440, 660], 0.06, 0.09, { type: 'triangle', g: 0.09 }),
  deny: () => run([220, 185], 0.09, 0.11, { type: 'square', g: 0.05, cut: 900 }),
  /* the player's moves and what they earn */
  assign: () => run([C5, G5], 0.07, 0.12, { type: 'triangle', g: 0.13 }),
  drop: () => note(190, 0, 0.14, { g: 0.2, to: 85 }),
  star1: () => run([C6], 0.09, 0.16, { type: 'triangle', g: 0.11 }),
  star2: () => run([C6, E6], 0.09, 0.16, { type: 'triangle', g: 0.11 }),
  star3: () => run([C6, E6, G6], 0.09, 0.2, { type: 'triangle', g: 0.11 }),
  good: () => { note(E5, 0, 0.28, { g: 0.1 }); note(G5 * 1.5, 0.02, 0.3, { g: 0.06 }); },
  bad: () => note(196, 0, 0.34, { type: 'sawtooth', g: 0.09, to: 130, cut: 700 }),
  alert: () => run([740, 587], 0.16, 0.14, { type: 'square', g: 0.05, cut: 2400 }),
  soft: () => note(520, 0, 0.12, { g: 0.06 }),
  coin: () => run([E6, G6 * 1.19], 0.07, 0.11, { type: 'square', g: 0.04, cut: 5000 }),
  fanfare: () => run([C5, E5, G5, C6], 0.085, 0.22, { type: 'triangle', g: 0.12 }),
  level: () => run([C5, E5, G5, C6, E6, G6], 0.08, 0.26, { type: 'triangle', g: 0.12 }),
  day: () => run([G5, C6, E6], 0.16, 0.5, { g: 0.07 }),
  // three hammer taps: something is being built
  build: () => [0, 0.13, 0.26].forEach((at) => { note(150, at, 0.07, { g: 0.12, to: 70 }); burst(at, 0.04, { f: 2600, g: 0.05, rise: 0.003 }); }),
  /* the yard at work */
  // a truck at the gate: two notes of an air horn, heard from across the yard
  horn: () => { note(311, 0, 0.42, { type: 'sawtooth', g: 0.055, cut: 1100 }); note(370, 0, 0.42, { type: 'sawtooth', g: 0.045, cut: 1100 }); },
  // air brakes as it comes to rest on the bay
  hiss: () => burst(0, 0.55, { type: 'highpass', f: 3200, g: 0.06, rise: 0.02 }),
  // and the engine pulling it away
  rumble: () => { burst(0, 1.1, { type: 'lowpass', f: 140, to: 90, q: 0.5, g: 0.45, rise: 0.25 }); note(52, 0, 1.0, { type: 'sawtooth', g: 0.09, to: 74, cut: 220 }); },
  // a pallet set down
  thud: () => { note(105, 0, 0.1, { g: 0.1, to: 55 }); burst(0, 0.035, { f: 1800, g: 0.025, rise: 0.003 }); },
  // a forklift stops with a clank
  clank: () => { [523, 811, 1307].forEach((f, i) => note(f, 0, 0.32 - i * 0.07, { type: 'triangle', g: 0.05 - i * 0.012 })); note(90, 0, 0.16, { g: 0.12, to: 50 }); },
  // a ratchet: it is mended, or serviced
  ratchet: () => [0, 0.06, 0.12, 0.18, 0.24].forEach((at) => burst(at, 0.03, { f: 2200, q: 3, g: 0.3, rise: 0.002 })),
  // thunder, a long way off: the rain is here
  thunder: () => { burst(0, 2.6, { type: 'lowpass', f: 180, to: 60, q: 0.4, g: 0.85, rise: 0.12 }); burst(0.35, 1.8, { type: 'lowpass', f: 90, q: 0.4, g: 0.5, rise: 0.3 }); },
  // the whistle at the change of shift
  whistle: () => [0, 0.34].forEach((at) => { note(2350, at, 0.26, { g: 0.05, to: 2500 }); burst(at, 0.26, { f: 2400, q: 6, g: 0.06 }); }),
} satisfies Record<string, () => void>;
export type SoundName = keyof typeof SOUNDS;
// The least time between two of the same, in milliseconds: at 4× speed things happen in bunches, and a
// yard where every pallet and every truck is heard in full would be a racket.
const GAP: Partial<Record<SoundName, number>> = { thud: 450, horn: 2600, hiss: 1300, rumble: 1600, clank: 800, ratchet: 800, thunder: 6000, whistle: 3000 };

const last: Partial<Record<SoundName, number>> = {};

const able = (): boolean => !!rig && rig.ctx.state === 'running' && usePrefs.getState().sound;
export function play(name: SoundName): void {
  if (!able() || !SOUNDS[name]) return;
  const now = performance.now();
  if (now - (last[name] ?? 0) < (GAP[name] ?? 110)) return;
  last[name] = now;
  try { SOUNDS[name](); } catch { /* a sound is never worth an error */ }
}
export const SOUND_NAMES = Object.keys(SOUNDS) as SoundName[];
// For measuring: the bare sound, on whatever context is mounted, with none of the checks above.
export const sample = (name: SoundName): void => SOUNDS[name]();

/* ---------- the background ---------- */

// What the yard on screen is doing, a few times a second: { live, forklifts, trucks, reversing, rain, night, inside }.
// The background follows it (ambience.ts); the first shower of a rainy spell brings thunder with it.
export function setScene(next: YardScene): void {
  if (next.rain && scene && !scene.rain) play('thunder');
  scene = next;
  if (rig && able()) rig.yard.set(next);
}
