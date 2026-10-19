# Progress — Ashen Realms

Status as of 2026-10-17, at the end of pass 3 ("the gameplay renaissance").
"Implemented" means the code exists. "Verified" means it was exercised and
behaved as described, either in the browser or by an automated test that drives
the real game. Nothing here is claimed as finished unless it says so. The pass 3
log, its decisions and its measurements are in [PASS3.md](PASS3.md); the pass 2
log is in [HARDENING.md](HARDENING.md); what to do next is in
[ROADMAP.md](ROADMAP.md).

## At a glance
- **Playable end to end.** Create a character, explore a seeded world (Small,
  Standard or Vast map), follow the main quest through the Reliquaries to
  Solmara, and choose one of three endings.
- **Content.** 12 dungeon kinds, each with a boss. 8 Paths with 64 talents (32
  of them active). 10 oaths. 37 Powers on Exalted and Cursed items, 27 relics.
  Crafting (including extracting and imbuing Powers), NPC services, eight kinds
  of notice-board contract, treasure maps, a stash at the inns, and saves.
- **Pass 3 added** Guild caravans with Ashrunner ambushes and escort
  contracts, mimics, combat
  tactics (ambush, shield guards that can be flanked
  and broken, roll strikes, enemy combos), continuous item power by item level,
  Powers and Ember Sigils, Dread tiers that pay as well as cost (Umbral caches,
  phantoms, a Night Terror worth killing), lantern shutters, treasure maps,
  ember-falls, reworked talent passives, named foes that roam and remember you,
  five relics built on those systems, and the stash.
- **Checks.** `npm run typecheck` is clean. `npm test` passes 216 tests in 27
  files, with 1 opt-in test skipped (about a minute). The production build
  succeeds.
- **Not verified.**
  - Audio.
  - GPU cost.
  - How any of it feels to a person: no human has played pass 3.
  - Long-session pacing with real players.
- **Not built.**
  - World simulation: hearth fuel and fallen settlements.
  - Design features marked *Planned* in [GAME_DESIGN.md](GAME_DESIGN.md).
- **Biggest risks.**
  - Every balance number comes from a scripted player, not people.
  - The finale (the Echo of Aurelian) beats a careful scripted character of
    every build more often than not.
  - New systems (named foes, Dread gifts, guards) change how dangerous the
    world feels in ways a simulation cannot judge.
  - GPU cost on real hardware is unknown.

## Verified by automated tests
`npm test` runs 27 files and 216 tests in about a minute. Most tests drive a
real `Game` headlessly through `tests/harness.ts`: a real world with every
world system installed. The simulations use the scripted player in
`tests/playerbot.ts`.
- **Generation**
  - The world macro plan and tiles are deterministic for a seed, and the start
    connects to every settlement. A seed sweep checks that small worlds always
    generate (some used to crash placing the Observatory).
  - Items: eligible affixes, affix groups, counts, value and requirements.
  - Dungeons are checked for every kind × floor × 16 seeds, plus a 60-seed
    sweep. Each floor is connected even with solid props counted as walls.
    Every encounter marker and staircase is reachable, and puzzle pieces come
    before their gates.
- **Content integrity.** Every referenced item, creature, object and lore id
  exists. Every named effect is referenced by simulation code: affix effects,
  Powers, relic powers, and talent and oath behaviours.
- **Combat mechanics**
  - Hit-stop happens only on impacts.
  - An interrupted telegraph never lands; a finished one does, even if the
    attacker dies.
  - Projectiles pass through a rolling player. A projectile that bursts on a
    direct hit does not hit its target twice.
  - Belt items cannot cancel a stagger or a roll, and presses made during
    hit-stop are kept.
  - Heals pool. Cast speed affects spells. Gear adds flask charges. Walls block
    Storm Step. Staggers interrupt multi-hit abilities.
  - **Tactics** (`tactics.test.ts`): an ambush deals ×1.5, ×2 from darkness
    with the lantern unlit, and only on the opening blow; shield-bearers guard
    their front and not their back, only against a foe they know, and not while
    they attack; a guard wears down and breaks into a stagger; shield-bearers
    turn slowly enough to be flanked; a blinking caster never blinks through a
    wall; an attack right out of a roll is a roll strike; a roll pressed during
    a heavy wind-up is not lost; wisps keep away from a dark or shuttered
    lantern and hover in reach of an open one; Deadeye's double damage needs
    a foe that has not noticed you.
- **Powers** (`powers.test.ts`, 32 tests): every one of the 37 Powers changes
  play as described, checked through the real damage pipeline, projectiles,
  rolls, the flask and the lantern. Exalted and Cursed items always carry one
  Power fitting their base; extracting a Power into a Sigil and imbuing it
  works and respects the base; reforging keeps the Power.
- **Talents and oaths.** All 32 active talents do something observable when
  cast. Every oath can be sworn and changes the character. The reworked
  passives (Iron Guard, Plate-born, Quarry, Lanternheart, Overload, Hunger,
  Virulence, Barkskin) are tested by behaviour.
- **Dread** (`dread.test.ts`): each threshold costs and gives the documented
  amounts, and Embrace Dread waives the costs; Umbral caches show only to the
  frightened, only in the dark, open once and pay; dungeon floors keep caches
  in some rooms; caches are never placed in walls; at Terror phantoms come,
  their blows feed Dread and wound nothing, and a touch or light unmakes them;
  Gloamspawn are shrouded in darkness and exposed in light; a shuttered lantern
  is a dim glow that saves fuel while Dread creeps; the Night Terror pays in
  full.
- **Exploration** (`explore.test.ts`): reading a treasure map starts a tracked
  quest to a nearby unopened cache and digging it completes the quest; a map
  with nothing left to find is not used up; an ember-fall lands in sight, is
  guarded when you come near, and gathering it pays and burns out after its
  time.
- **Caravans** (`caravans.test.ts`): caravans set out between settlements,
  never more than three at once, walk the roads out of sight and arrive; near
  you a hauler walks the road toward its destination with two sellswords
  close, and they withdraw when you leave; Ashrunners fall on a caravan and
  driving them off pays silver, reputation and experience; a fallen hauler
  spills the cargo, and plundering costs Guild reputation; caravans survive
  save and load; an escort contract sets a caravan off from its settlement,
  pays when you arrive beside it, and fails when it arrives without you.
- **Mimics** (`mimic.test.ts`): about 7% of plain chests in lands of level 4
  and up are mimics, the same ones every time, never iron chests and none in
  gentle lands; opening one springs it and it strikes at once; killed, it
  drops loot; a Flare springs mimics stunned and Exposed; an open lantern
  within 4 tiles shows the tell, a dark or shuttered one does not.
- **Relics** (`relics.test.ts`): the five pass 3 relics do what they say, the
  Night Terror's and the ember-fall's relics come only from those sources, and
  each wakes when its trial is done.
- **Named foes** (`named.test.ts`): an elite that kills you takes a name and
  comes back hunting you; one that knows you appears unaware from afar and
  turns on you within 14 tiles; it keeps its wounds, mends out of sight, learns
  to resist what hurt it and roams its region; an elite you wound and leave
  becomes a survivor; killing one pays, revenge pays more, and it never comes
  back; one that kills you again grows; boards post bounties whose compass
  tracks it; each world seeds the same notorious ones, and the caps hold;
  named foes survive save and load.
- **Inventory**
  - Items stack across part-filled stacks, and split stacks get new uids.
  - The stash (`stash.test.ts`): items move across both ways, stacks merge,
    quest items and keys stay in the pack, a full stash or pack refuses, "put
    away" stores gear and keepsakes and leaves consumables, and every
    innkeeper offers it.
  - Equipping and unequipping move stats exactly.
  - Two-handers clear the off-hand. Level requirements apply. Cursed items
    bind. Keys and quest items cannot be sold.
- **Saves**
  - Save → load → save gives an identical file: inventory, equipment, talents,
    oaths, statuses, quests, named foes, and NPC and world state.
  - Loading does not duplicate settlement folk, rewards or listeners.
  - A save made underground restores the floor, position, cleared encounters
    and gates, and the floor's foes are the same ones (they used to re-roll).
  - Loot and silver left on the ground are kept per map.
  - Malformed saves are rejected with a reason. Version-1 and version-2 saves
    migrate (version 3 added the stash); the stash survives save and load.
- **Death**
  - Half your silver becomes a remnant you can reclaim once; a second death
    loses it.
  - Respawn moves you to the rest point (also from dungeons) and clears nearby
    hostiles.
- **NPC services.** Blessing, curse cleansing and atonement (priest), talent
  respec (weapon-master), and caravan travel, including the Pilgrim oath's
  refusal. "Any news?" gives each person's one or two pieces of news, then
  nothing new until three days pass.
- **View and zoom** (`view.test.ts`):
  - the default scale for common windows;
  - zooming out to half the default scale in eight equal-proportion notches;
  - easing that runs at the same pace at any frame rate and lands exactly;
  - the canvas covers the window on every frame of a zoom, and after a
    half-pixel shift;
  - the renderer is resized at most twice per zoom.
- **Nothing appears on screen** (`offscreen.test.ts`), with a zoomed-out screen
  of 1280 × 720 world pixels:
  - Ambient creatures appear beyond the screen's edge. Without it, 3 of 5
    appeared on it.
  - A far creature that is on screen stays until it is off screen.
  - A ruin's guards are placed when the ruin comes on screen 44 tiles away;
    they used to wait until 36 tiles.
- **Birdsong's schedule and voices** (`birds.test.ts`).
  - Phrases a minute in a forest: about 8.6 at dawn, 3.2 at midday and 5.0 in
    the evening. The old loop played 105 a minute all day.
  - Only owls sing at night: about 35 calls an hour of play.
  - Each bird pauses at least 3.5 s between phrases, and at most three sing at
    once.
  - Rain, storms, underground and the barren lands are silent.
  - A fight hushes the birds for 20 s.
  - Each land has its own birds.
  - Every voice renders cleanly: deterministic per bird, normalised, and
    silent at both ends.
- **Crafting.** Every recipe at every station. Tempering, reforging, cleansing,
  salvage, extracting and imbuing Powers. Recipe scrolls teach only once.
- **The ending.** Rekindle, Extinguish and Bind each consume the Sunshards,
  complete the final quest and change the world's light.
- **Soak.** A scripted player roams the overworld and fights through dungeons
  while invariants are checked: no exceptions, no NaN, nobody embedded in
  walls, bounded entity lists, chasers make progress.
- **Balance probe and boss gauntlet.** The balance probe runs simulated fights
  from level 1 to 40 for melee, caster and archer builds. The gauntlet fights
  every boss in its real arena, with phases and adds. Results are below.

## Verified in the browser
- **Pass 1**
  - Boot flow and character creation, the world and the HUD.
  - Combat against beasts, bandits, undead, elites and champions; death and
    respawn.
  - All panels, NPC dialogue, shops, the inn and the night routine.
  - Lore objects, all six contract types of the time, resonance and a relic
    trial.
  - Dungeons: entry, floors, every puzzle type, traps, and save/load
    underground.
  - Three bosses: the Barrow-King, the Keeper of Dawn and the Echo of Aurelian.
  - The main story through the Bind ending.
  - Smelting, tempering and cooking.
- **Pass 2**
  - A new character created through the real New Journey screen; dialogue and
    the first quest step; spending points in the panels; continuing a save; a
    corrupt save rejected; the death screen and "Rise again".
  - The Barrow-King fight under the pass 2 balance.
  - Darkness auras; a girdle's flask charge; chunk streaming while sprinting;
    a wildfire.
- **Pass 3** (scripted through `__app.step` and `__bot`, then screenshots)
  - A Power on an item tooltip (the gold ◆ line) and the pickup notice.
  - An Umbral cache shimmering at Dread 60 at night, with its interaction hint.
  - A phantom stalking out of the dark at Terror.
  - An ember-fall: the shard, its light, its minimap marker and its guardians.
  - A shield-bearer's guard arc (at `?scale=4`).
  - Embershell's ward on the life bar ("135 / 199 (+41)" and a gold strip).
  - A named foe: the target bar with its epithet and memory line ("Has killed
    you 2 times · Learned to resist fire"), its notices, its bark, and the
    world map's skull where it was last seen.
  - The stash: the innkeeper's new dialogue option, the panel, and moving a
    stack into it.
  - The mimic sprite, closed and gaping. (The drool tell was not looked at.)
  - A caravan on the road and an Ashrunner ambush on it.
- **After pass 3 (owner feedback: the camera)**, in the pane by stepping and
  reading values (it runs at 1–2 frames a second, so motion itself was not
  watched):
  - The player's on-screen position now eases in fractions of a pixel (for
    example 635.9, 625.7, 612.8 CSS px on successive frames) instead of whole
    3-pixel jumps; the camera leans about 110 world px toward a cursor near the
    edge of a 640-pixel-wide view (it was capped at 22).
  - Zooming out and back in, the remembered zoom step, the canvas covering
    the window, the settings slider and hint, and the new rebindable keys.
  - Actors drawn between steps (at in-between fractions the player is drawn
    between its last two positions).
- **Owner feedback, second round (zoom and birds)**, checked in the pane by
  stepping and reading values:
  - One wheel notch eased the scale 2 → 1.974 → 1.951 → … → 1.834 over about
    0.37 s of steps. The renderer was resized twice, the canvas covered the
    1024 × 768 pane on every frame, and the zoom was saved once it settled.
  - `=` eased back in with one resize.
  - The farthest zoom showed 1024 × 768 world pixels (scale 1, half the
    default 2), with no missing ground.
  - The cursor maps to the right world point at a fractional scale (1.414).
  - Every bird voice was synthesised and sent through the engine's chain
    without errors. A new phrase takes at most about 4 ms in the pane; it
    took 15 ms before the synthesis was made cheaper. Nothing was heard.

## Combat balance (measured; see GAME_DESIGN.md §5)
A typical melee character against same-level enemies, played by the scripted
player (balance probe, end of pass 3):
- A normal enemy dies in about 1.2–4.4 s. Packs of 3–4 cost a median of 12%
  of life, with no deaths in 27 pack fights.
- Elites take 2.8–30 s (no deaths in 36 duels). Champions take 3–46 s (1 death
  in 27, at level 5).
- Boss duels: 78% won, median 49 s.
- The gauntlet (every boss in its real arena, twice, careful player) now runs
  for any build (`BOSS_BUILD`). Each build won 22 of 24:
  - melee in 15–63 s, losing both fights to the finale, the Echo of Aurelian
    (it ended at 7% and 19% of its life);
  - archer in 10–48 s, losing one finale fight (20% left) and one Ashrunner
    Warlord fight (16% left);
  - caster in 7–59 s, losing both finale fights (24% and 31% left). Bosses
    weak to fire (the Rime Colossus, the Brood Queen) fall to a pyromancer
    in 7–14 s.
- A finale probe of 8 melee fights in its arena: 3 won.

Caster (Pyre, then Rime; ember staff) and archer (Hunt, then Blade; longbow)
builds are in the probe now (open-arena duels, lantern unlit):
- Caster: normals 1–7.4 s, elites 8–35 s (one level-10 elite fight timed
  out); boss duels won at levels 3–20 in 29–59 s; it dies to the Echo of
  Aurelian at 30 and 40 (fire and radiance resistant).
- Archer: normals 3.2–6.6 s, elites 4–16 s; boss duels 19–155 s.
- Ranged and caster builds won 80% of their boss duels.

How the builds compare on one boss (the Barrow-King, lantern lit, three
fights each, damage per second): level 10 melee 23–31, archer 39–48, caster
41–53; level 20 melee 77–82, archer 142–155, caster 215–276; level 30 melee
about 200, archer 281–316, caster 280–349. Before the build fixes of pass 3
(below) the caster did 397–446 at level 20 and 416 at level 30, and the
archer 498 at level 30. Gear is rolled at random for each level, so a single
level can swing by half.

A simulated career (scripted player, sword and board, 60 game-minutes from
level 1 on a 768-tile world). Two runs during pass 3:
- before the wisp, caster and named-foe tuning: level 12, 301 kills, 13
  deaths, average gear item level 7; finds 9 Runed, 3 Exalted, 1 Cursed, 1
  relic, 5 ember-falls; 2 named foes rose and one came back hunting.
  Will-o'-Wisps at night caused 4 of the 13 deaths, which led to the wisp
  changes.
- at the end of pass 3 (caravans, mimics and the build changes in): level 12,
  299 kills, 4 deaths, gear item level 8, 49 pieces of gear picked up and 22
  equipped; finds 12 Runed, 11 Exalted, 1 relic, 6 treasure maps, 4
  ember-falls; 1 named foe rose, 2 were slain (they paid 6 of the Exalted
  items and the relic). Silver reached 3,001: the scripted player sells every
  piece it does not wear and never buys, and Guild caravans paid it for
  driving off Ashrunners.

Each run takes a different path (the world systems draw on the same random
stream), so a single run is one sample, not a measurement of pacing.

These numbers come from a scripted player, not people.

## Performance
CPU time per frame, measured in the pane by synchronous stepping:

| Scenario | Average | Maximum |
|---|---|---|
| Idle in a village (pass 2) | 0.6 ms | — |
| Idle in the wilds (pass 3) | 0.9 ms | 4.9 ms |
| Sprinting across the overworld | 0.7 ms | 1.6 ms |
| 40-enemy brawl at night, lantern lit | 1.7 ms | 7.4 ms |
| 30 shield-bearers guarding (guard arcs drawn) | 1.8 ms | 5.7 ms (p95 3.6) |
| Terror at night: Dread systems, phantoms | 1.3 ms | 2.2 ms |
| Burning grassland (pass 2) | 4.6 ms | 12 ms |
| Headless simulation, per step | 0.16–0.24 ms | — |

These include building and submitting the frame on the CPU. GPU time (light
map, texture uploads) is not measured: the built-in pane throttles frames, and
no normal browser window was available.

## Implemented but not verified
- **Audio**, including procedural SFX and generative music. I cannot hear
  output. Pass 3 reuses existing sounds for its new events.
- **GPU-side performance** on real hardware.
- **The camera's feel on real displays**:
  - smoothness at 60 and 144 Hz;
  - whether the look-ahead (by default 40% of the cursor's distance from the
    middle) is too strong;
  - how the eased zoom feels;
  - how fractional zoom scales look (pixels of uneven width) on different
    screens.
- **Birdsong by ear**: whether it sounds natural, and how loud it is beside
  the other ambience. Only its schedule and the soundness of its samples are
  tested.
- **The cost of the farthest zoom**: four times the pixels of the default view,
  with more chunks, actors and particles. It was not measured.
- **How pass 3 feels to a person**: ambush and guard timing, how readable the
  guard arc is in a fight, whether Dread's gifts tempt players into the dark,
  whether named foes feel like rivals or like a punishment, how often Powers
  change what a player does.
- **Caster, archer and other non-melee builds in real play.**
- **Most ambient barks, rumours and whispers.** Exercised only incidentally.

## Not implemented yet
- **World simulation.**
  - Hearth fuel and fallen settlements. (Caravans carry no fuel: arrivals are
    only a log line.)
- **Design features marked *Planned* in GAME_DESIGN.md.**
  - Faction quest chains.
  - Reputation gating of merchants' stock, quests and access.
  - Enchanting, hearth donations, gambling on sealed goods.
  - Supply-driven prices.

## Known issues
**Balance**
- The Echo of Aurelian, the finale, beats every build more often than not:
  a careful scripted melee character wins 3 fights in 8 (with three flask
  charges and typical gear); in the gauntlet melee and caster lost both
  fights and the archer one. Whether that is the right finale for people is
  unknown.
- Casters still kill bosses about twice as fast as sword and board, and
  fire-weak bosses much faster. That is the intended trade for their
  fragility; human play has to confirm it.
- Champions at levels 1–10 still kill a level-appropriate character now and
  then (1 of 9 probe duels, at level 5).
- Will-o'-Wisps in the dark (lantern unlit or shuttered) remain dangerous in
  threes: two deaths in twelve probe fights. Lit, no deaths.

**Rendering and build**
- Each damage number is a separate atlas entry, so a long session grows the
  sprite atlas. The GPU upload cost is unmeasured.
- The y-sorted sprite container holds the standing sprites of every loaded
  chunk: about 3,700 near villages. Fine on CPU, not measured on GPU.
- The production build is one main bundle of 1.2 MB (402 kB gzipped), with
  no code splitting. Revisit before publishing.

**Test tooling**
- The scripted player does not shop, block with skill, or use bombs and
  draughts beyond the flask. It plays sword and board in the career run.
- Its give-up rule (a foe it cannot reach) is a heuristic. End-of-pass runs
  stalled twice (28 minutes beside a wolf across an obstacle; 20 minutes
  rolling away from a skeleton it never reached) until the rule became "12 s
  without dealing 5% of the foe's life".

## Checks (2026-10-17, end of pass 3)
- `npm run typecheck`: clean.
- `npm test`: 27 files, 216 passed, 1 skipped (the opt-in career run).
- `npm run build`: succeeds.
