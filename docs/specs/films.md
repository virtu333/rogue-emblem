# The films

Two films, `src/utils/films.js` (which, where, when) and `src/ui/FilmPlayer.js` (the player).

| Film | Plays by itself | Listed under Films (title) |
| --- | --- | --- |
| Steal the Dawn (`opening`) | The first time the game is opened, before the title's music | Always |
| The Far Side of the Glass (`farSide`) | Before the prologue's first chapter (`startPrologueRun`); a player who skips the prologue sees it before the first run (`startFirstRunFastPath`) | Once met, or once any save has begun a run |

- Once per device (`emblem_rogue_films_seen`), marked at the first frame or on Skip. Offline
  or with the browser's data saver on, a film waits for another time.
- Sound needs a gesture in most browsers: a refused start waits on "Tap to play". Reduce
  motion always asks first.
- A film never blocks the game: an error, or 10 s with no progress, goes on. Skip, Esc, the
  pad's Cancel and Android Back all skip.
- Words are few on purpose. The films tell the myth plainly; the game's own text stays
  oblique (owner decision, 2026-12-28), so nothing new is explained in game.

## Shipping the files

Both `file` entries are null until the films are finished: nothing plays, nothing is listed.
`?films=standin` (dev server and previews) turns the flow on with stand-in addresses, which
`tests/e2e/films.spec.js` answers. To ship:

1. Put the H.264 copy (faststart; the opening at 720p, The Far Side at 540p, its own pixel
   grid, which `pixelArt` enlarges with hard edges from twice its size) in `assets/films/`, a new name for each new version,
   and name it in `FILMS`. A test checks that the file is there.
2. Keep the folder out of the apps: they stream from the live site (`filmUrl`), and the
   iPhone app is already near 200 MB. Remove `dist/assets/films` before `cap sync`.
3. Mark the opening as seen for browser specs that start on a fresh device.
