# assets/

The game's art and audio. This folder is the source: `npm run sync-assets` (and every
`npm run build`) copies it, all but this README, to `public/assets/`, which is what the
game serves, so edit here, never in `public/assets/`.

Everything here goes into the web build and both apps, so only art the game can show
belongs here. The older portraits the pc98 set was rendered from are in
`docs/art/legacy-portrait-sources/` and `docs/art/rebuilt-portrait-sources/`.

## What the game shows

| Folder | What it is | Loaded by |
| --- | --- | --- |
| `portraits/pc98/` | Every portrait: `atlas/` (packed main faces), `baked/` (single faces), the size folders `32`–`192` (variant faces, loaded on demand), `plates/` | `src/ui/portraitArt.js`, `BootScene` |
| `sprites/traced/` | Every unit on the map (classes, lords, bosses, NPCs), packed into two atlas pages | `src/ui/TracedSprites.js` |
| `sprites/nodes/` | Route-map node art (`weathered-nodes.png`, `event-nodes.png`) | `BootScene`, `src/ui/NodeArt.js` |
| `sprites/fx/` | Combat effects atlas | `BootScene` |
| `terrain/weathered/` | Battle map terrain | `src/ui/BattlefieldArt.js` |
| `ui/` | Item icons (`items/`), event and ceremony paintings (`moments/`) | `src/ui/itemIcons.js`, `src/ui/itemMoments.js` |
| `audio/` | Music, ceremony stingers, SFX (music and stingers built by `tools/music/`, SFX by `tools/sfx/`) | `AudioManager` |

## Older art, still wired in

| Folder | Status |
| --- | --- |
| `sprites/characters/`, `sprites/enemies/` | Classic unit sprites: the last fallback for a unit with no traced sprite, or dev `?spriteArt=classic`. |
| `sprites/tilesets/` | Classic terrain tiles: dev `?terrainArt=classic`. |
| `sprites/rebuilt/` | The generation before traced (about 90 KB), shown only by dev `?spriteArt=rebuilt`. |

Removing the older sets means changing the loaders and fallbacks above first; they are
not dead files.

Source sheets and raw generated art live in `References/` (not in the repo); the art
direction is `docs/art-direction/`.
