import { StatMod } from '../sim/stats';
import { Element } from '../sim/types';

/**
 * Status effects (ailments and buffs). `power` is set by the applier (damage
 * per second for damage-over-time, magnitude for others).
 */
export interface StatusDef {
  id: string;
  name: string;
  kind: 'debuff' | 'buff';
  color: string;
  icon: string;
  maxStacks: number;
  duration: number;
  /** DoT: element of the damage; power = damage per second per stack. */
  dot?: Element;
  /** Movement speed multiplier (per stack, multiplicative). */
  slow?: number;
  /** Cannot act. */
  stun?: boolean;
  /** Stat mods per stack. */
  mods?: StatMod[];
  /** Damage taken multiplier per stack (e.g. 0.15 = +15%). */
  vuln?: number;
  /** Outgoing damage multiplier per stack. */
  outMult?: number;
  /** Changes stats through code rather than through mods (recalculate when it comes and goes). */
  recalc?: boolean;
  desc: string;
}

export const STATUSES: StatusDef[] = [
  { id: 'burning', name: 'Burning', kind: 'debuff', color: '#ff7a2a', icon: 'fire', maxStacks: 1, duration: 4, dot: 'fire', desc: 'Takes fire damage over time. Water puts it out.' },
  { id: 'chilled', name: 'Chilled', kind: 'debuff', color: '#8fd0ff', icon: 'frost', maxStacks: 5, duration: 4, slow: 0.9, mods: [{ stat: 'attackSpeedPct', value: -6 }, { stat: 'castSpeedPct', value: -6 }], desc: 'Slowed. At 5 stacks, freezes solid.' },
  { id: 'frozen', name: 'Frozen', kind: 'debuff', color: '#c8f0ff', icon: 'ice', maxStacks: 1, duration: 1.6, stun: true, vuln: 0.2, desc: 'Frozen solid: cannot act, takes 20% more damage.' },
  { id: 'shocked', name: 'Shocked', kind: 'debuff', color: '#b8a8ff', icon: 'storm', maxStacks: 3, duration: 4, vuln: 0.12, desc: 'Takes 12% more damage per stack.' },
  { id: 'poisoned', name: 'Poisoned', kind: 'debuff', color: '#9ad040', icon: 'venom', maxStacks: 6, duration: 5, dot: 'venom', desc: 'Takes venom damage over time. Stacks up to 6 times.' },
  { id: 'bleeding', name: 'Bleeding', kind: 'debuff', color: '#c03030', icon: 'blood', maxStacks: 5, duration: 5, dot: 'physical', desc: 'Takes physical damage over time; twice as fast while moving.' },
  { id: 'stunned', name: 'Stunned', kind: 'debuff', color: '#e8e2a0', icon: 'stun', maxStacks: 1, duration: 1, stun: true, desc: 'Cannot act.' },
  { id: 'wet', name: 'Wet', kind: 'debuff', color: '#5ab0e0', icon: 'water', maxStacks: 1, duration: 10, mods: [{ stat: 'res_fire', value: 25 }, { stat: 'res_storm', value: -25 }], desc: 'Fire resistance up, Storm resistance down. Frost freezes Wet targets instantly.' },
  { id: 'oiled', name: 'Oiled', kind: 'debuff', color: '#8a7a40', icon: 'oil', maxStacks: 1, duration: 15, mods: [{ stat: 'res_fire', value: -40 }], desc: 'Fire resistance down. Fire ignites the oil violently.' },
  { id: 'exposed', name: 'Exposed', kind: 'debuff', color: '#ffe08a', icon: 'sun', maxStacks: 1, duration: 0.4, vuln: 0.25, desc: 'Caught in the light: takes 25% more damage.' },
  { id: 'weakened', name: 'Weakened', kind: 'debuff', color: '#a0a0a0', icon: 'weak', maxStacks: 1, duration: 5, outMult: -0.25, desc: 'Deals 25% less damage.' },
  { id: 'withered', name: 'Withered', kind: 'debuff', color: '#7a5a8a', icon: 'wither', maxStacks: 5, duration: 6, mods: [{ stat: 'healingPct', value: -15 }, { stat: 'res_gloam', value: -5 }], desc: 'Healing and Gloam resistance reduced per stack.' },
  { id: 'feared', name: 'Terrified', kind: 'debuff', color: '#c070e0', icon: 'fear', maxStacks: 1, duration: 2.5, desc: 'Flees in terror.' },
  { id: 'slowed', name: 'Slowed', kind: 'debuff', color: '#7a8aa0', icon: 'slow', maxStacks: 1, duration: 3, slow: 0.65, desc: 'Moves slowly.' },
  { id: 'webbed', name: 'Webbed', kind: 'debuff', color: '#d8d0c8', icon: 'web', maxStacks: 1, duration: 2, slow: 0.35, desc: 'Tangled in webbing.' },
  { id: 'marked', name: 'Marked', kind: 'debuff', color: '#e0c060', icon: 'mark', maxStacks: 1, duration: 6, vuln: 0.25, desc: 'Takes 25% more damage from all sources.' },
  { id: 'cold', name: 'Cold', kind: 'debuff', color: '#a8c8e8', icon: 'cold', maxStacks: 1, duration: 2, mods: [{ stat: 'staminaRegenPct', value: -30 }], slow: 0.92, desc: 'Exposure: stamina recovers slowly. Find warmth.' },
  { id: 'freezing', name: 'Freezing', kind: 'debuff', color: '#d8f0ff', icon: 'cold', maxStacks: 1, duration: 2, dot: 'frost', slow: 0.85, mods: [{ stat: 'staminaRegenPct', value: -50 }], desc: 'Exposure: losing life to the cold.' },
  { id: 'hot', name: 'Overheated', kind: 'debuff', color: '#ffb070', icon: 'heat', maxStacks: 1, duration: 2, mods: [{ stat: 'staminaPct', value: -25 }, { stat: 'willRegenPct', value: -30 }], desc: 'Exposure: maximum stamina reduced. Find shade or water.' },
  { id: 'miasma', name: 'Miasma', kind: 'debuff', color: '#8aa040', icon: 'venom', maxStacks: 1, duration: 2, dot: 'venom', desc: 'Breathing bog gas.' },
  // Buffs
  { id: 'hasted', name: 'Hasted', kind: 'buff', color: '#f0e0a0', icon: 'haste', maxStacks: 1, duration: 5, mods: [{ stat: 'moveSpeedPct', value: 20 }, { stat: 'attackSpeedPct', value: 15 }], desc: 'Faster movement and attacks.' },
  { id: 'fortified', name: 'Fortified', kind: 'buff', color: '#c8c0b0', icon: 'shield', maxStacks: 1, duration: 6, mods: [{ stat: 'armorPct', value: 40 }, { stat: 'poise', value: 15 }], desc: 'Armour and poise increased.' },
  { id: 'regen', name: 'Regenerating', kind: 'buff', color: '#80e080', icon: 'heal', maxStacks: 1, duration: 4, desc: 'Recovering life.' },
  { id: 'veiled', name: 'Veiled', kind: 'buff', color: '#8080a0', icon: 'veil', maxStacks: 1, duration: 60, mods: [{ stat: 'stealth', value: 70 }], desc: 'Very hard to see. Attacking breaks the veil.' },
  { id: 'emberstep', name: 'Ember Step', kind: 'buff', color: '#ffb050', icon: 'dodge', maxStacks: 1, duration: 2.5, mods: [{ stat: 'dmgPct', value: 40 }, { stat: 'moveSpeedPct', value: 15 }], desc: 'A perfect dodge: +40% damage and +15% speed.' },
  { id: 'riposte', name: 'Riposte', kind: 'buff', color: '#ffe0a0', icon: 'parry', maxStacks: 1, duration: 1.6, desc: 'Your next attack is a guaranteed critical strike.' },
  { id: 'retaliate', name: 'Retaliation', kind: 'buff', color: '#e0a060', icon: 'parry', maxStacks: 1, duration: 3, desc: 'Your next attack deals bonus damage.' },
  { id: 'momentum', name: 'Momentum', kind: 'buff', color: '#f0c070', icon: 'haste', maxStacks: 5, duration: 5, desc: 'Faster movement and attacks per stack.' },
  { id: 'wellfed', name: 'Well Fed', kind: 'buff', color: '#e0c080', icon: 'food', maxStacks: 1, duration: 480, desc: 'A good meal.' },
  { id: 'lightdraught', name: 'Lightdraught', kind: 'buff', color: '#ffe08a', icon: 'sun', maxStacks: 1, duration: 180, desc: 'Dread cannot rise.' },
  { id: 'warmth', name: 'Warmth', kind: 'buff', color: '#ffa060', icon: 'heat', maxStacks: 1, duration: 300, mods: [{ stat: 'coldResist', value: 100 }], desc: 'Immune to cold exposure.' },
  { id: 'coolbalm', name: 'Cinder Balm', kind: 'buff', color: '#70d0c0', icon: 'water', maxStacks: 1, duration: 300, mods: [{ stat: 'heatResist', value: 100 }, { stat: 'res_fire', value: 20 }], desc: 'Immune to heat exposure.' },
  { id: 'staminatonic', name: 'Second Wind', kind: 'buff', color: '#90e090', icon: 'stamina', maxStacks: 1, duration: 30, mods: [{ stat: 'staminaRegenPct', value: 100 }], desc: 'Stamina regenerates twice as fast.' },
  { id: 'antidote', name: 'Inoculated', kind: 'buff', color: '#e0f0e0', icon: 'heal', maxStacks: 1, duration: 30, mods: [{ stat: 'res_venom', value: 40 }], desc: 'Resists poison.' },
  { id: 'blessed', name: 'Blessed', kind: 'buff', color: '#ffe8b0', icon: 'sun', maxStacks: 1, duration: 600, mods: [{ stat: 'life', value: 15 }, { stat: 'dreadResist', value: 10 }], desc: 'A shrine\'s blessing.' },
  { id: 'rested', name: 'Rested', kind: 'buff', color: '#c0d8f0', icon: 'rest', maxStacks: 1, duration: 600, mods: [{ stat: 'xpPct', value: 10 }, { stat: 'staminaRegenPct', value: 10 }], desc: 'A night in a real bed: +10% experience.' },
  { id: 'bastion', name: 'Bastion', kind: 'buff', color: '#d8c8a0', icon: 'shield', maxStacks: 1, duration: 4, mods: [{ stat: 'damageTakenPct', value: -60 }, { stat: 'poise', value: 999 }], desc: 'Immovable. Takes 60% less damage and reflects projectiles.' },
  { id: 'sunbrand', name: 'Sunbrand', kind: 'buff', color: '#ffe08a', icon: 'sun', maxStacks: 1, duration: 10, desc: 'Your weapon blazes with sunlight.' },
  { id: 'stormcall', name: 'Call the Storm', kind: 'buff', color: '#b8a8ff', icon: 'storm', maxStacks: 1, duration: 8, desc: 'Lightning strikes your foes.' },
  { id: 'thornhide', name: 'Thornhide', kind: 'buff', color: '#7ab050', icon: 'bark', maxStacks: 1, duration: 10, mods: [{ stat: 'armorPct', value: 100 }], desc: 'Bark-armoured: reflects melee damage and poisons with every strike.' },
  { id: 'bladedance', name: 'Blade Dance', kind: 'buff', color: '#e0d8c8', icon: 'haste', maxStacks: 8, duration: 2, mods: [{ stat: 'attackSpeedPct', value: 4 }], desc: '+4% attack speed per stack.' },
  { id: 'kite', name: 'Hit and Run', kind: 'buff', color: '#a8d080', icon: 'haste', maxStacks: 1, duration: 2, mods: [{ stat: 'moveSpeedPct', value: 30 }], desc: 'Faster; your next shot hits harder.' },
  { id: 'vengeance', name: 'Vengeance', kind: 'buff', color: '#c04040', icon: 'blood', maxStacks: 7, duration: 6, mods: [{ stat: 'dmgPct', value: 8 }], desc: '+8% damage per stack.' },
  { id: 'oathbroken', name: 'Oathbroken', kind: 'debuff', color: '#6a3a3a', icon: 'curse', maxStacks: 1, duration: 1200, mods: [{ stat: 'dmgPct', value: -15 }, { stat: 'dreadResist', value: -20 }], desc: 'You broke a vow. Atone at an Oathstone or wait out the day.' },
  { id: 'static', name: 'Static Charge', kind: 'buff', color: '#c8c0ff', icon: 'storm', maxStacks: 1, duration: 30, desc: 'Your next spell deals 50% more damage.' },
  { id: 'shrouded', name: 'Shrouded', kind: 'buff', color: '#5a3a7a', icon: 'veil', maxStacks: 1, duration: 0.4, vuln: -0.3, desc: 'Wrapped in darkness: takes 30% less damage and knits itself back together. Light strips it away.' },
  { id: 'sundered', name: 'Sundered', kind: 'debuff', color: '#b08060', icon: 'weak', maxStacks: 5, duration: 6, recalc: true, desc: 'Armour cracked open: less Armour for each stack.' },
  { id: 'bark', name: 'Bark', kind: 'buff', color: '#6a5a30', icon: 'bark', maxStacks: 6, duration: 4, mods: [{ stat: 'damageTakenPct', value: -5 }], desc: '5% less damage taken per layer.' },
  { id: 'bloodbond', name: 'Bloodbond', kind: 'buff', color: '#d04050', icon: 'blood', maxStacks: 5, duration: 6, mods: [{ stat: 'dmgPct', value: 6 }], desc: '+6% damage per stack.' },
  { id: 'entombed', name: 'Entombed', kind: 'debuff', color: '#c8f0ff', icon: 'ice', maxStacks: 1, duration: 3, stun: true, vuln: 0.1, desc: 'Encased in ice.' },
];

export const STATUS_BY_ID: Record<string, StatusDef> = {};
for (const s of STATUSES) STATUS_BY_ID[s.id] = s;
