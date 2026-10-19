/**
 * Written lore: notes, letters, books and inscriptions found in the world.
 * `themes` decide where an entry may be placed; `unique` entries are only
 * placed by quests or hand-authored markers.
 */
export type LoreKind = 'note' | 'letter' | 'book' | 'journal' | 'inscription';

export interface LoreEntry {
  id: string;
  title: string;
  kind: LoreKind;
  themes: string[];
  text: string;
  unique?: boolean;
}

export const LORE: LoreEntry[] = [
  // ------------------------------------------------------------ main quest
  {
    id: 'vey_journal_1', title: 'Maren Vey\'s Journal — Watchtower', kind: 'journal', themes: [], unique: true,
    text: `Third night at the tower. The compass will not settle — it swings toward the barrens and then, when I am not looking, toward the hills, as if it cannot decide which piece of the sun it misses most.

I was right. They are not "sunshards" in the poet's sense. They are the sun. Pieces of it. The Dominion did not lose them in the Sundering; they gathered them, and they hid them, and they built reliquaries around them so that no one could finish what Aurelian started.

Or so that someone could. I have not decided which.

If you are reading this, Tamsin, I am sorry. Take the compass. It is fond of whoever carries it — it will point you to the nearest reliquary. Do not open one at night.`,
  },
  {
    id: 'vey_journal_2', title: 'Maren Vey\'s Journal — The First Reliquary', kind: 'journal', themes: [], unique: true,
    text: `The reliquary keeper was still awake. Six hundred years in a sealed room, keeping a piece of the sun from anyone who might want it. It did not speak. I think it forgot how.

The shard is warm the way a hand is warm. When I held it I saw Solmara the morning of the Kindling — the towers gold, the crowds singing, the god-emperor on the Heartpyre stair with his arms open. And then the sky going wrong.

The Choir says the Gloam is mercy. The Hearthward says it is the end. The shard does not care what either of them says. It only wants to go home.`,
  },
  {
    id: 'vey_journal_3', title: 'Maren Vey\'s Journal — Observatory', kind: 'journal', themes: [], unique: true,
    text: `The Hollow Observatory still tracks the sun. Its orreries turn on their own; the brass is cold and the gears are clean, as though someone oils them every night.

The charts are the confession I have been looking for. Aurelian did not want to drink the sun. He wanted to *keep* it — to pull it into the Heartpyre and lock it there, so that it would rise only for Solmara. The rest of the world could have the dark.

He failed, and the sun broke, and the world got the dark anyway. Everyone except Solmara, which got nothing at all.

The Heartpyre is still burning. I can see it from here.`,
  },
  {
    id: 'vey_journal_4', title: 'Maren Vey\'s Last Page', kind: 'journal', themes: [], unique: true,
    text: `Three ways this ends.

Return the shards to the Heartpyre and finish the Kindling. The sun is whole again — inside a furnace, under a dead city, owned by whoever stands at the top of the stair. The Pale Court would like that very much.

Scatter them into the Gloam. The Choir would sing for a hundred years. Then there would be no one left to sing.

Or bind the fire. Let it go back up, a little at a time, through the beacons. Slow. Unglamorous. It would take longer than any of us will live.

I know which one I would choose. I am not the one who will be standing there.`,
  },
  {
    id: 'vey_reliq_tides', title: 'Maren Vey\'s Notes — The Drowned Reliquary', kind: 'journal', themes: [], unique: true,
    text: `Water got into this one. The Keeper kept working anyway — it had polished the shard so long the gold of its hands had worn to bone.

The shard here does not burn. It glows the way the sea glows on a warm night, from underneath. I think each piece remembers where it fell. This one fell into the tide and has been listening to it ever since.

A Choir hymn is scratched into the antechamber wall, fresh. They have been here. They could not open the seal. They will be back with someone who can.`,
  },
  {
    id: 'vey_reliq_rime', title: 'Maren Vey\'s Notes — The Frozen Reliquary', kind: 'journal', themes: [], unique: true,
    text: `My fingers are too cold to write well. The vault-keepers did not keep the cold out; they kept it in. The shard is wrapped in a frost that has not melted in six hundred years, and when I touched it the frost went out of the whole room at once, like a held breath.

Three pieces now, if I count right. The compass is restless. It wants the fire next — the Cinderreach, where the largest piece came down.

And after that? The Observatory. Every Dominion chart I have found points back to it. Someone up there was watching the sun the day it broke, and wrote down what they saw.`,
  },
  {
    id: 'vey_reliq_embers', title: 'Maren Vey\'s Notes — The Burning Reliquary', kind: 'journal', themes: [], unique: true,
    text: `This one was never sealed against thieves. It was sealed against the shard. The walls are scorched from the inside.

I understand now why they could not destroy them. You cannot break a piece of the sun any more than you can drown the sea. You can only decide where it goes.

I am going to the Hollow Observatory in the Gloamreach. If you are following me — and the compass tells me you are — bring light. More light than you think you need.`,
  },
  // ------------------------------------------------------------ history (books)
  {
    id: 'book_sundering', title: 'On the Sundering', kind: 'book', themes: ['library', 'aurelian'],
    text: `"On the morning of the Kindling the bells of Solmara rang for nine hours. The Heartpyre was open to the sky. The god-emperor Aurelian, whom the people called the Undimmed, ascended the stair with his choir of a thousand voices and called the sun down.

It came. Witnesses on the steppe report a second dawn at midday, a sky of white fire, the sound of a great bell cracking.

When it was over the sun stood in the sky as it does today: hollow, grey at the edges, a lamp with the wick cut low. Solmara was silent. The Gloam rose that night for the first time, and every night since."

— from the Collegium's Concordance of the Fall, third edition`,
  },
  {
    id: 'book_gloam', title: 'A Natural History of the Gloam', kind: 'book', themes: ['library', 'gloam'],
    text: `The Gloam is not darkness. Darkness is the absence of light; the Gloam is a presence. It flows like mist, pools in low places, and rises at dusk the way a tide rises.

What it touches, it remakes. Wolves grow too many eyes. Men grow quiet. Trees learn to move when no one is watching.

It cannot abide fire. Not a candle's worth — a hearth's worth. This is why we built the hearths, and why we must keep them fed. A settlement whose fire goes out does not survive the night. I have seen what remains. It is not a ruin. It is a place that is still, very patiently, waiting for its people to come home.`,
  },
  {
    id: 'book_hearthward', title: 'The Hearthward Charter', kind: 'book', themes: ['library', 'hearthward'],
    text: `I. The fire is the people and the people are the fire.
II. No hearth shall be allowed to fail while one warden lives.
III. Gloamcraft shall not be practised within sight of the flame.
IV. A warden shall carry light, and share it.
V. The dark is patient. Be more patient.

(Below, in a different hand:) Article VI, added in H.S. 211, after Emberfall: a warden who opens a hearth-gate after dusk, for any reason, is exiled. We learned that one the hard way.`,
  },
  {
    id: 'book_guild', title: 'Cinder Guild Ledger of Weights', kind: 'book', themes: ['library', 'guild', 'caravan'],
    text: `One ember, standard, fist-sized, burning: forty silver at the hearth, sixty on the road, one hundred and twenty in the Frostmarch in winter.

One emberstone, raw: as above, times eight. Do not let the customer see you weigh it.

Caravan guards: two silver a day, plus one meal, plus a share of anything they kill that the Guild can sell. Do not hire Ashrunners. Do not hire anyone who used to be an Ashrunner. Do not hire anyone who flinches when you say "Ashrunner."

Margin note: the Steppe road has lost four caravans this season. Prices are going up.`,
  },
  {
    id: 'book_choir', title: 'Hymnal of the Long Quiet', kind: 'book', themes: ['choir', 'library'],
    text: `Sleep, little flame, the night is wide,
there is no sun to burn you;
the dark will hold you, warm inside,
and never, never spurn you.

The tyrant sun has cracked and gone,
its fire was always cruel;
the Quiet comes to everyone,
and teaches us its rule.

(The page is soft from handling. Someone has underlined "everyone" three times.)`,
  },
  {
    id: 'book_thornkin', title: 'What the Thornkin Told Me', kind: 'book', themes: ['library', 'thornkin'],
    text: `They say they were here before the Dominion, before the sun ever broke — that they lived in the deep wood where the canopy shut out the day, and so the dark held no terrors for them.

When the Gloam came, the Thornkin did not build hearths. They grew thicker bark. They taught their children to sleep with their eyes open.

They have one law that they will tell outsiders: do not burn the old trees. The ember-loggers of the Cinder Guild have broken it many times. The Thornkin keep count.`,
  },
  {
    id: 'book_pale', title: 'The Peerage of the Pale Court', kind: 'book', themes: ['library', 'pale', 'aurelian'],
    text: `When the Kindling failed, the high nobility of Solmara were in the lower galleries of the Heartpyre, waiting to be the first to bathe in the captured sun. The fire touched them and did not kill them.

They are still there, many of them, in their tombs and their sealed halls, very pale and very patient. They do not age. They do not rot. They wait for someone to finish the work, so that the sun will be theirs at last.

They are polite. They are generous. They pay well for sunshards. Do not sell them any.`,
  },
  {
    id: 'book_beacons', title: 'Beacons of the Dominion', kind: 'book', themes: ['library', 'aurelian'],
    text: `Before the Sundering, the Auric Dominion raised a great beacon in every province — bowls of gilded stone on hilltops, kept burning by the imperial treasury. They were meant as signals: a chain of fire that could carry a message from Solmara to the sea in a single night.

They are dark now, all of them. But the old engineers built them to hold sunfire, and sunfire remembers. A beacon relit with an emberstone will drive the Gloam back from a whole region. I have seen it done once. The night after was the first in my life I slept without a lamp.`,
  },
  {
    id: 'book_oathstones', title: 'Vows Cut in Stone', kind: 'book', themes: ['library', 'any'],
    text: `The Oathstones are older than the Dominion. Nobody knows who raised them; the Dominion only carved its vows into stones that were already there.

A vow sworn at an Oathstone is heard. By what, the scholars disagree. The effect is not in dispute: the sworn grow strong in the ways their oath allows and weak in the ways it forbids, and a broken oath sits on a person like a cold hand on the neck until they atone.

The common oaths: the Unlit, who carry no flame; the Iron, who touch no magic; the Pyre, who burn everything, themselves included. There are others. The stones will tell you, if you kneel.`,
  },
  {
    id: 'book_flasks', title: 'The Ember Flask: A Treatise', kind: 'book', themes: ['library', 'guild'],
    text: `The Ember Flask is a vessel of Auric glass that can hold a little of a hearthfire's heat and give it back as healing. Every wayfarer carries one; few know that the glass is not made any more.

All existing flasks were blown before the Sundering. When one breaks, the Guild buys the shards. A wayfarer who finds Flask Shards should keep them: fused to an existing flask at any fire, each shard lets it hold one more draught.

Cinder Hearts — the dense, still-warm cores found in ember craters — strengthen the draught itself. They are rarer. The Guild does not buy them, because the Guild does not sell them back.`,
  },
  {
    id: 'book_relics', title: 'Concerning Relics That Sleep', kind: 'book', themes: ['library'],
    text: `Some weapons are made. Others are earned. The Dominion's finest artificers bound their works to deeds: a blade that would not wake until it had tasted so much fire, a lamp that would not shine until it had kept so many nights.

Such relics are found Dormant. They are good tools as they are. But do the thing they were made for — the thing they remember — and one day they will open their eyes and tell you their real name.

A Scholar's Lens can reveal what a dormant relic wants, and hasten it a little.`,
  },
  {
    id: 'book_resonance', title: 'Why Old Swords Are Better', kind: 'book', themes: ['library', 'any'],
    text: `Every smith knows that a blade which has killed a hundred wolves cuts wolves better than a new one. The Collegium says this is superstition. The Collegium has not fought many wolves.

It is called resonance. Steel remembers. Leather remembers. A coat that has been burned and burned again stops minding fire. The memories are called Echoes, and they are the reason a wayfarer's battered gear is worth more to them than anything in a merchant's window.`,
  },
  {
    id: 'book_solenne', title: 'Psalms of Solenne', kind: 'book', themes: ['library', 'aurelian', 'shrine'],
    text: `Solenne, Lady of the Morning, who walks before the sun,
keep the road for those who travel it after dark.
Solenne, Lady of the Hearth, who sits beside the fire,
keep the door for those who wait for travellers to return.

— A wayside prayer, still said in the Weald. The Dominion called Solenne a minor goddess and Aurelian a god. The people kept her shrines. They burned his statues.`,
  },
  {
    id: 'book_dread', title: 'Field Notes on Dread', kind: 'book', themes: ['library', 'hearthward'],
    text: `Wardens learn to watch each other's eyes. The dark gets into a person slowly: first the hands go cold, then the breath goes short, then they begin to hear the singing.

Light is the cure. Any light helps; a lantern, a campfire, a shrine-candle. Rest by a true fire and it goes away entirely.

If a warden's Dread is allowed to climb too far, something in the Gloam notices. We call it a Night Terror. It does not stop. It cannot be outrun in the dark. Find a fire, and do not let it go out.`,
  },
  {
    id: 'book_ashrunners', title: 'An Honest Account of the Ashrunner Clans', kind: 'book', themes: ['library', 'ashrunners'],
    text: `The Ashrunners are not one people but a dozen clans who took to the roads when the Guild's prices put embers out of reach of the poor. They rob caravans. They also, on occasion, give embers away in villages the Guild has forgotten.

They respect a fair fight and a fairer bargain. A traveller who has run embers with a clan is "cousin" for life, which is to say they will be robbed politely.`,
  },
  {
    id: 'book_frost', title: 'Winter Roads of the Frostmarch', kind: 'book', themes: ['library', 'frost'],
    text: `Do not travel the Frostmarch at night without fire. Do not trust the ice on the lakes after the thaw-wind. Do not stop moving when you are tired; that is how the cold takes you, gently, like sleep.

A flask of hearthbrew will keep the cold out of your bones for a good while. Spiced wine will do it too, but it will also convince you that fighting a bear is a reasonable idea.`,
  },
  {
    id: 'book_cinder', title: 'The Cinderreach Survey', kind: 'book', themes: ['library', 'cinder'],
    text: `Where the largest fragment of the sun came down, the ground still burns. The Cinderreach is a country of ash and basalt and slow rivers of fire, and the Cinder Guild mines it for emberstone at terrible cost.

Days are the dangerous time here, not nights. The heat at midday can kill a man in armour. Travel at dusk; carry Cinder Balm; never sleep where the ground is warm.`,
  },
  {
    id: 'book_fen', title: 'Sallowmere: Notes from the Fen', kind: 'book', themes: ['library', 'fen'],
    text: `The fen-folk say the mire swallowed an Auric temple whole, with its priests still singing. On still nights you can hear them under the water.

The bog-air sickens those who breathe it too long. Bogmyrtle chewed raw helps. So does leaving.`,
  },
  {
    id: 'book_coast', title: 'The Saltglass Coast', kind: 'book', themes: ['library', 'coast'],
    text: `Where the sunfire struck the sea, the salt fused into glass — great green-white shards along the shore that ring like bells in the wind. Ships still wreck there. The Guild says it is the fog. The sailors say it is the bells.`,
  },
  // ------------------------------------------------------------ notes and letters
  {
    id: 'note_caravan_1', title: 'Torn Manifest', kind: 'note', themes: ['caravan'],
    text: `Cinder Guild Caravan 41 — Hollowpine to the coast.
Embers, sealed: 12 crates.
Lamp oil: 30 casks.
Passengers: 2 (one pilgrim, one "scholar" — paid in gold, asked no questions, kept looking at a compass).
Guards: 4. Should have been 6.

(The rest is soaked through and illegible.)`,
  },
  {
    id: 'note_caravan_2', title: 'Driver\'s Last Note', kind: 'note', themes: ['caravan'],
    text: `They came out of the grass at dusk, no torches, no warning. Hollis fought. I hid under the wagon. I can hear them going through the crates.

If anyone finds this, tell the Guild the Steppe road is not safe and has not been safe for a month and they KNEW.`,
  },
  {
    id: 'note_fallen_1', title: 'Hearth Log', kind: 'note', themes: ['fallen'],
    text: `Day 1: Last emberstone in the bowl. Caravan late.
Day 3: Burning furniture.
Day 5: Burning the doors.
Day 6: The children say they can hear singing from the treeline. The warden says it is the wind.
Day 7: Fire low. Everyone in the hall. The singing is very close now and it is beautiful and I don't

(The entry ends.)`,
  },
  {
    id: 'note_fallen_2', title: 'A Child\'s Drawing', kind: 'note', themes: ['fallen'],
    text: `A drawing in charcoal: a house, a big yellow fire, a row of stick figures holding hands. Outside the circle of the fire, at the edge of the paper, there are many more figures. They have no faces. They are holding hands too.

Underneath, in careful letters: THE QUIET PEOPLE WANT TO COME IN.`,
  },
  {
    id: 'note_battle_1', title: 'Muster Roll', kind: 'note', themes: ['battle'],
    text: `Third Company, Hearthward, mustered at the old Dominion road to hold the line against the Pale procession.

Present: 41. Fit to fight: 38. Lanterns: 40 (one man insists on carrying two).

Below, a later tally: Present: 9.

Below that, in a shaking hand: they do not bleed and they do not stop and they THANKED us.`,
  },
  {
    id: 'note_battle_2', title: 'Letter Never Sent', kind: 'letter', themes: ['battle', 'any'],
    text: `Bryn —

If the wardens bring you this, it means I am not coming home. Do not let them give you my pension in embers; the Guild will cheat you on the weight. Take silver.

Keep the lamp lit in the window. Not for me. For whoever is out on the road. Someone kept one for me, once.

— Aldo`,
  },
  {
    id: 'note_aurelian_1', title: 'Auric Tablet, Translated', kind: 'inscription', themes: ['aurelian'],
    text: `BY THE WILL OF AURELIAN UNDIMMED, EMPEROR OF THE SUN, THIS BEACON WAS RAISED IN THE FORTIETH YEAR OF THE LIGHT. LET IT BURN SO LONG AS THE EMPEROR LIVES.

(Someone has scratched beneath it, much later: so not long, then.)`,
  },
  {
    id: 'note_aurelian_2', title: 'Fragment of a Kindling Liturgy', kind: 'inscription', themes: ['aurelian'],
    text: `...AND THE SUN SHALL COME DOWN TO THE PYRE AS A BRIDE TO HER HOUSE, AND SHALL RISE NO MORE OVER THE UNWORTHY, AND THE LIGHT SHALL BE SOLMARA'S ALONE, AND THE DARK SHALL HAVE THE REST, AND THE DARK SHALL BE GRATEFUL...`,
  },
  {
    id: 'note_traveller_1', title: 'Wayfarer\'s Advice', kind: 'note', themes: ['any'],
    text: `If you are new to the road:

1. Light your lantern when the singing starts. Not before — it draws eyes.
2. A campfire is a home. Build one before you need one.
3. Rest at true fires. Your flask fills, your fear drains, and you will wake where you last slept if the dark takes you.
4. Do not fight what you cannot see. Throw light at it first.
5. If you hear your own name from the treeline, do not answer.`,
  },
  {
    id: 'note_traveller_2', title: 'Herb-Lore Scrap', kind: 'note', themes: ['any', 'fen', 'thornkin'],
    text: `Ashbloom and graveroot for a healing draught. Gloomcap for the eyes — a Shadowveil. Emberroot to keep the cold out. Moonpetal blooms only at night and is worth the walk.

Taste nothing you have not seen another person taste first. Taste nothing a Thornkin offers you with a smile.`,
  },
  {
    id: 'note_traveller_3', title: 'Smuggler\'s Tally', kind: 'note', themes: ['ashrunners', 'any'],
    text: `owed to the Guild: 0
owed to Reya: 40 silver and an apology
owed to the dark: one lantern, two embers, my brother

hidden: under the third stone from the old well, north side. dig deep.`,
  },
  {
    id: 'note_traveller_4', title: 'Pilgrim\'s Map', kind: 'note', themes: ['any', 'shrine'],
    text: `A rough map of the shrines along the old road, each marked with a candle. Beside one, in a careful hand: "the candles were already lit when I got here. Nobody was there. They are always lit. Who lights them?"`,
  },
  {
    id: 'note_choir_1', title: 'Choir Instruction', kind: 'letter', themes: ['choir'],
    text: `Sister —

The hearth at the river village is low. The Guild caravan will not arrive; we have seen to that. When the fire goes out, do not let the novices go in until the third night. They are always so eager. The Quiet does not need to be rushed.

Bring the children's names. We will sing them.`,
  },
  {
    id: 'note_choir_2', title: 'Confession on a Sanctum Wall', kind: 'inscription', themes: ['choir', 'gloam'],
    text: `Scratched into the stone, very small: I joined because they were kind to me when no one else was. I stayed because I was afraid. I am still afraid. I can hear the hymn in my sleep and it sounds like my mother.`,
  },
  {
    id: 'note_pale_1', title: 'Invitation, Gilt-Edged', kind: 'letter', themes: ['pale'],
    text: `The Court of the Undimmed requests the pleasure of the bearer's company at the Completion, to be held in the Heartpyre at the hour of the Second Dawn.

Sunshards will be received with gratitude. Bearers will be remembered.

Dress: radiant.`,
  },
  {
    id: 'note_barrow_1', title: 'Barrow-Warden\'s Rule', kind: 'inscription', themes: ['barrow', 'undead'],
    text: `Carved above the inner door: THE DEAD HERE WERE GIVEN FIRE. IF THEY RISE, GIVE IT TO THEM AGAIN.

Bones that stand back up can be laid down for good with fire, radiant light, or the honest weight of a hammer. A blade only takes them apart for a while.`,
  },
  {
    id: 'note_mine_1', title: 'Foreman\'s Notice', kind: 'note', themes: ['mine', 'guild'],
    text: `BY ORDER OF THE CINDER GUILD

Shaft three is CLOSED. The emberstone seam is exhausted and the men report noises from below the seam, where there should be no below.

Any miner found in shaft three will forfeit his wages. Any miner who comes back up out of shaft three will be taken to the warden. Do not argue about this.`,
  },
  {
    id: 'note_cave_1', title: 'Scratched in the Rock', kind: 'inscription', themes: ['cave'],
    text: `Tally marks. Dozens of them, in neat groups of five. The last group is unfinished, and below it, very deep, as if pressed in with great effort: IT ONLY HUNTS WHAT HAS A LIGHT.`,
  },
  {
    id: 'note_frost_1', title: 'Vault Requisition', kind: 'note', themes: ['frost', 'aurelian'],
    text: `Requisition, Imperial Vault of the North: four hundred casks of lamp oil, two hundred braziers, one thousand yards of oiled canvas. Purpose: "to keep the cold out of the reliquary."

Margin note in a different, later hand: the cold was not the thing they were keeping out.`,
  },
  {
    id: 'note_fen_1', title: 'Fen-Guide\'s Warning', kind: 'note', themes: ['fen'],
    text: `Stay on the boardwalks. Where there are no boardwalks, stay on the reeds. Where there are no reeds, go back. If the water starts to sing, cover your ears and walk toward the nearest light, and do not stop for anyone who asks you to.`,
  },
  {
    id: 'note_coast_1', title: 'Shipwright\'s Letter', kind: 'letter', themes: ['coast', 'caravan'],
    text: `We need saltglass for the new lanterns — it holds a flame twice as long as common glass. The bells along the shore are loudest at low tide; that is when the shards are exposed. Send men in pairs. Send them in daylight. Send them with oil.`,
  },
  {
    id: 'note_cinder_1', title: 'Crater Survey Stake', kind: 'inscription', themes: ['cinder', 'guild'],
    text: `GUILD CLAIM — CRATER 7 — DO NOT DISTURB.

Burned into the post beneath: the fire in the hole is still alive. it moves. we are not paid enough.`,
  },
  {
    id: 'note_thornkin_1', title: 'Bark-Carving', kind: 'inscription', themes: ['thornkin'],
    text: `Cut into a living tree in the Thornkin manner, a line of small marks. A Thornkin would read it as a count: so many trees felled by ember-loggers here, so many loggers who did not leave the wood. The second count is longer.`,
  },
  {
    id: 'note_gloam_1', title: 'Words in the Dark', kind: 'inscription', themes: ['gloam'],
    text: `Written on the wall in something that is not ink, in a hand that becomes less steady as it goes:

it is not cold here it is not lonely here everyone is here everyone is here everyone is`,
  },
  {
    id: 'note_hermit_1', title: 'Hermit\'s Diary', kind: 'journal', themes: ['hermit', 'any'],
    text: `Forty years in the woods and the dark has never once come through my door. I keep a small fire, I keep a big dog, and I keep my mouth shut when I hear voices outside. Most people could learn a great deal from the dog.`,
  },
];

export const LORE_BY_ID: Record<string, LoreEntry> = {};
for (const l of LORE) LORE_BY_ID[l.id] = l;

/** Gravestone epitaphs. `{n}` is replaced with the deceased's name. */
export const EPITAPHS = [
  'Kept the lamp lit.',
  'She went out to find the caravan.',
  'Taken by the singing. We still listen for him.',
  'Beloved. Burned, as was her wish.',
  'He held the gate.',
  'Here lies {n}, who was not afraid of the dark, and should have been.',
  'Gone home to Solenne.',
  'The fire took her, so the dark could not.',
  'Our light, our laughter, our {n}.',
  'He walked the old road at night. Twice.',
  'Faithful warden of the hearth.',
  'Do not dig. We mean it.',
  'May the dark be gentle.',
  'Lost in the fen; found, at last.',
  'The cold came early that year.',
  'Here rests a Guild factor. Prices were fair, mostly.',
  'She gave her lantern to a stranger.',
  'Not dead. Waiting.',
  'Burned twice, to be sure.',
  'He liked the quiet. We hope it likes him.',
  'Little one, sleep by the fire.',
  'Remembered by the Hearthward.',
  'His last words were "light it".',
  'Here lie the bones of {n}. The rest wandered off.',
];

/** Inspectable monuments by object key; one text is chosen per placement. */
export const INSPECT_TEXT: Record<string, string[]> = {
  statue: [
    'A statue of Aurelian the Undimmed, arms raised to the sky. His face has been carefully chiselled away.',
    'A weathered statue of Solenne holding a lamp. Someone has left a candle stub at her feet. It is still warm.',
    'A Dominion soldier in sunburst armour, worn smooth by six centuries of ash. The plaque reads only: HE STOOD.',
    'A statue of a robed scholar holding an orrery. The brass rings have been stolen; the stone hands still hold their shape.',
  ],
  obelisk: [
    'Auric script spirals around the obelisk: a list of the provinces of the Dominion. Every one of them has been struck through.',
    'An obelisk carved with the sun at every hour of the day. The final carving, near the base, is the sun as it is now: hollow.',
    'The obelisk is warm to the touch. Gold veins run through the stone and pulse faintly when you lift your lantern.',
  ],
  wardstone: [
    'A Thornkin ward-stone, carved with spiralling roots. The Gloam does not settle near it; the ground around it is dry and clean.',
    'An old Hearthward ward-stone. "No dark past this mark," it says. The mark has held. So far.',
  ],
  altar: [
    'An altar to Solenne, Lady of the Morning. The bowl holds old ash and a few copper coins.',
    'A black altar, cold to the touch, carved with mouths that are all singing the same note. The Choir has been here.',
  ],
};

export const SIGNPOST_FLAVOUR = [
  'The post is scarred with old blade-marks.',
  'Someone has carved a small sun into the post.',
  'A lantern hook hangs from the top. The lantern is long gone.',
  'The paint is almost worn away.',
  'A Hearthward patrol mark is cut into the base: road watched.',
];
