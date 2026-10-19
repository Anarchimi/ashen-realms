import { useState } from 'preact/hooks';
import { CREATURES } from '../data/creatures';
import { LORE, LORE_BY_ID } from '../data/lore';
import { RELICS } from '../data/relics';
import { audio } from '../audio/audio';
import type { QuestView } from '../sim/game';
import { bump, closePanel, gameRef, uiTick } from './store';
import { Window } from './menus';

function click(): void {
  audio.play('click', undefined, undefined, 0.5);
}

type Tab = 'quests' | 'lore' | 'relics' | 'bestiary';

export function JournalPanel() {
  void uiTick.value;
  const g = gameRef.game!;
  const [tab, setTab] = useState<Tab>('quests');
  const [loreSel, setLoreSel] = useState<string | null>(null);
  const [questSel, setQuestSel] = useState<string | null>(null);
  const quests: QuestView[] = g.questLog ? g.questLog() : [];
  const active = quests.filter((q) => q.status === 'active');
  const done = quests.filter((q) => q.status !== 'active');
  const q = quests.find((x) => x.id === questSel) ?? active[0] ?? null;
  const read = g.ps.loreRead.map((id) => LORE_BY_ID[id]).filter(Boolean);
  const entry = loreSel ? LORE_BY_ID[loreSel] : null;
  return (
    <>
      <div class="overlay-dim" onClick={closePanel} />
      <Window title="Journal" width={860}>
        <div class="tabs">
          {([['quests', `Quests (${active.length})`], ['lore', `Lore (${read.length}/${LORE.length})`], ['relics', 'Relics'], ['bestiary', 'Bestiary']] as [Tab, string][]).map(([t, l]) => (
            <div class={`tab${tab === t ? ' on' : ''}`} onClick={() => { click(); setTab(t); }}>{l}</div>
          ))}
        </div>
        <div class="journal-body">
          {tab === 'quests' && (
            <>
              <div class="journal-list scroll">
                {active.length === 0 && <div class="muted small">No active quests.</div>}
                {active.map((x) => (
                  <div class={`jl-item${q?.id === x.id ? ' on' : ''}`} onClick={() => setQuestSel(x.id)}>
                    <span class={`qk qk-${x.kind}`}>{x.kind === 'main' ? '◆' : x.kind === 'contract' ? '✦' : '◇'}</span> {x.title}
                    {x.tracked && <span class="muted small"> · tracked</span>}
                  </div>
                ))}
                {done.length > 0 && <h3>Concluded</h3>}
                {done.map((x) => <div class={`jl-item done${q?.id === x.id ? ' on' : ''}`} onClick={() => setQuestSel(x.id)}>{x.title} <span class="muted small">{x.status === 'failed' ? '(failed)' : ''}</span></div>)}
              </div>
              <div class="journal-page scroll">
                {q ? (
                  <>
                    <h3 style={{ marginTop: 0 }}>{q.title}</h3>
                    {q.giver && <div class="muted small">{q.giver}</div>}
                    <div class="prose small" style={{ margin: '8px 0' }}>{q.desc}</div>
                    {q.steps.map((s) => <div class={`qstep${s.done ? ' done' : ''}`}>{s.done ? '✓' : '•'} {s.text}</div>)}
                    {q.reward && <div class="small" style={{ marginTop: '8px', color: 'var(--gold)' }}>Reward: {q.reward}</div>}
                    {q.status === 'active' && g.trackQuest && (
                      <button class="btn small" style={{ marginTop: '10px' }} onClick={() => { g.trackQuest!(q.id); bump(); }}>{q.tracked ? 'Tracking' : 'Track on compass'}</button>
                    )}
                  </>
                ) : <div class="muted">Your journal is empty.</div>}
              </div>
            </>
          )}
          {tab === 'lore' && (
            <>
              <div class="journal-list scroll">
                {read.length === 0 && <div class="muted small">You have read nothing worth keeping yet. Notes, books, gravestones and monuments are everywhere.</div>}
                {(['journal', 'book', 'letter', 'note', 'inscription'] as const).map((k) => {
                  const list = read.filter((e) => e.kind === k);
                  if (!list.length) return null;
                  return (
                    <>
                      <h3>{({ journal: 'Journals', book: 'Books', letter: 'Letters', note: 'Notes', inscription: 'Inscriptions' })[k]}</h3>
                      {list.map((e) => <div class={`jl-item${loreSel === e.id ? ' on' : ''}`} onClick={() => setLoreSel(e.id)}>{e.title}</div>)}
                    </>
                  );
                })}
              </div>
              <div class="journal-page scroll">
                {entry ? (
                  <>
                    <h3 style={{ marginTop: 0 }}>{entry.title}</h3>
                    <div class={`prose${entry.kind === 'book' ? ' book' : ''}`}>{entry.text}</div>
                  </>
                ) : <div class="muted">Select an entry to read it again.</div>}
              </div>
            </>
          )}
          {tab === 'relics' && (
            <div class="journal-page full scroll">
              <div class="muted small" style={{ marginBottom: '8px' }}>{g.ps.foundRelics.length} of {RELICS.length} relics found. Relics drop Dormant; equip one and complete its trial to awaken it.</div>
              {RELICS.map((r) => {
                const found = g.ps.foundRelics.includes(r.id);
                return (
                  <div class={`relic-row${found ? '' : ' unknown'}`}>
                    <div class="r-relic">{found ? r.name : '???'}</div>
                    {found ? <div class="small">{r.powerText}<div class="muted">Trial: {r.trial.text}</div></div> : <div class="muted small">Not yet found.</div>}
                  </div>
                );
              })}
            </div>
          )}
          {tab === 'bestiary' && (
            <div class="journal-page full scroll">
              <div class="muted small" style={{ marginBottom: '8px' }}>Creatures you have slain. Kill counts by family: {Object.entries(g.ps.deeds).filter(([k]) => k.startsWith('kill_') && !['kill_dark', 'kill_night', 'kill_elite'].includes(k)).map(([k, v]) => `${k.slice(5)} ${v}`).join(' · ') || 'none yet'}</div>
              <div class="bestiary">
                {CREATURES.filter((c) => (g.ps.deeds['slain_' + c.id] ?? 0) > 0).map((c) => (
                  <div class="best-row">
                    <span class="cn">{c.name}</span>
                    <span class="muted small">{c.family} · {g.ps.deeds['slain_' + c.id]} slain</span>
                    {c.desc && <div class="small">{c.desc}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Window>
    </>
  );
}
