import { h, render } from 'preact';
import { defaultLook, initApp, newGame } from './app';
import { App } from './ui/App';
import './ui/style.css';

/** Entry point: start the renderer and mount the UI. */
async function boot(): Promise<void> {
  await initApp();
  render(h(App, null), document.getElementById('ui-root')!);
  // Play-testing helpers (window.__bot) exist only in development builds.
  if (import.meta.env.DEV) await import('./dev/bot');
  // Development convenience: ?autostart=<seed> skips the menus.
  const params = new URLSearchParams(location.search);
  const seed = params.get('autostart');
  if (seed !== null) {
    await newGame({
      name: params.get('name') ?? 'Tester', lineage: params.get('lineage') ?? 'human', origin: params.get('origin') ?? 'warden',
      look: defaultLook(), seed: seed || 'ashen', size: Number(params.get('size')) || 1536, difficulty: 'normal', ironwake: false, noSave: true,
    });
  }
}

boot().catch((e) => {
  console.error(e);
  const pre = document.createElement('pre');
  pre.style.cssText = 'color:#f88;position:fixed;top:0;left:0;z-index:99;white-space:pre-wrap;padding:12px';
  pre.textContent = String((e as Error)?.stack ?? e);
  document.body.appendChild(pre);
});
