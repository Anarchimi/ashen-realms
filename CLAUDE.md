# CLAUDE.md: start here

## What this is
**Ashen Realms: *Oaths of the Hollow Sun*** is an open-world, top-down 2D
dark-fantasy action RPG that runs in the browser.
- **Stack.** TypeScript (strict), Vite 7, PixiJS 8 (WebGL, manual
  `app.render()`), Preact with signals for the UI, Vitest. Runs on Windows with
  Node 22, Git Bash and PowerShell.
- **Content generation.** Every sprite, tile, sound and note of music is
  generated in code, and the world is generated from a seed.
- **Origin.** The owner commissioned it as a long-running autonomous build:
  full creative autonomy, depth over speed, continuous iteration.
- **History.** Three passes are done.
  - Pass 1 built the game.
  - Pass 2 ("the great hardening") fixed 36 defects, rebalanced combat from
    simulations and built the headless test suite.
  - Pass 3 ("the gameplay renaissance") added combat tactics, item power by
    level, Powers, Dread that pays, exploration events, reworked talents,
    named foes, new relics and the stash, measured against caster and archer
    builds too.
- **State.** It is playable from character creation through the main quest to
  three endings.

## Read next, in this order
1. **PROGRESS.md**: what is verified, what is only implemented, what is
   missing, and known issues. Start with its "At a glance".
2. **ROADMAP.md**: the prioritised next work (Pass 4).
3. **ARCHITECTURE.md**: layers, systems, decisions and invariants, and the
   save format.
4. **AGENTS.md**: the headless test harness, environment variables, browser
   play-testing tools and pitfalls.
5. **GAME_DESIGN.md**: the design. Anything marked *Planned* is not built.
6. **PASS3.md**: the pass 3 log: starting evaluation, decisions and
   measurements. History, not instructions.
7. **HARDENING.md**: the pass 2 report, with the defect table and
   measurements. This is history, not instructions.

README.md is the player-facing introduction: run commands and controls.

## Rules from the owner
- No git commits, pushes, publishing or deployment without explicit
  permission. The folder is a git repository (branch `main`) with a private
  GitHub remote, `Anarchimi/ashen-realms`. History starts at the end of
  pass 3 (2026-10-19).
- Don't modify anything outside `C:\Ashen Realms`.
- Don't claim tests you could not perform (visual, audio, "feel").
- Don't present planned systems as implemented. "Verified" in PROGRESS.md
  means exercised.
- Don't ask the owner routine creative decisions: decide, then document.
- **Never edit files with PowerShell `Get-Content`/`Set-Content`.** It corrupts
  UTF-8 (—, ×, ◆ become mojibake) and adds a BOM. Use the Edit/Write tools, or
  Node with `'utf8'`.
- Before you stop:
  - `npm run typecheck` and `npm test` must pass.
  - Update PROGRESS.md and ROADMAP.md to match what is true. Update
    ARCHITECTURE, GAME_DESIGN, AGENTS and README too when they are affected.

## Commands
```bash
npm run dev
```
```bash
npm run typecheck
```
```bash
npm test
```
```bash
npm run build
```
- **`npm run dev`** serves on port 5173; the launch config is `ashen-dev`.
  - `?autostart=<seed>` skips the menus.
  - `?scale=N` forces the pixel scale.
  - `?debug` adds a fog toggle to the world map.
- **`npm test`** takes about a minute. Long runs are opt-in through
  environment variables (see AGENTS.md).
- **`npm run build`** runs the typecheck and builds `dist/`. Delete `dist/`
  afterwards if you only wanted to check the build.

## Code map
About 36k lines, including tests.
- **`src/app.ts`**: lifecycle, the fixed 60 Hz loop, new/load/save, autosave,
  and the dev hook `window.__app`.
- **`src/sim/`**: the simulation, with no DOM and no Pixi.
  - **Core**
    - `game.ts` is the hub, about 1.6k lines; systems chain onto its hooks.
    - `combat.ts` is the damage pipeline.
    - `ai.ts`, `playercontrol.ts`.
    - `abilities.ts` holds the talent actives; `progression.ts` holds talents
      and oaths.
    - `creatures.ts` holds stats and rank scaling.
    - `items.ts`, `loot.ts`, `drops.ts`.
    - `light.ts` holds the lantern (and its shutters), Dread and darkness
      auras.
    - `effects.ts` holds behavioural effects (affixes, relics, talents);
      `powers.ts` holds the Powers of Exalted and Cursed items.
    - `physics.ts`, `path.ts`.
  - **World systems**, installed by `worldsystems.ts`: `resonance.ts`,
    `lore.ts`, `npcs.ts`, `quests.ts`, `dungeon.ts` (floors, puzzles, boss
    arenas), `ending.ts`, `dread.ts` (Dread tiers, Umbral caches, phantoms),
    `explore.ts` (treasure maps, ember-falls), `named.ts` (named foes),
    `mimic.ts` (mimic chests) and `caravans.ts` (Guild caravans).
  - **Persistence**: `save.ts` and `persist.ts`.
- **`src/world/`**: generation.
  - `macro.ts`: the plan; `WORLDGEN_VERSION`.
  - `worldgen.ts`: tiles.
  - `structures.ts`: settlements and POIs.
  - `dungeongen.ts`, `tilemap.ts`.
- **`src/data/`**: content tables. Saves reference these ids, so keep them
  stable.
- **`src/render/`**: the Pixi scene.
  - `worldview.ts` and `chunkgen.ts` stream chunks.
  - `lighting.ts`, `fx.ts`.
  - `art/` holds the procedural sprites.
- **`src/ui/`**: Preact screens and panels (`App.tsx`, `Hud.tsx`, …).
  **`src/audio/`**: synthesised SFX and ambience.
- **`src/dev/bot.ts`**: browser play-testing helpers (`window.__bot`).
- **`tests/`**:
  - `harness.ts` builds a real, headless `Game`.
  - `playerbot.ts` is the scripted player.
  - 27 test files.

## How to work here
- **Mechanics.**
  1. Change `sim/`.
  2. Prove the change with a headless harness test.
  3. If it is visible, check it in the browser with `?autostart`,
     `__app.step` and `__bot`.

  The built-in pane runs at about 1–2 fps, so step the game manually (see
  AGENTS.md).
- **New world systems.** Chain onto a `Game` hook and keep the previous
  handler. Save through `registerPersist`. Put content in `data/`.
- **Balance.** The knobs are code constants; see ARCHITECTURE.md, "Balance
  knobs".
  1. Re-run `BALANCE_REPORT=1 npx vitest run tests/balance.test.ts
     --reporter=verbose --silent=false`.
  2. Re-run the boss gauntlet (`tests/bosses.test.ts`).
  3. Update the numbers in PROGRESS.md and GAME_DESIGN.md §5.
- **Versions.**
  - If the save shape changes, bump `SAVE_VERSION` (now 3) and extend
    `migrate()`.
  - If generation output changes, bump `WORLDGEN_VERSION` (now 3).
- **Layering.** `sim/` must not import `ui/` or `render/`. The one existing
  exception is look data in `render/art/humanoid.ts`.

## State on 2026-10-17 (end of pass 3)
- **Checks.** Typecheck is clean. `npm test` passes 216 tests in 27 files,
  with 1 skipped (the opt-in career run). The build succeeds.
- **Unverified.**
  - Audio.
  - GPU cost.
  - How pass 3 feels to a person: nobody has played it.
  - Long-session pacing with real players.
- **Not built.**
  - World simulation: hearth fuel and fallen settlements.
  - The *Planned* design features.
- **Next.** Follow ROADMAP.md Pass 4:
  1. Human play on pass 3 (a list of questions is in the roadmap).
  2. GPU measurement.
  3. What the probes showed: the finale beats every build in most scripted
     fights, casters kill bosses twice as fast as melee, wisps in the dark.
  4. A smarter scripted player (shopping, consumables).
  5. World simulation, built on named foes and caravans.
