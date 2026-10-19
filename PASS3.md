# Pass 3 — "The Gameplay Renaissance" (work log)

This is the pass 3 record: the evaluation it started from, the design
decisions taken, what was built, and how it was measured. PROGRESS.md holds
the current state; this file is history and rationale.

## 1. Starting evaluation (2026-10-17)

Checked against the code, the test suite and the running game (browser pane,
`?autostart=ashen`), not only the documents.

**Baseline checks.** Typecheck clean; `npm test` 107 passed, 1 skipped. A
60-minute simulated career reached level 10 at 40 minutes and then stalled
(no kills from 40 to 60 minutes), with 11 deaths and an average gear item
level of 7.

**What already works**
- A sound combat core: weapon-class combo tables, stamina, rolls with
  i-frames, block and parry with ripostes, perfect dodges (slow motion and
  Ember Step), poise and stagger, telegraphed enemy attacks, hit-stop.
- Systems that touch: wet/frozen/oiled/burning interactions, surfaces, fire
  spreading downwind through dry grass.
- Identity pieces: relics with trials, item Echoes, Oaths, the lantern.
- Content breadth: 12 dungeon kinds with phase-scripted bosses, contracts,
  crafting, a full main quest.

**What is shallow or broken (measured or read in code)**
1. *Item power is a step function.* Weapon damage and armour depend only on
   the material tier (item levels 1, 9, 18, 27, 36). A common longsword is
   7–12 at item level 1 and still 7–12 at item level 8. A higher-level drop
   is usually not better, so most finds are not exciting.
2. *Affixes are stat sticks.* In 2,000 simulated normal-enemy drops at item
   level 12, 9 items carried any conditional or behavioural affix. Exalted
   items are "more of the same stats". Relics (22, rare, trial-gated) are the
   only build-defining equipment.
3. *Dread is a passive penalty meter.* Thresholds only subtract (stamina
   regeneration, damage, life) and 100 spawns a Night Terror. Nothing rewards
   walking in the dark except stealth. The planned hallucinations do not
   exist.
4. *Light barely matters in combat.* Gloamspawn are Exposed in light; nothing
   happens to them in darkness.
5. *Shielded enemies do not guard.* `guardian` creatures set `data.guard`,
   which nothing reads; Barrow Knights and Shellbacks ("circle it, get behind
   it") take full damage from the front, and every creature turns to face the
   player instantly, so flanking is impossible.
6. *Weapons differ mostly in numbers.* No attack out of a roll, no reward for
   striking an unaware enemy except daggers and the Deadeye talent.
7. *Many talent passives are small percentages* ("Overload: raw power").
8. *Exploration rewards are uniform* (a chest roll). Hidden caches exist but
   nothing points to them; there are no world events.
9. Known small defects from pass 2: Chilled slows attacks twice; some
   simulation randomness uses `Math.random`; an unreachable lava tick; the
   package and save versions disagree.

## 2. Progress log (newest last)
- **Pass 2 defects fixed.** Chilled no longer slows attacks twice; AI brain
  timers, enemy damage variance and ability scatter use `g.rng`; the
  unreachable lava tick is gone; package and save versions both read 0.4.0.
- **Continuous item power** (`ilvlMult`, data/items.ts): weapon damage, armour,
  flat implicits and value grow geometrically between the tier thresholds. A
  common longsword is 7–12 at item level 1, 11–19 at 8, 12–20 at 9. The level
  requirement is now item level − 3 for everything but relics.
- **Powers**: 37 behaviour-changing effects (data/affixes.ts, `power: true`;
  sim/powers.ts). Every Exalted and Cursed item carries exactly one Power that
  fits its base; Exalted items roll 4–5 ordinary affixes plus the Power. Half
  of Runed items that rolled only plain stats trade one for a conditional or
  behavioural affix. The Ember Altar can **Extract** a Power into an Ember
  Sigil (destroying the item) and **Imbue** it into a Runed (it becomes
  Exalted) or Exalted item; reforging keeps the Power. The pickup toast names
  the Power.
- **Target-dependent bonuses apply on landing** (`targetFxMult`): execute,
  shatter, Splinter's double damage to Gloamspawn and every Power bonus now
  work for arrows and spells too (they used to be rolled with no target).
- **Combat**
  - Rolls pressed mid-swing wait until the swing can be cancelled (they were
    dropped after 0.18 s, which lost most presses during heavy wind-ups);
    attack and roll presses buffer separately.
  - Roll strikes: an attack within 0.35 s of a roll ending is a lunging thrust
    (polearms reach farther, two-handers sweep), then the combo continues.
  - Ambush: the opening melee or ranged hit on an enemy that has not noticed
    you deals ×1.5, or ×2 from darkness with your lantern unlit.
  - Shield-bearers guard (Barrow Knight, Pale Knight, Shellback, the
    Castellan): frontal hits lose 70–85% (spells half that) while the guard is
    up; the guard drops while they attack, wears down (blunt blows and
    finishers ×1.6) and breaks into a stagger and four open seconds. They turn
    at 1.6–2.6 rad/s, so they can be flanked.
  - Enemy combos: heavy hitters and several bosses follow a swing with up to
    two quicker swings (62% wind-up), each telegraphed.
  - Every melee swing now shows its arc telegraph (quick ones faintly).
  - Spear and halberd thrusts landing with the tip deal +25%.
- **Bosses.** Caster bosses give ground at 55% speed instead of 95%. The
  Drowned Hierophant raises fewer drowned (max 3, phase adds 2). A creature's
  blink can no longer pass through walls or shut gates: the Last Astronomer
  could blink out of his sealed arena and strand the player (a soft-lock);
  bosses carried outside their arena now return to their seat.
- **Tests**: tests/powers.test.ts (32 tests, every Power), tests/tactics.test.ts
  (ambush, guard, turning, roll strike, buffered roll, blink). The gauntlet now
  fights each boss the configured number of times (trying more seeds) and
  starts on the side of the arena door that leads to the boss; the scripted
  player counts drinks, not presses.

- **Dread and light** (sim/dread.ts, light.ts, player.ts)
  - Each threshold now costs *and* gives. Uneasy (25): stamina recovers 10%
    slower; finds 15% rarer. Dread (50): healing 25% weaker; finds 35% rarer,
    +10% experience, Umbral caches visible. Terror (75): maximum Life −15%,
    phantoms; finds 60% rarer, +25% experience. Embrace Dread and a Dread
    Anchor waive the costs.
  - Umbral caches: hidden containers at about half of all graveyards, fallen
    villages, stone circles, battlefields, ruins and similar places, and in
    roughly one dungeon room in five. They shimmer from 25 Dread and can be
    opened from 50, only where it is dark; they hold a Runed-or-better item,
    Gloam shards and silver, and cost 8 more Dread.
  - Phantoms at Terror: an ordinary creature of the region (or dungeon)
    stalks out of the dark. Its blows wound nothing and add Dread; a touch or
    lantern light unmakes it (no death, loot or quest credit). Night-eyes shows
    them for what they are. Whispers in the log from 60 Dread.
  - The Night Terror now drops an Exalted item, Gloam shards and essence, and
    resets Dread to 0.
  - Gloamspawn in darkness are Shrouded: 30% less damage taken and they mend
    1% of their life a second out of combat. Light strips it (and still lays
    them Exposed).
  - The lantern's shutters (V): half the radius and a dim glow (light 0.32
    where you stand, between dark and bright), 40% of the fuel, glare cut to
    30% of its extra. Dread creeps up slowly instead of falling; Gloamspawn are
    neither exposed nor shrouded in it. V lights a dark lantern shuttered.
  - Dungeon encounter groups now roll from a per-marker stream, so a floor
    rebuilt after loading holds the same foes (they used to re-roll from the
    live RNG).

- **Exploration** (sim/explore.ts)
  - Treasure maps (Weathered Map): carried by people and found in chests and
    on corpses (2% of human kills, 5–8% of chests and remains, more from elites,
    champions, bosses and Umbral caches). Reading one starts a tracked side
    quest whose compass leads to one of the three nearest unopened hidden
    caches of about your level; digging it up completes it. Marked caches show
    as red crosses on the world map and the minimap. A map with nothing left to
    find is not used up.
  - Ember-falls: every 30 s outdoors there is a 9% chance a sliver of the sun
    streaks down 16–28 tiles away (a falling streak, flash, ignition of dry
    ground). It lights its surroundings, draws two or three fire elementals (or
    Gloamspawn in the Gloamreach) when you come within 13 tiles, and gathering
    it gives gear (Tempered, often Runed), emberstone, essence, sometimes a
    Cinder Heart, a full lantern and zero Dread. It burns out after seven
    minutes.
- **World generation fix.** Small worlds whose regions never reached depth 4
  crashed while placing the Observatory (`findSite` was given no regions); the
  Observatory and Solmara now fall back to the deepest regions there are, and
  then to anywhere. Worlds that generated before are unchanged (the fallbacks
  only run where placement used to fail), so `WORLDGEN_VERSION` stays 3. A
  seed sweep test covers it.
- **Talents.** Filler passives now change behaviour:
  - Iron Guard: blocked melee attackers are shoved and lose 20 poise; rank 2
    Weakens them; rank 3 refunds 6 stamina per block.
  - Plate-born: heavy armour no longer makes rolls costly; rank 2 rolls shove
    and stagger the normal enemies you pass through.
  - Quarry (was Beastlore): Ambushes deal 25%/50% more; harder to notice.
  - Lanternheart: spells cost 15%/30% less Will while the lantern is lit; at
    rank 2 the Flare sets what it strikes alight.
  - Overload: storm damage on an enemy with three Shocks bursts the charge into
    up to three neighbours (50/75/100% of the blow).
  - Hunger: leech doubles in darkness. Virulence: a Poisoned enemy's poison
    leaps to 1/2/3 nearest foes when it dies. Barkskin: each blow grows a layer
    of 5% damage reduction (4 or 6 layers), shed after 4 s unhurt.
  - Shadow Veil now makes enemies more than 40 px away lose track of you (so
    they can be ambushed again); Shield Bash at rank 3 breaks a raised shield.
  - Shatterpoint's description now says that Frozen enemies shatter on death
    (it always did).
- **More fixes found while testing**: a dungeon floor's encounter groups are
  deterministic; the dungeon wide sweep test has an explicit timeout (the
  heavier suite pushed it past the 5 s default when run in parallel).

- **Measuring non-melee builds.** `typicalBuild(g, level, kind)` now builds a
  caster (Pyre then Rime, ember staff) or an archer (Hunt then Blade, longbow)
  as well as melee, and `botFor(kind, skill)` gives the scripted player their
  fighting distance. The scripted player releases full bow draws, leads moving
  targets, counts drinks, and gives up for 20 s on a foe it cannot reach or
  hurt for 4 s (it used to chase an unreachable Dusk Bat for the rest of a
  career run). The balance test probes casters and archers at levels 3–40.
- **Defects the probes found and fixed**
  - Projectile bursts (arrows, bolts, spits, bombs) hit their direct target a
    second time: a caster killed a boss in 6 s. The burst now spares the
    struck target.
  - Full-draw arrows were weaker than a melee swing; a full draw now deals
    1.4× (0.35 + 1.05 × draw).
  - Casters ran dry of Will in long fights: base Will regeneration is now
    2.4 + 0.04 × level a second, and a bolt costs 3 + 0.12 × level (a wand
    1.5 + 0.06 × level), less with Lanternheart.
  - A blow from directly above (arrow rain, a pillar of light) was blocked by a
    shield's front; blows landing within 10 px of the target now ignore guards.
- **Relics of the new systems** (data/relics.ts, effects.ts, combat.ts,
  dread.ts): Kiss of the Quiet (ambushes always crit and terrify; an ambush
  kill veils you and shakes off pursuers), Gatebreaker (guard wear ×3; a broken
  guard leaves 5 stacks of Sunder at 12%), the Hollow Lantern (Umbral caches
  plain and openable from 25 Dread), Heart of the Terror (only from Night
  Terrors, half the time the first; Terror costs no Life; kills at Terror heal
  6% and calm 5 Dread; trial: 5 minutes at Terror) and the Star-iron Band (only
  from ember-falls, 12% of them; radiance exposes anything for 2 s).
  `tests/relics.test.ts`.
- **Presentation.** A raised guard shows as a pale steel fan and rim over the
  shield-bearer's front (amber when nearly broken). Embershell's ward shows on
  the life bar. Named foes show their memory on the target bar, a skull on the
  maps, and the map legend lists every mark.
- **Named foes** (sim/named.ts; quests.ts bounties; `tests/named.test.ts`).
  Decisions:
  - Who rises: an elite or champion that kills you ("Bane of <you>", one level
    up, champion bulk, at most three levels above you); one you wound below 40%
    and leave 40 tiles behind (a survivor, same level); and up to eight
    notorious ones per world in regions of level 5 and up (seeded from the
    world, so every game of a world has the same ones). At most eight risen
    ones live at a time.
  - Where: they roam their region between landmarks every 2–5 in-game hours,
    appear within 30 tiles, withdraw past 48 (keeping their wounds; they mend
    10% an in-game hour) and never enter settlements. A dungeon killer walks
    the region around its dungeon.
  - Memory: one that knows you turns on you within 14 tiles in its sight (not
    from 30: the first version provoked them on appearing, which left no way to
    avoid a rival). A meeting in which you dealt it a quarter of its life
    teaches it to resist the element that hurt it most (+35%, two at most). One
    that kills you again gains a level, at most four above you.
  - Rewards: an Exalted item, another for each time it beat you (two at most),
    a trophy worth 40 + 12 × level silver, 12% a relic, silver and experience.
    Boards in its region or the next post a bounty whose compass tracks it.
  - The first version capped all named foes at eight, and a large world seeds
    up to sixteen notorious ones, so none could ever rise; the caps are now
    separate.
- **Will-o'-Wisps.** In the 60-minute career, wisps at night caused 4 of 13
  deaths. A probe (melee build, 2–3 wisps at night, 4 fights each at levels 4,
  8 and 12) showed pairs and trios taking 15–116 s and killing the character.
  Changes: casters back away at 75% of their speed (bosses 55%), so they can be
  run down; wisps are drawn to an open lantern (they hover within reach); and
  the scripted player sprints after foes more than 60 px away while it has 60%
  stamina, as a person would. After: lantern lit, pairs and trios fall in
  4–27 s with no deaths; dark, trios still killed the character in 2 of 12
  fights.
- **Low-level champions.** The balance probe still had champions killing a
  level-appropriate character in 2 of 9 duels at levels 1–10. Champions below
  level 8 now roll 1–2 modifiers (2–3 above) and elites below level 5 one:
  1 of 9.
- **The finale.** The gauntlet lost both fights against the Echo of Aurelian.
  A probe of 8 fights per build: melee 3 wins (a variant with one combo swing
  instead of two won 4: noise, not changed); casters 3 wins with fire
  resistance 50, 7 with 25. Decision: fire resistance 35 — it still resists
  the sun's fire, but a pyromancer is not walled at the end of the game.
  Casters then won 7 of 8 and archers 7 of 8. Melee stays the hardest way to
  finish (left for human testing). (After the build fixes below, ranged
  builds lose most finale fights too: in the gauntlet the caster lost both
  and the archer one of two.)

- **The stash** (sim/stash.ts, ui/stash.tsx; `tests/stash.test.ts`). Sixty
  slots in `ps.stash`, one stash reachable from every innkeeper (a new
  `stash` service). Quest items and keys stay in the pack. "Put away" stores
  unworn gear, trophies, sigils, maps and recipes and sorts the stash. The
  save format went to version 3 (an older game must refuse a save holding a
  stash rather than silently drop it); `migrate()` gives older saves an empty
  stash.

- **Build balance.** Running the gauntlet for casters and archers (the new
  `BOSS_BUILD`) showed casters killing every boss in 5–28 s and archers in
  10–84 s, against melee's 15–63 s. Probing one boss (the Barrow-King at
  levels 10, 20 and 30) found the causes:
  - Deadeye ("fully drawn shots against unaware enemies are always critical
    and deal double damage") counted any foe not targeting the archer as
    unaware: while the archer's beast held a boss, every full draw was a
    forced double-damage crit (184 a crit against 30 a plain arrow at level
    30). Unaware now means what it means for an ambush: not provoked and not
    after you.
  - A staff's basic bolt dealt full weapon damage every ~0.37 s with no
    stamina and no armour: a ranged sword that never stops, twice a
    longsword's damage before any spell. Staff and wand bolts now hit for
    0.65 of the weapon's damage, and cost a third less Will (damage per Will
    unchanged; without that, early casters ran dry against elites).
  - Ember Bolt was a second machine gun (8 Will every 0.55 s): now 10 Will,
    1.2 s, 0.75× spell damage. The lit-lantern Pyre stack (Living Flame +25%
    and 20% free casts, Lanternheart −30% Will) is now +15%, 10%, −20%.
    Pillar of Dawn 3.2× → 2.6×.
  - Full-draw arrows went back to 1.2×: pass 3 had raised them to 1.4× when
    early archers timed out against bosses, but that was the scripted player
    shooting a boss's raised skeletons instead of the boss. Ranged bots now
    focus a boss unless an add is within 50 px (early archers then won in
    38–55 s).
  - Tried and reverted: Will costs that grow 4% a level. Will recovery does
    not grow that fast, and level-30 casters ran dry (33 DPS).
  - Result, damage per second on the Barrow-King (lantern lit): level 20
    melee 77–82, archer 142–155, caster 215–276 (was 397–446); level 30
    melee ~200, archer 281–316 (was 498), caster 280–349 (was 416). Each
    build then won 22 of 24 gauntlet fights: melee in 15–63 s, archer in
    10–48 s, caster in 7–59 s.

- **Mimics** (sim/mimic.ts, a new creature and sprite; `tests/mimic.test.ts`).
  A *Planned* design feature built because it ties into light: 7% of the
  plain wooden chests in lands of level 4 and up (chosen by a hash of world
  seed, map and tile; never iron or Auric chests). Opening one springs it and
  it gets the first bite; a Flare springs it stunned and Exposed; an open
  lantern within 4 tiles sometimes catches it drooling (a renderer tell);
  killed, it pays like a rich chest. Decision: no mimics in gentle lands, so
  a new player's first chests are honest.

- **Caravans and ambushes** (sim/caravans.ts, two Guild creatures and looks,
  an AI travel behaviour; `tests/caravans.test.ts`). The roadmap's first
  world-simulation item. Decisions: at most three caravans; 45% of trips are
  ambushed partway, never in a settlement; out of sight, three ambushed
  caravans in ten are lost; near you, helping pays (30 + 8 × level silver, +3
  Guild reputation, experience), a fallen hauler spills a cache's worth and
  emberstone, and felling it yourself costs 10 Guild reputation. Arrivals do
  not restock shops yet (shops restock on a fixed schedule); hearth fuel is
  left for later.
- **Escort contracts** (quests.ts and caravans.ts; two tests in
  `tests/caravans.test.ts`). Boards post an escort along a road of 40–260
  tiles from their settlement (60% of boards). Accepting sets the caravan off
  at once with a certain ambush at 40–60% of the road; the contract pays
  (about twice a normal posting, more for long roads) when it arrives with
  you within 30 tiles, and fails if it is lost or arrives without you.
  Quests gained a failed state for this (`QuestSystem.fail`).

## After the report: owner feedback
- **The camera "skipped" when moved with the mouse.** Cause: the world was
  drawn on whole world pixels at 2–3× scale, so a slow pan moved in 2–3 screen
  pixel jumps at an uneven rate; the look-ahead was also tiny (22 px) and slow.
  Changes: a sub-pixel camera (the canvas, one pixel larger all round, is
  shifted by the leftover fraction at screen resolution), a look-ahead of 40%
  of the cursor's distance from the screen's middle (Settings: "Camera
  look-ahead", 0–150%), faster exponential easing, and actors drawn between
  simulation steps for refresh rates above 60 Hz.
- **Zoom out.** Mouse wheel or − / =, in half-scale steps down to 60% of the
  default scale (3 → 2.5 → 2 at 1080p), remembered in the settings. Decision:
  half steps rather than free zoom, so pixel art stays even.
- **"Any news?" gave a new rumour every time** (and the most common kind
  marked another place on the map). Each person now has one or two pieces of
  news every three in-game days.
- Small finds on the way: the Controls panel could not rebind the lantern
  shutter or the minimap key; the settings sliders showed 67% for their
  default (they now show the value: 100% is the default).
- **Second round: zooming was jumpy and did not go far enough.**
  - Cause: each notch resized the view at once and built the newly visible
    ground in the same frame.
  - The wheel now moves a target, and the view eases toward it every frame
    (95% of the way in 0.3 s), changing only the CSS scale. The renderer is
    resized once or twice per zoom, and newly visible ground streams in.
  - The farthest view is now half the default scale: twice the width and
    height (3 → 1.5 at 1080p), reached in eight notches of equal proportion.
  - Decision: allow free scales between whole numbers rather than half steps.
    The default view keeps a whole scale.
- **Creatures could appear on a zoomed-out screen.** Found while widening the
  zoom.
  - Ambient creatures appear 22–31 tiles away and vanish past 48. A zoomed-out
    screen, with the camera's lean, reaches about 56 tiles.
  - The simulation now knows the screen's rectangle (`Game.view`). It keeps
    ambient creatures, named foes, caravans, ruin garrisons and settlement
    folk from appearing or vanishing inside it.
  - Rain and snow particles now scale with the view's area, so a wider view
    is not drier.
- **Birds were too frequent and unnatural.** The old ambience was a
  four-second loop of seven chirping phrases: 105 a minute, all day.
  - Now individual birds of the land sing a few phrases with pauses of several
    seconds, then fall quiet.
  - In a forest that is about 8.6 phrases a minute at dawn and 3.2 at midday.
    Only owls sing at night, and none sing in rain, underground, in the barren
    lands or during a fight.
  - There are eleven synthesised voices: thrush, finch, warbler, tit, wood
    pigeon, woodpecker, crow, gull, buzzard, skylark and tawny owl.
  - Not heard: how it sounds is unverified.

## 3. Measurements at the end of pass 3
- Checks: typecheck clean; `npm test` 199 passed, 1 skipped (24 files).
- Balance probe (melee): normals 1.2–4.4 s; elites 2.8–30 s, 0 deaths in 36;
  champions 3–46 s, 1 death in 27; boss duels 78% won, median 49 s; packs
  12% of life, no deaths.
- Gauntlet: 22 of 24 won by each build (melee, archer, caster); most losses
  to the finale.
- Caster and archer duels: 80% of boss duels won.
- Career, 60 game-minutes, last run: level 12, 299 kills, 4 deaths, gear item
  level 8; 12 Runed, 11 Exalted (6 from two named-foe kills), 1 relic, 6 maps,
  4 ember-falls; 2 named foes slain; silver 3,001 (it never buys). An earlier
  pass 3 run also reached level 12 (301 kills, 13 deaths); another reached
  level 10. At the start of pass 3 the career stalled at level 10 from minute
  40.
- The end-of-pass career first stalled at level 2: the scripted player stood
  28 minutes beside a wolf across an obstacle, because its give-up rule reset
  whenever line of sight flickered or a rare blow landed; the next stalled 20
  minutes rolling away from a skeleton it never reached (moving reset the
  rule too). The rule is now about progress alone: 12 s without dealing 5% of
  the foe's life and it gives that foe up for 20 s.
- CPU per frame (pane, synchronous steps): idle in the wilds 0.9 ms (max
  4.9), sprint 0.7 ms (max 1.6), 40-enemy night brawl 1.7 ms (max 7.4), 30
  guarding shield-bearers 1.8 ms (max 5.7), Terror at night 1.3 ms (max 2.2).

## 4. The plan pass 3 followed, in order of leverage
1. Fix the small known defects.
2. Continuous item power by item level, so higher-level finds are upgrades.
3. Exalted (and cursed) items always carry one behaviour-changing *Power*;
   Runed items more often roll a conditional or effect affix.
4. Combat: guarding enemies with limited turn speed, ambush strikes on
   unaware enemies, an attack out of a roll, telegraphs on every melee
   attack.
5. Dread and light: Dread tiers that pay as well as cost (rarer finds,
   Umbral caches only the frightened can see, hallucinations at Terror),
   Gloamspawn shrouded in darkness, a Night Terror worth killing.
6. Exploration: treasure maps that point at hidden caches, ember-fall
   events.
7. Talents: replace filler passives with behaviour.
8. Measurement: ranged and caster builds in the probes, the gauntlet and the
   career; pacing and loot flow.
9. Relics that use the new systems; presentation of guards and wards.
10. Named foes (the roadmap's "roaming named elites that remember the
    player"), then fixes from what the measurements showed (wisps, low-level
    champions, the finale).
11. The stash; build balance across melee, caster and archer (from the
    gauntlet run for every build); mimics; Guild caravans with Ashrunner
    ambushes and escort contracts; the scripted player's give-up rule.
