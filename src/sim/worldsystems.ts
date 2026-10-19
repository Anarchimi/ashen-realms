import type { Game } from './game';
import { installLore, showText } from './lore';
import { installNpcs } from './npcs';
import { installQuests } from './quests';
import { installDungeons } from './dungeon';
import { installEnding } from './ending';
import { installResonance } from './resonance';
import { installDread } from './dread';
import { installExplore } from './explore';
import { installNamed } from './named';
import { installMimics } from './mimic';
import { installCaravans } from './caravans';
import { installTutorial } from './tutorial';

/**
 * Installs the higher-level world systems on a Game: resonance (relic trials
 * and echoes), reading and lore, and the opening of the story. Each system
 * chains onto the Game's hooks rather than replacing them. The tutorial goes
 * last: it watches the others.
 */
export function installWorldSystems(g: Game): void {
  installResonance(g);
  installLore(g);
  installNpcs(g);
  installIntro(g);
  installQuests(g);
  installDungeons(g);
  installEnding(g);
  installDread(g);
  installExplore(g);
  installNamed(g);
  installMimics(g);
  installCaravans(g);
  installTutorial(g);
}

function installIntro(g: Game): void {
  const m = g.world.macro;
  const home = m.settlements.find((s) => s.isStart) ?? m.settlements[0];
  const tower = m.pois.find((p) => p.kind === 'watchtower_vey');
  g.onNewGame = () => {
    const ps = g.ps;
    ps.flags.intro = true;
    const homeName = home?.name ?? 'the hearth';
    const lines = [
      `Six hundred years ago the Auric Dominion tried to pull the sun down into the Heartpyre beneath Solmara. The sun cracked. What hangs in the sky now is the Hollow Sun, and every night the Gloam rises to take what the light no longer protects.`,
      ``,
      `You are a Wayfarer: no title, no fortune, a battered tin lantern and an Ember Flask. The hearth-warden of ${homeName} has asked you to find the scholar Maren Vey, who went into the Weald a month ago and did not come back.`,
      ``,
      `She was last seen heading for the old watchtower${tower ? ' to the ' + direction(home ? home.x : tower.x, home ? home.y : tower.y, tower.x, tower.y) : ''}.`,
      ``,
      `Keep your lantern fed. Rest at true fires. Do not answer the singing.`,
    ];
    showText(g, 'The Hollow Sun', lines.join('\n'), 'book');
    g.events.emit('notify', { title: homeName, text: 'Your journey begins.', kind: 'region' });
  };
}

function direction(x0: number, y0: number, x1: number, y1: number): string {
  const a = Math.atan2(y1 - y0, x1 - x0);
  const names = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return names[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}
