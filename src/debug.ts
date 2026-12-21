// A handle on the running game for the browser console and for scripted checks. It is only loaded by a
// debug build (VITE_DEBUG=1 npm run dev, or build), never by the site as published.
//
//   __wt.world            the world on screen          __wt.game             the career
//   __wt.ff('world.t > 50000')   run the yard forward until something is true
//   __wt.buy('forklift'), __wt.startScenario(...), …   the same moves the interface makes

import * as store from '@/state/store';
import * as game from '@/game';
import * as i18n from '@/i18n';
import * as prefs from '@/state/prefs';
import * as sound from '@/audio/sound';
import * as ambience from '@/audio/ambience';
import { act, run } from '@/sim/engine';
import { simulate } from '@/sim/bots';
import { cloneWorld } from '@/sim/snapshot';
import type { Site, World } from '@/sim/types';

const handle = {
  get world(): World { return store.world; },
  game: game.game, useUI: store.useUI, camera: store.cameraApi, shop: game, i18n, prefs, sound, ambience,
  act, run,
  lab: { simulate, cloneWorld },
  resetEverything: store.resetEverything, importCareer: store.importCareer, keepYard: store.keepYard,
  answer: store.answer, buy: store.buy, sendToBay: store.sendToBay, service: store.service, reslot: store.reslot,
  signOffer: store.signOffer, rest: store.rest, train: store.train, appoint: store.appoint, openHub: store.openHub, transfer: store.transfer,
  startScenario: store.startScenario, leaveScenario: store.leaveScenario,
  // Run the yard forward a second at a time until `cond` (an expression over `world` and `site`) holds.
  ff(cond: string, max = 20000): number {
    const holds = new Function('world', 'site', `return ${cond}`) as (world: World, site: Site) => unknown;
    let n = 0;
    while (!holds(store.world, store.world.sites[store.useUI.getState().siteIdx]) && n++ < max) run(store.world, 1);
    return n;
  },
};

declare global {
  interface Window { __wt?: typeof handle }
}
window.__wt = handle;
