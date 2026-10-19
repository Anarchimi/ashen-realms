import { WorldMacro, WorldSettings, generateMacro } from '../world/macro';
import { TileMap } from '../world/tilemap';
import { WorldIndex } from '../world/structures';
import { generateTiles } from '../world/worldgen';

/** The generated overworld: macro plan, tile map and structure index. */
export interface GameWorld {
  macro: WorldMacro;
  overworld: TileMap;
  index: WorldIndex;
}

export function* buildWorld(settings: WorldSettings): Generator<string, GameWorld> {
  const mit = generateMacro(settings);
  let macro: WorldMacro;
  for (;;) {
    const r = mit.next();
    if (r.done) { macro = r.value; break; }
    yield r.value;
  }
  const tit = generateTiles(macro);
  for (;;) {
    const r = tit.next();
    if (r.done) {
      return { macro, overworld: r.value.map, index: r.value.index };
    }
    yield r.value;
  }
}

/** Run a generator to completion, yielding to the browser between steps. */
export async function runAsync<T>(gen: Generator<string, T>, onProgress: (msg: string) => void): Promise<T> {
  for (;;) {
    const r = gen.next();
    if (r.done) return r.value;
    onProgress(r.value);
    await new Promise((res) => setTimeout(res, 0));
  }
}
