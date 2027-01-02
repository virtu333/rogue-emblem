---
paths:
  - 'data/survivors.json'
  - 'src/engine/survivors/**'
  - 'src/ui/survivors/**'
  - 'src/ui/survivors*'
  - 'src/scenes/SurvivorsScene.js'
  - 'src/utils/films.js'
  - 'src/ui/FilmPlayer.js'
  - 'src/ui/filmPlayer.css'
  - 'sim/survivors.js'
  - 'src/utils/survivorsEntry.js'
---

# Darkest Before Dawn and the films

- **survivors.json** holds: Darkest Before Dawn, the survivors mode (docs/specs/survivors-mode.md): field, waves, weapons (catalog weapons by level), passives, bosses, music; `engine/survivors/SurvivorsConfig.js` validates it
**Darkest Before Dawn** (`docs/specs/survivors-mode.md`): HomeBase ↔ Survivors, a separate real-time mode (one lord, auto-striking weapons, ten minutes to dawn), web only (`utils/survivorsEntry.js`: the live site and previews, never the iOS or Android app, by the Capacitor bridge or the app shell's origin). Rules are pure and seeded in `src/engine/survivors/` (fixed step, never `Math.random`); scene `scenes/SurvivorsScene.js`, DOM in `ui/survivors/`. No run or meta save is touched: records are a device key per lord (`emblem_rogue_survivors_best`), and a refresh loses the night. Review `?devScene=survivors[&seed=N][&lord=Name][&autoplay=1]`; balance `node sim/survivors.js`.

**The films** (`docs/specs/films.md`; `utils/films.js`, `ui/FilmPlayer.js`): *Steal the Dawn* plays once at the first launch, *The Far Side of the Glass* once before the prologue (or before the first run when it is skipped), both again from the title's Films entry. Off until `FILMS` names their files; `?films=standin` in dev. They stream: never in the offline cache, and never meant for the apps. No script keeps them out yet: take `dist/assets/films` out before `cap sync` (`docs/specs/films.md`).
