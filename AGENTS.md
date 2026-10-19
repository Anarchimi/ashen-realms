# Notes for agents working on this repo

- **Do not** create git commits, push, publish or deploy without the owner's
  explicit permission. Do not touch files outside this project.
- Keep PROGRESS.md honest: only call something verified if you exercised it.
- **Never edit files with Windows PowerShell `Get-Content`/`Set-Content`** — it
  re-encodes UTF-8 (×, —, ◆ become mojibake) and adds a BOM. Use the editor
  tools or Node with explicit `'utf8'`. Check with `grep -rln "Ã\|Â\|â€" src`.
- In Git Bash, avoid backticks inside double-quoted `node -e "…"` scripts (they
  are command-substituted); write a small `.mjs` file instead.
- Git history starts at the end of pass 3, so earlier work has no diff. Its
  record is kept in four files: PROGRESS.md (the current state),
  ROADMAP.md (what comes next), HARDENING.md (the pass 2 log) and PASS3.md
  (the pass 3 log and its decisions). For orientation, start with CLAUDE.md.

## Checks before you stop
```bash
npm run typecheck
```
```bash
npm test
```

`npm test` runs everything in about a minute, including headless game tests:
- `tests/harness.ts` builds a real world and a real `Game` (all world systems)
  in Node: `newGame()`, `arena()` (clear ground, no ambient spawns), `foe()`,
  `frame()`/`run()` for input, `typicalBuild(g, level, kind)` with `kind`
  `'melee' | 'caster' | 'archer'`, `botFor(kind, skill)` (the scripted
  player's options for that build), `seedMathRandom()` for reproducible runs.
  Prefer a test like this over a browser session for anything mechanical.
- `tests/playerbot.ts` is a scripted player: paths, fights, rolls away from or
  blocks telegraphs with probability `skill`, drinks. Ranged builds keep their
  `range`, lead moving targets and release full bow draws; melee sprints after
  foes more than 60 px away while it has 60% stamina; a ranged build focuses a
  boss in sight unless an add is within 50 px, and keeps "around you" spells
  for close foes. It gives up for 20 s on a foe after 12 s without dealing
  5% of its life (moving and line-of-sight flicker do not reset the count). The soak, balance, boss-gauntlet and
  career tests use it.
- The career run (`CAREER_MINUTES=60`) prints level, kills, deaths, gear and
  a `finds` tally: rare items, maps, Umbral caches, ember-falls, Night Terrors
  slain and named foes (risen, hunts, slain).
- Longer runs: `SOAK_MINUTES=30`, `SOAK_FULL=1` (every dungeon kind),
  `BOSS_ATTEMPTS=3 BOSS_SKILL=0.5`, `BOSS_BUILD=caster` or `archer` (the
  gauntlet for another build), `BALANCE_REPORT=1` (print without
  asserting), `CAREER_MINUTES=60` (opt-in pacing run). Add
  `--reporter=verbose --silent=false` to see their tables.
- Combat balance is guarded by `tests/balance.test.ts` (simulated fights) — if
  you change damage, life, timings or statuses, rerun it and the gauntlet and
  update the numbers in PROGRESS.md and GAME_DESIGN.md §5.
- **Ad hoc measurements.** Put them in a temporary `tests/zz_*.test.ts` that
  logs results, and delete it when done. Don't import from another
  `*.test.ts`: Vitest would also run that file's suites. Put shared helpers in
  `harness.ts` or `playerbot.ts`.
- **Headless pitfalls.** These bit earlier tests:
  - Settlement NPCs appear only after about 120 steps.
  - Quests check their steps every 0.5 s.
  - Silver within 46 px is pulled into the pickup magnet.
  - A new item can merge into an existing stack.
  - Lava is not walkable.
  - The caravan NPC despawns after travel.
  - The 5 s default timeout is too short; describe blocks use
    `{ timeout: 60000 }`.
  - A killing or heavy blow starts a hit-stop of up to 0.11 s, during which
    world systems do not tick and the spatial index (`actorsNear`) is not
    rebuilt. Run a few more steps, or loop until the condition holds.
  - World systems tick every 0.5 s (named foes, quests, caravans); run at least
    31 steps.
  - `arena()` sets `spawnTimer = 1e9`, which also stops caravans. To stop
    ambient spawns but keep caravans, use a large value below 1e8.
  - The first tick seeds a world's notorious named foes; run one step before
    counting them.
  - Village folk wander into arenas near the start and draw enemies off;
    filter `g.actors` or move the player to the wilds (see
    `tests/dread.test.ts` `wilds()`).

## Play-testing in a browser
- Dev server: `npm run dev` (launch config `ashen-dev`, port 5173).
- `http://localhost:5173/?autostart=<seed>` starts a "Tester" character directly.
- `window.__app.game` is the live `Game`; `window.__app.step(n, { moveX, moveY,
  aimX, aimY, attack, attackPressed, press: ['interact'], hold: [...] })` runs n
  fixed 1/60 s steps and renders once. Use it when animation frames are
  throttled (embedded or hidden browser panes run at ~1–2 fps).
- `game.godMode = true` stops the player taking damage during traversal tests;
  the normal loop keeps running between scripted steps, so idle characters can
  still be attacked.
- `window.__bot` (dev builds only, `src/dev/bot.ts`): `tester(level, ilvl)`
  levels the character and equips wearable gear (and sets god mode);
  `goTo(tx, ty)` walks an A* path fighting what gets close; `use(tx, ty)` walks
  beside an object and interacts only when it is the real target; `fight(actor)`;
  `cull()` kills non-boss hostiles; `sys.dungeon()` / `sys.quests()` /
  `sys.npcs()` / `sys.dread()` / `sys.explore()` / `sys.named()` /
  `sys.caravans()` return the
  live systems (import them through the bot — a console `import()` can get a
  separate module instance after edits).
- `window.__app.setZoom(z, instant?)` sets the zoom-out amount: 0 is the
  default view and 1 the farthest. Without `instant` the view eases there
  over the next frames; `__app.step` advances the easing too.
  `__app.viewport` shows the drawn zoom and scale.
- After a big change such as a zoom, the pane's next screenshot can still show
  the old frame. Take another before judging it.
- Headless runs have no screen (`g.view` is null). Set `g.view` to test that
  nothing appears on screen (`tests/offscreen.test.ts`).
- A console `import()` of `audio.ts` is a second audio engine. Its `init()`
  opens a second AudioContext, which plays aloud if the pane's audio is
  unlocked, so close it afterwards.
  `__app.step` draws actors at their latest positions (`scene.alpha = 1`) and
  aims 40 px ahead of the player unless `aimX/aimY` are given; it does not use
  the mouse.
- `?scale=4` makes small visuals (telegraphs, guard arcs) readable in
  screenshots of the 800×600 pane. The pane's screenshots are downscaled; to
  inspect pixels, call `__app.scene.app.render()` and copy the canvas region
  you want into an enlarged `<img>` in the same script.
- Modal panels (the intro text, dialogue) pause the simulation; close them
  (`button` "Close") before stepping.
- Autostarted test games never write saves on their own; if you save manually
  while testing, delete those slots afterwards (they are named "Tester"; they
  live in IndexedDB `ashen-realms`, store `saves`).
- Editing a module under `src/` can trigger a Vite full reload, which restarts
  the game from `?autostart`. Don't edit files during a scripted browser run.
- FPS from a throttled pane is not real performance. To profile CPU per frame,
  time `__app.step(1, …)` calls with `performance.now()` (they run
  synchronously); GPU time cannot be measured there.

## Conventions
- Simulation code (`sim/`) must not import from `ui/` or `render/` (the one
  existing exception is look data in `render/art/humanoid.ts`; don't add more).
- New world systems chain onto Game hooks (keep the previous handler) and save
  through `registerPersist`.
- Content lives in `data/`; keep ids stable — saves reference them.
- Bump `WORLDGEN_VERSION` when generation output changes; bump `SAVE_VERSION`
  and extend `migrate()` when the save shape changes.
