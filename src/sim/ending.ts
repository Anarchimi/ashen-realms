import { repTier } from './factions';
import type { Game } from './game';
import { showText } from './lore';
import { countItem, removeItemById } from './player';

/**
 * The Heartpyre: the end of the main story. The player decides the fate of
 * the four Sunshards; the epilogue is shaped by faction standing and by how
 * many regional beacons they relit. The world keeps going afterwards.
 */
export type Ending = 'rekindle' | 'extinguish' | 'bind';

export function installEnding(g: Game): void {
  const prev = g.onRead;
  g.onRead = (tx, ty, kind) => {
    if (kind === 'heartpyre') heartpyre(g);
    else if (prev) prev(tx, ty, kind);
  };
}

function standing(g: Game, faction: string): 'friend' | 'neutral' | 'foe' {
  const t = repTier(g.ps.rep[faction] ?? 0);
  if (t === 'Hated' || t === 'Hostile') return 'foe';
  if (t === 'Friendly' || t === 'Honored' || t === 'Exalted') return 'friend';
  return 'neutral';
}

function beaconCount(g: Game): { lit: number; total: number } {
  const total = g.world.macro.pois.filter((p) => p.kind === 'beacon').length;
  return { lit: g.beacons.size, total };
}

function heartpyre(g: Game): void {
  const done = g.ps.flags.ending as Ending | undefined;
  if (done) {
    const line = done === 'rekindle' ? 'The Heartpyre burns gold and whole, and the light is Solmara\'s.'
      : done === 'extinguish' ? 'The Heartpyre is cold. The dark beneath Solmara is very quiet.'
        : 'The Heartpyre burns low and steady, feeding the old channels to the beacons.';
    showText(g, 'The Heartpyre', line, 'stone');
    return;
  }
  const shards = countItem(g.ps, 'sunshard');
  if (shards < 4) {
    showText(g, 'The Heartpyre', `A furnace the size of a cathedral, sunk into the bedrock beneath Solmara. It still burns — barely — with the last of the light that Aurelian stole.\n\nIt wants the pieces of the sun. You carry ${shards} of the 4.`, 'stone');
    return;
  }
  const { lit, total } = beaconCount(g);
  const pale = standing(g, 'pale'), choir = standing(g, 'choir'), hearth = standing(g, 'hearthward');
  const voices: string[] = [];
  voices.push(pale === 'foe' ? 'From the galleries, the Pale Court watches you with patient, hating eyes. They would have the sun caged.' : 'From the galleries, the Pale Court watches. They would have the sun caged — and they would be grateful to the hand that caged it.');
  voices.push(choir === 'foe' ? 'Somewhere far above, the Choir is singing. They would have it thrown into the dark.' : 'Somewhere far above, the Choir is singing for you. They would have it thrown into the dark, gently.');
  voices.push(hearth === 'foe' ? 'The Hearthward are not here. They would have wanted to be.' : 'The Hearthward would have the light shared, fire by fire, beacon by beacon.');
  voices.push(`Of the realm's ${total} beacons, ${lit} burn again because of you.`);
  showText(g, 'The Heartpyre',
    `Maren Vey's lantern stands at the edge of the furnace, still lit. There is no sign of her.\n\nThe four Sunshards are warm against your chest. Each one pulls toward the fire like a dog toward home.\n\n${voices.join('\n\n')}\n\nWhat do you do with the sun?`,
    'stone',
    [
      { label: 'Rekindle — return the shards to the Heartpyre', run: () => choose(g, 'rekindle') },
      { label: 'Extinguish — cast them into the dark below', run: () => choose(g, 'extinguish') },
      { label: 'Bind — feed them to the beacons, slowly', run: () => choose(g, 'bind') },
    ],
  );
}

export function choose(g: Game, c: Ending): void {
  if (g.ps.flags.ending) return;
  removeItemById(g.ps, 'sunshard', 4);
  g.ps.flags.ending = c;
  g.ps.flags['ending_' + c] = true;
  g.recordDeed('ending', 1);
  g.events.emit('flash', { color: c === 'extinguish' ? 0x100818 : 0xfff0c0, alpha: 0.9 });
  g.events.emit('shake', { amount: 8 });
  g.events.emit('sound', { id: c === 'extinguish' ? 'terror' : 'beacon' });
  g.grantXp(2500, g.player.x, g.player.y - 20);
  const rep = (f: string, v: number) => { g.ps.rep[f] = (g.ps.rep[f] ?? 0) + v; };
  if (c === 'rekindle') { rep('pale', 40); rep('choir', -30); rep('hearthward', 5); }
  if (c === 'extinguish') { rep('choir', 50); rep('hearthward', -40); rep('pale', -30); }
  if (c === 'bind') { rep('hearthward', 25); rep('thornkin', 15); rep('guild', 10); rep('pale', -20); }
  g.player.statsDirty = true;
  g.schedule(1.2, () => showText(g, 'The Hollow Sun', epilogue(g, c), 'book'));
  g.events.emit('notify', { title: c === 'rekindle' ? 'The Sun Rekindled' : c === 'extinguish' ? 'The Long Quiet' : 'The Flame Bound', text: 'The story of the Hollow Sun is told. The road goes on.', kind: 'quest' });
}

function epilogue(g: Game, c: Ending): string {
  const { lit, total } = beaconCount(g);
  const pale = standing(g, 'pale'), choir = standing(g, 'choir'), hearth = standing(g, 'hearthward'), thorn = standing(g, 'thornkin'), guild = standing(g, 'guild');
  const out: string[] = [];
  if (c === 'rekindle') {
    out.push('You give the shards back to the Heartpyre, one by one. The furnace drinks them, and the floor of Solmara turns from grey to gold.');
    out.push('Above the dead city, for the first time in six hundred years, the sun is whole. It does not rise. It sits in the Heartpyre like a heart in a chest, and its light pours up through the broken towers in a pillar you can see from the coast. The days are longer now, and warmer.');
    out.push('But the light is Solmara\'s, as Aurelian wanted, and whoever holds Solmara holds the day.');
    out.push(pale === 'friend' ? 'The Pale Court comes up out of its tombs to stand in the gold. They kneel to you, once, and then they begin to rule.' : 'The Pale Court comes up out of its tombs to stand in the gold. They do not thank you. They simply begin to rule.');
    out.push(hearth === 'foe' ? 'The Hearthward bank their fires and sharpen their spears. They know what a caged sun means.' : 'The Hearthward let some of their fires burn low. Some of them, not all. Wardens do not trust gifts.');
  } else if (c === 'extinguish') {
    out.push('You carry the shards past the edge of the Heartpyre and let them fall into the dark beneath Solmara, where the Gloam pools like water. They fall a long time. Then they go out.');
    out.push('The Hollow Sun dims that evening and never brightens again. The nights are longer. The Gloam walks further each year. The hearths burn harder, and there are fewer of them.');
    out.push(choir === 'friend' ? 'The Choir names a hymn for you. They sing it very quietly, in every ruin from here to the sea.' : 'The Choir sings in every ruin from here to the sea. For them, this is mercy. Even they do not quite know what to make of you.');
    out.push(hearth === 'friend' ? 'The Hearthward still keep your name at their fires. They say it the way you say the name of someone who died.' : 'The Hearthward will not say your name at their fires.');
  } else {
    out.push('You take the shards from the edge of the Heartpyre and feed them, instead, into the old Dominion channels — the veins of gold that run beneath the land to every beacon. The furnace bucks and roars, and then, slowly, quiets.');
    out.push('Out across the realm, on hilltops nobody has climbed in a hundred years, the beacons begin to kindle. Not all at once. Over months. Over years. The sun stays hollow, but the dark has fewer places to stand.');
    out.push(lit >= Math.max(3, Math.round(total / 4)) ? `The ${lit} beacons you relit with your own hands catch first, and burn brightest.` : `Most of the beacons will take years to catch. You relit ${lit === 0 ? 'none of them' : lit === 1 ? 'only one of them' : `only ${lit} of them`} yourself.`);
    out.push('It is slow, and unglamorous, and it will take longer than any of you will live. Maren Vey would have liked it.');
    if (thorn !== 'foe') out.push('The Thornkin say the old trees have begun to lean toward the hills where the beacons burn.');
    if (guild !== 'foe') out.push('The Cinder Guild is already selling passage to see them.');
  }
  out.push('— The story of the Hollow Sun is told. The road, and the night, go on.');
  return out.join('\n\n');
}
