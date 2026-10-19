import { Texture } from 'pixi.js';
import { OBJ_BY_ID } from '../world/defs';
import { Roof } from '../world/tilemap';
import { atlas } from './atlas';
import { Art } from './art/draw';
import { isTreeKey, propArt } from './art/props';
import { roofSprite } from './art/roofs';
import { treeArt } from './art/trees';
import { wallSprite } from './art/walls';

/** Caches generated object art (pixmaps for baking, textures for sprites). */

const artCache = new Map<string, Art>();
const texCache = new Map<string, { tex: Texture; ax: number; ay: number; w: number; h: number }>();

/** States that change an object's appearance; other states share art. */
function visualState(key: string, state: number | undefined): number {
  if (state === undefined) return 0;
  switch (key) {
    case 'chest': case 'ironchest': case 'auricchest': case 'sack': case 'corpse': case 'sarcophagus':
    case 'door': case 'gate': case 'lever': case 'plate': case 'brazier': case 'beacon': case 'sealdoor':
    case 'cache': case 'spikes':
      return state === 1 ? 1 : 0;
    case 'hearthfire': case 'campfire': case 'sconce':
      return state === 2 ? 2 : 0;
    case 'berrybush':
    case 'ironvein': case 'silvervein': case 'embervein': case 'starvein': case 'frostvein': case 'blackvein':
      return state > 0 ? 1 : 0;
    default:
      return 0;
  }
}

export function objArt(objId: number, variant: number, state?: number): Art {
  const def = OBJ_BY_ID[objId];
  const v = variant % Math.max(1, def.variants);
  const vs = visualState(def.key, state);
  const key = `${def.key}:${v}:${vs}`;
  let a = artCache.get(key);
  if (!a) {
    a = isTreeKey(def.key) ? treeArt(def.key, v) : propArt(def.key, v, vs);
    artCache.set(key, a);
  }
  return a;
}

export function objTexture(objId: number, variant: number, state?: number): { tex: Texture; ax: number; ay: number; w: number; h: number } {
  const def = OBJ_BY_ID[objId];
  const v = variant % Math.max(1, def.variants);
  const vs = visualState(def.key, state);
  const key = `${def.key}:${v}:${vs}`;
  let t = texCache.get(key);
  if (!t) {
    const a = objArt(objId, variant, state);
    t = { tex: atlas.add(a.pm, 'obj:' + key), ax: a.ax, ay: a.ay, w: a.pm.w, h: a.pm.h };
    texCache.set(key, t);
  }
  return t;
}

const wallTex = new Map<string, Texture>();
export function wallTexture(wallId: number, mask: number, variant: number): Texture {
  const key = `${wallId}:${mask}:${variant}`;
  let t = wallTex.get(key);
  if (!t) {
    t = atlas.add(wallSprite(wallId, mask, variant), 'wall:' + key);
    wallTex.set(key, t);
  }
  return t;
}

// Keyed by the roof's own shape and seed: roof ids are only indexes, and repeat in every
// world and dungeon, so an id-keyed cache handed one world's roofs to the next.
const roofTex = new Map<string, Texture>();
export function roofTexture(r: Roof): Texture {
  const k = `${r.x},${r.y},${r.w},${r.h},${r.style},${r.seed}`;
  let t = roofTex.get(k);
  if (!t) {
    const pm = roofSprite(r);
    t = Texture.from(pm.toCanvas());
    t.source.scaleMode = 'nearest';
    roofTex.set(k, t);
  }
  return t;
}
