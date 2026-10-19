# ASHEN REALMS — *Oaths of the Hollow Sun*

Top-down 2D dark-fantasy action RPG. Open, seeded, persistent world. Light is the
central resource; oaths define builds; your gear remembers what you did with it.

*This is the design. What is built and verified is tracked in
[PROGRESS.md](PROGRESS.md); anything marked **Planned** below is not built yet.*

## 1. Identity in one paragraph
Six hundred years ago the Auric Dominion tried to pull the sun down into the
**Heartpyre** beneath its capital **Solmara** so its god-emperor, **Aurelian the
Undimmed**, could drink eternal fire. The sun cracked. What remains in the sky is
the **Hollow Sun**: days are short and grey, ash still drifts down, and every night
the **Gloam** — the living dark that waited beyond the sun's reach — rises and twists
whatever it touches. People survive around **Hearthfires** kindled from embers. You
are a nobody, a **Wayfarer** with a battered tin lantern, sent to find a missing
scholar. What you find instead are the **Sunshards**, the pieces of the broken
sun, and every faction left in the world wants them.

## 2. Pillars (in priority order)
1. **Light is life, and light is a choice.** Your lantern holds back Dread and
   exposes Gloamspawn, but it burns fuel and it lets everything see you coming.
   Darkness is stealth and danger at once.
2. **Oaths, not classes.** Builds come from attributes, eight Paths of abilities,
   equipment, and **Oaths**: vows sworn at Oathstones that grant large powers along
   with hard restrictions. Breaking one has consequences.
3. **Loot that remembers.** Items carry **Resonance**: they track deeds (kills by
   family, elements dealt, blocks, nights survived) and awaken **Echoes**. Relics
   drop **Dormant** and reveal their true power and name only after a trial.
4. **A world that doesn't wait.** Relighting a region's beacon thins out what
   roams there at night; notice-board contracts and bounties are drawn from the
   live world (its places, creatures and settlements); merchants restock every
   few days. **Named foes** roam their regions and remember you (§8), slivers
   of the sun fall within sight now and then, and **Cinder Guild caravans**
   walk the roads, where Ashrunners wait for some of them (§8). *Planned, not
   yet built (see ROADMAP):* settlements burning embers that caravans carry,
   hearths that gutter and settlements that fall.
5. **Systems that touch.** Weather, light, surfaces, elements and statuses
   interact (rain → wet → shock conducts; oil + fire; frost on wet freezes;
   storms strike metal armour; dry steppe grass carries wildfire downwind).

## 3. The core loop
Explore → discover (POIs, lore, beacons, dungeons) → fight → loot / gather →
rest at a hearth or campfire (save, refill flask, cook, craft) → push into more
dangerous regions as your build matures. Nights and dungeons force light
management. Quests and faction politics give direction but never fence you in.

## 4. Light, Dread and the Gloam
* **Lantern** (its own equipment slot): light radius, fuel efficiency, flare power.
  Toggle with `Z`. Burns **fuel** while lit; refill with Lamp Oil, at rests, or by
  absorbing ember motes from slain Gloamspawn.
* **Exposed**: Gloamspawn standing in light take +25% damage and some weak ones
  won't enter it. **Flare** (`X`) spends fuel to blast nearby enemies with
  radiance, stun Gloamspawn (the light-shy ones flee), reveal hidden enemies such
  as stalkers, open Auric seals and ease Dread. It also springs **mimics**: 7% of
  the plain wooden chests in lands of level 4 and up are Gloamspawn waiting to
  be opened. Opening one gives it the first bite; a Flare springs it stunned
  and Exposed; an open lantern held within 4 tiles sometimes catches it
  drooling. Killed, it pays like a rich chest.
* **Visibility**: a lit lantern makes humans and beasts notice you from much
  farther away. Unlit, you are stealthy — but **Dread** rises in darkness.
* **Shutters** (`V`): a shuttered lantern is a dim glow (half the radius, light
  0.32 where you stand, between dark and bright). It burns 40% of the fuel and
  draws far less notice; Dread creeps up slowly instead of falling, and
  Gloamspawn are neither exposed nor shrouded in it.
* **Darkness strikes first.** The opening blow or arrow on an enemy that has
  not noticed you is an **Ambush** (×1.5), or ×2 from darkness with your lantern
  unlit.
* **Gloamspawn in darkness are Shrouded**: they take 30% less damage and mend
  out of combat. Light strips it and lays them Exposed.
* **Dread 0–100: every threshold costs something and gives something.**

  | Dread | Cost | Gift |
  |---|---|---|
  | 25 Uneasy | stamina recovers 10% slower | finds 15% rarer |
  | 50 Dread | healing 25% weaker | finds 35% rarer, +10% experience; **Umbral caches** show in the dark |
  | 75 Terror | maximum Life −15%; phantoms | finds 60% rarer, +25% experience |
  | 100 | the Gloam sends a **Night Terror** to hunt you | it drops an Exalted item, Gloam shards and essence, and resets Dread |

  Embrace Dread (Gloam path) and the Dread Anchor Power waive the costs.
  * *Umbral caches*: hidden containers at about half of the graveyards, fallen
    villages, stone circles, battlefields and similar places, and in about one
    dungeon room in five. They shimmer from 25 Dread, can be opened from 50,
    only where it is dark, and cost 8 more Dread to open.
  * *Phantoms* at Terror: an ordinary creature of the region stalks out of the
    dark. Its blows wound nothing but add Dread; a touch or lantern light
    unmakes it, with no death, loot or credit. Whispers fill the log from 60.
* **Light-drawn things.** Will-o'-Wisps cannot keep away from an open lantern:
  lit, they hover within reach; dark or shuttered, they keep their distance and
  pelt you.
* Light sources: campfires (buildable), braziers (lightable; puzzles), hearths,
  burning things, fire spells, glowing fungi, lava, the moon (lunar phases make
  some nights much darker than others).

## 5. Combat
WASD + mouse aim. Responsive, telegraphed, readable.
* LMB attack (weapon-specific patterns and combos), RMB secondary (block/parry,
  charged attack, aimed shot), Space dodge-roll with i-frames, Shift sprint.
* Stamina for attacks/dodges/blocks; **Will** for spells; Life restored by the
  **Ember Flask** (charges refill at rests; upgraded via Flask Shards found in the
  world) and food.
* Elements: Physical, Fire, Frost, Storm, Venom, Radiance, Gloam.
* Statuses: Burning, Chilled→Frozen, Shocked, Poisoned, Bleeding, Stunned,
  Staggered, Wet, Oiled, Exposed, Weakened, Withered, Feared, Slowed, Hasted.
* Combos: frost on wet freezes; storm on wet conducts to nearby wet targets;
  fire on oiled ignites violently; fire thaws frozen (bonus damage); blunt and
  radiance stop skeletons reassembling; fire stops troll regeneration.
* Surfaces on tiles: water, oil, fire, ice, poison cloud, webs — created by
  weather, spells, enemies, flasks; they interact with each other and statuses.
* Enemy archetypes: brute, skirmisher, guardian, archer, caster, ambusher, pack,
  summoner, swarm, support; elites with modifiers; scripted multi-phase bosses.
* **Shield-bearers guard** (Barrow Knights, Pale Knights, Shellbacks, the
  Castellan): frontal hits lose 70–85% (spells half that) while the guard is
  up, shown as a steel arc over their front. The guard drops while they attack,
  wears down (blunt blows and finishers most) and breaks into a stagger and four
  open seconds. They turn at 1.6–2.6 rad/s, so they can be flanked; a blow from
  above (arrow rain, a pillar of light) has no front to block.
* **Roll strikes**: an attack within 0.35 s of a roll's end is a lunging thrust
  (polearms reach farther, two-handers sweep). Rolls pressed mid-swing wait for
  the swing to become cancellable instead of being lost.
* **Enemy combos**: heavy hitters and several bosses follow a swing with up to
  two quicker ones, each telegraphed. Every melee swing shows its arc.
* **Casters give ground slower than you walk** (75% of their speed; bosses
  55%), so a caster can be run down — sprinting does it quickly.

### Pacing targets (measured, not guessed)
Measured by `tests/balance.test.ts` and the boss gauntlet: a typical character
(attributes spent, a level-matched runed weapon and tempered armour, talent
points in a melee kit) against same-level enemies, played by a scripted
player that rolls away from or blocks half (careless) or most (careful) of
all telegraphed attacks.
* Normal enemy: dies in ~1–4.5 s; alone it rarely lands a hit. Packs of three
  or four are the real threat (median ~12% of life lost without drinking).
* Elite: 3–30 s (slowest at low level, before talents add up). Champion: ~3–45 s,
  and now and then lethal at low level — they are named threats. Below level 8
  champions carry 1–2 modifiers (2–3 above), and elites below level 5 one.
* Boss: ~30–80 s. In their real arenas (phases and adds) a careful
  level-matched melee character won 22 of 24 fights; the finale, the Echo of
  Aurelian, is the hardest (melee won 3 fights in 8; in the gauntlet every
  build lost most finale fights).
* Caster and archer builds are part of the probe and the gauntlet (each build
  won 22 of 24 arena fights). Archers kill about as fast as sword and board
  against bosses, up to twice as fast late; casters about twice as fast (more
  against fire-weak bosses), paid for with cloth armour and Will.
* A staff or wand bolt hits for 0.65 of the weapon's damage: it costs no
  stamina, ignores armour and flies 230 px. A full bow draw hits for 1.2×.

Rules that keep fights readable:
* A swing's recovery can be cut short by a roll at any time, but the next swing
  only chains in the last third of it — mashing does not skip recovery.
* After a poise-break stagger, the target cannot be poise-broken again for
  1.4 s after it recovers (no stun-locks either way).
* Interrupting a telegraphed attack (stagger, stun, freeze, death) cancels it;
  once its wind-up completes it lands even if the attacker dies (bombers).
* A dodge-roll's invulnerability lets projectiles fly on past.
* A hit-applied damage-over-time ailment deals about 90% of the hit again over
  its duration; poison stacks to 6. Heals over time pool their totals.
* Summoned adds have half the life of their kind.
* A raised guard is always visible (the steel arc), and its rim turns amber
  when the guard is nearly worn through.
* Bonuses that depend on the target (execute, shatter, Powers) apply when the
  blow lands, so they work for arrows and spells too.
* A projectile that bursts on a direct hit never hits that target twice.

## 6. Character
* **Lineage** (Human, Ashborn, Duskborn, Thornkin) and **Origin** (background:
  starting kit, attributes, dialogue options).
* **Attributes**: Might, Finesse, Vigor, Arcana, Resolve. Two points per level.
* **Paths** (one talent point per level): Blade, Bulwark, Hunt, Pyre, Rime,
  Tempest, Gloam, Thorn. Each path has actives (bind to Q/E/R/T) and passives
  that change behaviour rather than add tiny percentages.
* **Oaths** (one slot at first, a second at level 10 and a third at level 20),
  sworn at Oathstones: e.g. *Unlit* (never light your lantern; darkness becomes
  power), *Iron* (no spells or Will; armour, life, stagger immunity, faster heavy
  weapons), *Pyre* (no Frost or Gloam abilities, and fire hurts you more; +60%
  fire damage, your fire catches on the ground), *Blood* (no flask or healing
  draughts; life steal, kills heal), *Pilgrim* (no caravans or Hearth Scrolls;
  faster, more experience from discoveries, luckier finds), *Glass* (half life,
  +60% damage), *Still Heart* (no dodge-roll; a much wider parry window, parries
  restore stamina, stronger blocks), *Ascetic*, *Lamplighter*, *Vengeance*.

## 7. Loot
Rarities: Worn, Common, Tempered, Runed, Exalted, Relic, plus Cursed.
Material tiers (Iron → Steel → Blacksteel → Starmetal → Sunsteel) set visual
colour and anchor base power; between the tiers, power grows smoothly with item
level (`ilvlMult`), so a higher-level find is an upgrade. The level requirement
is item level − 3 (relics: their own minimum). Affixes are data-driven
prefixes/suffixes with tiers gated by item level, including **effect affixes**
(procs, conditional bonuses, behaviour changes).
* **Powers.** Every Exalted and Cursed item carries one behaviour-changing Power
  that fits its base (37 of them: Reaper, Thunderclap, Embershell, Night-eyes,
  Repeater, Mirror, Dread Anchor…), shown as a gold ◆ line and named when it is
  picked up. Half of the Runed items that rolled only plain stats trade one for
  a conditional or behavioural affix.
* **Ember Sigils.** An Ember Altar can **Extract** a Power into a Sigil
  (destroying the item) and **Imbue** it into a Runed (which becomes Exalted) or
  Exalted item that can carry it. Reforging keeps the Power.
* **Relics** are hand-designed (27), drop Dormant and awaken after a trial.
  Five belong to pass 3's systems: *Kiss of the Quiet* (ambushes always crit and
  terrify; an ambush kill hides you), *Gatebreaker* (guards fall three times as
  fast and leave the bearer Sundered), *the Hollow Lantern* (Umbral caches from
  25 Dread), *Heart of the Terror* (only from Night Terrors; Terror costs no
  Life and kills at Terror mend and calm) and the *Star-iron Band* (only from
  ember-falls; radiance exposes anything).
* Items gain Resonance Echoes from use. Smithing upgrades (+1..+5) let you keep a
  favourite. Named foes leave **trophies** worth silver.

## 8. World
Seeded continent in three sizes (Small 1024², Standard 1536², Vast 2048² tiles)
split into regions (Voronoi with warped borders; the seed `ashen` gives 21 on
Small and 47 on Standard), each with a biome (which sets its weather), a danger
level and a beacon. Settlements, not regions, belong to factions. Biomes:
Hollowpine Weald (start), Gravenmoor, Sallowmere Fen, Amber Steppe, Thornwild,
Frostmarch, Cinderreach, Saltglass Coast, Ashen Barrens (Solmara), the Gloamreach,
plus the Greyspine mountains, rivers, lakes and ocean. Danger rises with distance
from the start. Enemies do not scale to the player — regions do.
Points of interest: settlements, watchtowers, ruins, barrows, caves, bandit
camps, Oathstones, beacons, shrines, wrecks, monster lairs, ember craters,
hidden caches, landmarks. Dungeons are instanced, themed, room-based, with
locks/keys, traps, brazier puzzles, lore, and a real conclusion.
* **Treasure maps** (Weathered Maps, from people, chests and remains) start a
  tracked side quest whose compass leads to one of the three nearest unopened
  hidden caches of about your level; marked caches show as red crosses.
* **Ember-falls**: every 30 s outdoors there is a 9% chance a sliver of the sun
  streaks down 16–28 tiles away. It lights its surroundings, sets dry ground
  alight, draws two or three guardians when you come near (Gloamspawn in the
  Gloamreach), and gathering it gives gear, embers, a full lantern and zero
  Dread. It burns out after seven minutes.
* **Named foes.** An elite or champion that kills you takes a name ("Bane of
  <you>"), two levels and a champion's bulk; one you wound below 40% and leave
  behind becomes a survivor ("the Scarred"). Up to eight notorious ones already
  walk regions of level 5 and up. They roam their region between landmarks
  (moving every 2–5 in-game hours), appear when you come within 30 tiles, keep
  their wounds between meetings (mending 10% an in-game hour), learn to resist
  the element that hurt them most in a meeting (at most two), and those that
  know you hunt you on sight. One that kills you again gains a level. Boards in
  their region or the next post bounties whose compass tracks them; the world
  map shows a skull where each known one was last seen. Killing one pays an
  Exalted item, another per time it beat you (two at most), a trophy, silver and
  experience.
* **Caravans.** While fewer than three are on the roads, a Cinder Guild caravan
  (a hauler and two sellswords) sets out every 3–6 in-game hours along a road
  to the settlement at its other end, about 90 tiles an hour. Near you it is
  real; out of sight it simply advances. On 45% of trips Ashrunners wait
  partway (never inside a settlement): near you, two to four of them come out
  of the roadside for the hauler. Help drive them off and the Guild pays
  silver (30 + 8 × level), reputation (+3) and experience; if the hauler falls
  the cargo (a cache's worth and emberstone) spills on the road, and if you
  felled it yourself the Guild loses 10 reputation with you. Out of sight,
  three ambushed caravans in ten are lost.

## 9. Factions
* **Hearthward** — soldiers who keep the hearthfires burning. Order and survival.
* **Cinder Guild** — merchants/artificers who trade embers and run caravans.
* **Ashen Choir** — Gloam cult: the sun was a tyrant; the Long Quiet is mercy.
* **Thornkin Circle** — forest folk adapted to the dark; hate ember-logging.
* **Pale Court** — the undying Dominion nobility, still trying to finish the Kindling.
* **Ashrunners** — outlaws who raid for embers.
Reputation (changed by quest and contract rewards and by the ending) sets
hostility, shop prices, how coldly people speak to you and the epilogue.
*Planned:* reputation tiers that gate merchants' stock, quests and access.

## 10. Narrative
Main quest: the missing scholar **Maren Vey** → the ruined watchtower (journal and
the **Shardseeker** compass) → the Reliquaries and their guardians → the truth
about Aurelian and the Heartpyre → Solmara → a final choice (Rekindle, Extinguish,
or Bind the Flame) shaped by faction standing. Plus procedural notice-board
contracts built from real world data (eight types: named-elite bounties,
bounties on the roaming named foes, and escorts for Guild caravans among
them), treasure-map quests, lore notes and books, and environmental stories.
An escort sets a caravan off down a road as you accept it; the Ashrunners
always hear of it; it pays when the caravan arrives with you beside it and
fails if it is lost or arrives without you. *Planned:* faction quest chains.

## 11. Survival (light touch)
No hunger meter. Cold (Frostmarch nights) and heat (Cinderreach days) exposure,
miasma in fens, Dread in darkness. Food gives one "Well Fed" buff. Campfires are
the survival hub. Death drops an **Ashen Remnant** with half your silver at the
death spot; reclaim it or lose it on a second death.

## 12. Economy
**The stash**: every innkeeper keeps your things (sixty slots, one stash
reachable from any inn; quest items and keys stay with you). "Put away" stores
the gear you are not wearing, trophies, sigils, maps and recipes.

Currency: **silver**. Sinks: gear, consumables, recipes, inn beds, priest
services (blessing, curse cleansing, oath atonement), talent respec, smithing
and caravan travel. Prices depend on regional danger and faction standing, and a
shop pays more for goods it wants. *Planned:* enchanting, hearth donations
(reputation), gambling on sealed goods and supply-driven prices.

## 13. Presentation
Desaturated ashen world where **light (ember orange/gold) is the saturated accent**;
Gloam is violet-black with magenta glows. All art is procedural pixel art made in
code (palette ramps, auto-outline, top-left shading), 16px tiles, rendered at
~640×360 and integer-scaled. The camera scrolls smoothly at screen resolution,
leans toward the cursor (adjustable in Settings) and zooms out smoothly to half
the default scale. Real-time light map, day/night grading, weather
particles, drifting ash, hit-stop, screen shake, damage numbers. Audio is
synthesised (WebAudio): procedural SFX, generative ambient music, and ambience
(wind, rain, fire, crickets, waves). The ambience includes birdsong:
individual birds of the land sing a few phrases and fall quiet.
- There is a dawn chorus and a lull at midday, and owls sing at night.
- Rain, storms, fights and deep Dread silence the birds.
- The barrens and the Gloam have no birds.
