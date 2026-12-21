// The yard in the background: the air, the road beyond the fence, wind, birds by day and crickets by
// night, rain, and the work itself (forklift motors, a diesel ticking over, the beeper of a truck backing
// onto its bay). All of it is made from one buffer of noise and a few oscillators, and all of it follows
// what the yard on screen is doing.
//
//   createAmbience(ctx, out, noise) -> { set(scene) }
//   scene: { live, forklifts, trucks, reversing, rain, night, inside }
//     live       the clock is running (when it is paused the work falls silent; the air does not)
//     forklifts  how many are driving          trucks     how many are moving
//     reversing  how many are backing onto a bay
//     rain, night, inside (the roof is off and the view is inside the hall)

// Loudness of each layer at its fullest, before the Settings slider. They were set by measuring (see the
// sound check in the README): the bed sits around -40 dBFS, the work a little above it, and nothing in
// here comes near the effects.
const AIR = 0.085, ROAD = 0.11, WIND = 0.04, RAIN = 0.085, MOTORS = 0.02, DIESEL = 0.05, HALL = 0.008;

/** What the yard on screen is doing. */
export interface YardScene { live: boolean; forklifts: number; trucks: number; reversing: number; rain: boolean; night: boolean; inside: boolean }
export interface Ambience {
  set: (scene: YardScene) => void;
  chirp: () => void; cricket: () => void; beeps: () => void; rumble: () => void;
}
interface ToneOptions { type?: OscillatorType; g?: number; glideTo?: number | null; cut?: number }

export function createAmbience(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer): Ambience {
  const now = (): number => ctx.currentTime;
  const gain = (v: number, to: AudioNode): GainNode => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const filter = (type: BiquadFilterType, f: number, q: number, to: AudioNode): BiquadFilterNode => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
  const hiss = (to: AudioNode, at = 0): AudioBufferSourceNode => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(to); s.start(0, at); return s; };
  const osc = (type: OscillatorType, f: number, to: AudioNode): OscillatorNode => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
  // a slow swell: an oscillator far below hearing, added to a gain or a filter's frequency
  const swell = (hz: number, depth: number, param: AudioParam): void => { const g = ctx.createGain(); g.gain.value = depth; g.connect(param); osc('sine', hz, g); };
  const glide = (param: AudioParam, v: number, over = 0.6): void => { param.setTargetAtTime(v, now(), over); };

  // What the open air carries. It drops back when the roof is off and the view is inside the hall.
  const outside = gain(1, out);
  hiss(filter('lowpass', 480, 0.5, gain(AIR, outside)));
  const road = gain(ROAD, outside);
  hiss(filter('lowpass', 170, 0.6, road), 0.7);
  swell(0.07, ROAD * 0.55, road.gain); // traffic comes and goes
  const wind = gain(WIND, outside), windBand = filter('bandpass', 620, 0.8, wind);
  hiss(windBand, 1.1);
  swell(0.13, WIND * 0.6, wind.gain);
  swell(0.05, 180, windBand.frequency);

  const rain = gain(0, out);
  hiss(filter('bandpass', 1500, 0.4, rain), 0.3);

  // Forklifts: electric motors, a low buzz with a faint whine on top.
  const motors = gain(0, out), motorTone = filter('lowpass', 320, 0.7, motors);
  osc('sawtooth', 82, motorTone);
  osc('square', 123.5, gain(0.35, motorTone));
  osc('sine', 640, gain(0.05, motors));
  // Trucks: a diesel ticking over, which is a low rumble chopped a dozen times a second.
  const diesel = gain(0, out), chug = gain(0.6, diesel), dieselTone = filter('lowpass', 120, 0.8, chug);
  hiss(dieselTone, 0.4);
  osc('sawtooth', 46, gain(0.5, dieselTone));
  swell(12, 0.35, chug.gain);
  // Inside the hall: the lights and the fans.
  const hall = gain(0, out);
  osc('sine', 100, hall);
  osc('sine', 200, gain(0.3, hall));

  // One short tone among the background's passing sounds, somewhere between left and right.
  function tone(to: AudioNode, f: number, at: number, d: number, { type = 'sine', g = 0.01, glideTo = null, cut = 0 }: ToneOptions = {}): void {
    const t0 = now() + at;
    const o = ctx.createOscillator(), amp = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t0);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, t0 + d);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(g, t0 + Math.min(0.012, d / 3));
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    let node: AudioNode = o;
    if (cut) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; o.connect(lp); node = lp; }
    node.connect(amp); amp.connect(to);
    o.start(t0); o.stop(t0 + d + 0.03);
  }
  const somewhere = (to: AudioNode): AudioNode => {
    if (!('createStereoPanner' in ctx)) return to; // older browsers: everything from the middle
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.4 - 0.7;
    pan.connect(to);
    return pan;
  };
  // A bird: two to four quick rising notes.
  function chirp(): void {
    const to = somewhere(outside), f = 2600 + Math.random() * 1700, n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) tone(to, f * (1 + 0.05 * i), i * 0.11 + Math.random() * 0.02, 0.075, { g: 0.02 + Math.random() * 0.012, glideTo: f * 1.24 });
  }
  // A cricket: a short run of very short high notes.
  function cricket(): void {
    const to = somewhere(outside), f = 4100 + Math.random() * 500;
    for (let i = 0; i < 5; i++) tone(to, f, i * 0.036, 0.024, { g: 0.012 });
  }
  // A truck backing up: three beeps.
  function beeps(): void {
    for (let i = 0; i < 3; i++) tone(out, 1050, i * 0.42, 0.2, { type: 'square', g: 0.018, cut: 2400 });
  }
  // Thunder, further off than the clap that opens a shower (that one is an effect, in sound.ts).
  function rumble(): void {
    const t0 = now(), src = ctx.createBufferSource(), amp = ctx.createGain(), low = filter('lowpass', 110, 0.4, amp);
    src.buffer = noise; src.loop = true; src.connect(low); amp.connect(out);
    amp.gain.setValueAtTime(0.0001, t0);
    amp.gain.exponentialRampToValueAtTime(0.3, t0 + 0.4);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.2);
    src.start(t0, Math.random()); src.stop(t0 + 3.3);
  }

  let nextBird = 1.5, nextCricket = 0.5, nextBeep = 0, nextThunder = Infinity;
  return {
    set(s) {
      const t = now(), work = s.live ? 1 : 0;
      glide(outside.gain, s.inside ? 0.35 : 1);
      glide(hall.gain, s.inside ? HALL : 0);
      glide(rain.gain, s.rain ? RAIN : 0, 0.8);
      glide(wind.gain, s.rain ? WIND * 2.2 : WIND, 1.5);
      glide(motors.gain, work * Math.min(1, s.forklifts / 3) * MOTORS, 0.4);
      glide(diesel.gain, work * Math.min(1, s.trucks / 2) * DIESEL, 0.5);
      if (s.night) {
        if (t >= nextCricket) { cricket(); nextCricket = t + 0.8 + Math.random() * 0.7; }
      } else if (!s.rain && t >= nextBird) { chirp(); nextBird = t + 2.5 + Math.random() * 8; } // birds sit a shower out
      if (work && s.reversing > 0 && t >= nextBeep) { beeps(); nextBeep = t + 1.5; }
      if (!s.rain) nextThunder = Infinity;
      else if (nextThunder === Infinity) nextThunder = t + 18 + Math.random() * 30;
      else if (t >= nextThunder) { rumble(); nextThunder = t + 22 + Math.random() * 40; }
    },
    // each passing sound on its own, for measuring
    chirp, cricket, beeps, rumble,
  };
}
