# Architecture

TypeScript (strict) · Vite · PixiJS 8 (WebGL) for the world · Preact + signals
for the DOM UI · Vitest. The canvas renders at ~640×360 and is integer-scaled
with `image-rendering: pixelated`.

## Layers (imports point downwards only)
```
main.ts        mounts the UI, calls initApp()
app.ts         lifecycle: Pixi app, fixed 60 Hz loop, new/load/save, hotkeys
ui/            Preact screens and panels; reads Game state, calls Game methods
render/        Pixi scene: chunked ground, walls, roofs, actors, FX, light, weather
sim/           the simulation (no DOM, no Pixi) — Game and its systems
dev/           development-only play-testing helpers (window.__bot)
world/         generation: macro plan, tile pass, structures; TileMap
data/          content tables (items, affixes, creatures, bosses, lore, NPC roles…)
gfx/ core/     pixel raster, palettes, font; RNG, noise, heap, events, IndexedDB
audio/         offline synthesis of SFX buffers + WebAudio engine
```
`render/` never imports `ui/`; presentation preferences reach it through
`render/prefs.ts`. One known exception to "sim never imports render": look
data (`HumanoidLook`, `DEFAULT_LOOK`, `MATERIAL_RAMPS`) still lives in
`render/art/humanoid.ts` (pure data, no Pixi); moving it is on the roadmap.

## World generation (`world/`)
`buildWorld(settings)` is a generator (yields progress strings, run with
`runAsync`): `macro.ts` builds a coarse plan (elevation, climate, rivers,
Voronoi regions → biomes and danger, settlements, roads, POIs including the main
quest sites), `worldgen.ts` rasterises tiles, `structures.ts` stamps settlements
and POIs and records **markers** (NPC posts, enemy groups, lore, quest props).
Same seed → same world. `WORLDGEN_VERSION` is stored in saves. Map sizes are
1024, 1536 or 2048 tiles a side (Small, Standard and Vast on the New Journey
screen). For speed, the tests build 512-tile worlds by default and 768 in a few
cases.

`dungeongen.ts` builds dungeon floors on demand from a POI's seed: rooms and
corridors (minimum spanning tree plus loops, the goal room isolated behind a
one-tile doorway), cellular-automaton caves, or timbered mines; then themed
furnishing, traps, a puzzle gate (key, lever, braziers or Auric seal), a secret
closet, encounters and story props. Themes are in `data/dungeons.ts`.

## Simulation (`sim/`)
- `game.ts` — the `Game` root: actors, map, time, weather, light, combat hooks,
  discovery, deeds. It exposes **hooks** (`onKill`, `onDeed`, `onDiscover`,
  `onTick`, `onEnter`, `npcIdle`, `questLog`, `compassTarget`, …) that higher
  systems chain onto instead of editing Game.
- Core systems: `combat.ts` (damage pipeline), `statusfx.ts`, `ai.ts`
  (perception, behaviours, attacks), `playercontrol.ts`, `abilities.ts`,
  `projectiles.ts`, `areas.ts`, `surfaces.ts`, `light.ts` (lantern, Dread),
  `spawner.ts` (ambient + POI garrisons), `drops.ts`, `loot.ts`, `items.ts`,
  `progression.ts` (talents, oaths), `physics.ts`, `path.ts` (bounded A*).
- Pass 3 core modules:
  - `powers.ts`: the 37 Powers of Exalted and Cursed items (data in
    `data/affixes.ts`, `power: true`), called from the damage pipeline
    (`powerTargetMult`, `powerDefenderMult`, `powerOnHit`, `powerOnDamaged`,
    `powerOnBlock`, `powerOnParry`, `powerOnKill`), from projectiles
    (`powerOverflow`, `powerLongShot`), rolls, the flask and `updatePowers`.
  - `effects.ts`: behavioural effects of affixes, relics, talents and oaths.
    `attackerFxMult` is rolled into an attack; anything that depends on the
    target belongs in `targetFxMult`, which runs as the hit lands (projectiles
    have no target when fired). `loseTrack` makes pursuers lose the player.
- World systems, installed by `worldsystems.ts` in this order: `resonance.ts`
  (relic trials, echoes), `lore.ts` (reading the world), `npcs.ts` (settlement
  folk, schedules, dialogue, services), the intro, `quests.ts` (main story,
  notice-board contracts, journal, compass), `dungeon.ts` (entering and
  leaving floors, per-floor deltas, encounters, puzzles, traps, explored fog,
  boss arenas and phase scripts from `data/bosses.ts`), `ending.ts` (the
  Heartpyre choice and epilogues), and the pass 3 systems:
  - `dread.ts`: Dread tiers (costs and gifts, applied in `player.ts`), Umbral
    caches (placed deterministically from POIs and dungeon rooms; opened state
    in `ps.flags`), whispers, phantoms and the Night Terror's reward;
  - `explore.ts`: treasure maps (side quests through `quests.ts`), digging,
    ember-falls, their light and map marks;
  - `named.ts`: named foes (records saved under `named`; actors spawned near
    the player and withdrawn when they leave; bounties through `quests.ts`);
  - `mimic.ts`: mimic chests (chosen by a hash of world seed, map and tile, so
    nothing is saved but the opened chest), sprung through `chestTrap` and
    `onFlare`;
  - `caravans.ts`: Guild caravans along `macro.roads` (saved under
    `caravans`); near the player the hauler and sellswords are real actors
    steered by `a.data.travel` (an AI behaviour: walk to that point while
    nothing troubles you), and ambushes are ordinary Ashrunners aimed at the
    hauler. A test arena's `spawnTimer = 1e9` switches caravans off with the
    rest of ambient life. Finished trips leave an outcome (`arrived`,
    `arrived_away`, `lost`) that escort contracts in `quests.ts` read.

  `dialogue.ts` holds the dialogue node model and topic providers; `trade.ts`
  shop stock and prices; `crafting.ts` recipes, tempering, salvage, reforging,
  cleansing, and extracting and imbuing Powers; `stash.ts` the inns' stash
  (`ps.stash`, opened through the innkeeper's `stash` service).
- Hooks added in pass 3 (all chainable): `extraInteract` (a system's own
  interaction targets, consulted after NPCs), `extraLights`, `worldMarks`
  (map and minimap marks: treasure, ember, named), `onReadMap`, `onDig`,
  `onPlayerDeath(killer)`, `chestTrap(tx, ty)` (claim a chest before it is
  opened) and `onFlare(x, y, r)`.
- Dungeon map ids look like `dun:<poiId>:<floor>`; `Game.changeMapTo` (used by
  respawn, recall and save loading) switches between them and `overworld`.
- Persistence: see **Saves** below.

### Decisions and invariants (keep them when changing the simulation)
- **Fixed step.** `app.ts` feeds `Game.update(1/60, input)` from an
  accumulator, at most 6 steps per animation frame (a larger backlog is
  dropped), then renders once; blocking panels pause the simulation. Tests call
  the same `update` directly.
- **Input is never lost.** During hit-stop the world freezes, but pressed edges
  are latched (`Game.latched`) and applied on the next real step. Belt presses
  are queued for 0.35 s (`beltQueue`) and fire only when `canQuickUse()`, so a
  draught never cancels a stagger or a roll.
- **Who can hit whom.** `Game.hostile(a, b)` decides between live actors
  (factions plus reputation, `factions.ts`). Anything an actor spawns
  (projectiles, areas, explosions) asks `Game.hostileFrom(owner, target)`,
  which still answers after the owner has died.
- **Telegraphs.** A telegraphed attack's ground area is spawned with
  `bindAction`: it vanishes if the attack is interrupted (stagger, stun,
  freeze, death) before the wind-up ends. When the wind-up completes, `ai.ts`
  marks it `committed`, and it lands even if the attacker then dies.
- **Swings and poise.** A roll can cancel swing recovery at any time, but the
  next swing chains only after `CHAIN_AT` (0.65) of it (`playercontrol.ts`). A
  poise-broken target cannot be broken again for `POISE_GRACE` (1.4 s) after it
  recovers (`combat.ts`).
- **Balance knobs are code constants.** Creature life = def.life × `LIFE_SCALE`
  (2.4) × (1 + (level − 1) × 0.2) × rank (elite 2.6, champion 3.4, boss 0.5;
  damage 1.25 / 1.4 / 0.8) in `creatures.ts`; champions below level 8 roll 1–2
  modifiers (2–3 above), elites below level 5 one. Summons get `SUMMON_LIFE`
  0.5 (`game.ts`). Hit-applied DoTs tick at `DOT_FROM_HIT` 0.18 of the hit
  (`combat.ts`). Poison stacks to 6 (`data/statuses.ts`). Pass 3 adds:
  - item power `ilvlMult` (`data/items.ts`): geometric between the material
    tiers' item levels, 3% a level past the last;
  - `AMBUSH` 1.5 and `AMBUSH_DARK` 2; guards: `guardMax` (24 + 2.5 × level,
    × rank), recovery 30% a second after 1.5 s, reduction and turn rate per
    creature (`data/creatures.ts` `guard`);
  - `DODGE_BUFFER` 0.3 s and `ROLL_STRIKE_WINDOW` 0.35 s (`playercontrol.ts`);
  - Dread tier gifts `DREAD_RARITY` and `DREAD_XP` (`dread.ts`);
  - caster retreat speed 0.75 (bosses 0.55) in `ai.ts`;
  - build balance: staff and wand bolts 0.65 of weapon damage (`data/attacks.ts`
    step `dmg`, passed to `firePlayerProjectile`), bolt Will cost 2 + 0.08 ×
    level (wand 1 + 0.04 × level); a full bow draw 0.35 + 0.85 × draw (1.2×);
    Ember Bolt 10 Will, 1.2 s, 0.75× spell damage; Pillar of Dawn 2.6×;
    Living Flame +15% and 10% free casts; Lanternheart 10%/20% cheaper spells;
  - named foes: `MAX_NAMED` 8 risen and `MAX_NOTORIOUS` 8 per world, spawn
    within 30 tiles, hunt within 14, `SCAR_RES` 35 (`creatures.ts`).
- **Hit-stop freezes the spatial index.** `actorsNear` is not rebuilt during
  hit-stop, which a killing blow usually starts. Code that runs from a hit or
  a kill and must see actors spawned this frame iterates `g.actors` instead
  (`loseTrack`).
- **Projectile bursts spare the struck target.** An arrow, bolt, spit or bomb
  that bursts on a direct hit passes that target as `spare` so the burst does
  not hit it twice.
- **Phantoms deal no damage.** `dealHit` hands a phantom's blow to
  `phantomStrike` (Dread) and a blow on a phantom to `dispelPhantom`; phantoms
  never die, drop loot or count for quests.
- **Nobody stays inside a wall.** `physics.resolveStatic` lifts a body whose
  centre ends up in a solid tile (spawned on a wall, caught by a shutting gate)
  to `openSpotNear()`. Spawners and dungeon loading place actors through the
  same function.
- **Nothing appears or vanishes on screen.** The app tells the simulation
  what the player can see (`Game.view`: the canvas's rectangle; null in
  headless runs).
  - Ambient spawns move out past its edge along the same line
    (`Game.offscreenRadius`).
  - Ambient creatures, named foes, caravans, POI garrisons and settlement folk
    are placed as their spot comes into view, and kept while they are in
    view, even past their usual radii (`Game.inView`).
  - Without a view the simulation behaves exactly as before, so headless
    balance is unchanged.
- **Dungeon floors stay connected.** After furnishing, `keepConnected()`
  (`world/dungeongen.ts`) floods from the arrival with gates open and removes
  any solid prop that cuts reached floor from unreached floor. Bulky props
  count as walls. Puzzle pieces, gates, stairs, planned chests and story props
  are never removed.
- **Darkness auras.** `light.ts` emits `dark` lights for actors tagged
  `darkaura` and for gloam-touched elites. They lower the gameplay light level
  (`lightLevelAt`, used by Exposed, stealth and Dread), and
  `render/lighting.ts` draws them multiplied after every other light.
- **Per-game registries.** Dialogue topic providers (`dialogue.ts`, a
  `WeakMap`) and persistence blocks (`persist.ts`) are kept per `Game`, so a
  new or loaded game never inherits the previous game's handlers.
- **Module-level state (known caveat).** A few timers and counters live at
  module scope and are shared by every `Game` in one page or test process:
  - `castRate` (`abilities.ts`);
  - `strainT`, `stormT` and `moveT` (`progression.ts`);
  - the surface tick `tickT` (`surfaces.ts`);
  - the id counters in `actor.ts`, `areas.ts` and `drops.ts`.

  Item uids are saved as `nextUid`. This is harmless with one game per page;
  tests must not depend on these values.
- **Randomness.** Generation, loot, shops and the simulation use seeded `RNG`s
  (`g.rng`, plus per-POI, per-shop and per-encounter-marker seeds; a dungeon
  floor rebuilt after loading holds the same foes). The render layer's
  particles still use `Math.random`; tests seed it with `seedMathRandom`.
- **Generation fallbacks.** `macro.ts` `findSite` returns null for an empty
  region list, and the Observatory and Solmara fall back to the deepest regions
  there are, then to anywhere. Worlds that generated before are unchanged (the
  fallbacks only run where placement used to throw), so `WORLDGEN_VERSION`
  stayed 3.

## Saves
Saves go to IndexedDB (`core/idb.ts`).
- **When the game saves.**
  - On a new game.
  - Every 3 minutes once out of combat for 5 s, into the `auto` slot.
  - When resting.
  - From the menu.
  - On Save & Quit.

  Ironwake (permadeath) keeps one slot and erases it on death. Autostarted test
  games never save.
- **What a save holds.** The world is never stored: it is rebuilt from the
  seed, and only deltas and player state are saved. `SaveFile` (`sim/save.ts`,
  `SAVE_VERSION` 3) has these fields:

```
version, gameVersion, worldgenVersion, meta   slot-list info, difficulty, ironwake
settings        seed + size → world rebuilt on load (worldgenVersion must match)
hours, weather
ps              PlayerState as JSON: attributes, talents, oaths, inventory,
                equipment, reputation, deeds, flags, materials, recipes, lore read…
player          position, life/stamina/will, statuses, a few data keys
mapId           'overworld' | 'dun:<poiId>:<floor>'
overworld       TileMap changes + object state (deltas from generation)
dungeons        dungeon.ts: per-POI floor state, the return point, and
                `ground` (loot and silver left on every map, surface included)
poiStates, beacons, explored (RLE fog), nextUid
extra           registerPersist blocks: 'npcs', 'quests', 'explore'
                (ember-fall timer), 'named' (named foes), 'caravans'
```
Pass 3's world state lives in `ps.flags` (opened Umbral caches, dug caches),
in an optional `ps` field (`lanternShutter`) and in new `extra` blocks, all of
which load as empty from an older save. The stash (`ps.stash`) bumped
`SAVE_VERSION` to 3, so an older game refuses a save that holds one;
`migrate()` gives version-2 saves an empty stash.

- **Loading.** `validateSave()` rejects unloadable files with a readable reason
  before any world is built, and `migrate()` upgrades old versions in place.
  `applySave()` then runs on a fresh `Game` whose world was rebuilt from the
  same seed. The save test checks that save → load → save is identical.
- **Changing the format.** Change the save shape → bump `SAVE_VERSION` and
  extend `migrate()`. Change generation output → bump `WORLDGEN_VERSION`
  (`world/macro.ts`, currently 3).

## Rendering (`render/`)
`scene.ts` composes `worldview.ts` (32×32-tile chunk textures, y-sorted standing
objects and walls, roofs that fade when the player is under them), `actorview.ts` (paper-doll humanoid
sheets and procedural creature sheets from `art/`), `fx.ts` (particles, damage
numbers, barks, telegraphs, projectiles, drops), `lighting.ts` (light map:
ambient plus additive lights, then multiplied darkness auras) and
`weather.ts`. All art is drawn into `Pixmap`s and packed into an atlas.

**Camera and view** (`scene.ts`, `pixiapp.ts`, `view.ts`):
- The world is drawn on whole world pixels at a low internal resolution and
  scaled up with CSS. The canvas is one world pixel larger than the window on
  every side (`view.ts`), and each frame `shiftCanvas` moves it by the camera's
  leftover fraction of a pixel (`Scene.shiftX/Y`, rounded to device pixels), so
  the camera moves smoothly at screen resolution while the art stays crisp.
  Light and weather use the same whole-pixel camera as the world.
- The camera follows the player and leans toward the cursor by a share of the
  cursor's distance from the screen's middle (`renderPrefs.lookAhead` × 0.4),
  measured on screen so moving the camera never feeds back into it. Easing is
  exponential per rendered frame.
- Actors are drawn between the last two simulation steps: `Game.update` records
  `prevX/prevY` for every actor, the app passes the leftover step fraction as
  `Scene.alpha`, and `ActorView` interpolates (a jump of more than 48 px is
  drawn as a teleport). Motion is smooth at refresh rates above 60 Hz.
- Aiming uses the drawn origin: the world point under the cursor is the
  cursor's canvas position minus `Scene.originX/Y`. `Input.refreshMouse`
  recomputes the cursor's canvas position each frame, because the canvas moves
  under a still mouse.
- Zoom (`view.ts`):
  - The default scale is the whole number that fits about 360 world pixels in
    the window's height.
  - Zooming out (mouse wheel, − and =) moves a target from 0 (the default
    view) to 1 (half the default scale, never below 1×), an eighth per notch.
    The scale follows the target geometrically, so each notch widens the view
    by the same proportion (about 9%).
  - Every frame the app eases the drawn zoom toward the target (`easeZoom`:
    exponential, 95% of the way in 0.3 s) and sets the CSS scale to match.
  - The canvas grows at once when the zoom heads out and shrinks only once it
    settles (`canvasFor`), so a zoom resizes the renderer once or twice
    rather than every frame.
  - The zoom is saved in the settings (`zoomOut`) once it settles.
  - Ground the window does not show yet (the outer canvas while a zoom eases
    out) is streamed in rather than built at once (`Viewport.seeW/seeH`).
  - Culling of actor views, chunk streaming and the weather's particle rate
    follow the view size.

Chunk ground is the expensive part (per-pixel noise: ~25–30 ms per 512² chunk).
`chunkgen.ts` renders it as a resumable job (`beginChunk`/`stepChunk`, a few
tile rows per call); `worldview.ts` spends at most ~2.5 ms a frame on it,
pre-builds the ring of chunks around the view, keeps a stale chunk's old
texture until its replacement is complete, and only builds synchronously when
a visible chunk has no ground at all (after a teleport). `TileMap` keeps two
version counters per chunk: `chunkVersion` (baked ground, decals, shadows,
wall tops) and `objVersion` (standing sprites) — state changes of tall props
(chests, braziers, gates, levers) bump only the latter.

## Audio (`audio/`)
- `synth.ts` renders SFX buffers offline.
- `audio.ts` is the WebAudio engine. It plays positional SFX, ambient loops
  chosen by biome, time and weather (wind, rain, fire, crickets, waves and
  others), birdsong, and generative music.
- Birdsong (`birds.ts`) is not a loop. A schedule (`Birdsong`) brings
  individual birds of the land (by biome ambience): each sings a few phrases
  with pauses of several seconds, then stops.
  - More birds sing at dawn and fewer at midday; only owls sing at night.
  - None sing in rain, underground, in the barren lands, during a fight or in
    deep Dread.
  - Each bird's phrases are synthesised at 22.05 kHz when it first sings and
    then cached.
  - Both the schedule and the voices are pure functions, so they are tested
    headless.

## UI (`ui/`)
`App.tsx` switches screens (`title`, `newgame`, `load`, `loading`, `game`) and
panels (`store.ts` signals: `screen`, `panel`, `panelData`). The HUD re-renders
on the `frame` signal (~12 Hz); panels re-render on `uiTick` (game `ui` events)
and `frame`. Tooltips go through one global layer (`tooltip.tsx`).

## Testing
- `tests/` — Vitest, run with `npm test`:
  - generation: world macro/tiles, items, dungeons (every kind × floor × 16
    seeds plus a 60-seed sweep: connected with solid props counted as walls,
    every marker and staircase reachable, puzzle pieces before their gates);
  - content integrity, including that every named effect (affix, relic,
    talent, oath) is referenced by simulation code;
  - headless game tests through `tests/harness.ts` (a real world and `Game`
    with every world system): combat mechanics, death and remnants, save →
    load → save stability, NPC services, crafting stations, the three endings,
    inventory rules, every active talent and oath;
  - simulation with the scripted player `tests/playerbot.ts`: a soak test
    (overworld roaming and dungeon crawls with invariant checks), the balance
    probe (time-to-kill / time-to-die bands by level, for melee, caster and
    archer builds) and the boss gauntlet (every boss in its real arena);
  - pass 3 systems: every Power (`powers.test.ts`), combat tactics
    (`tactics.test.ts`), Dread (`dread.test.ts`), exploration
    (`explore.test.ts`), the pass 3 relics (`relics.test.ts`) and named foes
    (`named.test.ts`);
  - after pass 3: the view and zoom (`view.test.ts`), nothing appearing on
    screen (`offscreen.test.ts`), and birdsong's schedule and voices
    (`birds.test.ts`).
- Browser play-testing drives the real game through `window.__app.step(n, input)`
  (fixed steps with synthetic input) and the dev-only `window.__bot` helpers
  (`goTo`, `use`, `fight`, `tester`, `cull`, `sys`) — see AGENTS.md.
- **Determinism.** Tests seed `Math.random` with `seedMathRandom` (in
  `beforeEach`) and pass `rngSeed` to `newGame`. Several tests reuse one built
  world (`buildWorld`) to save time.
- **Long runs are opt-in** through environment variables (`SOAK_MINUTES`,
  `SOAK_FULL`, `BOSS_ATTEMPTS`, `BOSS_SKILL`, `BALANCE_REPORT`,
  `CAREER_MINUTES`). They are listed in AGENTS.md.
- **Ad hoc measurements.** Write a temporary `tests/zz_*.test.ts` that logs its
  results, run it with
  `npx vitest run tests/zz_x.test.ts --reporter=verbose --silent=false`, and
  delete it afterwards.
  - Never import from another `*.test.ts`: Vitest would also run that file's
    suites.
  - Shared helpers belong in `harness.ts` or `playerbot.ts`.
