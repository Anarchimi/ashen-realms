import { useState } from 'preact/hooks';
import { audio } from '../audio/audio';
import { Item, simpleDef } from '../sim/items';
import { npcSystem } from '../sim/npcs';
import { buy, buyPrice, sell, sellMaterial, sellPrice } from '../sim/trade';
import { iconUrl } from './icons';
import { protoItem } from './inventory';
import { Window } from './menus';
import { bump, closePanel, gameRef, panelData, uiTick } from './store';
import { ItemTooltip, hideTip, moveTip, showTip } from './tooltip';

/** Buying and selling with a merchant. */
export function TradePanel() {
  void uiTick.value;
  const g = gameRef.game!;
  const npc = g.actorById(panelData.value.npcId as number);
  const sys = npcSystem();
  const info = npc && sys ? sys.info(npc) : null;
  const shop = info && sys ? sys.shop(info) : null;
  const [tab, setTab] = useState<'wares' | 'buyback'>('wares');
  const [side, setSide] = useState<'pack' | 'satchel'>('pack');
  const [msg, setMsg] = useState<string | null>(null);
  if (!npc || !info || !shop) return null;
  const { ctx, st } = shop;
  const ps = g.ps;
  const say = (m: string | null, ok: boolean) => {
    setMsg(m);
    audio.play(ok ? 'coins' : 'click', undefined, undefined, ok ? 0.7 : 0.4);
    hideTip();
    bump();
  };
  const doBuy = (it: Item, all: boolean) => {
    const err = buy(g, ctx, st, it.uid, all ? it.qty : 1);
    say(err, !err);
    if (!err) g.events.emit('ui', { topic: 'inventory' });
  };
  const doSell = (it: Item, all: boolean) => {
    const err = sell(g, ctx, st, it.uid, all ? Infinity : 1);
    say(err, !err);
  };
  const sellJunk = () => {
    let total = 0;
    for (const it of [...ps.inventory]) {
      if (!it?.junk) continue;
      const p = sellPrice(g, ctx, it) * it.qty;
      if (!sell(g, ctx, st, it.uid)) total += p;
    }
    say(total ? `Sold your junk for ${total} silver.` : 'Nothing marked as junk.', total > 0);
  };
  const junkCount = ps.inventory.filter((x) => x?.junk).length;
  const list = tab === 'wares' ? st.stock : st.buyback.map((b) => b.item);
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title={`${npc.name} — ${npc.title ?? 'Merchant'}`} width={940} cls="trade-panel">
        <div class="trade-cols">
          <div>
            <div class="tabs">
              <div class={`tab${tab === 'wares' ? ' on' : ''}`} onClick={() => setTab('wares')}>Wares</div>
              <div class={`tab${tab === 'buyback' ? ' on' : ''}`} onClick={() => setTab('buyback')}>Buy back ({st.buyback.length})</div>
            </div>
            <div class="inv-grid trade-grid">
              {list.map((it) => {
                const price = tab === 'buyback' ? st.buyback.find((b) => b.item === it)!.price : buyPrice(g, ctx, it);
                const afford = ps.silver >= price;
                return (
                  <div class={`islot r-${it.rarity}${afford ? '' : ' bad'}`}
                    onMouseEnter={(e) => showTip(e, <ItemTooltip item={it} game={g} priceLabel={tab === 'buyback' ? 'Buy back for' : it.qty > 1 ? 'Price (each)' : 'Price'} price={price} />)}
                    onMouseMove={moveTip} onMouseLeave={hideTip}
                    onClick={(e) => doBuy(it, e.shiftKey)} onContextMenu={(e) => { e.preventDefault(); doBuy(it, true); }}>
                    <img src={iconUrl(it)} draggable={false} />
                    {it.qty > 1 && <span class="q">{it.qty}</span>}
                    <span class="price">{price}</span>
                  </div>
                );
              })}
              {!list.length && <div class="muted small" style={{ gridColumn: '1 / 9', padding: '12px' }}>{tab === 'wares' ? 'Sold out. Stock returns in a few days.' : 'Nothing to buy back.'}</div>}
            </div>
          </div>
          <div>
            <div class="tabs">
              <div class={`tab${side === 'pack' ? ' on' : ''}`} onClick={() => setSide('pack')}>Your pack</div>
              <div class={`tab${side === 'satchel' ? ' on' : ''}`} onClick={() => setSide('satchel')}>Satchel</div>
              <div class="spacer" />
              <button class="btn small" disabled={!junkCount} onClick={sellJunk}>Sell junk ({junkCount})</button>
            </div>
            {side === 'pack' ? (
              <div class="inv-grid trade-grid">
                {ps.inventory.map((it) => {
                  if (!it) return <div class="islot" />;
                  const price = sellPrice(g, ctx, it);
                  const locked = simpleDef(it)?.kind === 'quest' || !!it.bound;
                  return (
                    <div class={`islot r-${it.rarity}${locked ? ' dimmed' : ''}`}
                      onMouseEnter={(e) => showTip(e, <ItemTooltip item={it} game={g} priceLabel={it.qty > 1 ? 'Sells for (each)' : 'Sells for'} price={price} />)}
                      onMouseMove={moveTip} onMouseLeave={hideTip}
                      onClick={(e) => !locked && doSell(it, !e.shiftKey || it.qty === 1 ? true : false)}
                      onContextMenu={(e) => { e.preventDefault(); if (!locked) doSell(it, true); }}>
                      <img src={iconUrl(it)} draggable={false} />
                      {it.qty > 1 && <span class="q">{it.qty}</span>}
                      {it.junk && <span class="junk">junk</span>}
                      <span class="price sell">{price}</span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div class="inv-grid trade-grid">
                {Object.entries(ps.materials).filter(([, n]) => n > 0).map(([id, n]) => {
                  const proto = protoItem(id);
                  const price = sellPrice(g, ctx, proto);
                  return (
                    <div class="islot"
                      onMouseEnter={(e) => showTip(e, <ItemTooltip item={{ ...proto, qty: n }} game={g} compare={false} priceLabel="Sells for (each)" price={price} />)}
                      onMouseMove={moveTip} onMouseLeave={hideTip}
                      onClick={(e) => { const got = sellMaterial(g, ctx, id, e.shiftKey ? n : 1); say(got ? `Sold for ${got} silver.` : null, got > 0); }}
                      onContextMenu={(e) => { e.preventDefault(); const got = sellMaterial(g, ctx, id, n); say(got ? `Sold ${n} ${simpleDef(proto)?.name} for ${got} silver.` : null, got > 0); }}>
                      <img src={iconUrl(proto)} draggable={false} />
                      <span class="q">{n}</span>
                      <span class="price sell">{price}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        <div class="row" style={{ padding: '6px 16px 12px' }}>
          <span class="silver-big">{ps.silver} silver</span>
          {msg && <span class="small" style={{ color: 'var(--gold2)' }}>{msg}</span>}
          <div class="spacer" />
          <span class="muted small">Click: buy one / sell the stack · Shift-click: buy the stack / sell one · Right-click: the whole stack</span>
        </div>
      </Window>
    </>
  );
}
