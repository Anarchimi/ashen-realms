import { StatMod } from '../sim/stats';

/**
 * Oaths: sworn at Oathstones. Each grants a large boon and a hard restriction.
 * Restrictions are enforced by the systems (the act is refused) or, for
 * "strain" oaths, broken by neglect — which curses you until you atone.
 */
export interface OathDef {
  id: string;
  name: string;
  vow: string;
  boon: string;
  restriction: string;
  mods: StatMod[];
  fx: string;
  /** How the oath breaks: 'forbid' (action refused) or 'strain' (condition tracked). */
  breaks: 'forbid' | 'strain';
  lore: string;
}

export const OATHS: OathDef[] = [
  { id: 'unlit', name: 'Oath of the Unlit', vow: 'I will carry no flame.', fx: 'unlit', breaks: 'forbid',
    boon: 'In darkness: +35% damage, +10% critical chance, and enemies notice you far later. Dread rises half as fast.',
    restriction: 'Your lantern cannot be lit.', mods: [{ stat: 'stealth', value: 20 }],
    lore: 'The first Duskwalkers swore it on the night the sun broke. They said: if the light could fail us once, we will not ask it again.' },
  { id: 'iron', name: 'Oath of Iron', vow: 'I will trust only steel.', fx: 'ironoath', breaks: 'forbid',
    boon: '+40% armour, +25% life, immune to stagger, heavy weapons attack 15% faster.',
    restriction: 'You cannot cast spells or use Will. Your Will is gone.', mods: [{ stat: 'armorPct', value: 40 }, { stat: 'lifePct', value: 25 }, { stat: 'poise', value: 200 }],
    lore: 'The Hearthward\'s oldest vow. Magic broke the sun. Iron did not.' },
  { id: 'pyre', name: 'Oath of the Pyre', vow: 'I will burn, and burn the world with me.', fx: 'pyreoath', breaks: 'forbid',
    boon: '+60% fire damage. Your fire ignites the ground. Burning enemies take 20% more damage from you.',
    restriction: 'You cannot use Frost or Gloam abilities, and you take 25% more fire damage.', mods: [{ stat: 'dmg_fire', value: 60 }, { stat: 'res_fire', value: -25 }],
    lore: 'Sworn by the Emberwives of Cinderreach, who walk into the Scorch when they are old.' },
  { id: 'blood', name: 'Oath of Blood', vow: 'I will drink only what I take.', fx: 'bloodoath', breaks: 'forbid',
    boon: '5% life leech, +4 life on hit, and kills restore 8% of your Life.',
    restriction: 'You cannot drink from the Ember Flask or healing draughts.', mods: [{ stat: 'lifeSteal', value: 5 }, { stat: 'lifeOnHit', value: 4 }],
    lore: 'Ashrunner war-chiefs swear it before a raid. The ones who survive keep it.' },
  { id: 'pilgrim', name: 'Oath of the Pilgrim', vow: 'I will walk every road myself.', fx: 'pilgrim', breaks: 'forbid',
    boon: '+15% movement speed, +40% experience from discoveries, and containers hold richer finds.',
    restriction: 'You cannot use Hearth Scrolls or travel by caravan.', mods: [{ stat: 'moveSpeedPct', value: 15 }, { stat: 'lootRarity', value: 20 }],
    lore: 'Wayside shrines are built a day\'s walk apart. That was not an accident.' },
  { id: 'glass', name: 'Oath of Glass', vow: 'I will not last, but I will matter.', fx: 'glass', breaks: 'forbid',
    boon: '+60% damage dealt.',
    restriction: 'Your maximum Life is halved.', mods: [{ stat: 'dmgPct', value: 60 }, { stat: 'lifePct', value: -50 }],
    lore: 'A duellist\'s oath, mostly sworn by the young.' },
  { id: 'stillheart', name: 'Oath of the Still Heart', vow: 'I will not flinch.', fx: 'stillheart', breaks: 'forbid',
    boon: 'Your parry window is far wider, perfect blocks restore stamina, and you block 25% more damage.',
    restriction: 'You cannot dodge-roll.', mods: [{ stat: 'blockPct', value: 25 }, { stat: 'poise', value: 20 }],
    lore: 'The Pale Court\'s duelling vow. Their knights have kept it for six hundred years.' },
  { id: 'ascetic', name: 'Oath of the Ascetic', vow: 'I will wear nothing I cannot run in.', fx: 'ascetic', breaks: 'forbid',
    boon: '+20% movement speed, +40% dodge distance, +30% Will regeneration, dodges cost less.',
    restriction: 'You cannot wear medium or heavy body armour.', mods: [{ stat: 'moveSpeedPct', value: 20 }, { stat: 'dodgeDistPct', value: 40 }, { stat: 'willRegenPct', value: 30 }, { stat: 'dodgeCostPct', value: 25 }],
    lore: 'Thornkin hunters go almost bare into the deepwood. The deepwood respects it.' },
  { id: 'lamplighter', name: 'Oath of the Lamplighter', vow: 'I will keep my light through every night.', fx: 'lamplighter', breaks: 'strain',
    boon: '+3 light radius, your lantern burns half the fuel, your Flare recovers twice as fast, and Radiance damage is increased by 40%.',
    restriction: 'Your lantern must stay lit through the night. If it is dark for more than 20 seconds at night, the oath breaks.', mods: [{ stat: 'lightRadius', value: 3 }, { stat: 'fuelEff', value: 50 }, { stat: 'dmg_radiance', value: 40 }],
    lore: 'Every lamplighter of Solmara swore it. Every one of them kept it, until the end.' },
  { id: 'vengeance', name: 'Oath of Vengeance', vow: 'Every wound will be repaid.', fx: 'vengeance', breaks: 'forbid',
    boon: 'Each time you are hit, gain +8% damage for 6 seconds (up to +56%).',
    restriction: 'You do not regenerate Life outside of combat.', mods: [],
    lore: 'Sworn over a grave, usually.' },
];

export const OATH_BY_ID: Record<string, OathDef> = {};
for (const o of OATHS) OATH_BY_ID[o.id] = o;
