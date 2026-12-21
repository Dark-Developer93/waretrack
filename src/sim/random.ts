// Random numbers whose state is plain data, so that it is copied with whatever owns it.
// `o[key]` holds the state of one stream; every call moves it on by one number.
export function draw<K extends string>(o: Record<K, number>, key: K): number {
  const a = (o[key] = (o[key] + 0x6d2b79f5) | 0);
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
// A short private stream started from one number of a longer one. Whatever is decided with it (an
// order's details, an incident's) costs the long stream exactly one number, however many it takes.
export function localRandom<K extends string>(o: Record<K, number>, key: K): () => number {
  const local = { s: (draw(o, key) * 4294967296) | 0 };
  return () => draw(local, 's');
}
// A number in [0, 1) that depends only on the two it is given: for things that must come out the same
// for everyone on the same day.
export function hashed(a: number, b: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
