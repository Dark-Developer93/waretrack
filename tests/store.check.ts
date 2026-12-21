// The store's promises, run without a browser: whatever is put on screen (a challenge, the past, a fresh
// career) hands the yard back as it was left, and no saved career, however broken, stops the game.
// Each case needs its own start-up, so this file runs itself once per case.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SAVE_KEY = 'waretrack.career.v2';
const CASE = process.env.WT_CASE;

/* ---------- a browser's worth of globals, and a frame loop turned by hand ---------- */
function browser(saved: string | null): (frames: number) => void {
  const mem = new Map<string, string>(saved == null ? [] : [[SAVE_KEY, saved]]);
  const page = globalThis as unknown as Record<string, unknown>; // only the few things the store touches are stood in for
  page.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: unknown) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); } };
  page.window = {};
  let clock = 1000, pending: FrameRequestCallback | null = null;
  Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });
  page.requestAnimationFrame = (fn: FrameRequestCallback) => { pending = fn; return 1; };
  return (n) => { for (let i = 0; i < n; i++) { clock += 100; const fn = pending; pending = null; if (!fn) throw new Error('the frame loop has stopped'); fn(clock); } };
}

async function runCase(name: string): Promise<void> {
  const fail = (msg: string): void => { console.log('  FAIL', msg); process.exitCode = 1; };
  const frames = browser(name.startsWith('save:') ? name.slice(5) : null);
  const S = await import('@/state/store');
  const G = await import('@/game');
  const ui = () => S.useUI.getState();
  S.startLoop();
  frames(5);

  if (name.startsWith('save:')) {
    // play on, finish a challenge and earn something: every part of the career gets used
    frames(200);
    S.startScenario(G.SCENARIOS[0]); S.beginShift(); frames(20); G.finishRun(); S.leaveScenario();
    frames(50);
    const g = G.game;
    for (const [k, v] of Object.entries({ xp: g.xp, coins: g.coins, best: g.best, story: G.storyAt() })) if (!Number.isFinite(v) || v < 0) fail(`${k} is ${v}`);
    for (const [k, v] of Object.entries(g.counters)) if (!Number.isFinite(v) || v < 0) fail(`counters.${k} is ${v}`);
    if (!Number.isFinite(G.metric('challengeStars'))) fail('challenge stars cannot be counted');
    return;
  }

  if (name === 'challenge') {
    ui().setSite(1); ui().setManual(true); ui().setSpeed(4);
    const home = S.world, t = home.t;
    S.startScenario(G.SCENARIOS[0]);
    if (!ui().manual || ui().speed !== 0) fail('a challenge starts dispatched by hand and paused behind its briefing');
    S.beginShift(); frames(30);
    S.leaveScenario();
    const now = { siteIdx: ui().siteIdx, manual: ui().manual, speed: ui().speed, auto: S.world.sites[1].auto, present: S.world.sites.map((s) => +s.present).join('') };
    if (S.world !== home || home.t !== t) fail('the yard that was left is not the yard that came back');
    if (JSON.stringify(now) !== JSON.stringify({ siteIdx: 1, manual: true, speed: 4, auto: false, present: '010' })) fail(`came back as ${JSON.stringify(now)}`);
    // and paused stays paused
    ui().setSpeed(0); S.startScenario(G.SCENARIOS[1]); S.leaveScenario();
    if (ui().speed !== 0) fail('a yard left paused came back running');
  }

  if (name === 'timeline') {
    frames(600); // some past to look back at
    const [from, to] = S.timeSpan();
    ui().setSpeed(4); S.seek(to - 300); S.goLive();
    if (ui().speed !== 4) fail('back from the past at another speed');
    ui().setSpeed(1); ui().setSpeed(0);
    const t = S.world.t;
    S.seek(Math.max(from, to - 600));
    if (ui().replay == null) fail('the past did not come on screen');
    S.goLive(); frames(10);
    if (ui().speed !== 0 || S.world.t !== t) fail(`a paused yard ran on after a look at the past (speed ${ui().speed})`);
    // the tour is given in the live yard
    const { startTour } = await import('@/state/tour');
    ui().setTool('insights'); S.seek(to - 300); startTour();
    if (ui().replay != null || ui().tool !== 'play' || ui().tour !== 0) fail('the tour started with the past still on screen');
  }

  if (name === 'reset') {
    for (const i of [1, 2, 0]) ui().setSite(i);
    frames(5);
    if (!G.game.badges.network) fail('three sites visited, no Network Tour badge');
    S.startScenario(G.SCENARIOS[0]); S.beginShift(); frames(10);
    S.resetEverything();
    const g = G.game;
    if (g.run || g.xp !== 0 || g.coins !== 100 || Object.keys(g.badges).length) fail(`after a reset: run ${!!g.run}, xp ${g.xp}, coins ${g.coins}, badges ${Object.keys(g.badges)}`);
    if (ui().siteIdx !== 0 || ui().manual || ui().speed !== 1 || ui().replay != null) fail('a reset does not start at the first site, live, on autopilot');
    frames(5); ui().setSite(1); frames(5);
    if (g.badges.network) fail('Network Tour came back after looking at one other site');
    ui().setSite(2); frames(5);
    if (!g.badges.network) fail('Network Tour cannot be earned again after a reset');
  }

  if (name === 'yard') {
    // the yard is written down as it is played and read back whole
    const { loadYard, dropYard } = await import('@/game/yard');
    const { worldToText } = await import('@/sim/snapshot');
    const { run, act } = await import('@/sim/engine');
    ui().setSite(2); ui().setManual(true); frames(900);
    G.game.coins = 5000;
    if (!S.buy('charger')) fail('could not buy the upgrade the test needs');
    S.keepYard();
    const back = loadYard(G.game.upgrades);
    if (!back) fail('the yard that was just saved does not load');
    else {
      if (back.siteIdx !== 2 || !back.manual) fail(`came back at site ${back.siteIdx}, manual ${back.manual}`);
      if (worldToText(back.world) !== worldToText(S.world)) fail('the yard read back is not the yard that was saved');
      // and it carries on exactly as the original does
      const twin = back.world; S.useUI.setState({ speed: 0 });
      for (const w of [twin, S.world]) for (let i = 0; i < 3600; i++) { run(w, 1); if (i === 500) act(w, { kind: 'service', site: w.sites[2].id, forklift: w.sites[2].forklifts[0].id }); for (const s of w.sites) s.events.length = 0; }
      if (worldToText(twin) !== worldToText(S.world)) fail('a yard read back from storage runs differently from the one that was saved');
    }
    // a yard that does not match what the career owns, or is not a yard at all, is not loaded
    if (loadYard({})) fail('a yard with upgrades the career does not own was loaded');
    const raw = JSON.parse(localStorage.getItem('waretrack.yard.v1')!);
    for (const [what, text] of [['an older version', JSON.stringify({ ...raw, v: raw.v - 1 })], ['half a file', localStorage.getItem('waretrack.yard.v1')!.slice(0, 5000)], ['nonsense', '{"v":2,"world":"{}"}'], ['a broken world', JSON.stringify({ ...raw, world: raw.world.replace('"forklifts":[', '"forklifts":[null,') })]]) {
      localStorage.setItem('waretrack.yard.v1', text);
      let got: unknown = 'threw'; try { got = loadYard(G.game.upgrades); } catch { /* reported below */ }
      if (got) fail(`${what} was accepted as a saved yard`);
    }
    // during a challenge it is the free-play yard that is kept, and a reset starts a new one
    S.keepYard(); const t = S.world.t;
    S.startScenario(G.SCENARIOS[0]); S.beginShift(); frames(50); S.keepYard();
    if (loadYard(G.game.upgrades)?.world.t !== t) fail('the challenge yard was saved over the real one');
    S.leaveScenario(); S.resetEverything();
    const fresh = loadYard(G.game.upgrades);
    if (!fresh || fresh.world.sites[2].up.charger) fail('after a reset the old yard is still the one in storage');
    dropYard();
    if (loadYard(G.game.upgrades)) fail('a dropped yard came back');
  }

  if (name === 'code') {
    // a career travels as a code and arrives as the same career
    const State = await import('@/game/state');
    frames(600); G.game.coins = 5000;
    if (!S.buy('charger')) fail('could not buy the upgrade the test needs');
    ui().setSite(1); frames(5);
    const tidy = (data: unknown): string => JSON.stringify(State.readCareer(JSON.parse(JSON.stringify(data)))); // as it reads once loaded
    const before = tidy(State.careerData()), code = G.careerCode();
    if (!/^WT1\.[\w-]+\.[0-9a-z]{7}$/.test(code)) fail(`an odd-looking code: ${code.slice(0, 40)}`);
    S.resetEverything();
    if (G.game.coins !== 100 || G.game.xp !== 0) fail('the reset before the import did not reset');
    for (const [what, text] of [['a cut-off code', code.slice(0, -9)], ['a changed code', code.replace(/.(.{12})$/, 'x$1')], ['another format', code.replace('WT1', 'WT9')], ['nothing', ''], ['a sentence', 'my save code']]) {
      if (S.importCareer(text)) fail(`${what} was accepted`);
    }
    if (G.game.coins !== 100) fail('a refused code still changed the career');
    if (!S.importCareer(`  ${code.slice(0, 30)}\n${code.slice(30)}  `)) fail('a whole code, pasted with a line break, was refused');
    if (tidy(State.careerData()) !== before) fail('the career that came out of the code is not the one that went in');
    if (S.world.sites[0].up.charger !== 1 || ui().siteIdx !== 0) fail('the yard was not rebuilt from the imported career');
    frames(50);
  }

  if (name === 'network') {
    // the fourth site: bought once, kept with the career, there again after a reload and gone after a reset
    const { loadYard } = await import('@/game/yard');
    const State = await import('@/game/state');
    G.game.coins = 20000;
    if (S.openHub()) fail('the fourth site opened below the level it asks for');
    G.game.xp = 200000;
    if (!S.openHub() || S.world.sites.length !== 4 || !G.game.sites['WH-04']) fail('the fourth site did not open');
    if (G.game.coins < 14000 || G.game.coins > 14100) fail(`opening the hub left ${G.game.coins} coins`); // the price, less what the badge for it pays
    if (S.openHub()) fail('the fourth site was sold twice');
    frames(300);
    ui().setSite(3); frames(20);
    if (!S.world.sites[3].present || S.world.sites[0].present) fail('the fourth site cannot be watched like the others');
    // with the new site on screen, the timeline goes back to its opening and no further: before that there is nothing to show
    const opened = S.world.sites[3].since, [from] = S.timeSpan();
    if (from <= opened) fail(`the timeline of the new site starts at ${from}, and it opened at ${opened}`);
    for (const T of [from, opened, opened - 600, 0]) {
      try { S.seek(T); if (!S.currentSite() || S.currentSite().id !== 'WH-04') fail(`looking back to ${T} put no site, or another one, on screen`); S.siteAgo(600); } catch (e) { fail(`looking back to ${T} with the new site on screen: ${(e as Error).message}`); }
      S.goLive();
    }
    ui().setSite(0); frames(5); S.seek(S.timeSpan()[0]);
    if (S.world.sites.length !== 3) fail('the test did not reach a moment before the fourth site');
    ui().setSite(3);
    if (ui().siteIdx !== 0 || !S.currentSite()) fail('a site that was not there yet could be put on screen in the past');
    S.goLive(); ui().setSite(3); frames(5);
    const product = S.world.sites[0].skus[0].name;
    if (!S.transfer('WH-01', 'WH-04', product, 6) || G.game.counters.transfers !== 1) fail('stock could not be sent to the hub');
    S.keepYard();
    const back = loadYard(G.game.upgrades, Object.keys(G.game.sites));
    if (!back || back.world.sites.length !== 4 || back.siteIdx !== 3) fail('the saved yard came back without the fourth site');
    if (loadYard(G.game.upgrades, [])) fail('a yard with four sites was loaded for a career that has three');
    if (!State.readCode(G.careerCode())?.sites['WH-04']) fail('the save code forgot the fourth site');
    // a challenge and back, with four sites in the yard that waits
    S.startScenario(G.SCENARIOS[1]); S.beginShift(); frames(30); S.leaveScenario();
    if (S.world.sites.length !== 4 || ui().siteIdx !== 3) fail('back from a challenge the fourth site is gone');
    S.resetEverything();
    if (S.world.sites.length !== 3 || Object.keys(G.game.sites).length || ui().siteIdx !== 0) fail('a reset kept the fourth site');
    frames(20);
  }

  if (name === 'crew') {
    // breaks, courses and appointments through the store: coins go, and come back when the yard says no
    const { onDuty, shiftAt, courseCost } = await import('@/sim/fleet');
    G.game.xp = 9000; frames(8); ui().setSpeed(0); G.game.coins = 2000; // badges for the level are paid before the count starts
    const site = S.world.sites[0], fl = site.forklifts[0], t = S.world.t;
    const off = fl.crew[1 - shiftAt(t)], cost = courseCost(off);
    const sent = S.train(fl.id, 1 - shiftAt(t));
    if (!sent || G.game.coins !== 2000 - cost) fail(`a course was not paid for: sent ${sent}, cost ${cost}, coins ${G.game.coins}`);
    if (S.train(fl.id, 1 - shiftAt(t)) || G.game.coins !== 2000 - cost) fail('a refused course kept the coins');
    onDuty(fl, t).tired = 70;
    if (!S.rest(fl.id)) fail('a break could not be given');
    ui().setSpeed(4); frames(900);
    if (G.game.counters.breaks < 1) fail('the break was not counted');
    const offer = site.offers.find((o) => o.days >= 2);
    if (offer && S.signOffer(offer.id)) {
      const a = site.accounts[0], was = a.tomorrow[0], to = a.tomorrow.includes(3600) ? 5400 : 3600;
      if (!S.appoint(a.id, 0, to) || G.game.counters.planned !== 1) fail('an appointment could not be moved');
      // there and back as often as you like: planning a customer's day counts once
      for (let i = 0; i < 4; i++) { S.appoint(a.id, 0, was); S.appoint(a.id, 0, to); }
      if (G.game.counters.planned !== 1) fail(`moving one truck back and forth counted ${G.game.counters.planned} times`);
    } else fail('no customer could be signed to test the appointments with');
    // Coins that go for a move the yard refuses come back, in memory and in storage alike.
    ui().setSpeed(0);
    const kept = (): number => JSON.parse(localStorage.getItem(SAVE_KEY)!).coins;
    const purse = G.game.coins, services = G.game.counters.services;
    fl.wear = 0;
    if (S.service(fl.id)) fail('a service was sold for a forklift that is as good as new');
    // @ts-expect-error a shift that is not a number: it has to be refused, not believed
    if (S.train(fl.id, 'length') || S.train(fl.id, 2) || S.train('FL-99', 0)) fail('a course was sold to nobody');
    onDuty(site.forklifts[1], S.world.t).tired = 2;
    if (S.rest(site.forklifts[1].id)) fail('a break was given to an operator who is not tired');
    if (G.game.coins !== purse || kept() !== purse || !Number.isFinite(G.game.coins)) fail(`refused moves left ${G.game.coins} coins in memory and ${kept()} in storage, of ${purse}`);
    // Nothing is bought in the past, or in a challenge that is over.
    ui().setSpeed(1); frames(700); ui().setSpeed(0);
    for (const f of site.forklifts) f.wear = 50;
    const now = G.game.coins;
    S.seek(S.timeSpan()[0]);
    if (ui().replay == null) fail('the test did not get the past on screen');
    if (!S.frozen() || S.service(S.currentSite().forklifts[0].id) || S.train(S.currentSite().forklifts[0].id, 0)) fail('a service or a course was sold while the past was on screen');
    if (G.game.coins !== now || kept() !== now) fail(`a refused move in the past left ${G.game.coins} coins in memory, ${kept()} in storage, of ${now}`);
    S.goLive();
    S.startScenario(G.SCENARIOS[0]); S.beginShift(); frames(10); G.finishRun();
    const career = G.game.coins, budget = G.game.run!.budget;
    for (const f of S.currentSite().forklifts) f.wear = 50;
    if (S.service(S.currentSite().forklifts[0].id) || G.game.coins !== career || G.game.run!.budget !== budget) fail('a finished challenge still took coins for a service');
    S.leaveScenario();
    if (G.game.counters.services !== services) fail('a service that was never carried out was counted');
  }

  if (name === 'accounts') {
    // A customer signed at one site is the player's wherever they look: its loads pay, and the account is
    // settled, while another site is on screen.
    const { run } = await import('@/sim/engine');
    G.game.xp = 9000; frames(8);
    const site = S.world.sites[0];
    // early in a day, so the account has loads to come
    ui().setSpeed(0); run(S.world, site.dayEnd + 600 - S.world.t); for (const x of S.world.sites) x.events.length = 0;
    const offer = site.offers.find((o) => !o.cls && o.days === 1) ?? site.offers.find((o) => !o.cls);
    if (!offer || !S.signOffer(offer.id)) { fail('no customer could be signed'); return; }
    const a = site.accounts[0], id = a.id, kept0 = G.game.counters.kept;
    ui().setSite(1); ui().setSpeed(4);
    let seen = 0, short = 0, done = false;
    for (let f = 0; f < 60000 && !done; f++) {
      const onTime = a.onTime, late = a.late, coins = G.game.coins;
      frames(1);
      if (a.onTime > onTime && a.late === late) { seen++; if (G.game.coins - coins < a.pay * (a.onTime - onTime)) short++; }
      done = !site.accounts.some((x) => x.id === id);
    }
    if (!done) fail('the account never ended');
    if (seen < 2) fail(`only ${seen} loads were delivered on time for the customer`);
    if (short) fail(`${short} of ${seen} loads delivered at a site that was not on screen paid nothing`);
    const total = a.onTime + a.late + a.missed, held = total > 0 && a.onTime / total >= 0.9;
    if (G.game.counters.kept !== kept0 + (held ? 1 : 0)) fail(`an account ${held ? 'kept' : 'not kept'} away from the screen left the count at ${G.game.counters.kept}`);
    console.log(`  ${a.onTime} of ${total} loads on time while WH-02 was on screen, account ${held ? 'kept' : 'ended'}`);
  }

  if (name === 'folds') {
    // which cards are put away is kept with the preferences, survives being read back, and a broken list is no list
    const P = await import('@/state/prefs');
    const saved = (): Record<string, unknown> => JSON.parse(localStorage.getItem('waretrack.prefs.v1')!).folded;
    P.fold('tracking', true); P.fold('docks', true); P.fold('tracking', false);
    if (JSON.stringify(saved()) !== '{"docks":true}') fail(`folding wrote ${JSON.stringify(saved())}`);
    P.foldAll(['docks', 'detail']);
    if (Object.keys(saved()).sort().join() !== 'detail,docks') fail('putting every card away left one out');
    P.foldAll(['docks', 'detail']);
    if (Object.keys(saved()).length) fail('with every card away, the same key did not bring them back');
    P.fold('run', true); S.startScenario(G.SCENARIOS[0]);
    if (saved().run) fail('a challenge started with its own card put away');
    S.leaveScenario();
    const { startTour } = await import('@/state/tour');
    P.fold('dispatch', true); startTour();
    if (Object.keys(saved()).length) fail('the tour started with cards put away');
  }

  if (name === 'goals') {
    // a streak goal is never handed out already met
    ui().setSpeed(4);
    let streakGoals = 0, instant = 0;
    const born = new Map();
    for (let f = 0; f < 9000; f++) {
      frames(1);
      for (const g of G.game.goals) if (g.key === 'streak' && !born.has(g)) { born.set(g, f); streakGoals++; }
      for (const [g, at] of born) if (!G.game.goals.includes(g)) { if (f - at <= 2) instant++; born.delete(g); }
    }
    if (!streakGoals) fail('no streak goal came up');
    if (instant) fail(`${instant} of ${streakGoals} streak goals were complete the moment they were handed out`);
    console.log(`  ${streakGoals} streak goals, none met on arrival`);
  }
}

if (CASE) {
  await runCase(CASE);
} else {
  const BROKEN = [
    '{"counters":{"goals":"abc"}}', '{"records":{"rush":null}}', '{"badges":"none"}', '{"badges":7}', '{"records":"none"}', '{"coins":"lots"}',
    '{"records":{"rush":1200}}', '{"xp":1e12}', '{"xp":-5,"coins":-90,"story":99}', '{"upgrades":{"WH-01":"all"}}', '{"upgrades":[1,2]}', '{"counters":[]}',
    '{"xp":null,"coins":null,"badges":null,"records":null,"counters":null,"upgrades":null,"story":null}', '{"story":6,"xp":5000}', '{"chapters":{"day1":true,"nope":true,"kit":0},"story":9}', '{"chapters":"all"}', '{"sites":{"WH-04":true,"WH-99":true},"xp":200000}', '{"sites":"all"}', '{"forklifts":9,"bay":true,"extend":"2"}',
    'null', '[]', '42', '"hello"', '{"xp":12', '',
  ];
  const cases = ['challenge', 'timeline', 'reset', 'yard', 'code', 'network', 'crew', 'accounts', 'folds', 'goals', ...BROKEN.map((s) => `save:${s}`)];
  let bad = 0;
  const self = fileURLToPath(import.meta.url);
  for (const name of cases) {
    const out = spawnSync(process.execPath, [...process.execArgv, self], { env: { ...process.env, WT_CASE: name }, encoding: 'utf8' });
    const ok = out.status === 0;
    if (!ok) bad++;
    if (!name.startsWith('save:') || !ok) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
    const text = (out.stdout + (ok ? '' : out.stderr.split('\n').filter((l) => /Error|FAIL/.test(l)).slice(0, 3).join('\n'))).trim();
    if (text) console.log(text);
  }
  console.log(`ok   ${BROKEN.length} broken or outdated saves load and play`);
  console.log(bad ? `${bad} problem(s)` : 'all good');
  process.exit(bad ? 1 : 0);
}
