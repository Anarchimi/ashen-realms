import { RNG } from '../core/rng';

/** Procedural naming for people and places. Deterministic given an RNG. */

const FIRST = [
  'Aldric', 'Ansel', 'Bram', 'Brenna', 'Cass', 'Corin', 'Dagny', 'Doran', 'Edda', 'Elric', 'Fenna', 'Fitch', 'Garrick', 'Greta',
  'Hale', 'Hilde', 'Ilsa', 'Isolde', 'Jory', 'Joren', 'Kael', 'Katrin', 'Lisbet', 'Lorne', 'Maren', 'Mott', 'Niall', 'Nessa',
  'Orla', 'Osric', 'Piet', 'Perrin', 'Quill', 'Rhosyn', 'Roderic', 'Sabine', 'Sorrel', 'Tobin', 'Tamsin', 'Ulric', 'Una',
  'Vesna', 'Varek', 'Wren', 'Willem', 'Yara', 'Yorick', 'Zelda', 'Agna', 'Berrin', 'Cedric', 'Dunstan', 'Elsbeth', 'Ferris',
  'Gisela', 'Harlan', 'Ida', 'Jasper', 'Kerra', 'Leofric', 'Marta', 'Nyle', 'Odile', 'Pell', 'Ronan', 'Seren', 'Tilde', 'Ysolt',
  'Aveline', 'Bastian', 'Catrin', 'Desmond', 'Emmet', 'Faye', 'Gideon', 'Hester', 'Ivo', 'Johanna', 'Konrad', 'Liesl', 'Magnus',
];
const SURNAME_A = ['Ash', 'Black', 'Cold', 'Dun', 'Ember', 'Fair', 'Grey', 'Hollow', 'Iron', 'Kettle', 'Lark', 'Marsh', 'Night',
  'Oak', 'Pike', 'Raven', 'Salt', 'Stone', 'Thorn', 'Under', 'Wick', 'Yarrow', 'Bright', 'Cinder', 'Frost', 'Hearth', 'Mire', 'Rook'];
const SURNAME_B = ['wood', 'water', 'more', 'ley', 'wick', 'side', 'hill', 'ford', 'well', 'by', 'thatch', 'smith', 'ward',
  'mantle', 'hollow', 'field', 'brook', 'crest', 'gate', 'shaw', 'worth', 'mere'];

const AURIC_FIRST = ['Aurelian', 'Caelus', 'Lumina', 'Solace', 'Vespasia', 'Ostrian', 'Severa', 'Castor', 'Livia', 'Valerian',
  'Octavia', 'Corvin', 'Seraphine', 'Cassius', 'Aurora', 'Lucan', 'Helia', 'Marius', 'Celestine', 'Tertius', 'Aurex', 'Solenne'];
const AURIC_HOUSE = ['Vael', 'Caldus', 'Aurifex', 'Lumeris', 'Sol', 'Ostrum', 'Velarum', 'Pyrrhan', 'Candor', 'Halcyon', 'Ignatus'];

const THORN_NAMES = ['Ashbark', 'Briar', 'Mossheart', 'Rowan', 'Sorrel', 'Teasel', 'Yew', 'Hawthorn', 'Bramble', 'Lichen',
  'Hollyroot', 'Nettle', 'Fernshade', 'Alder', 'Burdock', 'Sedge', 'Willowkin', 'Barkskin'];
const CHOIR_TITLES = ['Sister', 'Brother', 'Cantor', 'Hush', 'Keeper'];
const CHOIR_NAMES = ['Hush', 'Quiet Mouth', 'Ember-Drowned', 'Lampless', 'Stillwater', 'Unseen', 'Nightsong', 'Ashen Veil',
  'Last Candle', 'Low Tide', 'Long Quiet', 'Moth'];
const BANDIT_FIRST = ['Grak', 'Mott', 'Silt', 'Jory', 'Knuckles', 'Varga', 'Dreg', 'Cinder', 'Scab', 'Tallow', 'Bodge', 'Rusk',
  'Hasp', 'Nettle', 'Crow', 'Brindle', 'Sootie', 'Gutter'];
const BANDIT_EPITHET = ['One-Ear', 'Red', 'Grinning', 'Lame', 'Black', 'Soot-Faced', 'Quick', 'Mad', 'Old', 'Smiling', 'Burnt', 'Lucky'];

export function personName(rng: RNG, culture: 'common' | 'auric' | 'thorn' | 'choir' | 'bandit' = 'common'): string {
  switch (culture) {
    case 'auric':
      return `${rng.pick(AURIC_FIRST)} ${rng.pick(AURIC_HOUSE)}`;
    case 'thorn':
      return rng.pick(THORN_NAMES);
    case 'choir':
      return `${rng.pick(CHOIR_TITLES)} ${rng.pick(CHOIR_NAMES)}`;
    case 'bandit':
      return rng.chance(0.6) ? `${rng.pick(BANDIT_EPITHET)} ${rng.pick(BANDIT_FIRST)}` : rng.pick(BANDIT_FIRST);
    default:
      return `${rng.pick(FIRST)} ${rng.pick(SURNAME_A)}${rng.pick(SURNAME_B)}`;
  }
}

export function firstName(rng: RNG): string {
  return rng.pick(FIRST);
}

const TOWN_A = ['Ash', 'Ember', 'Grey', 'Cinder', 'Hollow', 'Thorn', 'Raven', 'Dusk', 'Frost', 'Wolf', 'Stone', 'Black', 'Mire',
  'Oak', 'Elder', 'Iron', 'Salt', 'Wick', 'Lantern', 'Candle', 'Hearth', 'Kiln', 'Brand', 'Tallow', 'Moth', 'Low', 'Cold', 'Gallow',
  'Lark', 'Bram', 'Wither', 'Har', 'Fell', 'Red', 'Whit', 'Briar'];
const TOWN_B = ['ford', 'mere', 'hold', 'watch', 'wick', 'stead', 'barrow', 'fell', 'moor', 'haven', 'gate', 'bridge', 'hollow',
  'vale', 'reach', 'brook', 'crest', 'rest', 'keep', 'stoke', 'by', 'ham', 'cross', 'well', 'hearth', 'march', 'den'];

export function settlementName(rng: RNG): string {
  let a = rng.pick(TOWN_A), b = rng.pick(TOWN_B);
  if (a.toLowerCase().endsWith(b[0])) b = rng.pick(TOWN_B);
  return a + b;
}

const REGION_PATTERNS: Record<string, string[]> = {
  hollowpine: ['The {A} Pines', '{N}wood', '{N} Weald', 'The {A} Wood', '{N} Hollow', 'The Pines of {N}'],
  gravenmoor: ['{N} Moor', 'The {A} Heath', 'Barrows of {N}', '{N} Downs', 'The {A} Moorland'],
  fen: ['{N} Fen', 'The {A} Mire', '{N}mere Marsh', 'The Drowned {P}', '{N} Bog'],
  steppe: ['The {A} Steppe', '{N} Plains', 'The {A} Grass', '{N} Reach', 'Fields of {N}'],
  thornwild: ['The {A} Thorns', '{N} Thicket', 'The {A} Tangle', '{N} Deepwood', 'The Briars of {N}'],
  frostmarch: ['{N} Wastes', 'The {A} Snows', '{N} Rime', 'The {A} March', '{N} Frostfell'],
  cinderreach: ['The {A} Scar', '{N} Cinders', 'The Burning {P}', '{N} Caldera', 'Ashfall {P}'],
  coast: ['The {A} Shore', '{N} Strand', '{N} Saltings', 'The {A} Coast', '{N} Wrack'],
  barrens: ['The {A} Barrens', 'Ashfields of {N}', 'The {A} Ruin', '{N} Wastes', 'The Grey {P}'],
  gloamreach: ['The {A} Dark', '{N} Blight', 'The Hollow {P}', 'Gloam of {N}', 'The {A} Reach'],
  highlands: ['The {A} Spine', '{N} Heights', '{N} Crags', 'The {A} Tors', '{N} Highfell'],
};
const REGION_ADJ = ['Whispering', 'Silent', 'Grey', 'Weeping', 'Hollow', 'Broken', 'Ashen', 'Black', 'Pale', 'Sunken', 'Lonely',
  'Bleak', 'Cold', 'Crooked', 'Forgotten', 'Burnt', 'Shrouded', 'Howling', 'Bitter', 'Drowned', 'Cinder', 'Thorned', 'Lantern',
  'Restless', 'Gallows', 'Sorrow', 'Iron', 'Murmuring', 'Last'];
const REGION_PLACE = ['Fields', 'Wood', 'Vale', 'Expanse', 'Hollows', 'Hills', 'Lowlands', 'Marches', 'Basin', 'Flats'];
const REGION_ROOT = ['Ald', 'Bar', 'Cal', 'Dun', 'Esk', 'Fal', 'Gar', 'Hel', 'Ir', 'Kel', 'Lor', 'Mor', 'Nor', 'Oth', 'Pell',
  'Quen', 'Rav', 'Sel', 'Tor', 'Ul', 'Var', 'Wen', 'Yr', 'Ash', 'Brin', 'Cor', 'Dres', 'Gal', 'Hal', 'Mael'];
const REGION_END = ['ford', 'mere', 'wick', 'dale', 'ham', 'thorpe', 'wyn', 'by', 'ric', 'mar', 'den', 'holt', 'stow', 'more'];

export function regionName(rng: RNG, biomeKey: string): string {
  const pats = REGION_PATTERNS[biomeKey] ?? REGION_PATTERNS.hollowpine;
  const p = rng.pick(pats);
  return p
    .replace('{A}', rng.pick(REGION_ADJ))
    .replace('{N}', rng.pick(REGION_ROOT) + rng.pick(REGION_END))
    .replace('{P}', rng.pick(REGION_PLACE));
}

const AURIC_PLACE = ['Aurex', 'Solvane', 'Caelum', 'Luminar', 'Vespera', 'Ostrum', 'Velarum', 'Pyrrha', 'Candora', 'Halcyra',
  'Ignis', 'Clarion', 'Aurifel', 'Solace', 'Meridia', 'Radiant'];

export function auricPlaceName(rng: RNG): string {
  return rng.pick(AURIC_PLACE);
}

const DUNGEON_ADJ = ['Weeping', 'Silent', 'Sunken', 'Hollow', 'Black', 'Forgotten', 'Drowned', 'Bleeding', 'Ashen', 'Cold',
  'Shattered', 'Nameless', 'Gilded', 'Crawling', 'Rotten', 'Whispering', 'Lightless', 'Cursed', 'Ember', 'Frozen'];
const DUNGEON_NOUN: Record<string, string[]> = {
  barrow: ['Barrow', 'Tomb', 'Crypt', 'Ossuary', 'Mound', 'Grave'],
  cave: ['Cave', 'Grotto', 'Hollow', 'Den', 'Warren', 'Delve'],
  mine: ['Mine', 'Dig', 'Shaft', 'Delving', 'Pit'],
  hideout: ['Hideout', 'Den', 'Lair', 'Warren', 'Hole'],
  sanctum: ['Sanctum', 'Chapel', 'Undercroft', 'Cloister'],
  temple: ['Temple', 'Fane', 'Shrine', 'Sepulchre'],
  vault: ['Vault', 'Cellar', 'Hall', 'Keep'],
  fortress: ['Keep', 'Bastion', 'Hold', 'Citadel'],
};

export function dungeonName(rng: RNG, kind: string): string {
  const nouns = DUNGEON_NOUN[kind] ?? DUNGEON_NOUN.cave;
  const r = rng.next();
  if (r < 0.4) return `The ${rng.pick(DUNGEON_ADJ)} ${rng.pick(nouns)}`;
  if (r < 0.7) return `${rng.pick(REGION_ROOT)}${rng.pick(REGION_END)} ${rng.pick(nouns)}`;
  return `${rng.pick(nouns)} of ${rng.pick(AURIC_PLACE)}`;
}

const MONSTER_EPITHETS = ['the Hungry', 'the Grey', 'Old', 'the Scarred', 'Bonegnaw', 'the Pale', 'the Silent', 'Ironhide',
  'the Mother', 'Many-Eyes', 'the Drowned', 'Ashmaw', 'the Patient', 'Gloamheart', 'the Butcher', 'Rotfang', 'the Lame King'];
const MONSTER_NAMES = ['Grul', 'Vashka', 'Morrow', 'Ketch', 'Ulrag', 'Skarn', 'Hesk', 'Bruul', 'Ysra', 'Dolgo', 'Rakh', 'Mirrin',
  'Gristle', 'Sorrowtooth', 'Halgar', 'Vek', 'Thask'];

export function eliteName(rng: RNG): string {
  const name = rng.pick(MONSTER_NAMES);
  const ep = rng.pick(MONSTER_EPITHETS);
  return ep.startsWith('the') ? `${name} ${ep}` : `${ep} ${name}`;
}
