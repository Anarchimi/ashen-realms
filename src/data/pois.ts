/**
 * Points of interest catalogue. Placement weights are per biome key; '*' applies
 * to any biome not listed. Structure layouts live in world/structures.ts.
 */
export type DungeonKind =
  | 'barrow' | 'cave' | 'mine' | 'hideout' | 'sanctum' | 'temple' | 'vault' | 'fortress' | 'reliquary' | 'rift' | 'observatory' | 'solmara';

export interface PoiKindDef {
  key: string;
  label: string;
  major: boolean;
  dungeon?: DungeonKind;
  weights: Record<string, number>;
  minDanger: number;
  maxDanger: number;
  /** Clear radius in tiles. */
  footprint: number;
  /** Shown on the world map once discovered (hidden caches are not). */
  mapped: boolean;
  /** XP for discovery. */
  discoverXp: number;
  /** Must be placed adjacent to a road. */
  nearRoad?: boolean;
  /** Must be placed on a coastline. */
  coastal?: boolean;
  /** Needs a rock/mountain edge to sit against. */
  rocky?: boolean;
  desc: string;
}

export const POI_KINDS: PoiKindDef[] = [
  { key: 'ruins', label: 'Ruins', major: false, weights: { barrens: 4, gravenmoor: 2, steppe: 2, highlands: 1.5, hollowpine: 1.4, coast: 1, frostmarch: 1, cinderreach: 1, gloamreach: 1.5, thornwild: 1 }, minDanger: 1, maxDanger: 8, footprint: 9, mapped: true, discoverXp: 20, desc: 'Broken Auric masonry.' },
  { key: 'watchtower', label: 'Watchtower', major: false, weights: { hollowpine: 2, gravenmoor: 2, steppe: 2, highlands: 2, coast: 1, frostmarch: 1, '*': 0.4 }, minDanger: 1, maxDanger: 7, footprint: 7, mapped: true, discoverXp: 20, desc: 'A tower that watched for something that came anyway.' },
  { key: 'camp_abandoned', label: 'Abandoned Camp', major: false, weights: { '*': 1 }, minDanger: 1, maxDanger: 8, footprint: 6, mapped: true, discoverXp: 10, desc: 'Cold ashes and a bedroll nobody came back to.' },
  { key: 'bandit_camp', label: 'Ashrunner Camp', major: true, weights: { steppe: 3, hollowpine: 2, gravenmoor: 1.5, coast: 1.5, highlands: 1.5, thornwild: 1, frostmarch: 0.7, fen: 0.6 }, minDanger: 1, maxDanger: 6, footprint: 11, mapped: true, discoverXp: 30, desc: 'Ashrunners rob caravans for embers and sell them back at triple the price.' },
  { key: 'barrow', label: 'Barrow', major: true, dungeon: 'barrow', weights: { gravenmoor: 5, barrens: 2, hollowpine: 1, steppe: 1, highlands: 1, frostmarch: 1 }, minDanger: 1, maxDanger: 8, footprint: 6, mapped: true, discoverXp: 30, desc: 'A burial mound sealed with a stone door.' },
  { key: 'cave', label: 'Cave', major: true, dungeon: 'cave', weights: { highlands: 4, hollowpine: 2, thornwild: 2, frostmarch: 2, coast: 1.5, cinderreach: 1.5, steppe: 1, gravenmoor: 1, fen: 0.5 }, minDanger: 1, maxDanger: 8, footprint: 6, mapped: true, discoverXp: 30, rocky: true, desc: 'Something breathes in the dark beyond the cave mouth.' },
  { key: 'mine', label: 'Abandoned Mine', major: true, dungeon: 'mine', weights: { highlands: 3, cinderreach: 3, frostmarch: 1.5, hollowpine: 0.6, gravenmoor: 0.5 }, minDanger: 2, maxDanger: 8, footprint: 7, mapped: true, discoverXp: 30, rocky: true, desc: 'A Cinder Guild ember mine, abandoned in a hurry.' },
  { key: 'hideout', label: 'Smugglers\' Hole', major: true, dungeon: 'hideout', weights: { steppe: 1, hollowpine: 1, coast: 1.5, highlands: 1, gravenmoor: 0.7 }, minDanger: 2, maxDanger: 6, footprint: 6, mapped: true, discoverXp: 30, desc: 'A trapdoor under a ruined shack.' },
  { key: 'sanctum', label: 'Choir Sanctum', major: true, dungeon: 'sanctum', weights: { fen: 1.5, gravenmoor: 1, thornwild: 1, barrens: 1.5, gloamreach: 2 }, minDanger: 2, maxDanger: 8, footprint: 7, mapped: true, discoverXp: 40, desc: 'Black candles. Singing, very quietly, from below.' },
  { key: 'sunken_temple', label: 'Sunken Temple', major: true, dungeon: 'temple', weights: { fen: 4, coast: 1 }, minDanger: 2, maxDanger: 8, footprint: 8, mapped: true, discoverXp: 40, desc: 'An Auric temple half swallowed by the mire.' },
  { key: 'frost_vault', label: 'Frost Vault', major: true, dungeon: 'vault', weights: { frostmarch: 4, highlands: 0.5 }, minDanger: 3, maxDanger: 8, footprint: 7, mapped: true, discoverXp: 40, desc: 'A Dominion vault, sealed in ice.' },
  { key: 'pale_tomb', label: 'Pale Court Tomb', major: true, dungeon: 'fortress', weights: { barrens: 3, gloamreach: 1, gravenmoor: 0.4 }, minDanger: 4, maxDanger: 8, footprint: 9, mapped: true, discoverXp: 50, desc: 'Where the undying nobles of the Dominion wait.' },
  { key: 'shrine', label: 'Wayside Shrine', major: false, weights: { '*': 1.4, gloamreach: 0.3 }, minDanger: 1, maxDanger: 8, footprint: 4, mapped: true, discoverXp: 15, desc: 'A small shrine to Solenne. Someone still leaves candles.' },
  { key: 'oathstone', label: 'Oathstone', major: false, weights: { '*': 1 }, minDanger: 1, maxDanger: 8, footprint: 5, mapped: true, discoverXp: 40, desc: 'A standing stone carved with vows.' },
  { key: 'standing_stones', label: 'Stone Circle', major: false, weights: { gravenmoor: 3, steppe: 2, highlands: 2, hollowpine: 1, frostmarch: 1 }, minDanger: 1, maxDanger: 8, footprint: 7, mapped: true, discoverXp: 20, desc: 'Older than the Dominion. Older than the sun cracking.' },
  { key: 'graveyard', label: 'Graveyard', major: false, weights: { gravenmoor: 3, barrens: 2, hollowpine: 1, fen: 1, frostmarch: 0.6 }, minDanger: 1, maxDanger: 8, footprint: 8, mapped: true, discoverXp: 20, desc: 'Leaning stones. Some graves are open.' },
  { key: 'wreck', label: 'Caravan Wreck', major: false, weights: { '*': 1 }, minDanger: 1, maxDanger: 8, footprint: 5, mapped: true, discoverXp: 15, nearRoad: true, desc: 'A Cinder Guild caravan that did not arrive.' },
  { key: 'shipwreck', label: 'Shipwreck', major: false, weights: { coast: 4 }, minDanger: 1, maxDanger: 8, footprint: 7, mapped: true, discoverXp: 25, coastal: true, desc: 'A hull broken on the saltglass.' },
  { key: 'lair', label: 'Beast Lair', major: true, weights: { thornwild: 3, hollowpine: 2, frostmarch: 2, steppe: 2, fen: 2, highlands: 2, cinderreach: 2, coast: 1 }, minDanger: 1, maxDanger: 8, footprint: 8, mapped: true, discoverXp: 30, desc: 'Gnawed bones in a wide circle.' },
  { key: 'ember_crater', label: 'Ember Crater', major: false, weights: { cinderreach: 4, barrens: 2, steppe: 1, gravenmoor: 1, frostmarch: 1, highlands: 1 }, minDanger: 2, maxDanger: 8, footprint: 7, mapped: true, discoverXp: 30, desc: 'Where a sliver of the sun came down. It still glows.' },
  { key: 'hermit', label: 'Hermit\'s Hut', major: false, weights: { hollowpine: 1, fen: 1.2, thornwild: 1, highlands: 1, frostmarch: 1, coast: 1, gravenmoor: 0.8 }, minDanger: 1, maxDanger: 6, footprint: 6, mapped: true, discoverXp: 20, desc: 'Smoke from a chimney, far from any road.' },
  { key: 'colossus', label: 'Fallen Colossus', major: false, weights: { barrens: 3, steppe: 1, highlands: 1, gravenmoor: 1 }, minDanger: 1, maxDanger: 8, footprint: 9, mapped: true, discoverXp: 25, desc: 'The god-emperor\'s face, broken in the grass.' },
  { key: 'giant_bones', label: 'Colossal Bones', major: false, weights: { steppe: 2, frostmarch: 2, cinderreach: 2, coast: 1 }, minDanger: 1, maxDanger: 8, footprint: 8, mapped: true, discoverXp: 25, desc: 'The ribcage of something that should not have existed.' },
  { key: 'rift', label: 'Gloam Rift', major: true, dungeon: 'rift', weights: { gloamreach: 5, barrens: 2, thornwild: 1, fen: 1, gravenmoor: 0.5 }, minDanger: 3, maxDanger: 8, footprint: 8, mapped: true, discoverXp: 50, desc: 'A wound in the world, leaking night.' },
  { key: 'lost_village', label: 'Fallen Village', major: true, weights: { gravenmoor: 1, fen: 1, steppe: 1, hollowpine: 0.5, frostmarch: 1, thornwild: 1, barrens: 2, highlands: 0.6 }, minDanger: 2, maxDanger: 8, footprint: 14, mapped: true, discoverXp: 40, desc: 'Its hearthfire went out. The Gloam came in.' },
  { key: 'farmstead', label: 'Farmstead', major: false, weights: { hollowpine: 2, steppe: 3, gravenmoor: 1, coast: 1 }, minDanger: 1, maxDanger: 3, footprint: 9, mapped: true, discoverXp: 10, desc: 'A lonely farm with a lantern in the window.' },
  { key: 'battlefield', label: 'Old Battlefield', major: false, weights: { steppe: 2, gravenmoor: 2, barrens: 3, highlands: 1 }, minDanger: 1, maxDanger: 8, footprint: 10, mapped: true, discoverXp: 20, desc: 'Rusted blades in the ground like a crop.' },
  { key: 'cache', label: 'Hidden Cache', major: false, weights: { '*': 0.6 }, minDanger: 1, maxDanger: 8, footprint: 2, mapped: false, discoverXp: 25, desc: 'Something buried.' },
  // Special placement only:
  { key: 'beacon', label: 'Auric Beacon', major: false, weights: {}, minDanger: 1, maxDanger: 8, footprint: 6, mapped: true, discoverXp: 30, desc: 'A Dominion lighthouse for a land, long dark.' },
  { key: 'watchtower_vey', label: 'Ruined Watchtower', major: true, weights: {}, minDanger: 1, maxDanger: 8, footprint: 8, mapped: true, discoverXp: 40, desc: 'Maren Vey\'s last camp.' },
  { key: 'reliquary', label: 'Reliquary', major: true, dungeon: 'reliquary', weights: {}, minDanger: 1, maxDanger: 8, footprint: 10, mapped: true, discoverXp: 80, desc: 'A sealed Auric reliquary.' },
  { key: 'observatory', label: 'Hollow Observatory', major: true, dungeon: 'observatory', weights: {}, minDanger: 1, maxDanger: 8, footprint: 10, mapped: true, discoverXp: 100, desc: 'An Auric observatory pointed at a broken sun.' },
  { key: 'solmara', label: 'Solmara', major: true, dungeon: 'solmara', weights: {}, minDanger: 1, maxDanger: 8, footprint: 16, mapped: true, discoverXp: 200, desc: 'The capital of the Dominion. The Heartpyre is below.' },
];

export const POI_BY_KEY: Record<string, PoiKindDef> = {};
for (const p of POI_KINDS) POI_BY_KEY[p.key] = p;
