# Roadmap — Ashen Realms

Current state and evidence: [PROGRESS.md](PROGRESS.md). Pass 3 log and
decisions: [PASS3.md](PASS3.md). Pass 2 history: [HARDENING.md](HARDENING.md).

## Pass 4: recommended priorities, in order

### 1. Human play sessions on pass 3
Nobody has played pass 3. Every number in PROGRESS.md comes from a scripted
player. Play several hours, from a new character, and answer:
- **Guards.** Is the steel arc readable in a dark dungeon fight? Do shield
  knights feel like a puzzle (flank, break, wait for the swing) or like a wall?
- **Ambush and darkness.** Does anyone choose to put the lantern out to
  ambush? Is ×2 from darkness worth the Dread?
- **Dread's gifts.** Do Umbral caches, rarer finds and the Night Terror's
  reward tempt players to stay in the dark, or do they ignore Dread?
  Are phantoms frightening or just noise? Are whispers too frequent?
- **Named foes.** Do they read as rivals worth hunting, or as punishment for
  dying? Watch the first hour: an early death creates a "Bane of you" in the
  starting region. Is the 14-tile hunting radius fair?
- **Powers.** Which Powers change how people play, which are ignored? Is
  Extract/Imbue discovered without being told?
- **Wisps.** Do players find the lantern answer to Will-o'-Wisps?
- **The finale.** A careful scripted character of every build loses to the
  Echo of Aurelian more often than not (melee won 3 fights in 8). Decide with
  people.
- **Pacing.** The scripted career reaches level 10–12 in an hour. Confirm, and
  check that finds feel frequent enough (one hour gave 12 Runed and 11
  Exalted, six of them from two named-foe kills; another gave 5 Runed).
- **Silver.** The scripted player ends an hour with about 3,000 silver, but it
  sells everything and never buys. Watch whether people pile it up; if so the
  planned silver sinks matter more.
- **Caravans and mimics.** Do people notice caravans and choose to help? Is a
  mimic's first bite fair, and does anyone spot the drool tell?
- **Camera, zoom and birdsong** (the owner's feedback after pass 3).
  - Is the eased zoom smooth, and is half the default scale far enough?
  - Do fractional zoom scales look acceptable, given the uneven pixel
    widths?
  - Does the birdsong sound natural, at the right level, and rare enough?
    Its rates are knobs in `audio/birds.ts`: each land's `density`, the
    hour curves, and the phrase counts and gaps.

Keep `tests/balance.test.ts` and `tests/bosses.test.ts` passing while tuning.
`BALANCE_REPORT=1` prints the full table without failing.

### 2. GPU cost in a real browser window
- Measure the light-map fill rate, atlas uploads (each damage number is an
  atlas entry) and the y-sorted container of about 3,700 sprites near villages.
- Pass 3 added per-frame Graphics: guard arcs, Umbral cache sprites, the
  ember-fall light. Check them with many shield-bearers on screen.
- Measure the farthest zoom: four times the default view's pixels, with more
  chunks and actor views. At 1080p the canvas is 1284 × 724 world pixels.
- If the numbers warrant it: bitmap-font damage numbers; culling sprites of
  off-screen chunks.

### 3. Finish what the probes showed
- The finale beats every build in most scripted fights (above).
- Casters kill bosses about twice as fast as sword and board (fire-weak ones
  much faster); confirm with people that their fragility pays for it.
- Will-o'-Wisps in threes in the dark still killed a level-matched character
  in 2 of 12 probe fights.
- The scripted caster sometimes runs a fight out of Will at levels 3–10 (one
  elite duel timed out); check whether early casters feel starved.

### 4. A smarter scripted player
So the simulated career measures gear flow as well as experience:
- shopping and selling at merchants;
- using bombs and draughts, and blocking with skill;
- hunting named foes and reading treasure maps on purpose.

### 5. World simulation (build on named foes and caravans)
- Hearth fuel and fallen settlements; let caravans carry the embers that keep
  hearths lit (today an arrival is only a log line), and let a lost caravan
  matter to the settlement that waited for it.
- More for escorts to do: today an escort pays on arrival; a caravan could
  also trade along the way, take a detour, or ask you to scout ahead.
- Named foes in dungeons (today they roam only the surface; a dungeon killer
  walks the region around its dungeon).

Build these as world systems: chain onto Game hooks and save through
`registerPersist`.

## After that
- **The design document's *Planned* features.** These make reputation matter:
  - faction quest chains;
  - reputation-gated stock, quests and access.

  These are silver sinks:
  - enchanting;
  - hearth donations;
  - gambling on sealed goods.

  Also planned: supply-driven prices.
- **Dropping keys.** Ground items are saved per map, so keys could be
  droppable again (they cannot go in the stash).
- **Sound for pass 3's events.** Guard breaks, ambushes, Umbral caches,
  ember-falls and named foes reuse existing sounds; give them their own (and
  have someone listen).
- **Move look data out of `render/`.** `HumanoidLook`, `DEFAULT_LOOK` and
  `MATERIAL_RAMPS` live in `render/art/humanoid.ts`. Move them into a neutral
  module so `sim/` never imports `render/`.
- **More dungeon variety.** Set-piece rooms per kind, mini-boss rooms, more
  trap types, puzzle combinations.
- **Module-level timers and id counters on `Game`.** See ARCHITECTURE.md. Only
  needed if several games ever run in one page.
- **Keep PROGRESS.md honest after every session.**
