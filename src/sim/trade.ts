import { RNG, hashString } from '../core/rng';
import { BASE_BY_ID, EquipBase, SIMPLE_BY_ID } from '../data/items';
import { SHOP_STOCK, SHOP_WANTS, ShopKind } from '../data/npcs';
import { RECIPES } from '../data/recipes';
import { repPriceMult } from './factions';
import type { Game } from './game';
import { Item, Rarity, createEquipment, createSimple, equipBase, isKeepsake, itemValue, newUid, simpleDef } from './items';
import { addItem, canAdd, removeItemUid } from './player';

/**
 * Shops: deterministic stock per merchant that restocks every few days,
 * prices shaped by reputation and regional danger, and a buyback list.
 */
export interface ShopState {
  epoch: number;
  stock: Item[];
  buyback: { item: Item; price: number }[];
}

export interface ShopCtx {
  key: string;
  kind: ShopKind;
  faction: string;
  level: number;
  danger: number;
}

const RESTOCK_DAYS = 3;

function unitValue(it: Item): number {
  const b = equipBase(it);
  if (b) return itemValue(it);
  return simpleDef(it)?.value ?? 1;
}

export function itemCategory(it: Item): string[] {
  const b = equipBase(it);
  if (b) return [b.kind];
  const s = simpleDef(it);
  if (!s) return [];
  const out: string[] = [s.kind];
  if (s.tags?.includes('herb')) out.push('herb');
  if (s.icon.startsWith('ore:')) out.push('ore');
  if (s.icon.startsWith('ingot:')) out.push('ingot');
  if (s.icon.startsWith('gem:')) out.push('gem');
  if (s.icon.startsWith('potion:')) out.push('potion');
  if (s.use?.startsWith('food:') || s.id === 'rawmeat') out.push('food');
  if (s.id === 'hide' || s.id === 'leather') out.push('hide');
  return out;
}

export function buyPrice(g: Game, ctx: ShopCtx, it: Item): number {
  const rep = g.ps.rep[ctx.faction] ?? 0;
  const mult = (equipBase(it) ? 2 : 1.5) * repPriceMult(rep) * (1 + ctx.danger * 0.03);
  return Math.max(1, Math.round(unitValue(it) * mult));
}

export function sellPrice(g: Game, ctx: ShopCtx, it: Item): number {
  if (isKeepsake(it) || it.bound) return 0;
  const rep = g.ps.rep[ctx.faction] ?? 0;
  const wants = SHOP_WANTS[ctx.kind].some((w) => itemCategory(it).includes(w));
  const mult = 0.3 * (wants ? 1.4 : 1) * Math.min(1.25, 1 / repPriceMult(rep));
  return Math.max(0, Math.floor(unitValue(it) * mult));
}

export function shopState(g: Game, ctx: ShopCtx, store: Record<string, ShopState>): ShopState {
  const epoch = Math.floor((g.time.day - 1) / RESTOCK_DAYS);
  let st = store[ctx.key];
  if (!st || st.epoch !== epoch) {
    st = { epoch, stock: generateStock(g, ctx, epoch), buyback: [] };
    store[ctx.key] = st;
  }
  return st;
}

function generateStock(g: Game, ctx: ShopCtx, epoch: number): Item[] {
  const rng = new RNG(hashString(`${ctx.key}:${epoch}`, g.world.macro.seedNum));
  const def = SHOP_STOCK[ctx.kind];
  const out: Item[] = [];
  for (const [id, chance, lo, hi] of def.simple) {
    if (!SIMPLE_BY_ID[id] || !rng.chance(chance)) continue;
    const it = createSimple(id, rng.int(lo, hi));
    it.isNew = false;
    out.push(it);
  }
  if (def.equip) {
    const n = rng.int(def.equip.count[0], def.equip.count[1]);
    const filter = (b: EquipBase) => def.equip!.filter.includes(b.kind);
    for (let k = 0; k < n; k++) {
      const r = rng.next();
      const rarity: Rarity = r < 0.45 ? 'common' : r < 0.78 ? 'tempered' : r < 0.95 ? 'runed' : 'exalted';
      const ilvl = Math.max(1, ctx.level + rng.int(-1, 2));
      const it = createEquipment(rng, ilvl, { rarity, slotFilter: filter });
      it.isNew = false;
      out.push(it);
    }
  }
  // Specialists sell a recipe or two.
  const station = ctx.kind === 'alchemy' || ctx.kind === 'herbs' ? 'alchemy' : ctx.kind === 'smith' ? 'forge' : ctx.kind === 'tinker' ? 'workbench' : ctx.kind === 'guild' ? 'altar' : null;
  if (station) {
    const teach = RECIPES.filter((r) => r.station === station && r.learned && !g.ps.knownRecipes.includes(r.id));
    for (const r of rng.shuffle(teach).slice(0, 2)) {
      const sc = createSimple('recipescroll', 1, { recipe: r.id, title: `Recipe: ${r.name}` });
      sc.isNew = false;
      out.push(sc);
    }
  }
  // Every smith keeps a tin of lamp oil; every shop can at least sell oil.
  if (!out.some((x) => x.base === 'lampoil') && ctx.kind !== 'smith') out.push(createSimple('lampoil', rng.int(2, 5)));
  return out;
}

/** Buy `qty` of a stock (or buyback) item. Returns an error message or null. */
export function buy(g: Game, ctx: ShopCtx, st: ShopState, uid: number, qty = 1): string | null {
  const bbIdx = st.buyback.findIndex((b) => b.item.uid === uid);
  if (bbIdx >= 0) {
    const bb = st.buyback[bbIdx];
    if (g.ps.silver < bb.price) return 'You cannot afford that.';
    if (!canAdd(g.ps, bb.item)) return 'Your pack is full.';
    g.ps.silver -= bb.price;
    addItem(g.ps, bb.item);
    st.buyback.splice(bbIdx, 1);
    return null;
  }
  const it = st.stock.find((x) => x.uid === uid);
  if (!it) return 'That is no longer for sale.';
  const n = Math.min(qty, it.qty);
  const price = buyPrice(g, ctx, it) * n;
  if (g.ps.silver < price) return 'You cannot afford that.';
  const bought: Item = n >= it.qty ? it : { ...it, qty: n, uid: newUid() };
  if (!canAdd(g.ps, bought)) return 'Your pack is full.';
  g.ps.silver -= price;
  if (bought === it) st.stock = st.stock.filter((x) => x !== it);
  else it.qty -= n;
  bought.isNew = true;
  addItem(g.ps, bought);
  g.onItemAcquired(bought);
  return null;
}

export function sell(g: Game, ctx: ShopCtx, st: ShopState, uid: number, qty = Infinity): string | null {
  const it = g.ps.inventory.find((x) => x?.uid === uid);
  if (!it) return 'You do not have that.';
  if (it.bound) return 'It will not leave your hand.';
  if (isKeepsake(it)) return 'You should keep that.';
  const unit = sellPrice(g, ctx, it);
  const out = removeItemUid(g.ps, uid, qty);
  if (!out) return 'You do not have that.';
  const price = unit * out.qty;
  g.ps.silver += price;
  out.junk = false;
  st.buyback.unshift({ item: out, price });
  if (st.buyback.length > 12) st.buyback.length = 12;
  return null;
}

export function sellMaterial(g: Game, ctx: ShopCtx, id: string, qty: number): number {
  const have = g.ps.materials[id] ?? 0;
  const n = Math.min(have, qty);
  if (n <= 0) return 0;
  const proto = createSimple(id, 1);
  const price = sellPrice(g, ctx, proto) * n;
  g.ps.materials[id] = have - n;
  if (g.ps.materials[id] <= 0) delete g.ps.materials[id];
  g.ps.silver += price;
  return price;
}

export function isEquipBase(id: string): boolean {
  return id in BASE_BY_ID;
}
