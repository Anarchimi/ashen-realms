import { useEffect, useState } from 'preact/hooks';
import { audio } from '../audio/audio';
import type { DialogueNode, DialogueOption } from '../sim/dialogue';
import { npcSystem } from '../sim/npcs';
import { closePanel, gameRef, panel, panelData } from './store';

/** Conversation window: speaker, line, numbered options (keys 1-9 work too). */
export function DialoguePanel() {
  const g = gameRef.game!;
  const npcId = panelData.value.npcId as number;
  const npc = g.actorById(npcId);
  const [node, setNode] = useState<DialogueNode | null>(() => (npc ? npcSystem()?.dialogue(npc) ?? null : null));
  const choose = (o: DialogueOption) => {
    if (o.disabled) return;
    audio.play('click', undefined, undefined, 0.5);
    const n = o.next ? o.next() : null;
    if (n) setNode(n);
    else if (panel.value === 'dialogue') closePanel();
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const k = Number(e.key);
      if (!node || !Number.isInteger(k) || k < 1 || k > node.options.length) return;
      e.preventDefault();
      e.stopPropagation();
      choose(node.options[k - 1]);
    };
    window.addEventListener('keydown', h, { capture: true });
    return () => window.removeEventListener('keydown', h, { capture: true });
  }, [node]);
  useEffect(() => {
    if (!node || !npc) closePanel();
  }, [node, npc]);
  if (!node || !npc) return null;
  return (
    <>
      <div class="overlay-dim" style={{ background: 'rgba(0,0,0,0.25)' }} onClick={closePanel} />
      <div class="panel dialogue" onMouseDown={(e) => e.stopPropagation()}>
        <div class="body">
          <div><span class="who">{node.speaker}</span>{node.title && <span class="role">{node.title}</span>}</div>
          <div class="say">{node.text}</div>
          {node.options.map((o, i) => (
            <button class={`btn opt opt-${o.kind ?? 'talk'}`} disabled={o.disabled} title={o.hint} onClick={() => choose(o)}>
              <span class="n">{i + 1}.</span>{o.label}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
