import { useState } from 'preact/hooks';
import { audio } from '../audio/audio';
import { Item } from '../sim/items';
import { INVENTORY_SIZE, STASH_SIZE, sortInventory } from '../sim/player';
import { canStash, sortIntoStash, sortStash, stashItem, stashSlots, unstashItem } from '../sim/stash';
import { iconUrl } from './icons';
import { Window } from './menus';
import { bump, closePanel, gameRef, uiTick } from './store';
import { ItemTooltip, hideTip, moveTip, showTip } from './tooltip';

/** The stash kept at the inns: click an item to move it across. */
export function StashPanel() {
  void uiTick.value;
  const g = gameRef.game!;
  const ps = g.ps;
  const [msg, setMsg] = useState<string | null>(null);
  const stash = stashSlots(ps);
  const done = (err: string | null) => {
    setMsg(err);
    audio.play('click', undefined, undefined, err ? 0.3 : 0.5);
    hideTip();
    bump();
  };
  const cell = (it: Item | null, k: number, onClick: (it: Item) => void, dim = false) => (
    <div key={k} class={`islot${it ? ' r-' + it.rarity : ''}${dim ? ' dimmed' : ''}`}
      onMouseEnter={it ? (e) => showTip(e, <ItemTooltip item={it} game={g} />) : undefined}
      onMouseMove={moveTip} onMouseLeave={hideTip}
      onClick={() => it && onClick(it)}>
      {it && <img src={iconUrl(it)} draggable={false} />}
      {it && it.qty > 1 && <span class="q">{it.qty}</span>}
    </div>
  );
  const putAway = () => {
    const n = sortIntoStash(g);
    done(n ? null : 'Nothing to put away.');
    if (n) setMsg(`Put away ${n} item${n > 1 ? 's' : ''}.`);
  };
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title="Your Stash" width={940} cls="trade-panel">
        <div class="trade-cols">
          <div>
            <div class="tabs">
              <div class="tab on">Stash ({stash.filter(Boolean).length}/{STASH_SIZE})</div>
              <div class="spacer" />
              <button class="btn small" onClick={() => { sortStash(ps); done(null); }}>Sort</button>
            </div>
            <div class="inv-grid trade-grid">
              {stash.map((it, k) => cell(it, k, (x) => done(unstashItem(g, x.uid))))}
            </div>
          </div>
          <div>
            <div class="tabs">
              <div class="tab on">Pack ({ps.inventory.filter(Boolean).length}/{INVENTORY_SIZE})</div>
              <div class="spacer" />
              <button class="btn small" onClick={() => { sortInventory(ps); done(null); }}>Sort</button>
              <button class="btn small primary" title="Gear you are not wearing, trophies, sigils, maps and recipes" onClick={putAway}>Put away</button>
            </div>
            <div class="inv-grid trade-grid">
              {ps.inventory.slice(0, INVENTORY_SIZE).map((it, k) => cell(it, k, (x) => done(stashItem(g, x.uid)), !!it && !canStash(it)))}
            </div>
          </div>
        </div>
        <div class="row" style={{ padding: '6px 16px 12px' }}>
          {msg && <span class="small" style={{ color: 'var(--gold2)' }}>{msg}</span>}
          <div class="spacer" />
          <span class="muted small">Click an item to move it across · one stash, kept for you at every inn · quest items and keys stay in your pack</span>
        </div>
      </Window>
    </>
  );
}
