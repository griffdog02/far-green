# Far Green

Golf on planets that should be empty. A single-player browser game built with Three.js and TypeScript. All terrain, models, shaders and sound are generated in code, so there are no asset files to host apart from one font.

## Run it

Needs [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
| --- | --- |
| `npm run dev` | Local development server |
| `npm run lan` | Same, but other devices on your network can open it and play their own round |
| `npm run build` | Type-check and write the finished site to `dist/` |
| `npm run preview` | Build, then serve it locally the way Cloudflare will |
| `npm run deploy` | Build and publish to Cloudflare |
| `npm test` | Physics, swing and rules tests, including a bot that plays every hole |

## Put it online

The game is a folder of static files served by Cloudflare (`wrangler.jsonc`). Sign in once with `npx wrangler login`, then `npm run deploy` builds and publishes it. No server code or environment variables are needed.

## What is in version one

- **Vitrine**: 0.41 g and thin air. *The Long Gallery* (mirror floors) and *Plumbline* (gravity anomalies).
- **Undertow**: 1.33 g and dense air. *Low Tide* (water rises with every stroke) and *Breathing Room* (vents that lift or drop the ball).
- Three holes per course. Each has a host who introduces it and holds a score to beat.
- Four golfers with different strengths and one trait each.
- 13 clubs and eight shot types: full, punch, pitch, spinner, chip, flop, splash and putt. The short game appears as you get close.
- Two swing styles, two shot-shape modes and three preview levels, all in Settings.
- Drag the target to set distance within each club's range. In survey, drag it anywhere and zoom with the wheel.
- One Glimpse per hole: shows where a perfect strike comes to rest. Earn more by collecting signal while flying to your ball, or by winning the run between holes.
- Between holes, race the host to the next tee through gates, with a gun, limited boost and obstacles. Each planet's runs tell a short story (`src/data/runs.ts`).
- Mulligans (off, one per hole, unlimited) and gimmes inside 3 feet, both in Settings.

Controls are listed in the game under Controls.

## How it is put together

```
src/sim/      Rules and physics. No rendering, no DOM, no randomness.
src/data/     Planets, courses, golfers and dialogue, as plain data.
src/render/   Three.js: terrain, sky, props, figures, ship, post-processing.
src/ui/       HUD and menus.
src/audio/    Synthesised ambience and effects.
src/swing.ts  Turns mouse or keyboard input into a strike.
src/game.ts   Connects the above.
```

**To add a course**, add an entry to `src/data/courses.ts` and a matching look in `LOOKS` in `src/render/atmo.ts`. `npm test` will then check that a bot can finish it near par. **To add a planet**, add it to `src/data/planets.ts`; club distances are solved from its gravity and air density. A new terrain style needs a branch in `src/sim/field.ts`, and the orbit view needs a sphere in `src/render/starmap.ts`.

### Multiplayer later

Not built yet, but the simulation is ready for it. `Round` in `src/sim/round.ts` already supports several players and turn order. A stroke is a small `ShotInput` object, and replaying the stroke log rebuilds the round exactly. A host can run `Round`, accept each player's `ShotInput`, and broadcast it. Browsers can differ in the last digits of `Math.sin` and similar, so send the resting position along with each stroke and treat the host's as final.
