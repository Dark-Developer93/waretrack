# How WareTrack is put together

Notes for whoever works on the code: the layers, the rules the game keeps, and the checks that hold it to
them. For what the project is and how to run it, see the [README](../README.md).

Each layer only looks down: the simulation knows nothing of the game, the game nothing of React.

## The layers

```
src/
  main.tsx, App.tsx    the entry point and the page's layout
  styles.css           one stylesheet, logical properties throughout (see "Languages")
  debug.ts             a handle on the running game for the console; only in a debug build
  sim/                 the simulation. No React, no three.js, no game rules
    types.ts           the shape of everything a world holds
    units.ts           MIN, HOUR, DAY in simulated seconds
    data.ts            reference data: sites, carriers, product catalogue
    layout.ts          yard geometry derived from a site definition (bays, staging slots, storage, routes)
    upgrades.ts        what each tier of each yard upgrade does (EFFECTS, STORAGE, UPGRADE_MAX)
    fleet.ts           forklift wear and servicing; operators: shifts, skill, fatigue, breaks, courses
    goods.ts           chilled, fragile and hazardous goods: one rule each
    calendar.ts        seasons: which days are busier, quieter or shifted into the night
    accounts.ts        customers (offers, signed accounts, their booked loads) and hauliers' standing
    schedule.ts        tomorrow hour by hour: expected trucks, what the bays can turn, the appointments
    random.ts          random numbers whose state is plain data
    engine.ts          orders, trucks, bays, forklifts, stock, incidents; act() is the one door for moves
    score.ts           points and stars for what happens in the yard, and what paid incident answers cost
    select.ts          read-only views over that state (KPIs, status labels, tracking steps, search, alerts)
    snapshot.ts        copy a world; history.ts records one so any past moment can be rebuilt and replayed
    bots.ts, whatif.ts run a copy of the yard forward: par scores for challenges, the what-if lab
    insights.ts        where the time went: bottlenecks, forklift use, turnarounds
  game/                the game around the yard
    index.ts           the rules: XP, coins, stars, goals, awards (listens to the engine's events)
    levels.ts  badges.ts  story.ts  challenges.ts  upgrades.ts (the shop)  features.ts (what opens when)
    state.ts           the career: load, save, reset, and the save code
    yard.ts            the yard between visits
    assistant.ts       the built-in assistant's answers, and the brief given to Claude when it is asked
  state/               what the interface holds
    store.ts           zustand store for UI state, the frame loop, the player's moves, world switching
    prefs.ts           saved preferences: sound, look, what is shown over the yard, language, cards put away
    tour.ts            the guided tour's state
  audio/
    sound.ts           sound effects and the two volume buses, synthesised with Web Audio (no audio files)
    ambience.ts        the yard in the background: layers that follow what the yard is doing
  i18n/
    index.ts           t('English text', vars): looks the text up in the current language
    ar-*.ts            the Arabic dictionary, in parts; ar-count.ts: Arabic counting; en.ts: English singulars
  scene/
    kit.tsx            rounded geometry, materials, instancing, decals, selection outline, tags
    models.tsx         warehouse, truck, forklift, container, tree, pin
    palette.ts         the yard's colours by day, at dusk and by night
    Scene.tsx          the yard: lights, camera, ground, storage, pallets, bays, dragging, post-processing
  ui/                  one file per panel (Plan, Schedule, Crew, …); Modal.tsx (dialogs) and hooks.ts
                       (popovers, focus after a press) are shared
tests/                 headless checks (see "Checks")
scripts/               assemble.ts writes the single-file build; parcheck.ts prints challenge par scores
```

Imports go through one alias, `@/` for `src/`, so a file can move without its imports changing.

The data model is the ordinary one: sites → truck bays, trucks, forklifts, products, shipments.

- Outbound: order confirmed → pallets picked from storage into the bay's staging zone → truck loaded →
  in transit → delivered (on time or late against the promised time).
- Inbound: truck arrives → unloaded into the staging zone → put away to storage.

The 3D yard and every card read the same objects. To connect real data, replace `engine.ts` with
something that keeps the same shapes up to date (for example from a WebSocket) and leave the views alone.

The simulation is mutated in place every frame. React hears about it four times a second through a
`tick` counter; moving objects copy their position inside `useFrame`, so nothing re-renders per frame.

## The game layer

`src/game/index.ts` never changes the simulation. The engine pushes plain events onto `site.events`
(truck left, delivered, stocked, pallet moved, bay assigned) and the game layer turns them into:

- XP and a hundred levels (`LEVELS`), each paying coins; progress is saved in `localStorage`
- one to three stars per truck for turnaround time, and an on-time delivery streak
- three rolling shift goals, 81 badges (`BADGES`), and a league table across the sites
- a story of 24 chapters (`CHAPTERS`): a word from the regional manager, a few goals, a reward
- floating "+XP" pops in the 3D view, toasts and confetti

Badges with a `key` and chapter goals are measured against career numbers (`metric()`), so they can
show progress and are awarded by one generic check (`progress()`, a few times a second).

### Autopilot helps; it does not decide

Autopilot gives each truck a bay, and that is all it does. Incidents and rush orders always wait for
the player at the site on screen (`site.present`): there is a card with the options and ten game
minutes to answer, after which the free option is taken. Sites the player is not looking at settle
their own. Every hands-on move works with autopilot on: pick a bay in the "Coming up" card, drag a
truck or a forklift onto a bay, rush a bay. A shipment the player placed pays full XP; one autopilot
placed pays 40% (more with a shift supervisor). So that there is something to pick, autopilot leaves
each shipment alone for its first four game minutes at the site on screen (`HEAD_START`); a truck that
has already waited longer is never held back by it. With autopilot off the player places every truck,
and one that has stood on site for 25 minutes is taken by autopilot (`STEP_IN_AFTER`).

### Upgrades

`UPGRADES` in `src/game/upgrades.ts` is the shop: 22 upgrades in five groups, 68 tiers a site. A tier
has a price and a level it asks for, and may need another upgrade first. What a tier does is written
once, in `EFFECTS` in `src/sim/upgrades.ts` (office perks: `PERKS` beside the shop); the numbers in the
shop's text are read from those tables. `site.up[key]` is the tier owned. Four upgrades change the yard
itself:

- `forklift` adds a forklift, `bay` opens a pegged-out plot.
- `extend` widens the hall by one bay pitch while the yard runs (`extendSite`): a new plot appears
  at the east end and everything beyond it moves out. Positions already in use are shifted in place,
  so nothing under way is interrupted, and a replay rebuilds the same yard.
- `racking` and `extend` raise storage (`storageFactor`); `contracts` and `night` raise bookings.

`supervisor`, `broker` and `bonus` only change what the game layer pays and charges.

### Looking after the yard

- **Servicing.** A forklift wears with every metre and every lift (`sim/fleet.ts`). The most worn one is
  the one that breaks down, and the fresher it is the less often that happens; one that reaches 100% wear
  stops by itself. A service (12 minutes, 30 coins) makes it new again at a moment the player chooses.
  At a site nobody is watching the yard books its own services, free, as it settles its own incidents.
- **Nobody driving is never something the player can order.** A forklift "carries the yard" if it is fit,
  off the charger, has its operator at the wheel and is not booked to stop (`carrying()`). A service, a
  break or a course is only accepted while another forklift is carrying it, and a breakdown never takes
  the last one. Each refusal has a reason (`cannotService`, `cannotRest`, `cannotTrain`), which the
  panels show in words.
- **Storage layout.** Each product has a `pace`: its share of the site's trade. `storeRuns()` gives the
  average drive from the bays to each storage area, and `slotting()` the one swap that would save most
  driving. Swapping two products (`act({ kind: 'reslot' })`, from level 6) puts both out of reach for
  20 minutes; jobs already under way finish where they were going.

### Trade: seasons, customers, special goods

- **Seasons** (`sim/calendar.ts`). The calendar is a pure function of the world's seed, so every site
  has the same seasons and `forecast()` is exact. A season scales bookings, leans them in or out, or
  moves them into the evening. Plan → Forecast shows the next five days; a peak day pays half as
  much again for every on-time delivery.
- **Customers** (`sim/accounts.ts`, from level 8). Each morning a site has up to three offers: so many
  loads a day for so many days, a price per load on time, a penalty per late one, and a bonus if nine
  in ten arrive on time. A signed customer is an account; its loads are booked at set times (`today`,
  `tomorrow`) on top of the passing trade, and leave from the stock the site holds. An offer signed
  late in the day has fewer loads in it and a bonus smaller by the same share (`termsNow()`); with
  fewer than three left it cannot be signed. An account's money is settled wherever the player is
  looking: `scoreAccount()` in `game/index.ts` runs for every site, not only the one on screen.
- **Hauliers.** `site.rep[carrier]` follows how that haulier's last few dozen trucks were turned round.
  It bends how often its trucks run late and the terms its customers offer.
- **Special goods** (`sim/goods.ts`). Three upgrades each open a class of goods at their first tier (a
  storage area and a product appear, and customers who trade in them start to offer work) and ease
  its rule at the next. Chilled loads warm up in the open (16 minutes and the load is spoiled; a
  refrigerated bay stops the clock). Fragile goods go one to a trip and cannot be rushed. Hazardous
  goods cordon off the bays beside them. Special loads pay 40 to 80% more.

### Crew, the dock schedule, the network

- **Crew** (`sim/fleet.ts`). Every forklift has a day and a night operator. The one on duty gets more
  skilled with every pallet (five steps) and more tired with every minute worked without a pause: at
  four fifths busy the two balance, so an ordinary day does not tire anyone and a peak day does. A
  tired operator is slower. A break (10 minutes, free) puts that right; a course (40 minutes, coins)
  lifts the skill a step, and costs no floor time if the operator is off duty (it has to end before
  their shift starts). A break or course booked for the operator on duty goes to that operator, even if
  the shift changes before the forklift has parked. The Crew tool lists them with the forklifts' condition.
- **Dock schedule** (`sim/schedule.ts`, `ui/Schedule.tsx`). With Plan open, the bottom card shows
  tomorrow: the passing trade expected each hour, what the bays can turn, and the signed customers'
  appointments as chips. A chip is dragged, or moved with the arrow keys, to another half hour the
  customer has no truck in (`act({ kind: 'appoint' })`, 07:00 to 20:30); the trucks are then booked
  for those times, tomorrow and on the days after until they are moved again. A chip keeps its place
  in `tomorrow` for the day, so the one that is held or focused stays the same one.
- **Network.** From level 25 the player can open a fourth site (`act({ kind: 'open' })`), which keeps
  one product of each of the other three. Sites that keep the same product can send it to each other
  (`act({ kind: 'transfer' })`, from level 20): an outbound load with the site's own fleet that becomes
  an inbound one at the other end an hour later. Room is reserved at the destination when it is ordered.
  Moving the player's own stock is work but nobody's order: its events carry `own` and score nothing.
- **Moves that cost coins** go through one function in the store (`pay()`): the coins go first and come
  back, in memory and in storage, if the engine refuses. Nothing can be changed while the past is on
  screen or in a challenge that is over (`frozen()`); the panels then say so instead of offering buttons.

### Saved game

The career is saved after everything that changes it. The yard itself is written to `localStorage` every
20 seconds and when the page is put away (`game/yard.ts`), and read back on the next visit, so the day
carries on. A saved yard is dropped, and a fresh day started, if it cannot be read, was written by an
older `WORLD_VERSION`, or does not match the upgrades the career owns. Settings → Saved game turns the
career into a code (`WT1.<base64>.<checksum>`) to paste into another browser; the yard is rebuilt there.

The story is kept as the set of chapters done, not as a count, so a chapter added to the game later is
still told to players who are already past where it stands.

### Challenges

A fixed shift on standard kit with its own budget. It opens paused on a briefing (the targets, and
how to play the first time); the clock starts with "Start the shift".

## Languages

English and Arabic. The language comes from Settings → Language, else a `#ar` / `#en` hash on the URL,
else the browser's language. Switching remounts the interface; the yard and the game carry on.

- The English text is the key: `t('Send {truck} to bay {n}', { truck, n })`. A missing entry falls back
  to English, so a new string never breaks the page.
- An Arabic entry is a string, or a function when the wording depends on a number. `count(n, 'truck')`
  gives شاحنة واحدة, شاحنتان, 3 شاحنات, 11 شاحنة. English has the same for the few texts that would
  read "1 days" (`src/i18n/en.ts`).
- Layout uses logical CSS properties (`margin-inline-start`, `inset-inline-end`, …), so right-to-left is
  the same stylesheet with `dir="rtl"`. The few things CSS cannot mirror are at the end of `styles.css`.
- Codes, signed numbers and percentages (`#SHP-78012`, `+40`, `74%`) are wrapped in direction isolates
  by `t()` and `ltr()`, otherwise the sign or `#` lands on the wrong side inside Arabic text.
- Truck and shipment codes, place names and carrier names are not translated.
- The built-in assistant answers in the page's language and understands questions in either.
- To add a language: add a dictionary next to `src/i18n/ar.ts` and list it in `LANGS` in `src/i18n/index.ts`.

## Clearing the view

Every card over the yard can be put away, down to its icon, and brought back by clicking that icon
(`ui/Fold.tsx`); `H` does all of them at once. The card itself knows nothing about it: the stylesheet
hides everything in a card but its fold button while the button says `aria-expanded="false"`. Which
cards are away is kept with the preferences. The tour brings them all out, and a challenge its own card.

A forklift's condition is shown wherever a forklift is: a bar over it in the yard, and a wrench with a
percentage beside its battery in the fleet list and the Forklifts tab. All of them, and the forklift's
own panel, take their colour from `conditionTone()`.

## Settings and sound

Preferences live in `src/state/prefs.ts` (one object in `localStorage`, read back through `tidy()` so that
whatever an older version saved comes out as values this one understands). Settings is three kinds of
control over them: `Choice` (one of a few), `Check` (on or off) and `Level` (how much).

| Preference | What it does | Where it is read |
| --- | --- | --- |
| `sound`, `sfx`, `ambience` | everything on or off; the two volumes | `audio/sound.ts` |
| `theme` | light or dark cards, or as the device (or the page this one is shown in) has it | `state/prefs.ts` sets `data-theme` on `<html>` |
| `light` | the yard lit by its own clock, or always day or night | `scene/Scene.tsx`, and the background sound |
| `quality` | the 3D picture: auto (steps down if it stutters), lighter, or full | `scene/Scene.tsx` |
| `motion` | less motion: no confetti, bobbing pins or gliding camera | `calm()`; `data-motion` on `<html>` for the stylesheet |
| `bars`, `pops` | condition bars over forklifts; XP floating up from the yard | `scene/Scene.tsx`, `game/index.ts` |
| `toasts` | all notices, or only the ones that want something from the player | `toast()` in `game/index.ts` |
| `folded` | which cards are put away | `ui/Fold.tsx` |

Sound is synthesised with Web Audio, nothing is downloaded. `audio/sound.ts` has two buses, one for effects
and one for the background, each with its own volume. The effects are short and named for what they
are (`horn`, `hiss`, `thud`, `clank`, …); `game/index.ts` plays them for what happens at the site on screen,
and each has a least gap so that a busy yard at 4× is not a racket. The background (`audio/ambience.ts`) is
a few layers that follow the yard: air, the road, wind, rain, forklift motors, a diesel ticking over,
the hall's hum when the roof is off, and passing sounds on top (birds by day, crickets by night, a
reversing beeper, far thunder). The store tells it what the yard is doing four times a second
(`setScene`).

Nothing here can listen to a sound, so the levels were set by measuring: `mount()` takes any audio
context, and rendering each sound through an offline one gives its peak and loudness as numbers. With
the sliders where they start, the still yard sits near -42 dBFS, rain near -35, and the loudest effect
peaks near -19; everything at once at full volume stays under -8.

## Rendering notes

- Soft look: rounded geometry, standard materials, a procedurally lit environment map, PCF soft shadows
  caught by a shadow-only ground plane, then ambient occlusion and a tilt-shift blur in post.
- If the frame rate drops, the scene first lowers the pixel ratio, then switches post-processing off.
  Open the page with `#hq` to pin full quality.
- The yard's road has a gate at each end (`GateModel` in `scene/models.tsx`, `Gates` in `scene/Scene.tsx`):
  trucks come in from the east and leave to the west, and the barrier goes up ahead of each one. The gates
  are scenery; the simulation does not queue trucks at them. What a gate costs is the paperwork a finished
  truck waits for on its bay (`EFFECTS.gate`), and the paperless gate upgrade, which cuts it, shows as a
  scanning gantry over the lane at both gates.
- three.js is pinned to 0.180: newer releases log deprecation warnings through React Three Fiber.

## Checks

`npm test` runs these without a browser (through `tsx`); each exits non-zero on a problem. `npm run typecheck`
and `npm run lint` are the other two gates, and `npm run check` runs all of them and the build.

| File in `tests/` | What it holds the code to |
| --- | --- |
| `sim.check.ts` | a simulated day at every site: stock, crews and counters stay consistent |
| `replay.check.ts` | any recorded moment rebuilds to exactly the same world, moves included |
| `upgrade.check.ts` | a yard upgraded and extended while it runs equals one built that way |
| `rules.check.ts` | the rules the player is told: the 25-minute step-in, the head start, incident deadlines, pins, servicing, storage swaps, seasons, special goods, customer accounts (and offers signed late), crew (and every way of leaving the yard with nobody driving), appointments, the network |
| `store.check.ts` | a challenge, a look at the past and a reset hand the yard back as it was; the saved yard and the save code round-trip; the fourth site and its timeline; paid moves, refunds and refusals through the store; accounts paid at a site that is not on screen; 25 broken saves load |
| `catalog.check.ts` | shop, badges, chapters and levels agree with the engine and all have Arabic |
| `i18n.check.ts` | every text passed to `t()` has an Arabic entry with the same variables; nothing is left over |

`npm run par` (not part of `npm test`) prints the par scores of the challenges.

The simulation is deterministic, which is what makes it testable: the same seed and the same moves give the
same world, byte for byte. The conversion from JavaScript to TypeScript was held to that: three worlds run
for thirty hours hash to the same value before and after.

## Known limits

- Career and yard are kept in this browser only (`localStorage`); where storage is blocked the game
  plays without saving. The timeline's past does not survive a reload.
- Scrubbing the timeline rebuilds the 3D yard at every step, which can stutter on a slow phone.
- The timeline of a site goes back to the moment it opened and no further.
- In a what-if run of a single site, stock on its way from another site does not arrive.
- The typefaces come from Google Fonts; without them the page falls back to system fonts.
- Without WebGL the cards work on their own; the 3D view does not come back until a reload.
