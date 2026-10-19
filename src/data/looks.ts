import { PAL, hex, rampOf } from '../gfx/color';
import { DEFAULT_LOOK, HumanoidLook, MATERIAL_RAMPS } from '../render/art/humanoid';

/** Appearance of humanoid enemies and NPC archetypes. */
const R = (...c: string[]) => rampOf(...c);
const PANTS = R('#1e1a18', '#2c2622', '#3a322c', '#4a4038');

export const ENEMY_LOOKS: Record<string, Partial<HumanoidLook>> = {
  skeleton: { skeleton: true, chest: 'none', helm: 'none', legs: PAL.bone, boots: PAL.bone, eyeGlow: hex('#80c0ff') },
  skeleton_archer: { skeleton: true, chest: 'rags', chestRamp: MATERIAL_RAMPS.hide, helm: 'none', legs: PAL.bone, boots: PAL.bone, eyeGlow: hex('#80c0ff') },
  skeleton_knight: { skeleton: true, chest: 'mail', chestRamp: MATERIAL_RAMPS.iron, helm: 'helm', helmRamp: MATERIAL_RAMPS.iron, legs: PAL.bone, boots: MATERIAL_RAMPS.iron, eyeGlow: hex('#80c0ff') },
  bandit: { skin: 0, hair: 0, chest: 'leather', chestRamp: MATERIAL_RAMPS.hide, helm: 'hood', helmRamp: MATERIAL_RAMPS.wool, legs: PANTS },
  bandit_brute: { skin: 2, hair: 0, beard: true, broad: true, chest: 'rags', chestRamp: MATERIAL_RAMPS.hide, helm: 'skullcap', helmRamp: MATERIAL_RAMPS.leather, legs: PANTS },
  bandit_archer: { skin: 1, hair: 2, hairStyle: 3, chest: 'leather', chestRamp: MATERIAL_RAMPS.leather, helm: 'cap', helmRamp: MATERIAL_RAMPS.leather, legs: R('#24201a', '#34302a', '#463f36', '#585044') },
  bandit_chief: { skin: 0, hair: 4, beard: true, broad: true, chest: 'mail', chestRamp: MATERIAL_RAMPS.iron, helm: 'hornhelm', helmRamp: MATERIAL_RAMPS.iron, cloak: MATERIAL_RAMPS.crimson, legs: PANTS },
  acolyte: { skin: 1, hair: 6, chest: 'cultist', chestRamp: PAL.gloam.slice(0, 6), helm: 'hood', helmRamp: PAL.gloam.slice(1, 7), eyeGlow: hex('#e070ff') },
  zealot: { skin: 3, hair: 0, broad: true, chest: 'rags', chestRamp: PAL.gloam.slice(1, 7), helm: 'none', eyeGlow: hex('#e070ff') },
  cantor: { skin: 4, hair: 5, hairStyle: 1, chest: 'robe', chestRamp: PAL.gloam.slice(0, 6), helm: 'crown', cloak: PAL.gloam.slice(2, 8), eyeGlow: hex('#ff90ff') },
  pale_knight: { skin: 1, skinRamp: MATERIAL_RAMPS.pale, chest: 'plate', chestRamp: MATERIAL_RAMPS.pale, helm: 'greathelm', helmRamp: MATERIAL_RAMPS.pale, cloak: MATERIAL_RAMPS.gold, legs: MATERIAL_RAMPS.pale, boots: MATERIAL_RAMPS.pale, eyeGlow: hex('#ffe0a0') },
  gravecaller: { skin: 3, skinRamp: MATERIAL_RAMPS.pale, hair: 5, hairStyle: 1, chest: 'robe', chestRamp: R('#101410', '#1a221a', '#263226', '#344434', '#445844'), helm: 'hood', helmRamp: R('#101410', '#1a221a', '#263226', '#344434'), eyeGlow: hex('#80ffb0') },
  drowned: { skin: 1, skinRamp: R('#1a2420', '#2a3a32', '#3a5044', '#4c6656', '#5e7c68', '#709080'), hair: 4, hairStyle: 1, chest: 'rags', chestRamp: R('#141c18', '#20302a', '#2e443a', '#3c584a'), eyeGlow: hex('#a0fff0') },
  hag: { skin: 5, hair: 4, hairStyle: 5, chest: 'robe', chestRamp: R('#141c12', '#1e2a1a', '#2a3a24', '#384c30', '#46603c'), helm: 'none', eyeGlow: hex('#ffd040') },
  thornkin: { skin: 5, hair: 6, hairStyle: 4, chest: 'leather', chestRamp: MATERIAL_RAMPS.forest, helm: 'circlet', eyeGlow: hex('#a0ff80') },
  villager: { skin: 0, hair: 1, chest: 'cloth', chestRamp: MATERIAL_RAMPS.linen, legs: PANTS },
  guildhauler: { skin: 2, hair: 3, beard: true, broad: true, chest: 'leather', chestRamp: MATERIAL_RAMPS.leather, helm: 'cap', helmRamp: MATERIAL_RAMPS.wool, cloak: MATERIAL_RAMPS.gold, legs: PANTS },
  guildguard: { skin: 1, hair: 0, chest: 'mail', chestRamp: MATERIAL_RAMPS.iron, helm: 'helm', helmRamp: MATERIAL_RAMPS.iron, cloak: MATERIAL_RAMPS.gold, legs: PANTS },
  hearthguard: { skin: 0, hair: 1, chest: 'mail', chestRamp: MATERIAL_RAMPS.steel, helm: 'helm', helmRamp: MATERIAL_RAMPS.steel, cloak: MATERIAL_RAMPS.ember, legs: PANTS },
};

export function enemyLook(sprite: string): HumanoidLook | null {
  const l = ENEMY_LOOKS[sprite];
  return l ? { ...DEFAULT_LOOK, ...l } : null;
}
