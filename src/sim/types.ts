export const ELEMENTS = ['physical', 'fire', 'frost', 'storm', 'venom', 'radiance', 'gloam'] as const;
export type Element = (typeof ELEMENTS)[number];

export const ELEMENT_COLORS: Record<Element, string> = {
  physical: '#e8e2d8',
  fire: '#ff8a3a',
  frost: '#8fd0ff',
  storm: '#b8a8ff',
  venom: '#9ad040',
  radiance: '#ffe08a',
  gloam: '#c070e0',
};

export const ELEMENT_NAMES: Record<Element, string> = {
  physical: 'Physical', fire: 'Fire', frost: 'Frost', storm: 'Storm', venom: 'Venom', radiance: 'Radiance', gloam: 'Gloam',
};

export type DamageMap = Partial<Record<Element, number>>;

export type ActorKind = 'player' | 'npc' | 'creature';

export type Family = 'human' | 'beast' | 'undead' | 'gloam' | 'construct' | 'elemental' | 'insect' | 'plant' | 'aquatic';

export const ATTRIBUTES = ['might', 'finesse', 'vigor', 'arcana', 'resolve'] as const;
export type Attribute = (typeof ATTRIBUTES)[number];

export const ATTRIBUTE_INFO: Record<Attribute, { name: string; desc: string }> = {
  might: { name: 'Might', desc: '+2% melee damage, +1% physical damage and +0.6 poise per point. Heavy weapons require it.' },
  finesse: { name: 'Finesse', desc: '+0.25% critical chance, +0.6% attack speed and +2% ranged damage per point.' },
  vigor: { name: 'Vigor', desc: '+7 life, +2 stamina and +0.04 life regeneration per point.' },
  arcana: { name: 'Arcana', desc: '+2.5% spell damage, +3 Will and +0.05 Will regeneration per point.' },
  resolve: { name: 'Resolve', desc: '+1.5% Dread resistance, +1% status resistance, +0.5% Gloam resistance and +0.04 light radius per point.' },
};

export interface Vec2 {
  x: number;
  y: number;
}
