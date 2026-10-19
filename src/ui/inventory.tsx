import { useEffect, useRef, useState } from 'preact/hooks';
import { SIMPLE_BY_ID, SLOT_NAMES, Slot } from '../data/items';
import { audio } from '../audio/audio';
import { useItem } from '../sim/consumables';
import { spawnDrop } from '../sim/drops';
import { Item, createSimple, equipBase, isKeepsake, itemName, simpleDef, slotsFor } from '../sim/items';
import { INVENTORY_SIZE, findItem, removeItemUid, sortInventory } from '../sim/player';
import { iconUrl } from './icons';
import { bump, closePanel, gameRef, uiTick, frame } from './store';
import { ItemTooltip, hideTip, moveTip, showTip } from './tooltip';
import { Window } from './menus';

/** Inventory, equipment, belt and satchel. */

type Filter = 'all' | 'weapon' | 'armor' | 'jewel' | 'use' | 'satchel';

const protoCache = new Map<string, Item>();
export function protoItem(id: string): Item {
  let it = protoCache.get(id);
  if (!it) {
    it = createSimple(id, 1);
    it.isNew = false;
    protoCache.set(id, it);
  }
  return it;
}

function matches(it: Item, f: Filter): boolean {
  if (f === 'all') return true;
  const b = equipBase(it);
  const s = simpleDef(it);
  switch (f) {
    case 'weapon': return b?.kind === 'weapon' || b?.kind === 'offhand';
    case 'armor': return b?.kind === 'armor' || b?.kind === 'lantern';
    case 'jewel': return b?.kind === 'accessory';
    case 'use': return !!s && (s.kind === 'consumable' || !!s.use);
    default: return true;
  }
}

const EQ_LAYOUT: (Slot | null)[] = ['ring1', 'head', 'amulet', 'mainhand', 'chest', 'offhand', 'ring2', 'hands', 'lantern', 'belt', 'feet', null];

interface DragState {
  from: { kind: 'inv'; index: number } | { kind: 'eq'; slot: Slot };
  item: Item;
  x: number;
  y: number;
  active: boolean;
  sx: number;
  sy: number;
}

function click(): void {
  audio.play('click', undefined, undefined, 0.5);
}

export function InventoryPanel() {
  void uiTick.value;
  void frame.value;
  const g = gameRef.game!;
  const ps = g.ps;
  const [filter, setFilter] = useState<Filter>('all');
  const [sel, setSel] = useState<number | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;

  const selected = sel !== null ? findItem(ps, sel)?.item ?? null : null;

  const equip = (it: Item, slot?: Slot) => {
    const r = g.equip(it.uid, slot);
    if (!r) click();
    hideTip();
    bump();
  };
  const unequip = (slot: Slot) => {
    g.unequipSlot(slot);
    hideTip();
    bump();
  };
  const use = (it: Item) => {
    if (useItem(g, it)) {
      g.events.emit('ui', { topic: 'inventory' });
      if (!findItem(ps, it.uid)) setSel(null);
    }
    hideTip();
    bump();
  };
  const primary = (it: Item) => {
    if (equipBase(it)) equip(it);
    else if (simpleDef(it)?.use) use(it);
  };
  const drop = (it: Item) => {
    if (it.bound || isKeepsake(it)) return;
    const f = findItem(ps, it.uid);
    if (!f || f.where !== 'inv') return;
    const out = removeItemUid(ps, it.uid);
    if (out) spawnDrop(g, g.player.x + 6, g.player.y + 4, out).playerDropped = true;
    setSel(null);
    hideTip();
    bump();
  };
  const toggleJunk = (it: Item) => {
    if (isKeepsake(it)) return;
    it.junk = !it.junk;
    bump();
  };
  const assignBelt = (it: Item, k: number) => {
    if (k === 0) return;
    ps.belt[k] = it.base;
    click();
    bump();
  };

  // Drag and drop with pointer events (works with the game's own mouse handling).
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const active = d.active || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 5;
      if (active && !d.active) hideTip();
      setDrag({ ...d, x: e.clientX, y: e.clientY, active });
    };
    const onUp = (e: MouseEvent) => {
      const d = dragRef.current;
      setDrag(null);
      if (!d || !d.active) return;
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const target = el?.closest('[data-inv],[data-eq],[data-belt],[data-dropzone]') as HTMLElement | null;
      if (!target) return;
      if (target.dataset.eq) {
        const slot = target.dataset.eq as Slot;
        if (d.from.kind === 'inv' && slotsFor(d.item).includes(slot)) equip(d.item, slot);
      } else if (target.dataset.inv !== undefined) {
        const idx = Number(target.dataset.inv);
        if (d.from.kind === 'inv') {
          const a = d.from.index;
          if (a !== idx) {
            const tmp = ps.inventory[idx];
            ps.inventory[idx] = ps.inventory[a];
            ps.inventory[a] = tmp;
            bump();
          }
        } else if (d.from.kind === 'eq' && !ps.inventory[idx]) {
          const slot = d.from.slot;
          if (g.unequipSlot(slot) === null) {
            // Move it to the exact slot the player dropped it on.
            const now = ps.inventory.findIndex((x) => x?.uid === d.item.uid);
            if (now >= 0 && now !== idx && !ps.inventory[idx]) { ps.inventory[idx] = ps.inventory[now]; ps.inventory[now] = null; }
          }
          bump();
        }
      } else if (target.dataset.belt !== undefined) {
        const k = Number(target.dataset.belt);
        if (d.from.kind === 'inv' && simpleDef(d.item)?.use) assignBelt(d.item, k);
      } else if (target.dataset.dropzone !== undefined && d.from.kind === 'inv') {
        drop(d.item);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
  }, []);

  const startDrag = (e: MouseEvent, from: DragState['from'], item: Item) => {
    if (e.button !== 0) return;
    setDrag({ from, item, x: e.clientX, y: e.clientY, active: false, sx: e.clientX, sy: e.clientY });
  };

  const tipFor = (it: Item) => (e: MouseEvent) => { if (!dragRef.current?.active) showTip(e, <ItemTooltip item={it} game={g} />); };

  const used = ps.inventory.filter(Boolean).length;
  const junk = ps.inventory.filter((x) => x?.junk).length;
  const p = g.player;
  const dr = p.derived.armor / (p.derived.armor + 10 * p.level + 30);
  return (
    <>
      <div class="overlay-dim" onMouseDown={() => closePanel()} />
      <Window title="Inventory" width={900} cls="inv-panel">
        <div class="inv-cols">
          <div class="inv-left">
            <div class="eq-grid">
              {EQ_LAYOUT.map((slot) => {
                if (!slot) return <div class="islot ghost-slot" />;
                const it = ps.equipment[slot];
                return (
                  <div
                    class={`islot eq${it ? ' r-' + it.rarity : ''}${drag?.active && slotsFor(drag.item).includes(slot) ? ' droppable' : ''}`}
                    data-eq={slot}
                    onMouseEnter={it ? tipFor(it) : undefined}
                    onMouseMove={moveTip}
                    onMouseLeave={hideTip}
                    onMouseDown={(e) => it && startDrag(e, { kind: 'eq', slot }, it)}
                    onContextMenu={(e) => { e.preventDefault(); if (it) unequip(slot); }}
                    onDblClick={() => it && unequip(slot)}
                  >
                    {it ? <img src={iconUrl(it)} draggable={false} /> : <span class="slotname">{SLOT_NAMES[slot]}</span>}
                    {it?.bound && <span class="lock">⛓</span>}
                  </div>
                );
              })}
            </div>
            <div class="inv-summary kv">
              <span class="k">Life</span><span>{Math.ceil(p.hp)} / {p.maxHp}</span>
              <span class="k">Armour</span><span>{Math.round(p.derived.armor)} <span class="muted small">({Math.round(dr * 100)}% vs. your level)</span></span>
              <span class="k">Light</span><span>{p.derived.lightRadius.toFixed(1)} · fuel {Math.ceil(ps.fuel)}</span>
              <span class="k">Flask</span><span>{ps.flask.charges}/{g.flaskMax()} · heals {Math.round(ps.flask.heal * 100)}%</span>
              <span class="k">Silver</span><span class="silver">{ps.silver}</span>
            </div>
            <h3>Belt</h3>
            <div class="belt-row">
              {ps.belt.map((id, k) => (
                <div class={`islot${drag?.active && simpleDef(drag.item)?.use && k > 0 ? ' droppable' : ''}`} data-belt={k}
                  title={k === 0 ? 'Ember Flask (fixed)' : id ? `${SIMPLE_BY_ID[id]?.name} — right-click to clear` : 'Drag a consumable here'}
                  onContextMenu={(e) => { e.preventDefault(); if (k > 0) { ps.belt[k] = null; bump(); } }}>
                  {k === 0 ? <span class="slotname" style={{ color: 'var(--ember)' }}>Flask</span> : id ? <img src={iconUrl(protoItem(id))} draggable={false} /> : <span class="slotname">{k + 1}</span>}
                </div>
              ))}
            </div>
          </div>
          <div class="inv-right">
            <div class="tabs">
              {([['all', 'All'], ['weapon', 'Weapons'], ['armor', 'Armour'], ['jewel', 'Jewellery'], ['use', 'Usable'], ['satchel', 'Satchel']] as [Filter, string][]).map(([f, l]) => (
                <div class={`tab${filter === f ? ' on' : ''}`} onClick={() => { click(); setFilter(f); setSel(null); }}>{l}</div>
              ))}
              <div class="spacer" />
              <button class="btn small" title="Sort and stack" onClick={() => { click(); sortInventory(ps); bump(); }}>Sort</button>
            </div>
            {filter === 'satchel' ? <Satchel /> : (
              <div class="inv-grid">
                {ps.inventory.slice(0, INVENTORY_SIZE).map((it, i) => {
                  const show = it && matches(it, filter);
                  return (
                    <div
                      class={`islot${it ? ' r-' + it.rarity : ''}${show ? '' : it ? ' dimmed' : ''}${it && sel === it.uid ? ' sel' : ''}${drag?.active ? ' droppable-soft' : ''}`}
                      data-inv={i}
                      onMouseEnter={it ? tipFor(it) : undefined}
                      onMouseMove={moveTip}
                      onMouseLeave={hideTip}
                      onMouseDown={(e) => { if (it) startDrag(e, { kind: 'inv', index: i }, it); }}
                      onClick={(e) => {
                        if (!it) { setSel(null); return; }
                        if (e.shiftKey) { toggleJunk(it); return; }
                        setSel(sel === it.uid ? null : it.uid);
                        if (it.isNew) { it.isNew = false; bump(); }
                      }}
                      onContextMenu={(e) => { e.preventDefault(); if (it) primary(it); }}
                    >
                      {it && <img src={iconUrl(it)} draggable={false} />}
                      {it && it.qty > 1 && <span class="q">{it.qty}</span>}
                      {it?.isNew && <span class="new" />}
                      {it?.junk && <span class="junk">junk</span>}
                    </div>
                  );
                })}
              </div>
            )}
            <div class="inv-footer row">
              <span class="muted small">{used}/{INVENTORY_SIZE} slots{junk ? ` · ${junk} marked as junk` : ''}</span>
              <div class="spacer" />
              <span class={`dropzone${drag?.active && drag.from.kind === 'inv' ? ' on' : ''}`} data-dropzone="1">Drop here to discard</span>
            </div>
            {selected && filter !== 'satchel' && (
              <div class="inv-actions row">
                <span class={`r-${selected.rarity}`} style={{ marginRight: '6px' }}>{itemName(selected)}</span>
                {equipBase(selected) && <button class="btn small primary" onClick={() => equip(selected)}>Equip</button>}
                {simpleDef(selected)?.use && <button class="btn small primary" onClick={() => use(selected)}>Use</button>}
                {simpleDef(selected)?.use && [1, 2, 3].map((k) => <button class="btn small" onClick={() => assignBelt(selected, k)}>Belt {k + 1}</button>)}
                <button class="btn small" onClick={() => toggleJunk(selected)}>{selected.junk ? 'Unmark junk' : 'Mark junk'}</button>
                <button class="btn small danger" disabled={selected.bound || isKeepsake(selected)} onClick={() => drop(selected)}>Drop</button>
              </div>
            )}
            <div class="muted small" style={{ marginTop: '6px' }}>Right-click: equip / use · Drag onto a slot to equip or onto the belt to assign · Shift-click: mark junk</div>
          </div>
        </div>
      </Window>
      {drag?.active && <img class="drag-ghost" src={iconUrl(drag.item)} style={{ left: `${drag.x - 20}px`, top: `${drag.y - 20}px` }} />}
    </>
  );
}

function Satchel() {
  const g = gameRef.game!;
  const mats = Object.entries(g.ps.materials).filter(([, n]) => n > 0).sort((a, b) => a[0].localeCompare(b[0]));
  if (!mats.length) return <div class="muted" style={{ padding: '20px' }}>Your satchel is empty. Materials you gather and salvage go here and take no pack space.</div>;
  return (
    <div class="inv-grid satchel">
      {mats.map(([id, n]) => {
        const proto = protoItem(id);
        return (
          <div class="islot" onMouseEnter={(e) => showTip(e, <ItemTooltip item={{ ...proto, qty: n }} game={g} compare={false} />)} onMouseMove={moveTip} onMouseLeave={hideTip}>
            <img src={iconUrl(proto)} draggable={false} />
            <span class="q">{n}</span>
          </div>
        );
      })}
    </div>
  );
}
