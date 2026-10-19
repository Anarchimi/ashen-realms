import { StatMod } from '../sim/stats';

/**
 * Echoes: what an item has become through use. Weapons echo what they killed,
 * armour echoes what struck it, lanterns echo the nights they burned through,
 * jewellery echoes the lives they watched end. Repeated echoes stack.
 */
export interface EchoDef {
  id: string;
  name: string;
  mods: StatMod[];
  text: string;
}

export const ECHOES: EchoDef[] = [
  // Weapons — by the family of the slain.
  { id: 'w_beast', name: 'Huntsong', mods: [{ stat: 'dmgVsBeast', value: 10 }], text: 'It has learned the shape of hide and sinew.' },
  { id: 'w_undead', name: 'Gravebane', mods: [{ stat: 'dmgVsUndead', value: 10 }], text: 'It knows where the dead keep what animates them.' },
  { id: 'w_gloam', name: 'Dawnbite', mods: [{ stat: 'dmgVsGloam', value: 10 }], text: 'The dark flinches from its edge.' },
  { id: 'w_human', name: 'Widowmaker', mods: [{ stat: 'dmgVsHuman', value: 10 }], text: 'It has ended too many conversations.' },
  { id: 'w_other', name: 'Bloodied', mods: [{ stat: 'dmgPct', value: 5 }, { stat: 'lifeOnKill', value: 2 }], text: 'It remembers every fight, and it is still hungry.' },
  { id: 'w_dark', name: 'Nightdrinker', mods: [{ stat: 'critChance', value: 2 }, { stat: 'stealth', value: 4 }], text: 'Most of its work was done in the dark.' },
  { id: 'w_elite', name: 'Kingsbane', mods: [{ stat: 'dmgVsElite', value: 10 }], text: 'It has tasted the blood of the strong.' },
  // Armour — by the element that struck it most.
  { id: 'a_physical', name: 'Scarred', mods: [{ stat: 'armorPct', value: 8 }], text: 'Dented, patched and stubborn.' },
  { id: 'a_fire', name: 'Ashened', mods: [{ stat: 'res_fire', value: 8 }], text: 'Scorched black, and no longer afraid of it.' },
  { id: 'a_frost', name: 'Rimed', mods: [{ stat: 'res_frost', value: 8 }], text: 'Frost has stopped bothering to settle on it.' },
  { id: 'a_storm', name: 'Grounded', mods: [{ stat: 'res_storm', value: 8 }], text: 'Lightning has run through it so often it knows the way out.' },
  { id: 'a_venom', name: 'Bitter', mods: [{ stat: 'res_venom', value: 8 }], text: 'Stained with old venom, and immune to new.' },
  { id: 'a_gloam', name: 'Shadowproof', mods: [{ stat: 'res_gloam', value: 8 }, { stat: 'dreadResist', value: 3 }], text: 'The dark has tried this door and found it barred.' },
  { id: 'a_radiance', name: 'Sun-scorched', mods: [{ stat: 'res_radiance', value: 8 }], text: 'Bleached by holy light.' },
  // Lanterns — nights kept.
  { id: 'l_vigil', name: 'Vigil', mods: [{ stat: 'lightRadius', value: 0.3 }, { stat: 'fuelEff', value: 6 }], text: 'It has burned through long nights and learned to be thrifty.' },
  // Jewellery — lives witnessed.
  { id: 'j_witness', name: 'Witness', mods: [{ stat: 'xpPct', value: 3 }, { stat: 'willOnKill', value: 1 }], text: 'It has seen a great many endings.' },
];

export const ECHO_BY_ID: Record<string, EchoDef> = {};
for (const e of ECHOES) ECHO_BY_ID[e.id] = e;

/** Deed thresholds at which an item gains its 1st, 2nd and 3rd echo. */
export const ECHO_THRESHOLDS: Record<'weapon' | 'armor' | 'lantern' | 'jewel', number[]> = {
  weapon: [40, 150, 400],
  armor: [700, 2600, 8000],
  lantern: [20, 60, 150],
  jewel: [60, 220, 550],
};
export const MAX_ECHOES = 3;
