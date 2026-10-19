import type { Actor } from './actor';

/**
 * Factions, reputation and hostility. Creature-to-creature relations come from
 * a fixed matrix; the player's standing comes from reputation.
 */
export interface FactionDef {
  id: string;
  name: string;
  short: string;
  color: string;
  defaultRep: number;
  /** Has a reputation track with the player. */
  rep: boolean;
  desc: string;
}

export const FACTIONS: FactionDef[] = [
  { id: 'hearthward', name: 'The Hearthward', short: 'Hearthward', color: '#e0803a', defaultRep: 10, rep: true,
    desc: 'Soldiers sworn to keep the hearthfires burning. Order, discipline, survival. They distrust Gloamcraft and anyone who walks the dark by choice.' },
  { id: 'guild', name: 'The Cinder Guild', short: 'Cinder Guild', color: '#d8b850', defaultRep: 0, rep: true,
    desc: 'Merchants and artificers who trade in embers and run the caravans between the hearths. Everything has a price; most prices are negotiable.' },
  { id: 'choir', name: 'The Ashen Choir', short: 'Ashen Choir', color: '#a050c0', defaultRep: -50, rep: true,
    desc: 'They sing to the Gloam. The sun was a tyrant, they say, and the Long Quiet will be a mercy. Some of them are very kind. Some of them are not.' },
  { id: 'thornkin', name: 'The Thornkin Circle', short: 'Thornkin', color: '#6aa050', defaultRep: 0, rep: true,
    desc: 'Forest-folk who learned to live in the dark before the sun ever broke. They hate the ember-loggers and the Choir alike.' },
  { id: 'pale', name: 'The Pale Court', short: 'Pale Court', color: '#e8e0c8', defaultRep: -60, rep: true,
    desc: 'The undying nobility of the Auric Dominion, still waiting in their tombs for the Kindling to be finished.' },
  { id: 'ashrunners', name: 'The Ashrunners', short: 'Ashrunners', color: '#8a6040', defaultRep: -50, rep: true,
    desc: 'Outlaws who raid caravans for embers. Some clans can be bargained with. Most would rather not.' },
  { id: 'wild', name: 'Wild Beasts', short: 'Beasts', color: '#8a8070', defaultRep: 0, rep: false, desc: '' },
  { id: 'gloam', name: 'The Gloam', short: 'Gloam', color: '#7a3090', defaultRep: -100, rep: false, desc: '' },
  { id: 'undead', name: 'The Restless Dead', short: 'Undead', color: '#a0b0a0', defaultRep: -100, rep: false, desc: '' },
  { id: 'neutral', name: 'Common Folk', short: 'Folk', color: '#c0b8a8', defaultRep: 0, rep: false, desc: '' },
  { id: 'player', name: 'Wayfarer', short: 'You', color: '#ffffff', defaultRep: 0, rep: false, desc: '' },
];

export const FACTION_BY_ID: Record<string, FactionDef> = {};
for (const f of FACTIONS) FACTION_BY_ID[f.id] = f;

const H = 'H', A = 'A', N = 'N', W = 'W';
const ORDER = ['hearthward', 'guild', 'choir', 'thornkin', 'pale', 'ashrunners', 'wild', 'gloam', 'undead', 'neutral'];
// W = hostile only when the wild creature is a predator.
const MATRIX: string[][] = [
  /* hearthward */ [A, A, H, N, H, H, W, H, H, A],
  /* guild      */ [A, A, H, N, H, H, W, H, H, A],
  /* choir      */ [H, H, A, H, N, N, W, A, N, N],
  /* thornkin   */ [N, N, H, A, H, H, N, H, H, N],
  /* pale       */ [H, H, N, H, A, N, N, N, A, H],
  /* ashrunners */ [H, H, N, H, N, A, W, H, H, N],
  /* wild       */ [W, W, W, N, N, W, A, N, N, W],
  /* gloam      */ [H, H, A, H, N, H, N, A, N, H],
  /* undead     */ [H, H, N, H, A, H, N, N, A, H],
  /* neutral    */ [A, A, N, N, H, N, W, H, H, A],
];

export function factionRelation(a: string, b: string): 'H' | 'A' | 'N' | 'W' {
  const i = ORDER.indexOf(a), j = ORDER.indexOf(b);
  if (i < 0 || j < 0) return 'N';
  return MATRIX[i][j] as 'H' | 'A' | 'N' | 'W';
}

export type RepTier = 'Hated' | 'Hostile' | 'Unfriendly' | 'Neutral' | 'Friendly' | 'Honored' | 'Exalted';

export function repTier(rep: number): RepTier {
  if (rep <= -60) return 'Hated';
  if (rep <= -25) return 'Hostile';
  if (rep <= -5) return 'Unfriendly';
  if (rep < 10) return 'Neutral';
  if (rep < 30) return 'Friendly';
  if (rep < 60) return 'Honored';
  return 'Exalted';
}

export function repPriceMult(rep: number): number {
  // Better standing, better prices (buy multiplier).
  if (rep <= -25) return 1.5;
  if (rep <= -5) return 1.2;
  if (rep < 10) return 1;
  if (rep < 30) return 0.92;
  if (rep < 60) return 0.84;
  return 0.75;
}

/** Hostility between two actors, given the player's reputation table. */
/**
 * Whether a and b fight. `fromDead`: judge a's allegiance even though a has
 * died (its arrows in flight and wind-ups that already landed still hurt).
 */
export function actorsHostile(a: Actor, b: Actor, rep: Record<string, number>, palecrown = false, fromDead = false): boolean {
  if (a === b || (a.dead && !fromDead) || b.dead) return false;
  // Phantoms (Dread hallucinations) exist only for the player.
  if (a.faction === 'phantom' || b.faction === 'phantom') return a.isPlayer || b.isPlayer;
  if (a.ownerId && (a.ownerId === b.id || a.ownerId === b.ownerId)) return false;
  if (b.ownerId && b.ownerId === a.id) return false;
  const af = a.ownerId ? 'player' : a.faction, bf = b.ownerId ? 'player' : b.faction;
  if (a.isPlayer || af === 'player') return playerHostileTo(b, rep, palecrown);
  if (b.isPlayer || bf === 'player') return playerHostileTo(a, rep, palecrown, fromDead);
  if (a.data.provokedBy === b.id || b.data.provokedBy === a.id) return true;
  const r = factionRelation(af, bf);
  if (r === 'H') return true;
  if (r === 'W') {
    const wildOne = af === 'wild' ? a : bf === 'wild' ? b : null;
    return !!wildOne && wildOne.data.aggro === 'hostile';
  }
  return false;
}

export function playerHostileTo(npc: Actor, rep: Record<string, number>, palecrown = false, fromDead = false): boolean {
  if (npc.dead && !fromDead) return false;
  if (npc.ownerId) return false;
  if (npc.data.provoked) return true;
  const f = npc.faction;
  if (f === 'gloam') return true;
  if (f === 'undead') return !palecrown;
  if (f === 'wild') return npc.data.aggro === 'hostile' || npc.data.territoryAngry === true;
  if (f === 'neutral') return false;
  const r = rep[f] ?? FACTION_BY_ID[f]?.defaultRep ?? 0;
  if (f === 'pale' && palecrown && npc.family === 'undead') return false;
  if (npc.data.aggro === 'neutral' || npc.data.aggro === 'timid') return r <= -60;
  return r <= -25;
}
