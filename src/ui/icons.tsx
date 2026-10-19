import { Item } from '../sim/items';
import { iconKey, itemIcon } from '../render/art/icons';

/** DOM item icons (cached data URLs of the procedural pixel icons). */
const urlCache = new Map<string, string>();

export function iconUrl(it: Item): string {
  const k = iconKey(it);
  let u = urlCache.get(k);
  if (!u) {
    u = itemIcon(it).toCanvas().toDataURL();
    urlCache.set(k, u);
  }
  return u;
}

export function ItemIcon({ item, size = 40 }: { item: Item; size?: number }) {
  return <img src={iconUrl(item)} width={size} height={size} style={{ imageRendering: 'pixelated', width: `${size}px`, height: `${size}px` }} draggable={false} />;
}
