# Rogue Dawn

A browser-based tactical RPG (formerly "Emblem Rogue" / "Rogue Emblem") combining Fire Emblem grid combat with roguelike run structure. SNES-inspired pixel art, all game data driven by JSON.

**Play now:** https://emblem-rogue.netlify.app/

## Project Status

The campaign runs through three acts on First Light and four above it, then down into Act V (the Descent), with a full run loop and meta-progression. There are over 1,000 test files in the suite, and development continues on content and balance.

**Four roads (difficulty modes):**
- **First Light** and **Dusk** end at the Lieutenant
- **Nightfall** and **Black Sun** end at the Entity

**Highlights:**
- A story prologue, then runs across a branching node map: battles, shops, churches, recruits, story events, ruins and a mercenary arena
- 7 lords, 58 classes, over 100 weapons and staves, 70 skills, 94 weapon arts
- 39 accessories, 70 blessings, 13 enemy affixes, 20 terrain types, 33 map templates
- New Game+, opt-in challenge modifiers (Knots), achievements, and Darkest Before Dawn, a real-time survival mode (web only)
- Procedural maps across grassland, tundra, swamp, volcanic, castle and void settings, plus authored set pieces
- An original soundtrack ([credits](docs/music-credits.md))
- Offline play with local saves (3 slots) by default; optional Supabase cloud builds require `VITE_CLOUD_ENABLED=true`
- Runs in the browser, with Capacitor builds for iOS and Android

## Tech Stack

| Layer | Tech |
|-------|------|
| Engine | Phaser.js 3 (HTML5 Canvas) |
| Language | JavaScript (ES modules) |
| Data | JSON files (`data/`) |
| Build | Vite |
| Tests | Vitest + Playwright (e2e) |
| Hosting | Netlify (auto-deploy on push to `main`) |
| Saves | Local storage by default; optional Supabase Auth + Postgres with RLS |

## Links

- GitHub: https://github.com/virtu333/rogue-emblem
- Design doc: `docs/emblem_rogue_gdd.docx`
- Roadmap: `ROADMAP.md`
- Architecture guide: `CLAUDE.md`, with each system's rules in `.claude/rules/`

## Local Development

**Requirements:** Node >= 20.19

```bash
npm install           # install dependencies
npm run sync-data     # copy data/*.json → public/data/
npm run sync-assets   # copy assets/ → public/assets/
npm run dev           # start Vite dev server
```

Game assets must be present in `assets/` before syncing. The build script (`npm run build`) runs sync automatically.

## Build and Test

```bash
npm run build         # reference content + data/asset sync + Vite build
npm test              # run all Vitest tests
npm run test:unit     # unit tests only (excludes harness/sim/agents)
npm run test:e2e      # Playwright end-to-end tests
```

**Pre-PR gates:**

```bash
npm run check:reference        # verify reference content is up to date
npm run check:data-parity      # ensure data/ and public/data/ match
npm run sim:fullrun:harness:pr  # deterministic full-run simulation suite
```

See `docs/testing_matrix.md` for the full test lane matrix and `package.json` for all available scripts.

## Balance Simulations

```bash
npm run sim:progression   # level/stat progression curves
npm run sim:matchups      # unit vs unit combat outcomes
npm run sim:economy       # gold/loot economy analysis
npm run sim:fullrun       # full run simulation
npm run sim:descent       # Act V balance
npm run sim:colosseum     # colosseum mercenary balance
```

Most sim scripts take `--seed S` and `--trials N`, and many `--csv`; the header of each lists its own flags.

## Data Workflow

- `data/*.json` is the **source of truth** (classes, weapons, skills, enemies, terrain, etc.)
- `public/data/*.json` is the generated runtime mirror
- After editing any data file: `npm run sync-data`
- CI enforces parity: `npm run check:data-parity`

## Data Viewer

Open `data-viewer.html` in local dev (`npm run dev` → `/data-viewer.html`) for a full balance/data reference page. Content generated from `data/mechanicsReference.json` via `npm run build:reference`.

## Asset Policy

- `assets/` is the canonical source of truth for game assets (sprites, portraits, audio)
- `public/assets/` is synced for runtime — keep them in sync via `npm run sync-assets`
- AI art generation: Google Imagen 4 API pipeline in `tools/imagen-pipeline/`
