import { useState } from 'preact/hooks';
import { LINEAGE_BY_ID, ORIGIN_BY_ID } from '../data/origins';
import { OATHS } from '../data/oaths';
import { PATHS, TALENTS, TIER_REQ, TalentDef, pathPoints } from '../data/paths';
import { audio } from '../audio/audio';
import { FACTIONS, repTier } from '../sim/factions';
import { xpToNext } from '../sim/player';
import {
  assignAbility, atone, atoneCost, canLearn, learnTalent, swearOath,
} from '../sim/progression';
import { ATTRIBUTES, ELEMENTS } from '../sim/types';
import { abilityIconUrl } from './abilityicons';
import { abilityCost } from '../sim/abilities';
import { fmtTime } from './screens';
import { bump, closePanel, frame, gameRef, panelData, uiTick } from './store';
import { hideTip, moveTip, showTip } from './tooltip';
import { Window } from './menus';

function click(): void {
  audio.play('click', undefined, undefined, 0.5);
}

const ATTR_INFO: Record<string, { name: string; desc: string }> = {
  might: { name: 'Might', desc: '+2% melee damage, +1% physical damage and +0.6 poise per point. Heavy weapons require it.' },
  finesse: { name: 'Finesse', desc: '+0.25% critical chance, +0.6% attack speed and +2% ranged damage per point. Light blades and bows require it.' },
  vigor: { name: 'Vigor', desc: '+7 Life, +2 Stamina and a little Life regeneration per point.' },
  arcana: { name: 'Arcana', desc: '+2.5% spell damage, +3 Will and Will regeneration per point. Staves and wands require it.' },
  resolve: { name: 'Resolve', desc: '+1.5% Dread resistance, +1% ailment resistance, +0.5% Gloam resistance and a little light radius per point.' },
};

const EL_NAME: Record<string, string> = { physical: 'Physical', fire: 'Fire', frost: 'Frost', storm: 'Storm', venom: 'Venom', radiance: 'Radiance', gloam: 'Gloam' };

export function CharacterPanel() {
  void uiTick.value;
  void frame.value;
  const g = gameRef.game!;
  const ps = g.ps, p = g.player, d = p.derived, s = p.stats;
  const lin = LINEAGE_BY_ID[ps.lineage], org = ORIGIN_BY_ID[ps.origin];
  const dr = d.armor / (d.armor + 10 * p.level + 30);
  const line = (k: string, v: string, title?: string) => <div class="statline" title={title}><span>{k}</span><span>{v}</span></div>;
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title={ps.name} width={860}>
        <div class="char-cols">
          <div class="char-col">
            <div class="muted small">{lin?.name} · {org?.name} · Level {ps.level}</div>
            <div class="bar xp" style={{ height: '6px', marginTop: '6px' }}><div class="fill" style={{ width: `${(ps.xp / xpToNext(ps.level)) * 100}%` }} /></div>
            <div class="muted small">{ps.xp} / {xpToNext(ps.level)} experience</div>
            <h3>Attributes {ps.attrPoints > 0 && <span class="pts">{ps.attrPoints} to spend</span>}</h3>
            {ATTRIBUTES.map((a) => (
              <div class="attr-row" onMouseEnter={(e) => showTip(e, <div><div class="nm">{ATTR_INFO[a].name}</div><div class="main">{ATTR_INFO[a].desc}</div></div>)} onMouseMove={moveTip} onMouseLeave={hideTip}>
                <span class="an">{ATTR_INFO[a].name}</span>
                <span class="av">{ps.attrs[a]}</span>
                <button class="btn small" disabled={ps.attrPoints <= 0} onClick={() => { click(); g.spendAttribute(a); bump(); }}>+</button>
              </div>
            ))}
            <h3>Origin</h3>
            <div class="small muted" style={{ lineHeight: 1.45 }}>{lin?.perk}<br />{org?.perk}</div>
            <h3>Record</h3>
            {line('Foes slain', String(ps.stats.kills))}
            {line('Deaths', String(ps.stats.deaths))}
            {line('Places discovered', String(ps.discovered.length))}
            {line('Containers opened', String(ps.stats.chests))}
            {line('Time on the road', fmtTime(ps.stats.playTime))}
            {line('Days survived', String(g.time.day))}
          </div>
          <div class="char-col">
            <h3>Vitals</h3>
            {line('Life', `${Math.ceil(p.hp)} / ${p.maxHp}`)}
            {line('Life regeneration', `${d.lifeRegen.toFixed(1)} /s`)}
            {line('Stamina', `${Math.floor(p.stamina)} / ${p.maxStamina} (+${d.staminaRegen.toFixed(0)}/s)`)}
            {line('Will', `${Math.floor(p.will)} / ${p.maxWill} (+${d.willRegen.toFixed(1)}/s)`)}
            {line('Poise', String(Math.round(s.poise)), 'Resistance to being staggered.')}
            <h3>Offence</h3>
            {line('Damage', `+${Math.round(s.dmgPct)}%`)}
            {line('Melee / Ranged / Spell', `+${Math.round(s.meleePct)}% / +${Math.round(s.rangedPct)}% / +${Math.round(s.spellPct)}%`)}
            {line('Attack speed', `${Math.round(d.attackSpeed * 100)}%`)}
            {line('Cast speed', `${Math.round(d.castSpeed * 100)}%`)}
            {line('Critical chance', `${(d.critChance * 100).toFixed(1)}%`)}
            {line('Critical damage', `${Math.round(d.critMult * 100)}%`)}
            {line('Ailment chance', `+${Math.round(s.statusChance)}%`)}
            {line('Cooldowns', `${Math.round((1 - d.cooldownMult) * 100)}% faster`)}
            {s.lifeSteal > 0 && line('Life leech', `${s.lifeSteal.toFixed(1)}%`)}
            {(p.data.reqPenalty ?? 0) > 0 && <div class="small" style={{ color: 'var(--bad)' }}>Weapon requirements unmet: −{Math.min(60, p.data.reqPenalty * 5)}% damage</div>}
          </div>
          <div class="char-col">
            <h3>Defence</h3>
            {line('Armour', `${Math.round(d.armor)} (${Math.round(dr * 100)}% physical reduction)`, 'Against an attacker of your level.')}
            {ELEMENTS.filter((e) => e !== 'physical').map((e) => line(`${EL_NAME[e]} resistance`, `${Math.round(d.resist[e] * 100)}%`))}
            {line('Ailment resistance', `${Math.round(d.statusResist * 100)}%`)}
            {line('Block reduction', `+${Math.round(s.blockPct)}%`)}
            <h3>The Dark</h3>
            {line('Light radius', d.lightRadius.toFixed(1))}
            {line('Dread', `${Math.floor(ps.dread)} / 100`)}
            {line('Dread resistance', `${Math.round(d.dreadResist * 100)}%`)}
            {line('Stealth', `${Math.round((1 - d.stealth) * 100)}%`)}
            {line('Move speed', `${Math.round(d.moveSpeed * 100)}%`)}
            <h3>Standing</h3>
            {FACTIONS.filter((f) => f.rep).map((f) => {
              const r = ps.rep[f.id] ?? f.defaultRep;
              const tier = repTier(r);
              return (
                <div class="statline" onMouseEnter={(e) => showTip(e, <div><div class="nm" style={{ color: f.color }}>{f.name}</div><div class="main">{f.desc}</div></div>)} onMouseMove={moveTip} onMouseLeave={hideTip}>
                  <span style={{ color: f.color }}>{f.short}</span>
                  <span class={`rep-${tier.toLowerCase()}`}>{tier} ({Math.round(r)})</span>
                </div>
              );
            })}
          </div>
        </div>
      </Window>
    </>
  );
}

// ------------------------------------------------------------------ paths

/** Reads the live rank, so the tip updates the moment a point is spent under the cursor. */
function TalentTip({ t }: { t: TalentDef }) {
  void uiTick.value;
  const rank = gameRef.game?.ps.talents[t.id] ?? 0;
  return (
    <div>
      <div class="nm" style={{ color: PATHS.find((p) => p.id === t.path)?.color }}>{t.name}</div>
      <div class="bn">{t.kind === 'active' ? 'Ability' : 'Passive'} · Tier {t.tier} · Rank {rank}/{t.maxRank}</div>
      <div class="main">{t.desc}</div>
      {t.kind === 'active' && <div class="muted small" style={{ marginTop: '4px' }}>{Math.round(abilityCost(gameRef.game!, t))} {t.resource ?? 'will'} · {t.cooldown ?? 0}s cooldown{t.needs ? ` · needs ${t.needs}` : ''}</div>}
      <div class="sep" />
      {t.ranks.map((r, i) => <div class={i < rank ? 'aff' : 'muted small'}>{i + 1}. {r}</div>)}
      {t.tier > 1 && <div class="req">Requires {TIER_REQ[t.tier]} points in this Path</div>}
    </div>
  );
}

export function SkillsPanel() {
  void uiTick.value;
  const g = gameRef.game!;
  const ps = g.ps;
  const [path, setPath] = useState<string>(() => {
    let best = PATHS[0].id, n = -1;
    for (const p of PATHS) { const k = pathPoints(ps.talents, p.id); if (k > n) { n = k; best = p.id; } }
    return best;
  });
  const [pick, setPick] = useState<string | null>(null);
  const pdef = PATHS.find((p) => p.id === path)!;
  const pts = pathPoints(ps.talents, path);
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title="Paths" width={880}>
        <div class="tabs paths-tabs">
          {PATHS.map((p) => (
            <div class={`tab${p.id === path ? ' on' : ''}`} style={{ color: p.id === path ? p.color : undefined }} onClick={() => { click(); setPath(p.id); }}>
              {p.name} <span class="muted small">{pathPoints(ps.talents, p.id) || ''}</span>
            </div>
          ))}
        </div>
        <div class="body">
          <div class="row">
            <div class="prose small" style={{ color: pdef.color }}>{pdef.desc}</div>
            <div class="spacer" />
            <div class="pts">{ps.talentPoints} talent point{ps.talentPoints === 1 ? '' : 's'}</div>
          </div>
          <div class="talent-tiers">
            {[1, 2, 3].map((tier) => (
              <div class={`talent-tier${pts < TIER_REQ[tier] ? ' locked' : ''}`}>
                <div class="tier-label">Tier {tier}{TIER_REQ[tier] ? <span class="muted small"> · {TIER_REQ[tier]} points</span> : ''}</div>
                <div class="talent-row">
                  {TALENTS.filter((t) => t.path === path && t.tier === tier).map((t) => {
                    const rank = ps.talents[t.id] ?? 0;
                    const why = canLearn(g, t.id);
                    return (
                      <div class={`talent${rank ? ' learned' : ''}${pick === t.id ? ' sel' : ''}`}
                        onMouseEnter={(e) => showTip(e, <TalentTip t={t} />)} onMouseMove={moveTip} onMouseLeave={hideTip}>
                        <img src={abilityIconUrl(t.id)} width={48} height={48} class={t.kind} onClick={() => { if (t.kind === 'active' && rank) { click(); setPick(pick === t.id ? null : t.id); } }} />
                        <div class="tn">{t.name}</div>
                        <div class="tr">{rank}/{t.maxRank}</div>
                        <button class="btn small" disabled={!!why} title={why === 'tier' ? 'Spend more points in this Path first.' : why === 'points' ? 'No talent points.' : why === 'max' ? 'Mastered.' : ''}
                          onClick={() => { if (learnTalent(g, t.id)) { bump(); } }}>{rank ? 'Rank up' : 'Learn'}</button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <h3>Ability slots</h3>
          <div class="row" style={{ gap: '6px' }}>
            {ps.abilitySlots.map((id, k) => (
              <div class={`islot${pick ? ' droppable' : ''}`} title={pick ? 'Assign here' : id ? 'Right-click to clear' : 'Learn an ability, click it, then click a slot'}
                onClick={() => { if (pick) { assignAbility(g, k, pick); setPick(null); click(); bump(); } }}
                onContextMenu={(e) => { e.preventDefault(); assignAbility(g, k, null); bump(); }}>
                {id ? <img src={abilityIconUrl(id)} width={40} height={40} /> : <span class="slotname">{['Q', 'E', 'R', 'T'][k]}</span>}
              </div>
            ))}
            <span class="muted small" style={{ marginLeft: '8px' }}>{pick ? 'Click a slot to assign.' : 'Click a learned ability, then a slot, to assign it.'}</span>
          </div>
        </div>
      </Window>
    </>
  );
}

// ------------------------------------------------------------------ oaths

export function OathsPanel() {
  void uiTick.value;
  const g = gameRef.game!;
  const ps = g.ps;
  const atStone = panelData.value.tx !== undefined;
  const [msg, setMsg] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const active = ps.oaths.filter((o) => !o.broken);
  const broken = g.player.hasStatus('oathbroken');
  const cost = atoneCost(g);
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title={atStone ? 'The Oathstone' : 'Oaths'} width={760}>
        <div class="body scroll" style={{ maxHeight: '74vh' }}>
          <div class="prose small muted">
            {atStone ? 'The stone is cold and carved with a thousand vows. Kneel, and be heard.' : 'Oaths are sworn and renounced at Oathstones.'} You may keep {ps.oathSlots} oath{ps.oathSlots > 1 ? 's' : ''} (another every ten levels).
          </div>
          {broken && (
            <div class="oath-broken">
              <b>Oathbroken.</b> A cold hand rests on your neck: your power is diminished until you atone.
              {atStone && (
                <div class="row" style={{ marginTop: '6px', gap: '6px' }}>
                  <button class="btn small" disabled={ps.silver < cost.silver} onClick={() => { if (atone(g, false)) { setMsg('Forgiven.'); bump(); } }}>Atone ({cost.silver} silver)</button>
                  <button class="btn small" disabled={(ps.materials.emberstone ?? 0) < 1} onClick={() => { if (atone(g, true)) { setMsg('Forgiven.'); bump(); } }}>Atone (1 emberstone)</button>
                </div>
              )}
            </div>
          )}
          {msg && <div class="small" style={{ color: 'var(--gold2)', margin: '6px 0' }}>{msg}</div>}
          {OATHS.map((o) => {
            const sworn = active.some((x) => x.id === o.id);
            return (
              <div class={`oath${sworn ? ' sworn' : ''}`}>
                <div class="row">
                  <div class="cn">{o.name}</div>
                  <div class="muted small" style={{ fontStyle: 'italic' }}>“{o.vow}”</div>
                  <div class="spacer" />
                  {sworn && <span class="tag">Sworn</span>}
                  {atStone && !sworn && <button class="btn small primary" onClick={() => { const r = swearOath(g, o.id); setMsg(r ?? `You swear the ${o.name}.`); bump(); }}>Swear</button>}
                  {atStone && sworn && (confirm === o.id
                    ? <><button class="btn small danger" onClick={() => { renounce(o.id); setConfirm(null); setMsg('You renounce your vow. The stone remembers.'); }}>Renounce?</button><button class="btn small" onClick={() => setConfirm(null)}>No</button></>
                    : <button class="btn small" onClick={() => setConfirm(o.id)}>Renounce</button>)}
                </div>
                <div class="small"><span class="up">Boon:</span> {o.boon}</div>
                <div class="small"><span class="dn">Restriction:</span> {o.restriction} <span class="muted">({o.breaks === 'forbid' ? 'the act is refused' : 'neglect breaks it'})</span></div>
                {sworn && <div class="flav small">{o.lore}</div>}
              </div>
            );
          })}
        </div>
      </Window>
    </>
  );

  function renounce(id: string): void {
    // Renouncing at a stone is clean; breaking a vow elsewhere curses you.
    g.ps.oaths = g.ps.oaths.filter((x) => x.id !== id);
    g.player.statsDirty = true;
    g.events.emit('sound', { id: 'oathbreak' });
    bump();
  }
}
