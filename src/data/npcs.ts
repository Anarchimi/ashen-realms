import { RNG } from '../core/rng';
import { PAL, rampOf } from '../gfx/color';
import { HumanoidLook, MATERIAL_RAMPS } from '../render/art/humanoid';

/**
 * Settlement NPC roles: how they look, what they sell, which services they
 * offer and what they say. Placement comes from settlement markers.
 */
export type ShopKind = 'inn' | 'general' | 'smith' | 'alchemy' | 'chapel' | 'guild' | 'herbs' | 'fish' | 'tinker' | 'grove';
export type Service = 'room' | 'stash' | 'upgrade' | 'salvage' | 'cleanse' | 'bless' | 'atone' | 'respec' | 'travel';

export interface RoleDef {
  id: string;
  title: string;
  shop?: ShopKind;
  services?: Service[];
  /** Stays at its post all day (shopkeepers) rather than wandering. */
  stays: boolean;
  look: (rng: RNG) => Partial<HumanoidLook>;
  greet: string[];
  talk: string[];
}

const PANTS = rampOf('#1e1a18', '#2c2622', '#3a322c', '#4a4038');
const APRON = rampOf('#2a2420', '#3e342c', '#544638', '#6a5844', '#806c54', '#968066');

function body(rng: RNG): Partial<HumanoidLook> {
  return { skin: rng.pick([0, 0, 1, 1, 2]), hair: rng.int(0, 5), hairStyle: rng.int(0, 5), beard: rng.chance(0.35), broad: rng.chance(0.4), legs: PANTS };
}

const R = (r: RoleDef): RoleDef => r;
export const ROLES: Record<string, RoleDef> = {
  innkeeper: R({
    id: 'innkeeper', title: 'Innkeeper', shop: 'inn', services: ['room', 'stash'], stays: true,
    look: (rng) => ({ ...body(rng), chest: 'cloth', chestRamp: APRON, broad: true }),
    greet: ['Come in, come in — shut the door, the dark gets in the cracks.', 'Warm bed, hot stew, no questions. Mostly no questions.', 'You look like the road chewed on you. Sit.'],
    talk: ['The caravan\'s three days late. Everyone pretends not to count.', 'Best stew between here and the coast. Only stew between here and the coast, some weeks.'],
  }),
  smith: R({
    id: 'smith', title: 'Smith', shop: 'smith', services: ['upgrade', 'salvage'], stays: true,
    look: (rng) => ({ ...body(rng), chest: 'leather', chestRamp: MATERIAL_RAMPS.hide, broad: true, beard: rng.chance(0.6), gloves: MATERIAL_RAMPS.leather }),
    greet: ['If it\'s sharp, I sell it. If it\'s blunt, I make it sharp.', 'Steel\'s dear since the mines went quiet. Still cheaper than a funeral.', 'Bring me ingots and I\'ll make that blade sing.'],
    talk: ['A blade that has killed a hundred wolves cuts wolves better. Don\'t let the Collegium tell you different.', 'Starmetal fell from the sky with the sun\'s pieces. I\'ve held it once. Light as a promise.'],
  }),
  merchant: R({
    id: 'merchant', title: 'Merchant', shop: 'general', stays: true,
    look: (rng) => ({ ...body(rng), chest: 'robe', chestRamp: MATERIAL_RAMPS.azure, helm: rng.chance(0.4) ? 'cap' : 'none', helmRamp: MATERIAL_RAMPS.wool }),
    greet: ['Oil, kits, scrolls, sundries. Everything a wayfarer forgets until the dark reminds them.', 'Silver talks. Embers shout. What have you got?', 'Browse all you like. Steal and the warden hears about it.'],
    talk: ['Lamp oil\'s up two coppers. Blame the Ashrunners.', 'Hearth Scrolls. Read one and you\'re home. Mostly in one piece.'],
  }),
  alchemist: R({
    id: 'alchemist', title: 'Alchemist', shop: 'alchemy', stays: true,
    look: (rng) => ({ ...body(rng), chest: 'robe', chestRamp: MATERIAL_RAMPS.forest, helm: rng.chance(0.5) ? 'hood' : 'none', helmRamp: MATERIAL_RAMPS.forest }),
    greet: ['Mind the green bottles. And the blue. Mind all of them, really.', 'Herbs? I pay fair for herbs. Fairer for moonpetal.', 'A draught for every ailment, and a few ailments for every draught.'],
    talk: ['Gloomcap and a little resin — that\'s a Shadowveil. Don\'t tell the Hearthward I told you.', 'Moonpetal only opens at night. The best ingredients always want you to take risks.'],
  }),
  elder: R({
    id: 'elder', title: 'Hearth-warden', stays: true,
    look: (rng) => ({ ...body(rng), hair: rng.pick([4, 5]), chest: 'robe', chestRamp: MATERIAL_RAMPS.wool, cloak: MATERIAL_RAMPS.ember }),
    greet: ['The fire holds. While I live, it holds.', 'Wayfarer. Good. We have work for someone with a lantern and no sense.', 'Every night we count heads at the hearth. Every morning, the same count. That is all I ask of the world.'],
    talk: ['A hearth is not a fire. A hearth is the people who refuse to let it go out.', 'The beacons were lit once, in every province. Imagine nights without fear. I can\'t.'],
  }),
  priest: R({
    id: 'priest', title: 'Sun-priest', shop: 'chapel', services: ['bless', 'cleanse', 'atone'], stays: true,
    look: (rng) => ({ ...body(rng), chest: 'robe', chestRamp: MATERIAL_RAMPS.linen, helm: 'circlet', helmRamp: MATERIAL_RAMPS.gold }),
    greet: ['Solenne keep your road, traveller.', 'The Lady of the Morning still listens. She is simply very far away now.', 'Light a candle before you go. For whoever is out there tonight.'],
    talk: ['Aurelian called himself a god. Solenne never did. Draw your own conclusions.', 'A cursed blade binds itself to the hand. Bring it here and we will see.'],
  }),
  captain: R({
    id: 'captain', title: 'Hearthward Captain', stays: true,
    look: (rng) => ({ ...body(rng), chest: 'plate', chestRamp: MATERIAL_RAMPS.steel, helm: 'none', cloak: MATERIAL_RAMPS.ember, broad: true }),
    greet: ['State your business. Quickly — I have walls to keep.', 'Another sword. Good. The dark always wants more of us than we have.', 'If you\'re looking for work, the board has bounties. If you\'re looking for trouble, I am right here.'],
    talk: ['We lost two patrols on the east road this month. Neither had a lantern lit. Neither had a choice.', 'The Choir are not monsters. That is what makes them dangerous.'],
  }),
  factor: R({
    id: 'factor', title: 'Guild Factor', shop: 'guild', services: ['travel'], stays: true,
    look: (rng) => ({ ...body(rng), chest: 'robe', chestRamp: MATERIAL_RAMPS.gold, helm: 'cap', helmRamp: MATERIAL_RAMPS.crimson }),
    greet: ['The Cinder Guild buys, sells and moves anything that burns. And a few things that don\'t.', 'Ingots, embers, ore — I pay by weight. Honest weight. Mostly honest.', 'Need to be somewhere? The caravans leave at dawn. For a fee.'],
    talk: ['Every ember in the realm passes through Guild hands eventually. Every single one.', 'Prices reflect risk. The roads are very risky.'],
  }),
  hermit: R({
    id: 'hermit', title: 'Hermit', shop: 'herbs', stays: true,
    look: (rng) => ({ ...body(rng), hair: 4, hairStyle: 5, beard: true, chest: 'rags', chestRamp: MATERIAL_RAMPS.hide }),
    greet: ['Hm. A visitor. Wipe your feet. The dog decides if you stay.', 'Forty years out here and the dark has never come through my door. Do you know why? Neither do I.'],
    talk: ['Keep a small fire, keep a big dog, keep your mouth shut when the voices start. That\'s the whole secret.'],
  }),
  trainer: R({
    id: 'trainer', title: 'Weapon-master', services: ['respec'], stays: true,
    look: (rng) => ({ ...body(rng), chest: 'leather', chestRamp: MATERIAL_RAMPS.crimson, broad: true }),
    greet: ['Your footwork is a disgrace. Come back when you want it fixed.', 'Every path can be walked back. It costs. Everything costs.'],
    talk: ['Learn one thing well before you learn ten things badly.'],
  }),
  crafter: R({
    id: 'crafter', title: 'Leatherworker', shop: 'tinker', services: ['salvage'], stays: true,
    look: (rng) => ({ ...body(rng), chest: 'leather', chestRamp: MATERIAL_RAMPS.leather, gloves: MATERIAL_RAMPS.hide }),
    greet: ['Hides, straps, kits, fletching. Bring me hides and I\'ll pay.', 'Campfire kits! Never leave the walls without two.'],
    talk: ['Tanning\'s all patience and smell. Mostly smell.'],
  }),
  resident: R({
    id: 'resident', title: 'Villager', stays: false,
    look: (rng) => ({ ...body(rng), chest: 'cloth', chestRamp: rng.pick([MATERIAL_RAMPS.linen, MATERIAL_RAMPS.wool, APRON]) }),
    greet: ['Evening. Or is it morning? Hard to tell with this sun.', 'Mind yourself out there.', 'You\'re not from here. Nobody is from anywhere anymore.'],
    talk: ['My cousin went to see the beacon on the ridge. That was a year ago.', 'They say if you hear your name from the trees at night, don\'t answer.', 'The warden counts heads every night. I count them too.'],
  }),
  villager: R({
    id: 'villager', title: 'Villager', stays: false,
    look: (rng) => ({ ...body(rng), chest: rng.pick(['cloth', 'cloth', 'rags'] as const), chestRamp: rng.pick([MATERIAL_RAMPS.linen, MATERIAL_RAMPS.wool, MATERIAL_RAMPS.hide]) }),
    greet: ['Light keep you.', 'Another wayfarer. Good luck to you.', 'Don\'t stand there gawping, the fire\'s that way.'],
    talk: ['Ash on the wind again. Means the Cinderreach is restless.', 'Old Marta says she saw a wolf with too many eyes at the edge of the field.', 'Mother says the sun used to be yellow. Like butter. I don\'t believe her.'],
  }),
  farmer: R({
    id: 'farmer', title: 'Farmer', stays: false,
    look: (rng) => ({ ...body(rng), chest: 'cloth', chestRamp: MATERIAL_RAMPS.linen, helm: rng.chance(0.5) ? 'hood' : 'none', helmRamp: MATERIAL_RAMPS.hide }),
    greet: ['Grey barley again this year. Grey everything.', 'If you see boars in the field, chase \'em off. I\'ll owe you.'],
    talk: ['Crops grow by lantern-light now. Slow, but they grow.'],
  }),
  peddler: R({
    id: 'peddler', title: 'Peddler', shop: 'tinker', stays: true,
    look: (rng) => ({ ...body(rng), chest: 'cloth', chestRamp: MATERIAL_RAMPS.crimson, helm: 'hood', helmRamp: MATERIAL_RAMPS.wool }),
    greet: ['Trinkets! Charms! Only slightly haunted!'], talk: ['Everything here is genuine. Genuinely something.'],
  }),
  fishmonger: R({
    id: 'fishmonger', title: 'Fishmonger', shop: 'fish', stays: true,
    look: (rng) => ({ ...body(rng), chest: 'cloth', chestRamp: APRON }),
    greet: ['Fresh eel pie! Fresh-ish!'], talk: ['The eels are getting bigger every year. Nobody\'s asking why.'],
  }),
  herbalist: R({
    id: 'herbalist', title: 'Herbalist', shop: 'herbs', stays: true,
    look: (rng) => ({ ...body(rng), chest: 'robe', chestRamp: MATERIAL_RAMPS.forest }),
    greet: ['Roots, leaves, petals and caps.'], talk: ['Never pick a gloomcap with your bare hands. Or do. It\'s your hands.'],
  }),
  tinker: R({
    id: 'tinker', title: 'Tinker', shop: 'tinker', stays: true,
    look: (rng) => ({ ...body(rng), chest: 'leather', chestRamp: MATERIAL_RAMPS.leather, helm: 'cap', helmRamp: MATERIAL_RAMPS.leather }),
    greet: ['Lanterns mended, hinges oiled, futures foretold. Two out of three, reliably.'], talk: ['A hooded lantern\'s worth its weight if you prefer not to be noticed.'],
  }),
  caravaner: R({
    id: 'caravaner', title: 'Caravan Master', services: ['travel'], stays: true,
    look: (rng) => ({ ...body(rng), chest: 'leather', chestRamp: MATERIAL_RAMPS.hide, helm: 'cap', helmRamp: MATERIAL_RAMPS.wool, beard: true }),
    greet: ['We leave at dawn, guarded, and we arrive mostly on time.', 'Coin for a wagon seat. Cheaper than walking, if you value your feet.'],
    talk: ['Four caravans lost on the Steppe road this season. We go the long way now.'],
  }),
  guard: R({
    id: 'guard', title: 'Hearthward Guard', stays: false,
    look: () => ({}),
    greet: ['Move along.', 'Keep your blade sheathed inside the walls.', 'Stay in the light, wayfarer.'],
    talk: ['Quiet night. I hate quiet nights.', 'If the singing starts, get behind me.'],
  }),
  grovekeeper: R({
    id: 'grovekeeper', title: 'Thornkin Grovekeeper', shop: 'grove', stays: true,
    look: () => ({ skin: 5, hair: 6, hairStyle: 4, chest: 'leather', chestRamp: MATERIAL_RAMPS.forest, helm: 'circlet', helmRamp: MATERIAL_RAMPS.gold, legs: rampOf('#141c10', '#1e2a18', '#2a3a22', '#384c2e') }),
    greet: ['You smell of ember-smoke. Speak softly here.', 'The trees remember every axe. Do you?'],
    talk: ['We did not need the sun. We only needed each other, and the dark was never empty.'],
  }),
};

/** Map a marker role (or none) to a role definition id. */
export function roleFor(markerType: string, role?: string, settlementKind?: string): string {
  if (markerType === 'guard') return 'guard';
  if (role && ROLES[role]) {
    if (settlementKind === 'grove' && (role === 'alchemist' || role === 'trainer')) return 'grovekeeper';
    return role;
  }
  if (markerType === 'trader') return 'peddler';
  return 'villager';
}

/** Stock tables: simple item ids and how many of each a shop might carry. */
export const SHOP_STOCK: Record<ShopKind, { simple: [string, number, number, number][]; equip?: { count: [number, number]; filter: string[] } }> = {
  // [id, chance, min, max]
  inn: { simple: [['bread', 1, 4, 8], ['cookedmeat', 1, 2, 5], ['stew', 0.8, 2, 4], ['fishpie', 0.5, 1, 3], ['spicedwine', 0.8, 2, 4], ['hearthbrew', 0.6, 1, 3], ['lampoil', 0.7, 2, 5]] },
  general: {
    simple: [['lampoil', 1, 6, 12], ['campkit', 1, 2, 4], ['healdraught', 1, 2, 4], ['antidote', 0.8, 1, 3], ['recallscroll', 0.7, 1, 2], ['oilflask', 0.7, 2, 4], ['firebomb', 0.6, 1, 3], ['bread', 0.6, 2, 5], ['unsealscroll', 0.15, 1, 1]],
    equip: { count: [2, 4], filter: ['offhand', 'lantern', 'accessory', 'armor'] },
  },
  smith: { simple: [['iron', 1, 3, 8], ['steel', 0.6, 2, 5], ['blacksteel', 0.2, 1, 2]], equip: { count: [6, 9], filter: ['weapon', 'armor', 'offhand'] } },
  alchemy: {
    simple: [['healdraught', 1, 3, 6], ['staminatonic', 0.8, 2, 4], ['willtonic', 0.8, 2, 4], ['lightdraught', 0.7, 1, 3], ['shadowveil', 0.4, 1, 2], ['antidote', 1, 2, 4],
      ['coolbalm', 0.5, 1, 3], ['hearthbrew', 0.5, 1, 3], ['fireoil', 0.6, 1, 3], ['frostoil', 0.5, 1, 3], ['venomoil', 0.5, 1, 3], ['sunoil', 0.3, 1, 2], ['frostbomb', 0.4, 1, 2], ['flashbomb', 0.4, 1, 2]],
  },
  chapel: { simple: [['sunoil', 0.8, 1, 3], ['lightdraught', 1, 2, 4], ['flashbomb', 0.7, 1, 3], ['recallscroll', 0.6, 1, 2], ['healdraught', 0.6, 1, 3]] },
  guild: {
    simple: [['emberstone', 0.8, 1, 3], ['iron', 1, 4, 10], ['steel', 0.8, 2, 6], ['silver', 0.6, 1, 3], ['lampoil', 1, 10, 20], ['unsealscroll', 0.4, 1, 2], ['charcoal', 0.7, 4, 10]],
    equip: { count: [1, 3], filter: ['accessory', 'lantern'] },
  },
  herbs: { simple: [['ashbloom', 0.8, 2, 6], ['bogmyrtle', 0.6, 2, 6], ['gloomcap', 0.5, 1, 4], ['frostwort', 0.5, 1, 4], ['emberroot', 0.4, 1, 3], ['wolfsbane', 0.5, 1, 4], ['moonpetal', 0.2, 1, 2], ['antidote', 0.6, 1, 3], ['healdraught', 0.5, 1, 2]] },
  fish: { simple: [['fishpie', 1, 3, 6], ['cookedmeat', 0.6, 2, 4], ['bread', 0.6, 2, 4]] },
  tinker: {
    simple: [['oilflask', 1, 2, 5], ['campkit', 0.8, 1, 3], ['lampoil', 0.8, 3, 8], ['leather', 0.6, 2, 6], ['feather', 0.5, 4, 12]],
    equip: { count: [2, 4], filter: ['lantern', 'accessory', 'offhand'] },
  },
  grove: { simple: [['venomoil', 0.8, 1, 3], ['antidote', 1, 2, 4], ['healdraught', 0.8, 2, 4], ['thornberry', 0.6, 3, 8], ['glowcap', 0.6, 2, 5], ['emberwood', 0.3, 1, 3]] },
};

/** What a shop pays a premium for when buying from the player. */
export const SHOP_WANTS: Record<ShopKind, string[]> = {
  inn: ['food'], general: [], smith: ['weapon', 'armor', 'offhand', 'ore', 'ingot'], alchemy: ['herb', 'potion'], chapel: [], guild: ['ore', 'ingot', 'gem', 'material'],
  herbs: ['herb'], fish: [], tinker: ['hide', 'lantern', 'accessory'], grove: ['herb'],
};

export const GUARD_LOOK: Partial<HumanoidLook> = { skin: 0, hair: 1, chest: 'mail', chestRamp: MATERIAL_RAMPS.steel, helm: 'helm', helmRamp: MATERIAL_RAMPS.steel, cloak: MATERIAL_RAMPS.ember, legs: PANTS, boots: PAL.leather };
