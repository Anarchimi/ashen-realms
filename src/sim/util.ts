import { TILE, TileMap } from '../world/tilemap';
import { tileBlocks } from './physics';

/** Is the pixel position standable (tile-level check, ignores object circles)? */
export function passable(map: TileMap, x: number, y: number): boolean {
  return !tileBlocks(map, Math.floor(x / TILE), Math.floor(y / TILE));
}

export function tileOf(px: number): number {
  return Math.floor(px / TILE);
}
