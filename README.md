# paper-plane-post

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/milagroethierid-zzq/paper-plane-post/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/milagroethierid-zzq/paper-plane-post/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**Paper Plane Post** is an original flight game for the desktop browser: you are the island
postal service, and your aircraft is a folded paper dart. Launch from the Lantern Isle post office
tower, glide through glowing envelope rings, ride thermals, dodge gulls, and set the mail down on
a wooden pier beside the mailbox. Everything is drawn with its own WebGL2 renderer in a faceted
folded-paper style, with synthesised sound and music, and it runs offline from plain static files.

![In flight over Morning Mail](screenshots/1-flight-morning-mail.jpg)

## Missions

| # | Mission | Time of day | What makes it different |
| - | ------- | ----------- | ----------------------- |
| 1 | Morning Mail | dawn | six rings over the islets, then a first pier landing |
| 2 | Crosswind Cove | golden afternoon | a steady sea breeze: crab into the wind to thread narrow rings |
| 3 | Thermal Ridge Express | sunset | circle rising thermals to clear Spine Ridge, gull flocks, a par time |

Each delivery scores the rings (with a bullseye bonus), the landing's smoothness, time under par
and how crisp the paper still is, and earns up to three stamps: delivered, all rings, and under par
with a soft landing. Your best result per mission is kept on your computer.

## What you see

- **Instrument HUD.** A mission checklist ticked off as you fly; an airspeed panel with a state
  word (GLIDING, SLOW, STALL, FAST, BOOST), a speed band with the stall and landing zones, bank,
  turn rate and load; an altitude panel with height above ground, glide ratio, still-air glide
  range and how much height you have to spare for the pier; a wind panel with an arrow relative to
  your nose; six lit dials, a heading tape and framed target labels.
- **Hands off.** A dashed line shows where the plane will be in six seconds if you let go, flown
  through the same wind and thermals, and turns red with "SPLASH IN 3.2 s" when that glide ends in
  the sea. A line of glowing dots runs from the next ring to the pier.
- **Advice strip.** It says what the air is doing and what to do about it, for example how many
  degrees to aim into a crosswind.
- **Crash replay.** A crash replays its last six seconds in slow motion from a swinging camera,
  with the flight path drawn as a ribbon, a black box that turns red past a limit, a timeline, and
  the chain of events that led to it ("stalled at 7.3 m/s, then skimmed the waves, then hit the sea").
- **Delivery receipt.** Every flight ends with a receipt: the verdict and postmark, the three
  stamps, a flight profile chart (altitude and airspeed over time, with rings, stalls, the par time
  and the touchdown marked), the touchdown graded GREASED to HARD with its six numbers, a flying
  discipline grade from A to E, and the flight log.
- **Sorting office.** The title screen lists each route's rings, par, wind, thermals, gulls and
  hazards, with your stamps; the **Codex** (C) holds the plane's numbers, every route, the hazards
  and helpers and the scoring, all read from the constants the game flies by; the **Logbook** (L)
  totals your flights, landings by grade, stamps per route and the latest entries.

## How to fly

| Control | Keyboard | Mouse |
| ------- | -------- | ----- |
| Climb / dive | W / S or Up / Down | hold left button, drag up / down |
| Bank and turn | A / D or Left / Right | hold left button, drag left / right |
| Boost (uses breeze) | Shift | hold right button |
| Air brake | Space | |
| Launch from the tower | Space | click |
| Pause, restart, mute | P, R, M (I inverts pitch) | menu buttons |
| Skip the crash replay | Space or Enter | click |

A paper plane never stops sinking: dive to gain speed, climb to trade it for height, and stall if
you get too slow. Rings puff you upwards and refill your **breeze** (boost) gauge; thermals lift you
and refill it slowly. Skimming the waves soaks the paper, and gull strikes crease it: a soggy plane
sinks faster, and at zero it folds. On the way in, the **landing approach** panel shows speed, sink
rate, line-up and glide path, and turns green when you are cleared to land. Touch down at or below
17.5 m/s, sinking at most 4.6 m/s, within 32 degrees of the pier's line; otherwise the report tells
you exactly which limit you broke.

![Crabbing into the crosswind on final, cleared to land](screenshots/2-crosswind-final-approach.jpg)
![The crash replay over Spine Ridge at sunset](screenshots/3-crash-replay.jpg)
![The delivery receipt after Thermal Ridge Express](screenshots/4-delivery-receipt.jpg)

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in desktop Chrome or Edge (WebGL2 is required). `?mission=2`
jumps straight to a mission.

## How it is built

`game/` is plain ES modules with no library and no build step, one job per file:

- `renderer.js`, `shaders.js`: WebGL2 programs for faceted lit meshes, the sea, the sky and effects
- `terrain.js`, `world.js`, `meshBuilder.js`: island height fields, props, pier and clouds
- `paperPlane.js`: the paper dart mesh and its glide model; `chaseCamera.js`: the chase view
- `envelopeRings.js`, `gulls.js`, `landing.js`, `flightSession.js`: rings, hazards, landing judgement, one flight
- `hud.js`: the instrument panels, dials, heading tape, target labels, approach panel and the replay overlay
- `glidePredictor.js`: the hands-off glide; `routeBeacons.js`: the dotted route to the pier
- `flightRecorder.js`: poses, the altitude and speed profile, totals and the flight log
- `crashReplay.js`: the slow-motion replay and its camera; `debrief.js`: the delivery receipt and its grades
- `codex.js`, `logbook.js`: the reference pages and the flight log on this computer
- `paperCrane.js`: something that circles high above the islands
- `missions.js`, `scoring.js`, `menus.js`, `soundboard.js`, `controls.js`, `autopilot.js`, `main.js`

`main.ts` hands the game in for make.fun: it copies `game/` and `screenshots/` to the output folder
and writes `dossier.json` with the kit's `vendor/makefun-game.ts`. The screenshots are real frames
of the game, rendered by `tools/takeShots.mjs`, which flies the built-in autopilot to each moment;
`tools/playtest.mjs` plays every mission in headless Edge with real key presses.

---

<sub>Entered on [make.fun](https://make.fun/?ref=vw6qdjca&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
