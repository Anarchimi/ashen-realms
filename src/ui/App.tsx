import { useEffect, useState } from 'preact/hooks';
import { audio } from '../audio/audio';
import { CharacterPanel, OathsPanel, SkillsPanel } from './character';
import { Hud } from './Hud';
import { InventoryPanel } from './inventory';
import { JournalPanel } from './journal';
import { MapPanel } from './map';
import { ControlsPanel, DeathPanel, MenuPanel, RestPanel, SavePanel, SettingsPanel, TextPanel, Window } from './menus';
import { LoadScreen, LoadingScreen, NewGameScreen, TitleScreen } from './screens';
import { settings } from './settings';
import { closePanel, panel, screen } from './store';
import { TooltipLayer, hideTip } from './tooltip';
import { DialoguePanel } from './dialogue';
import { TradePanel } from './trade';
import { BoardPanel } from './board';
import { CraftPanel } from './craft';
import { StashPanel } from './stash';

/** Root of the DOM UI layered over the Pixi canvas. */
export function App() {
  useEffect(() => {
    // Browsers only allow audio after a user gesture.
    const unlock = () => audio.init();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, []);
  // Close the tooltip whenever panels change.
  useEffect(() => { hideTip(); }, [panel.value, screen.value]);
  const s = screen.value;
  return (
    <>
      {s === 'title' && <TitleScreen />}
      {s === 'newgame' && <NewGameScreen />}
      {s === 'load' && <LoadScreen />}
      {s === 'loading' && <LoadingScreen />}
      {s === 'game' && (
        <>
          <Hud />
          <div class="ui-layer panels"><PanelHost /></div>
        </>
      )}
      {settings.data.showFps && <Fps />}
      <TooltipLayer />
    </>
  );
}

function PanelHost() {
  const p = panel.value;
  if (!p) return null;
  switch (p) {
    case 'inventory': return <InventoryPanel />;
    case 'character': return <CharacterPanel />;
    case 'skills': return <SkillsPanel />;
    case 'oaths': return <OathsPanel />;
    case 'map': return <MapPanel />;
    case 'journal': return <JournalPanel />;
    case 'menu': return <MenuPanel />;
    case 'settings': return <SettingsPanel />;
    case 'controls': return <ControlsPanel />;
    case 'save': return <SavePanel />;
    case 'rest': return <RestPanel />;
    case 'text': return <TextPanel />;
    case 'death': return <DeathPanel />;
    case 'dialogue': return <DialoguePanel />;
    case 'trade': return <TradePanel />;
    case 'board': return <BoardPanel />;
    case 'craft': return <CraftPanel />;
    case 'stash': return <StashPanel />;
    default: {
      return (
        <>
          <div class="overlay-dim" onClick={closePanel} />
          <Window title="Not available" width={420}><div class="body muted">This screen is not available yet.</div></Window>
        </>
      );
    }
  }
}

function Fps() {
  const [fps, setFps] = useState(0);
  useEffect(() => {
    let frames = 0, last = performance.now(), raf = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      frames++;
      if (now - last >= 1000) { setFps(frames); frames = 0; last = now; }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div class="fps">{fps} fps</div>;
}
