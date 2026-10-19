# Pass 2 — Engineering report ("the great hardening")

Scope: make the existing game robust, coherent, performant and genuinely
playable — no new major features. Every defect below was found in the actual
code or by running the game (browser or headless simulation), fixed at its
cause, and re-checked. Priorities: **P0** critical, **P1** high, **P2** medium,
**P3** low. "Test" means an automated regression test in `tests/`; "Browser"
means exercised in the running game; "Review" means fixed from reading the code
with no dedicated test.

## 1. Systems inspected
Read in full and exercised: the game loop and input (`app.ts`, `input.ts`,
`game.ts`), player control and combat (`playercontrol.ts`, `combat.ts`,
`attacks.ts`, `areas.ts`, `projectiles.ts`, `statusfx.ts`, `effects.ts`,
`surfaces.ts`), enemy AI and creatures (`ai.ts`, `creatures.ts`,
`data/creatures.ts`, `data/bosses.ts`), items and loot (`items.ts`, `loot.ts`,
`drops.ts`, `player.ts`, `trade.ts`, `consumables.ts`, `crafting.ts`),
progression (`abilities.ts`, `progression.ts`, every talent and oath), light and
Dread (`light.ts`), the spawner and physics (`spawner.ts`, `physics.ts`,
`path.ts`), dungeons (`dungeongen.ts`, `dungeon.ts`), saves (`save.ts`,
`persist.ts`), NPC services, quests and the ending, and the renderer's
streaming, lighting and FX (`worldview.ts`, `chunkgen.ts`, `lighting.ts`,
`fx.ts`, `artcache.ts`, `atlas.ts`) plus the HUD, inventory, character,
death and title screens.

Baseline at the start: typecheck clean, 6 test files / 28 tests passing,
production build fine, no console errors from boot to combat. The tests
covered generation and data only; nothing exercised a running game.

## 2–3. Defects discovered and fixes implemented

| # | P | Area | Defect | Fix | Verified |
|---|---|------|--------|-----|----------|
| 1 | P0 | Dungeons | Furnishing could drop a solid prop (sarcophagus, bookshelf, pillar, barrel) into a doorway or one-tile corridor and seal off part of a floor. In one fortress seed the whole third floor, boss included, was unreachable. The generator test missed it because it counted every object tile as walkable. | `keepConnected()` floods from the arrival (gates open, cracked walls as connections) and removes props, or bridges deep water, that cut floor off. `WORLDGEN_VERSION` 3. | Test (16 seeds × every kind + a 60-seed sweep; a one-off 400-seed sweep of 9,600 floors found 0 unreachable markers or stairs) |
| 2 | P1 | Balance | **Mashing attack skipped every swing's recovery** (the next swing could cancel it): ~5 swings/s with a longsword instead of ~2.4. | A roll still cuts recovery short, but the next swing only chains in its last third (`CHAIN_AT`). | Test (balance probe), boss logs |
| 3 | P1 | Balance | With the real swing rate a typical character killed normal enemies in 0.2–0.6 s (before they ever attacked), elites in 1–3 s and bosses in 12–24 s — 4–8× under every design band. Pass 1 had tuned against a formula that assumed ~1 swing a second. | Creature life ×4 (`LIFE_SCALE` 0.6 → 2.4); elite life ×2.6 (was 3); bosses ×0.5 life and ×0.8 damage (were 0.8 / 1); see §7 of this report for the result. | Test (simulated balance probe and boss gauntlet) |
| 4 | P1 | Performance | Building one ground chunk cost 30–43 ms inside a frame: walking hitched every second or two, and every scorched tile, harvested herb, opened chest or lit brazier re-baked a whole chunk (a grass fire meant continuous 30 ms frames). | Ground renders in ≤2.5 ms slices; the ring of chunks around the view is pre-built; a stale chunk keeps its texture until the new one is ready; state changes of tall props only rebuild sprites (`objVersion`). | Browser profiling |
| 5 | P1 | Combat | Burning ground, lingering areas and other damage ticks triggered hit-stop and shake: standing in fire froze the simulation ~20% of frames; arrow rain stuttered the game. | Hit-stop and shake only for impacts; lingering-area hits are ticks. | Test |
| 6 | P1 | Combat/AI | Telegraphed creature attacks still landed after the attacker was stunned, frozen or killed. | Areas are bound to the attack that made them; interrupted before the active phase, they cancel. Completed wind-ups still land (bombers). | Test |
| 7 | P1 | Combat | A creature that had just died counted as friendly to everyone: its arrows in flight and a cinder beetle's death-burst never hurt anyone. | `hostileFrom()` judges a dead owner's allegiance. | Test |
| 8 | P1 | Combat | Belt items (flask, bombs) could be used during a stagger, roll or swing, cancelling the stagger or roll. | Quick-use only when free, blocking, drawing or recovering; a press while busy waits up to 0.35 s. | Test |
| 9 | P1 | World/AI | Points-of-interest markers stamped onto ruin walls spawned creatures inside walls, where the push-out oscillated between two wall tiles forever. | Groups and elites spawn on the nearest open tile; physics lifts a body whose centre is inside solid tiles to open ground. | Soak test (30 game-minutes, 0 embedded) |
| 10 | P1 | Dungeons | Encounter markers could sit on deep water in flooded temple rooms (enemies stranded). | Markers snap to walkable ground; isolated shallows are bridged. | Test |
| 11 | P1 | Items | Cast speed (wand and wraps implicits, two relics, Chill) did nothing. | Staff/wand bolts and Will abilities use cast speed. | Test |
| 12 | P1 | Items | `flaskCharges` (girdle implicit) did nothing. | `Game.flaskMax()` everywhere (rest, respawn, shrines, HUD). | Test, Browser |
| 13 | P1 | Progression | Storm Step teleported through walls and shut gates (skipping dungeon puzzles, escaping boss arenas). | Needs a clear path. | Test |
| 14 | P1 | Items | Dungeon keys could be dropped or sold; ground items were not saved (see #17), so a lost key could lock a goal room (and its boss) for good. | Keys are keepsakes like quest items. | Test (sale refused) |
| 15 | P1 | Saves | A corrupt or incompatible save left the game stuck on the loading screen. | `validateSave()` before loading and a guarded load that returns to the title with a message. | Test, Browser |
| 16 | P1 | Saves | Ironwake (one life) could be dodged by continuing from the autosave. | Ironwake autosaves to its own slot; death also erases a matching autosave. | Review |
| 17 | P2 | Saves | Loot and silver lying on the ground (boss drops not yet picked up, items the player dropped) vanished on save and reload. | Kept per map in the save (surface and every dungeon floor visited). | Test |
| 18 | P2 | Combat | An attack that already carried its element's ailment rolled it twice, and hit-applied DoTs dealt ~125% of the hit again: volleys stacked poison 6–8 deep (one boss fight's poison exceeded the character's whole life). | No double roll; hit-applied DoT ≈90% of the hit over its duration; poison caps at 6 stacks. | Boss gauntlet |
| 19 | P2 | Combat | Two quick hits broke a normal enemy's poise, so packs were stun-locked and never attacked. | 1.4 s of poise grace after a poise-break stagger (everyone, including the player). | Balance probe |
| 20 | P2 | Balance | With tougher creatures, summoned adds became the main killer in boss fights; the Last Astronomer could kite a melee character forever. | Summons have half life; Rift Maw spills fewer gloomlings; the Hierophant's bile is slower and poisons less; the Astronomer blinks half as often and punishes melee with a telegraphed Eclipse. | Boss gauntlet |
| 21 | P2 | Input | Presses made during hit-stop were dropped (a roll after a parry could be eaten). | Latched and replayed on the next step. | Test |
| 22 | P2 | Combat | Projectiles were destroyed by a rolling (invulnerable) target instead of flying past. | They fly on. | Test |
| 23 | P2 | Combat | Heal-over-time sources overwrote each other by max rate and max duration (flask + draught healed up to 3× intended). | Heals pool their totals. | Test |
| 24 | P2 | Progression | Shield Bash built a malformed attack action (NaN combo timer, no recovery); Whirling Edge, Flurry and Shadowstep kept striking after the player was staggered or frozen. | A plain cast action; multi-hit abilities stop when interrupted. | Test |
| 25 | P2 | Progression | Living Flame's bonus applied twice to spells; Hit and Run only triggered on perfect dodges; the Pilgrim could still buy caravan passage; the Pyre oath's "your fire ignites the ground" did nothing; Frozen and Gloam-touched elite modifiers and the colossi's darkening aura were described but not implemented. | All implemented as described (darkness auras lower light for gameplay and darken the light map). | Test (Pilgrim), Browser (auras), Review |
| 26 | P2 | Memory | Every new or loaded game registered a dialogue closure in a module-level list, keeping the previous game and its whole world alive ("Load last save" leaked a world each time). | Topic providers are kept per game (`WeakMap`). | Review |
| 27 | P2 | Rendering | Roof textures were cached by index, so a second world started in the same session reused the first world's roofs, and replaced textures were never freed. | Cached by roof shape and seed. | Review |
| 28 | P2 | UI | "Load last save" on the death screen loaded the newest save of any character. | Only the current character's saves. | Browser |
| 29 | P2 | AI | A Night Terror caught by daylight circled the player forever without attacking. | Daylight unmakes it. | Browser |
| 30 | P2 | Death | Remnant bookkeeping went stale after a second death without silver; any remnant marker paid out the latest remnant. | Fixed. | Test |
| 31 | P2 | Progression | Rime Wall's melt timer acted on whatever map was current. | Melts on the map it was raised on. | Review |
| 32 | P2 | Items | Splitting a stack produced two items with the same uid. | New uid for the split part. | Test |
| 33 | P3 | Performance | Per-frame waste: `getBounds()` on every nearby tree; a linear scan of the 1,400-particle pool per spawn; a 1 MB buffer copy per chunk upload. | Removed. | Browser profiling |
| 34 | P3 | Items | A stackable item was refused when the room was spread over several part-filled stacks. | Fixed. | Test |
| 35 | P3 | UI | A talent tooltip kept the old rank after a point was spent; HUD ability costs turned red based on Will even for stamina/life abilities. | Live rank; cost checked against its own resource. | Review |
| 36 | P3 | Misc | Duelist raised crit damage (~+17%) instead of +25% riposte damage; trap timers leaked across dungeon floors; an autosave due mid-fight waited a full 3 minutes. | Fixed. | Review |

## 4. Tests added or improved
From 6 files / 28 tests to **14 files / 107 tests** (plus one opt-in career run):
- `tests/harness.ts` — builds a real world and a real `Game` with every world
  system in Node; helpers for arenas, enemies, input frames, a typical build.
- `tests/playerbot.ts` — a scripted player that walks paths, fights, rolls
  away from or blocks telegraphs with a skill probability, and drinks.
- `combat.test.ts` (16), `death.test.ts` (5), `save.test.ts` (6),
  `services.test.ts` (9: services, crafting, endings), `inventory.test.ts` (5),
  `talents.test.ts` (33: every active talent, every oath).
- `soak.test.ts` — overworld roaming and dungeon crawls with invariants.
- `balance.test.ts` — rewritten: simulated fights by level instead of a formula.
- `bosses.test.ts` — every boss in its real arena.
- `dungeon.test.ts` — now uses the game's own passability (solid props block)
  and checks every marker and staircase is reachable, plus a 60-seed sweep.
- `content.test.ts` — every named effect is referenced by simulation code.
- `career.test.ts` — opt-in (`CAREER_MINUTES`) pacing run from level 1.

## 5. Build and test results
- `npm run typecheck`: clean.
- `npm test`: 14 files, 107 passed, 1 skipped (opt-in career), ~65 s.
- `vite build`: succeeds (main chunk 1.13 MB, 375 kB gzipped; same two harmless dynamic-import warnings as before).

## 6. Gameplay scenarios validated
Browser (built-in pane, real game): new character through the New Journey
screen; first quest dialogue; spending attribute and talent points; fights at
level 1–2 (two wolves ~3 s, a character taking little damage); inventory with a
girdle; darkness auras around a Dread Colossus and a gloam-touched elite in day
and night; death screen, remnant, "Rise again"; continue from the title screen;
a corrupt save rejected with a message; the Barrow-King at matched level 4
(phase change at 50%, summoned knights, arena gate shut, death underground,
respawn on the surface); chunk streaming while sprinting; a wildfire.

Headless (real simulation): 30 game-minutes of roaming through 12 regions (164
kills, 0 invariant violations); a crawl through one dungeon of every kind; the
boss gauntlet (34 fights); 9 levels × 26 duels and pack fights for balance;
every active talent and oath; every recipe; every NPC service; all three
endings; save → load → save; death and recovery.

Limits: the scripted player is not a person. Feel, readability in dark
dungeons and long-session pacing still need human play. Audio is unverified.

## 7. Measurements

**Combat balance** (typical character, same level, scripted player; full table
from `BALANCE_REPORT=1 npm test -- balance`):
- Normal enemy: killed in ~1–3.5 s (was 0.2–0.6 s). Packs of 3–4: median
  ~15–20% of life lost without drinking, no deaths.
- Elites 3–30 s; champions ~5–60 s; 1 death in 36 elite and 1 in 27 champion
  duels.
- Bosses: arena duels won 100% by a careful player in the last run (median
  55 s); in the real arenas with phases and adds, careful play won 28/34 and
  careless play 27/34. The Echo of Aurelian, the finale, is the hardest (careless
  0/3).

**Performance** (CPU per frame in the pane via synchronous `__app.step(1)`,
0.1 ms timer; GPU time not measured):

| Scenario | Before (avg / p95 / max ms) | After |
|---|---|---|
| Idle in a village (15 actors) | 0.64 / 1.1 / 1.5 | unchanged |
| Sprinting across the overworld | 0.89 / 0.9 / **59.8** | 0.98 / 1.4 / 2.5 steady state (one 49 ms build right after a teleport) |
| Grass fire: 106 burning tiles, 193 scorched in 15 s | ~30 ms per scorched tile | 4.6 / 7.3 / 12.1 |
| 40-enemy brawl (simulation alone 0.14 / 0.30) | 1.96 / 4.1 / 8.4 | unchanged |
| Fortress floor, lantern lit, 32 actors | 0.42 / 0.6 / 1.0 | unchanged |
| Headless simulation (soak) | 0.16–0.24 per step | — |

**Pacing** (opt-in simulated career, sword-and-board, explores toward
undiscovered places): level 10 after about an hour of play, half the experience
from exploration; the estimate for level 40 is 15–20 hours (unmeasured).

## 8. Remaining known defects and limitations
- Balance comes from a scripted player; human feel over long sessions is
  unverified. Kiting casters (Last Astronomer, Drowned Hierophant) are the
  most uneven fights for melee characters.
- Champions kill level-appropriate characters ~10% of the time at levels 1–10.
- GPU cost is unmeasured: damage numbers add atlas entries; the y-sorted
  container holds ~3,700 sprites near villages.
- Audio unverified. No stash; no world simulation (caravans, fallen
  settlements, roaming named elites).
- The scripted player does not shop, cannot use ranged or spell builds well,
  and occasionally stalls in the career run when nothing nearby suits its level.

## 9. Recommended priorities for pass 3
See [ROADMAP.md](ROADMAP.md): human play sessions on the new balance; GPU
measurement in a real browser; progression pacing and gear flow with real
players; the stash; deciding the low-level champion threat.
