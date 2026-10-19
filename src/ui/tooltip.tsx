import { signal } from '@preact/signals';
import { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { SIMPLE_BY_ID, SLOT_NAMES, Slot, TIER_NAMES } from '../data/items';
import { relicOf } from '../sim/items';
import {
  Item, RARITY_NAMES, affixLines, armorValue, attrReq, baseName, equipBase, itemMods, itemName, itemValue, lanternStats, levelReq,
  powerText, simpleDef, slotsFor, weaponStats,
} from '../sim/items';
import { echoProgress } from '../sim/resonance';
import { StatKey, StatMod, describeMod, emptyStats } from '../sim/stats';
import type { Game } from '../sim/game';
import { ELEMENTS } from '../sim/types';

/**
 * Tooltips: one global floating layer. Components publish content with
 * `showTip` and clear it with `hideTip`.
 */
interface TipState {
  x: number;
  y: number;
  content: ComponentChildren;
  side?: ComponentChildren;
}
export const tip = signal<TipState | null>(null);

export function showTip(e: MouseEvent, content: ComponentChildren, side?: ComponentChildren): void {
  tip.value = { x: e.clientX, y: e.clientY, content, side };
}
export function moveTip(e: MouseEvent): void {
  const t = tip.value;
  if (t) tip.value = { ...t, x: e.clientX, y: e.clientY };
}
export function hideTip(): void {
  tip.value = null;
}

export function TooltipLayer() {
  const t = tip.value;
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    if (!t || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    let x = t.x + 18, y = t.y + 14;
    if (x + r.width > window.innerWidth - 8) x = t.x - r.width - 14;
    if (y + r.height > window.innerHeight - 8) y = Math.max(8, window.innerHeight - r.height - 8);
    if (x < 8) x = 8;
    setPos({ x, y });
  }, [t?.x, t?.y, t?.content]);
  if (!t) return null;
  return (
    <div ref={ref} class="tip-wrap" style={{ left: `${pos.x}px`, top: `${pos.y}px` }}>
      <div class="tooltip">{t.content}</div>
      {t.side && <div class="tooltip side">{t.side}</div>}
    </div>
  );
}

// ------------------------------------------------------------------ item tooltip

const WEIGHT_NAME: Record<string, string> = { light: 'Light', medium: 'Medium', heavy: 'Heavy' };

function kindLabel(it: Item): string {
  const b = equipBase(it);
  if (!b) {
    const s = simpleDef(it);
    return s ? ({ consumable: 'Consumable', material: 'Material', quest: 'Quest Item', key: 'Key', lore: 'Writing', recipe: 'Recipe', misc: 'Curio', ammo: 'Ammunition' } as Record<string, string>)[s.kind] ?? '' : '';
  }
  switch (b.kind) {
    case 'weapon': return `${b.hands === 2 ? 'Two-handed' : 'One-handed'} ${b.name}`;
    case 'armor': return `${WEIGHT_NAME[b.weight]} ${SLOT_NAMES[b.slot]} Armour`;
    case 'offhand': return b.otype === 'tome' ? 'Tome (Off Hand)' : b.otype === 'torch' ? 'Torch (Off Hand)' : 'Shield';
    case 'accessory': return b.slot === 'ring' ? 'Ring' : 'Amulet';
    case 'lantern': return 'Lantern';
  }
}

function dps(it: Item): number {
  const w = weaponStats(it);
  if (!w) return 0;
  return ((w.dmgMin + w.dmgMax) / 2) * w.speed * (1 + (w.crit / 100) * 0.5);
}

/** Sum the unconditional mods of a set of items. */
function modTotals(items: (Item | null)[]): Record<StatKey, number> {
  const s = emptyStats();
  for (const it of items) {
    if (!it) continue;
    for (const m of itemMods(it).mods) s[m.stat] += m.value;
  }
  return s;
}

export function ItemTooltip({ item, game, compare = true, priceLabel, price }: { item: Item; game: Game | null; compare?: boolean; priceLabel?: string; price?: number }) {
  const b = equipBase(item);
  const ps = game?.ps;
  const relic = relicOf(item);
  const lines = affixLines(item);
  const powerLines = lines.filter((l) => l.kind === 'power');
  const otherLines = lines.filter((l) => l.kind !== 'power');
  const w = weaponStats(item);
  const arm = armorValue(item);
  const lan = lanternStats(item);
  const req = levelReq(item);
  // Attributes start at 10, so only requirements above that are worth showing.
  const areq = Object.fromEntries(Object.entries(attrReq(item)).filter(([k, v]) => (v ?? 0) > 10 || (ps && ps.attrs[k as 'might'] < (v ?? 0))));
  const simple = simpleDef(item);
  const ep = echoProgress(item);
  return (
    <div>
      <div class={`nm r-${simple?.kind === 'quest' ? 'quest' : item.rarity}`}>{itemName(item)}{item.qty > 1 ? ` ×${item.qty}` : ''}</div>
      <div class="bn">
        {kindLabel(item)}
        {b && <> · <span class={`r-${item.rarity}`}>{RARITY_NAMES[item.rarity]}</span> · iLvl {item.ilvl}</>}
      </div>
      {b && itemName(item) !== baseName(item) && <div class="bn" style={{ marginTop: '-4px' }}>{baseName(item)} · tier {item.tier + 1} {TIER_NAMES[b.family][item.tier].toLowerCase()}</div>}
      {w && b?.kind === 'weapon' && (
        <div class="main">
          <div><b>{w.dmgMin}–{w.dmgMax}</b> {b.element ? cap(b.element) : 'Physical'} Damage</div>
          <div>{w.speed.toFixed(2)} attacks per second · {w.crit}% critical chance</div>
          <div class="muted small">≈ {dps(item).toFixed(1)} damage per second · reach {w.reach}</div>
        </div>
      )}
      {arm > 0 && <div class="main"><b>{arm}</b> Armour{b?.kind === 'armor' ? ` · ${WEIGHT_NAME[b.weight]}` : ''}</div>}
      {b?.kind === 'offhand' && b.block > 0 && <div class="main">Blocks {Math.round(b.block * 100)}% of damage · parry window {b.parry.toFixed(2)}s</div>}
      {lan && (
        <div class="main">
          <div>Light radius <b>{lan.radius.toFixed(1)}</b></div>
          <div>Burns {lan.burn.toFixed(1)} fuel per hour · Flare ×{lan.flare.toFixed(2)}</div>
          <div class="muted small">Glare ×{lan.glare.toFixed(2)} — {lan.glare < 1.5 ? 'subtle; little extra attention' : lan.glare > 2 ? 'blazing; seen from afar' : 'enemies notice you from farther away'}</div>
        </div>
      )}
      {simple && <div class="main" style={{ whiteSpace: 'pre-wrap' }}>{simple.desc}</div>}
      {typeof item.data?.power === 'string' && <div class="pow">◆ {powerText(item.data.power, (item.data.vals as number[]) ?? [])}</div>}
      {powerLines.length > 0 && <div class="sep" />}
      {powerLines.map((l) => <div class="pow">◆ {l.text}</div>)}
      {otherLines.length > 0 && <div class="sep" />}
      {otherLines.map((l) => (
        <div class={l.kind === 'implicit' ? 'imp' : l.kind === 'effect' ? 'eff' : l.kind === 'cond' ? 'cnd' : l.kind === 'curse' ? 'cur' : l.kind === 'relic' ? 'rel' : l.kind === 'echo' ? 'echo' : 'aff'}>{l.text}</div>
      ))}
      {relic && (
        <>
          <div class="sep" />
          {item.dormant !== undefined
            ? <div class="trial">Dormant. Trial: {relic.trial.text} ({Math.floor(item.dormant)}/{relic.trial.goal})<div class="muted small">Its power awakens when the trial is complete. It must be equipped.</div></div>
            : <div class="rel">{relic.powerText}</div>}
        </>
      )}
      {ep && <div class="muted small" style={{ marginTop: '4px' }}>Resonance: {ep.have}/{ep.next} {ep.label} until its next Echo</div>}
      {item.bound && <div class="cur" style={{ marginTop: '4px' }}>Bound — cannot be removed until cleansed at an Ember Altar.</div>}
      {b && (req > 1 || Object.keys(areq).length > 0) && (
        <div style={{ marginTop: '6px' }}>
          {req > 1 && <div class={`req${ps && ps.level < req ? ' bad' : ''}`}>Requires Level {req}</div>}
          {Object.entries(areq).map(([k, v]) => <div class={`req${ps && ps.attrs[k as 'might'] < (v ?? 0) ? ' bad' : ''}`}>Requires {v} {cap(k)}{ps && ps.attrs[k as 'might'] < (v ?? 0) ? ' (damage reduced)' : ''}</div>)}
        </div>
      )}
      {(relic?.lore || b?.desc) && <div class="flav">{relic?.lore ?? b?.desc}</div>}
      <div class="val"><span>{priceLabel ?? 'Value'}</span><span>{price ?? itemValue(item)} silver</span></div>
      {compare && game && b && <CompareBlock item={item} game={game} />}
    </div>
  );
}

/** Differences against what is currently equipped in the slot(s) this item would take. */
function CompareBlock({ item, game }: { item: Item; game: Game }) {
  const ps = game.ps;
  const slots = slotsFor(item);
  if (!slots.length) return null;
  if (slots.some((s) => ps.equipment[s]?.uid === item.uid)) return <div class="cmp muted">Equipped</div>;
  // Rings: compare against the weaker-looking ring (the empty one first).
  let slot: Slot = slots[0];
  if (slots.length > 1) slot = slots.find((s) => !ps.equipment[s]) ?? slots[0];
  const cur = ps.equipment[slot];
  const after = modTotals([item]);
  const before = modTotals([cur]);
  const diffs: StatMod[] = [];
  for (const k of Object.keys(after) as StatKey[]) {
    const d = after[k] - before[k];
    if (Math.abs(d) < 0.01 || k.endsWith('_max')) continue;
    if (k === 'armor') continue;
    diffs.push({ stat: k, value: d });
  }
  const arm = armorValue(item) - (cur ? armorValue(cur) : 0);
  const d = dps(item) - (cur ? dps(cur) : 0);
  const lr = (lanternStats(item)?.radius ?? 0) - (cur ? lanternStats(cur)?.radius ?? 0 : 0);
  return (
    <div class="cmp">
      <div class="sep" />
      <div class="muted small">{cur ? `Compared with ${itemName(cur)}:` : `${SLOT_NAMES[slot]} slot is empty:`}</div>
      {Math.abs(d) > 0.05 && <div class={d > 0 ? 'up' : 'dn'}>{d > 0 ? '▲' : '▼'} {d > 0 ? '+' : ''}{d.toFixed(1)} damage per second</div>}
      {arm !== 0 && <div class={arm > 0 ? 'up' : 'dn'}>{arm > 0 ? '▲' : '▼'} {arm > 0 ? '+' : ''}{arm} Armour</div>}
      {Math.abs(lr) > 0.01 && <div class={lr > 0 ? 'up' : 'dn'}>{lr > 0 ? '▲' : '▼'} {lr > 0 ? '+' : ''}{lr.toFixed(1)} Light radius</div>}
      {diffs.slice(0, 10).map((m) => {
        const text = describeMod(m) || `${m.stat} ${m.value.toFixed(1)}`;
        const good = goodWhenPositive(m.stat) ? m.value > 0 : m.value < 0;
        return <div class={good ? 'up' : 'dn'}>{good ? '▲' : '▼'} {text}</div>;
      })}
      {diffs.length > 10 && <div class="muted small">…and {diffs.length - 10} more</div>}
      {!cur && diffs.length === 0 && Math.abs(d) < 0.05 && arm === 0 && <div class="up">▲ Fills an empty slot</div>}
    </div>
  );
}

function goodWhenPositive(stat: StatKey): boolean {
  return stat !== 'damageTakenPct';
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function simpleName(id: string): string {
  return SIMPLE_BY_ID[id]?.name ?? id;
}

export { ELEMENTS };
