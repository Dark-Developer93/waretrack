# WareTrack

A warehouse yard you run from the browser, in 3D. Trucks arrive, need a bay, get loaded or unloaded by
forklifts and leave; your job is to keep that moving, spend what it earns on a better yard, and grow one
site into a network of four. It looks like a dashboard and plays like a management game.

**Play it live: [waretrack-theta.vercel.app](https://waretrack-theta.vercel.app)**

![The yard at Riverside Hub, with the shift panel, tracking and fleet cards around it](docs/screenshots/yard-en.png)

Everything is simulated in the page: there is no server and no account. Progress is kept in the browser.

## What is in it

- **A live yard.** Every truck, forklift, pallet and bay on screen is the simulation's own state. Click
  anything to see what it is doing; drag a waiting truck onto a bay, or a forklift onto a bay that needs help.
- **Autopilot that helps and does not decide.** It gives trucks their bays. Incidents (a breakdown, rain,
  a jammed door, a damaged pallet, a rush order) wait for your call, and dispatching by hand pays full XP.
- **A career.** A hundred levels, a story in 24 chapters, 81 badges, shift goals, and three fixed
  challenges plus a daily one, scored with stars against what a careful dispatcher would make of the same shift.
- **A yard to build.** 22 upgrades in 68 tiers: more forklifts and bays, a wider hall, racking, a canopy,
  cold storage, a fragile-goods cage and a hazmat bund, each with a rule of its own.
- **Trade.** Seasons with a forecast, customers to sign with booked loads and penalties, a dock schedule
  you can rearrange, hauliers whose standing follows how you treat their trucks.
- **People and machines.** Forklifts wear and want servicing before they break down. Operators work day
  and night shifts, tire, take breaks, and get better with practice or a course.
- **Tools.** Insights that find the bottleneck, a timeline that puts any past moment of the shift back on
  screen, a what-if lab that runs the coming hours both ways, and an assistant that answers questions
  about the yard from its data.
- **English and Arabic,** with a full right-to-left layout, light and dark themes, day and night in the
  yard, and sound synthesised in the browser.

![The same yard at night, in Arabic](docs/screenshots/yard-ar.png)

## Built with

| | |
| --- | --- |
| Language | [TypeScript](https://www.typescriptlang.org/) 6, `strict` |
| Interface | [React](https://react.dev/) 19 |
| 3D | [three.js](https://threejs.org/) 0.180 through [React Three Fiber](https://r3f.docs.pmnd.rs/) 9, with [drei](https://drei.docs.pmnd.rs/) and [postprocessing](https://github.com/pmndrs/postprocessing) (ambient occlusion, tilt-shift) |
| State | [Zustand](https://zustand.docs.pmnd.rs/) 5 for what the interface holds; the simulation is plain data, changed in place |
| Sound | Web Audio, synthesised: there are no audio files |
| Build | [Vite](https://vite.dev/) 8 |
| Checks | `tsc`, [ESLint](https://eslint.org/) 9 with [typescript-eslint](https://typescript-eslint.io/), and headless checks run with [tsx](https://tsx.is/) |
| Hosting | [Vercel](https://vercel.com/), as a static site |

No game engine, no UI kit and no backend. The models are built from rounded boxes and cylinders in
code, so there are no 3D assets to load either.

## Run it

Node 20.19 or newer (22 is what CI uses).

```bash
npm install
npm run dev          # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run dev` | the development server |
| `npm run build` | type-check, then build the site into `dist/` |
| `npm run preview` | serve that build locally |
| `npm run typecheck` | `tsc` over the app, the checks and the scripts |
| `npm run lint` | ESLint |
| `npm test` | the headless checks (about a minute) |
| `npm run check` | all of the above: what CI runs |
| `npm run single` | one self-contained HTML file in `dist-single/`, for places that take a single page |
| `npm run par` | print the par scores of the challenges |

`VITE_DEBUG=1 npm run dev` adds a handle on the running game to the console (`__wt`, see `src/debug.ts`)
and a pseudo-language that shows any text which never went through translation.

## How it is laid out

```
src/
  sim/      the simulation: orders, trucks, bays, forklifts, stock, incidents. No React, no three.js.
  game/     the game around it: XP, coins, levels, badges, the story, challenges, the shop, the saved career
  state/    what the interface holds: the store and frame loop, preferences, the tour
  audio/    effects and the yard's background sound
  i18n/     t('English text'), the Arabic dictionary, counting rules
  scene/    the 3D yard
  ui/       the panels and cards, one file each
tests/      headless checks
scripts/    the single-file build, and the challenge par scores
docs/       how it works, in more detail
```

Each layer only looks down: the simulation knows nothing of the game, and the game nothing of React.
The simulation is deterministic (one-second ticks, random streams kept as plain data, every move through
one function that logs it), which is what makes the timeline, the what-if lab and the checks possible.

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) goes through the layers, the rules the game keeps and why.

## Checks

`npm test` runs seven checks without a browser. Among other things they hold the code to this:

- a simulated day at every site keeps stock, crews and counters consistent;
- any recorded moment of a shift rebuilds to exactly the same world, moves included;
- a yard upgraded and extended while it runs equals one built that way from the start;
- the rules the player is told are the rules the engine keeps (the 25-minute step-in, incident deadlines,
  chilled, fragile and hazardous goods, customers' terms, breaks and courses, appointments, transfers);
- a challenge, a look at the past and a reset each hand the yard back as it was, and 25 broken or
  outdated saved games still load;
- every text on screen has an Arabic entry that takes the same variables.

They cover the simulation, the game's rules and the store. They do not open a browser: the interface and
the 3D view are not covered by anything in this repository.

## Deploying

The site is static: `npm run build` writes it to `dist/`, and any static host will serve it.
`vercel.json` sets it up for Vercel (the Vite preset, long-lived caching for the hashed files in
`assets/`). Import the repository in Vercel and every push to `main` is deployed.

## Good to know

- The career and the yard are saved in the browser's `localStorage`. Settings has a save code for
  carrying a career to another browser.
- The assistant answers from the yard's data inside the page. It can also hand a question to Claude, but
  only where the page is shown inside a Claude viewer that offers that; anywhere else that choice does not appear.
- The typefaces (Inter, IBM Plex Sans Arabic) come from Google Fonts; without them the page uses system fonts.
- Without WebGL the cards still work, on their own.
- All the data is made up. The sites, carriers and customers do not exist.

## Licence

No licence has been chosen yet, so for now the code is published to be read, not reused.
