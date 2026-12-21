// Remembering a world's past so it can be shown again. A recorder keeps a snapshot every few minutes
// and every move the player made. Any moment in between is rebuilt by restoring the snapshot before it
// and running forward, making the same moves at the same times. The engine is deterministic, so what
// comes out is exactly what was on screen then.

import { run, act } from './engine';
import { snapshot, restore } from './snapshot';
import type { StoredSite, StoredWorld } from './snapshot';
import type { LoggedAction, World } from './types';

interface Snap { t: number; at: number; data: StoredWorld }
/** Everything needed to rebuild a moment: snapshots every few minutes, and every move made in between. */
export interface Recorder { t0: number; snaps: Snap[]; actions: LoggedAction[]; seen: number; next: number }
/** Where a replay has got to in the recorded moves. */
export interface Cursor { i: number }
export interface Replay { world: World; cursor: Cursor }

export const SNAP_EVERY = 600; // simulated seconds between snapshots
const KEEP = 96;               // 16 hours of them

export const createRecorder = (world: World): Recorder => ({ t0: world.t, snaps: [], actions: [], seen: world.logN, next: 0 });

// Call once after every step of the live world.
export function record(rec: Recorder, world: World): void {
  for (; rec.seen < world.logN; rec.seen++) rec.actions.push(world.log[world.log.length - (world.logN - rec.seen)]);
  if (world.t < rec.next) return;
  rec.snaps.push({ t: world.t, at: rec.actions.length, data: snapshot({ ...world, log: [], acc: 0 }) });
  rec.next = world.t + SNAP_EVERY;
  if (rec.snaps.length > KEEP) {
    rec.snaps.shift();
    // moves made before the oldest snapshot can never be replayed again: let them go
    const cut = rec.snaps[0].at;
    if (cut > 0) { rec.actions.splice(0, cut); for (const s of rec.snaps) s.at -= cut; }
  }
}

export const span = (rec: Recorder, world: World): [from: number, to: number] => [rec.snaps[0]?.t ?? world.t, world.t];

// A cursor replays the recorded moves into a world as it is run forward.
function advanceTo(rec: Recorder, w: World, cursor: Cursor, T: number): void {
  const { actions } = rec;
  while (w.t < T) {
    while (cursor.i < actions.length && actions[cursor.i].t <= w.t) {
      if (actions[cursor.i].t === w.t) act(w, actions[cursor.i]);
      cursor.i++;
    }
    run(w, 1);
  }
}

// The world as it was at time T, and the cursor to carry on from there.
export function worldAt(rec: Recorder, T: number): Replay {
  let k = rec.snaps.length - 1;
  while (k > 0 && rec.snaps[k].t > T) k--;
  const snap = rec.snaps[k];
  const w = restore(snap.data);
  const cursor = { i: snap.at };
  advanceTo(rec, w, cursor, T);
  return { world: w, cursor };
}
export const playOn = (rec: Recorder, replay: Replay, T: number): void => advanceTo(rec, replay.world, replay.cursor, T);

// A site as it stood `ago` seconds before T (or at the start of the recording), as raw snapshot data.
export function siteBefore(rec: Recorder, siteId: string, T: number, ago: number): { t: number; site: StoredSite | undefined } | null {
  let best: Snap | null = null;
  for (const s of rec.snaps) { if (s.t <= T - ago) best = s; else break; }
  best ??= rec.snaps[0];
  if (!best || T - best.t < 20 * 60) return null; // too short a stretch to say anything about
  return { t: best.t, site: best.data.sites.find((x) => x.id === siteId) };
}
