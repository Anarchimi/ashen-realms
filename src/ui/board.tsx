import { useState } from 'preact/hooks';
import { audio } from '../audio/audio';
import { FACTION_BY_ID } from '../sim/factions';
import { itemName } from '../sim/items';
import { questSystem } from '../sim/quests';
import { TILE } from '../world/tilemap';
import { Window } from './menus';
import { bump, closePanel, gameRef, panelData, uiTick } from './store';

/** A settlement's notice board: contracts on offer, and turning in deliveries. */
export function BoardPanel() {
  void uiTick.value;
  const g = gameRef.game!;
  const qs = questSystem();
  const [msg, setMsg] = useState<string | null>(null);
  const d = panelData.value as { settlementId?: number; tx?: number; ty?: number };
  let sid = d.settlementId;
  if (sid === undefined && d.tx !== undefined && d.ty !== undefined) {
    let bd = Infinity;
    for (const s of g.world.macro.settlements) {
      const dd = Math.hypot(s.x - d.tx, s.y - d.ty!);
      if (dd < bd) { bd = dd; sid = s.id; }
    }
  }
  if (!qs || sid === undefined) return null;
  const s = g.world.macro.settlements[sid];
  const board = qs.board(sid);
  const mine = qs.active().filter((q) => q.board === sid);
  const deliverable = mine.filter((q) => q.steps[q.step]?.kind === 'deliver');
  const f = FACTION_BY_ID[s.faction];
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title={`Notice Board — ${s.name}`} width={720}>
        <div class="body scroll" style={{ maxHeight: '74vh' }}>
          <div class="muted small" style={{ marginBottom: '8px' }}>
            Postings are renewed every few days. Contracts pay in silver and in standing with {f?.name ?? 'the town'}. You hold {qs.contractCount()} of 5 contracts.
          </div>
          {deliverable.length > 0 && (
            <div class="posting turnin">
              <div class="row">
                <div class="cn">Deliveries for this board</div>
                <div class="spacer" />
                <button class="btn small primary" onClick={() => {
                  const done = qs.turnInAtBoard(sid!);
                  audio.play(done.length ? 'coins' : 'click');
                  setMsg(done.length ? `Delivered: ${done.map((q) => q.title).join(', ')}` : 'You do not have everything they asked for yet.');
                  bump();
                }}>Hand over</button>
              </div>
              {deliverable.map((q) => <div class="small">{q.steps[q.step].text}</div>)}
            </div>
          )}
          {msg && <div class="small" style={{ color: 'var(--gold2)', margin: '6px 0' }}>{msg}</div>}
          {board.offers.length === 0 && <div class="muted">Nothing new is posted. Come back in a few days.</div>}
          {board.offers.map((q) => {
            const r = q.reward;
            return (
              <div class="posting">
                <div class="row">
                  <div class="cn">{q.title}</div>
                  <div class="spacer" />
                  <button class="btn small primary" disabled={qs.contractCount() >= 5} onClick={() => {
                    const err = qs.accept(sid!, q.id);
                    audio.play('click');
                    setMsg(err ?? `Accepted: ${q.title}`);
                    bump();
                  }}>Accept</button>
                </div>
                <div class="prose small">{q.desc}</div>
                <div class="small reward">
                  Reward: {[r?.silver ? `${r.silver} silver` : '', r?.xp ? `${r.xp} XP` : '', r?.item ? itemName(r.item) : '',
                    ...Object.entries(r?.rep ?? {}).map(([k, v]) => `+${v} ${FACTION_BY_ID[k]?.short ?? k}`)].filter(Boolean).join(' · ')}
                </div>
              </div>
            );
          })}
          {mine.length > 0 && (
            <>
              <h3>Your contracts from this board</h3>
              {mine.map((q) => <div class="small">✦ {q.title} — <span class="muted">{q.steps[q.step]?.text}</span></div>)}
            </>
          )}
          <div class="muted small" style={{ marginTop: '10px' }}>{Math.round(Math.hypot(g.player.x / TILE - s.x, g.player.y / TILE - s.y))} paces from the hearth.</div>
        </div>
      </Window>
    </>
  );
}
