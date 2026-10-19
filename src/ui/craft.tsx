import { useState } from 'preact/hooks';
import { audio } from '../audio/audio';
import { SIMPLE_BY_ID } from '../data/items';
import { RECIPES, Recipe, STATION_NAMES, Station } from '../data/recipes';
import {
  CLEANSE_COST, Cost, MAX_TEMPER, cleanse, craft, extractCost, extractPower, imbue, imbueCost, knows, maxCraftable, ownedEquipment, recipesFor,
  reforge, reforgeCost, salvage, salvageYield, sigilFits, temper, temperCost,
} from '../sim/crafting';
import { Item, isCursed, itemName } from '../sim/items';
import { countItem } from '../sim/player';
import { iconUrl } from './icons';
import { protoItem } from './inventory';
import { Window } from './menus';
import { bump, closePanel, gameRef, panelData, uiTick } from './store';
import { ItemTooltip, hideTip, moveTip, showTip } from './tooltip';

/** Crafting stations: recipes, and item services at the forge and the Ember Altar. */
type Mode = 'make' | 'temper' | 'salvage' | 'reforge' | 'cleanse' | 'extract' | 'imbue';

function click(ok = true): void {
  audio.play(ok ? 'click' : 'block', undefined, undefined, 0.5);
}

export function CraftPanel() {
  void uiTick.value;
  const g = gameRef.game!;
  const station = (panelData.value.station as Station) ?? 'workbench';
  const modes: Mode[] = station === 'forge' ? ['make', 'temper', 'salvage'] : station === 'altar' ? ['make', 'reforge', 'extract', 'imbue', 'cleanse'] : ['make'];
  const [mode, setMode] = useState<Mode>(panelData.value.npcId !== undefined && station === 'forge' ? 'temper' : 'make');
  const [msg, setMsg] = useState<string | null>(null);
  const done = (err: string | null, ok: string) => {
    setMsg(err ?? ok);
    click(!err);
    hideTip();
    bump();
  };
  const label: Record<Mode, string> = { make: station === 'forge' ? 'Smelt' : station === 'altar' ? 'Transmute' : station === 'cooking' ? 'Cook' : 'Make', temper: 'Temper', salvage: 'Salvage', reforge: 'Reforge', cleanse: 'Cleanse', extract: 'Extract Power', imbue: 'Imbue' };
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title={STATION_NAMES[station]} width={760}>
        {modes.length > 1 && (
          <div class="tabs">
            {modes.map((m) => <div class={`tab${mode === m ? ' on' : ''}`} onClick={() => { click(); setMode(m); setMsg(null); }}>{label[m]}</div>)}
          </div>
        )}
        <div class="body craft-body">
          {mode === 'make' && <Recipes station={station} onDone={done} />}
          {mode === 'temper' && <ItemService title="Temper" hint={`Each step adds damage or armour (+${MAX_TEMPER} at most). Tempering costs the item's own material.`}
            pick={(it) => !!temperCost(it)} cost={temperCost} act={(it) => done(temper(g, it.uid), `Tempered to +${it.upgrade}.`)} />}
          {mode === 'salvage' && <ItemService title="Salvage" hint="Break gear down into materials. Equipped and bound items cannot be salvaged." pick={(it) => !!salvageYield(it).length && !Object.values(g.ps.equipment).includes(it) && !it.bound}
            cost={() => ({ mats: [], silver: 0 })} yields={salvageYield} act={(it) => done(salvage(g, it.uid), `Salvaged ${itemName(it)}.`)} />}
          {mode === 'reforge' && <ItemService title="Reforge" hint="The altar re-rolls every affix, keeping the item's base, rarity, level, temper and echoes." pick={(it) => !!reforgeCost(it)} cost={reforgeCost} act={(it) => done(reforge(g, it.uid), 'Reforged.')} />}
          {mode === 'extract' && <ItemService title="Extract" hint="Draw an exalted item's Power out into an Ember Sigil. The item itself is destroyed. Unequip it first." pick={(it) => !!extractCost(it) && !Object.values(g.ps.equipment).includes(it)} cost={extractCost} act={(it) => done(extractPower(g, it.uid), 'The Power is yours to keep.')} />}
          {mode === 'imbue' && <ImbueService onDone={done} />}
          {mode === 'cleanse' && <ItemService title="Cleanse" hint="Burn a curse out of an item: it stops binding and keeps its other powers." pick={(it) => isCursed(it)} cost={() => CLEANSE_COST} act={(it) => done(cleanse(g, it.uid), 'Cleansed.')} />}
          {msg && <div class="craft-msg">{msg}</div>}
        </div>
      </Window>
    </>
  );
}

function Inputs({ inputs, silver }: { inputs: [string, number][]; silver?: number }) {
  const g = gameRef.game!;
  return (
    <div class="craft-inputs">
      {inputs.map(([id, q]) => {
        const have = countItem(g.ps, id);
        return (
          <div class={`craft-in${have >= q ? '' : ' short'}`} onMouseEnter={(e) => showTip(e, <ItemTooltip item={protoItem(id)} game={g} compare={false} />)} onMouseMove={moveTip} onMouseLeave={hideTip}>
            <img src={iconUrl(protoItem(id))} width={28} height={28} />
            <span>{SIMPLE_BY_ID[id]?.name ?? id}</span>
            <span class="cnt">{have}/{q}</span>
          </div>
        );
      })}
      {!!silver && <div class={`craft-in${g.ps.silver >= silver ? '' : ' short'}`}><span class="silver">{silver} silver</span><span class="cnt">{g.ps.silver}</span></div>}
    </div>
  );
}

function made(r: Recipe, times: number): string {
  return `Made ${SIMPLE_BY_ID[r.out]?.name ?? r.name} ×${r.qty * times}.`;
}

function Recipes({ station, onDone }: { station: Station; onDone: (err: string | null, ok: string) => void }) {
  const g = gameRef.game!;
  const list = recipesFor(station);
  const [sel, setSel] = useState<string>(() => (list.find((r) => maxCraftable(g, r) > 0) ?? list[0])?.id ?? '');
  const r: Recipe | undefined = RECIPES.find((x) => x.id === sel);
  return (
    <div class="craft-cols">
      <div class="craft-list scroll">
        {list.map((x) => {
          const known = knows(g, x);
          const n = maxCraftable(g, x);
          return (
            <div class={`jl-item${sel === x.id ? ' on' : ''}${known ? '' : ' unknown'}`} onClick={() => setSel(x.id)}>
              <img src={iconUrl(protoItem(x.out))} width={20} height={20} style={{ verticalAlign: 'middle', marginRight: '6px', imageRendering: 'pixelated' }} />
              {known ? x.name : `${x.name} (unknown recipe)`}
              {known && n > 0 && <span class="craft-n">×{n}</span>}
            </div>
          );
        })}
      </div>
      {r && (
        <div class="craft-detail">
          <div class="row">
            <img src={iconUrl(protoItem(r.out))} width={40} height={40} style={{ imageRendering: 'pixelated' }} />
            <div>
              <div class="cn">{r.name}{r.qty > 1 ? ` ×${r.qty}` : ''}</div>
              <div class="muted small">{SIMPLE_BY_ID[r.out]?.desc}</div>
            </div>
          </div>
          {!knows(g, r) && <div class="small" style={{ color: 'var(--bad)', margin: '6px 0' }}>You have not learned this recipe. Specialist merchants sell recipe scrolls.</div>}
          <h3>Requires</h3>
          <Inputs inputs={r.inputs} silver={r.silver} />
          <div class="row" style={{ marginTop: '10px', gap: '6px' }}>
            <button class="btn primary" disabled={maxCraftable(g, r) < 1} onClick={() => onDone(craft(g, r, 1), made(r, 1))}>Make one</button>
            <button class="btn" disabled={maxCraftable(g, r) < 5} onClick={() => onDone(craft(g, r, 5), made(r, 5))}>Make five</button>
            <button class="btn" disabled={maxCraftable(g, r) < 2} onClick={() => { const n = maxCraftable(g, r); onDone(craft(g, r, n), made(r, n)); }}>Make all</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Choose an item, then a sigil whose Power it can carry. */
function ImbueService({ onDone }: { onDone: (err: string | null, ok: string) => void }) {
  const g = gameRef.game!;
  const sigils = g.ps.inventory.filter((x): x is Item => !!x && x.base === 'powersigil');
  const items = ownedEquipment(g).filter((it) => !!imbueCost(it) && sigils.some((s) => sigilFits(it, s)));
  const [sel, setSel] = useState<number | null>(null);
  const [sig, setSig] = useState<number | null>(null);
  const it = items.find((x) => x.uid === sel) ?? null;
  const fits = it ? sigils.filter((s) => sigilFits(it, s)) : [];
  const s = fits.find((x) => x.uid === sig) ?? fits[0] ?? null;
  const c = it ? imbueCost(it) : null;
  return (
    <div class="craft-cols">
      <div>
        <div class="muted small" style={{ marginBottom: '6px' }}>Bind an Ember Sigil's Power into a Runed item (it becomes Exalted) or an Exalted one (its old Power is lost).</div>
        {!sigils.length && <div class="muted">You carry no Ember Sigils. Extract one from an exalted item first.</div>}
        {sigils.length > 0 && !items.length && <div class="muted">None of your Runed or Exalted items can carry the Powers you hold.</div>}
        <div class="inv-grid" style={{ gridTemplateColumns: 'repeat(6, 46px)', minHeight: '0' }}>
          {items.map((x) => (
            <div class={`islot r-${x.rarity}${sel === x.uid ? ' sel' : ''}`} onClick={() => { setSel(x.uid); setSig(null); }}
              onMouseEnter={(e) => showTip(e, <ItemTooltip item={x} game={g} compare={false} />)} onMouseMove={moveTip} onMouseLeave={hideTip}>
              <img src={iconUrl(x)} draggable={false} />
            </div>
          ))}
        </div>
      </div>
      <div class="craft-detail">
        {it && c ? (
          <>
            <div class={`cn r-${it.rarity}`}>{itemName(it)}</div>
            <h3>Sigil</h3>
            <div class="inv-grid" style={{ gridTemplateColumns: 'repeat(5, 46px)', minHeight: '0' }}>
              {fits.map((x) => (
                <div class={`islot${s?.uid === x.uid ? ' sel' : ''}`} onClick={() => setSig(x.uid)}
                  onMouseEnter={(e) => showTip(e, <ItemTooltip item={x} game={g} compare={false} />)} onMouseMove={moveTip} onMouseLeave={hideTip}>
                  <img src={iconUrl(x)} draggable={false} />
                </div>
              ))}
            </div>
            <h3>Costs</h3>
            <Inputs inputs={c.mats} silver={c.silver} />
            <button class="btn primary" style={{ marginTop: '10px' }} disabled={!s} onClick={() => s && onDone(imbue(g, it.uid, s.uid), 'The Power takes root.')}>Imbue</button>
          </>
        ) : <div class="muted">Choose an item.</div>}
      </div>
    </div>
  );
}

function ItemService({ title, hint, pick, cost, act, yields }: {
  title: string; hint: string; pick: (it: Item) => boolean; cost: (it: Item) => Cost | null; act: (it: Item) => void; yields?: (it: Item) => [string, number][];
}) {
  const g = gameRef.game!;
  const items = ownedEquipment(g).filter(pick);
  const [sel, setSel] = useState<number | null>(null);
  const it = items.find((x) => x.uid === sel) ?? null;
  const c = it ? cost(it) : null;
  return (
    <div class="craft-cols">
      <div>
        <div class="muted small" style={{ marginBottom: '6px' }}>{hint}</div>
        {!items.length && <div class="muted">Nothing you carry can be worked here.</div>}
        <div class="inv-grid" style={{ gridTemplateColumns: 'repeat(6, 46px)', minHeight: '0' }}>
          {items.map((x) => (
            <div class={`islot r-${x.rarity}${sel === x.uid ? ' sel' : ''}`} onClick={() => setSel(x.uid)}
              onMouseEnter={(e) => showTip(e, <ItemTooltip item={x} game={g} compare={false} />)} onMouseMove={moveTip} onMouseLeave={hideTip}>
              <img src={iconUrl(x)} draggable={false} />
              {x.upgrade > 0 && <span class="q">+{x.upgrade}</span>}
            </div>
          ))}
        </div>
      </div>
      <div class="craft-detail">
        {it ? (
          <>
            <div class={`cn r-${it.rarity}`}>{itemName(it)}</div>
            {yields ? (
              <>
                <h3>Yields</h3>
                <Inputs inputs={yields(it)} />
              </>
            ) : c ? (
              <>
                <h3>Costs</h3>
                <Inputs inputs={c.mats} silver={c.silver} />
              </>
            ) : null}
            <button class="btn primary" style={{ marginTop: '10px' }} onClick={() => act(it)}>{title}</button>
          </>
        ) : <div class="muted">Choose an item.</div>}
      </div>
    </div>
  );
}
