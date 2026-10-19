# Ashen Realms — *Oaths of the Hollow Sun*

A top-down 2D dark-fantasy action RPG that runs in the browser. The world is
generated from a seed; every sprite, tile, icon, sound and note of music is
generated in code at runtime (there are no art or audio files).

Work in progress — see [PROGRESS.md](PROGRESS.md) for what works today,
[PASS3.md](PASS3.md) for the latest pass (gameplay: combat tactics, Powers,
Dread, exploration, named foes), [HARDENING.md](HARDENING.md) for the
engineering pass before it and [ROADMAP.md](ROADMAP.md) for what is next. The design is in
[GAME_DESIGN.md](GAME_DESIGN.md) and the code structure in
[ARCHITECTURE.md](ARCHITECTURE.md). Notes for coding agents are in
[CLAUDE.md](CLAUDE.md) and [AGENTS.md](AGENTS.md).

## Run it

Requires Node 20.19+ or 22.12+ (Vite 7).

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173. Other scripts: `npm run typecheck`,
`npm test`, `npm run build` (typecheck + production bundle in `dist/`).

Development URL options: `?autostart=<seed>` skips the menus and starts a new
character; `?scale=N` forces the pixel scale; `?debug` adds a fog toggle to the
world map.

## Controls (default, rebindable in Controls)
- Move `WASD` · aim with the mouse · attack `LMB` (hold to charge heavy weapons)
- Block / aim / ward `RMB` · dodge `Space` · sprint `Shift` · interact `F`
- Abilities `Q E R T` · belt `1–4` (1 is the Ember Flask)
- Lantern `Z` · lantern shutters `V` (a dim, quiet glow) · Flare `X`
- Zoom out and in: mouse wheel, or `−` / `=` (the camera also leans toward the
  cursor; its strength is in Settings)
- Inventory `I` · Character `C` · Paths `K` · Oaths `O` · Journal `J` · Map `M`/`Tab` · Menu `Esc`

Innkeepers keep a stash for you (one stash, reachable from every inn).

Saves are stored in this browser (IndexedDB); settings in localStorage.
