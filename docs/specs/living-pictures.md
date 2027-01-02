# Living pictures

A living picture is a painting that moves, over the whole screen and under the dialogue. The game
has five: the hollow sun at the end of the prologue, with its painter's two others, the night
before the banner and the Lieutenant watching by day (`docs/specs/prologue-chapter.md`, "The
hollow sun" and "Into the first run"), and the two around a boss battle described here. They add no words: the lines are
the ones the game had, and the picture shows what they are about.

## The two scenes

**The Lieutenant and his mirrors** (`mirrors`), on every road that meets him.

- _Before his battle._ He stands with his back to us on black water, before a ring of tall
  mirrors, and every one of him does too. The great reflection turns first; then he does; then
  the rest, nearest first. His card and his lines follow over the picture. The water holds a
  sunrise that is not in the sky, as his map does (`docs/specs/place-looks.md`).
- _As he falls._ He kneels. The side mirrors crack and drop, the far ones first, and his great
  reflection turns its back on him. He says his last words. Then the great mirror goes, and he
  with it. His sword stands alone for a moment, leans, and falls into the water, which closes over
  it: only the cloak is left. Behind the mirror is **daylight** where he is the end of the road (First Light, Dusk) and
  **the door he was holding**, shut, with light down its middle, where the road goes on
  (`isGateBossParams`: Nightfall, Black Sun). At the end of a road the picture stays until THE
  THREAD HOLDS has the screen.

**The thing below wakes** (`eye`), before the last battle on Nightfall and Black Sun. A lantern,
black water and a wall of folds. The wall breathes, a line in it glows, one eye opens, looks
about and finds us. Then the small ones open, the lantern goes out, and all of them look at us.
How much wakes is the Rite's tier (`EYE_WAKING`): Broken, half-shut lids and a few small eyes;
Spoken, about a third of them; Answered, every one. It is its own card (it has no name to show), and
the "..." that stands for it in its opening lines is left out, since it was just seen.

## Rules

- **Once.** A picture plays when its lines would first be said in a run: never on a resume, on
  the way back from the formation's Roster, or after Continue from Map. A save that has slain the
  boss or fallen to it sees a short version (`enterAgain`, `again`, `shatterAgain`, ...).
- **A tap moves on** from a wordless moment, and nothing jumps: what was moving arrives in 350 ms.
- **Reduce motion** shows each moment as one still picture, held shorter, with one sound.
- **Never a condition.** One 2.5 s deadline (`ui/openPicture.js`) covers all of it: the picture's
  code, its plates and its first painted frame. A picture that isn't up by then, or whose painter
  fails, is not shown, and the battle opens and ends as it did without it (his card over the map
  with his bust, the "..." line). Whatever arrives later is thrown away.
- **One clock.** The picture, its sounds and the wait on it read one clock that stands still while
  the app is in the background (`utils/foregroundClock.js`), so they come back together.
- **No hero is shown.** Anyone may lead and anyone may be dead by then.
- **Presentation only.** No draw on `Math.random` (the battle's dice); nothing in `src/engine`
  reads any of it; nothing is saved.

## How it is made

| Part | Where |
|---|---|
| When, and what is said over it | `ui/BossPictures.js` (`openBossPicture`, `presentBossFall`), called by `BattleScene` and `PostCombatController` |
| The two pictures, their plates in two sizes | `ui/bossPictureKinds.js`, a chunk loaded only by a battle that has one |
| Mounting, sound, haptics, taps, closing | `ui/LivingPicture.js` over `CeremonyController.showPicture`; the hollow sun uses it too |
| Beats: which number moves when | `art/keyart/pictureBeats.js` (how they work), `mirrorBeats.js`, `eyeBeats.js` |
| Painters | `art/keyart/hallOfMirrors.js` (his sword's fall: `fallingSword.js`), `eyeWakes.js`: about 290 x 633 pixels upright, 633 x 293 sideways, whole device pixels, 30 a second |
| Plates | `assets/ui/moments/mirrors`, `eye`: small PNGs with one palette each, a `tall` and a `wide` set. A battle fetches only the set its screen needs (90 to 350 KB), the other once the picture is up, for a phone that is turned |
| Sounds | `sfx_mirror_*`, `sfx_cloak_turn`, `sfx_sword_sinks`, `sfx_eye_*`, `sfx_eyes_*`: `tools/sfx/build.py` |

The paintings are not in the repo; they are in the project's review folder
(`reviews/living-pictures`). `tools/art/moments/mirrors.py` and `eye.py` turn them into plates.
The six states of the hall are one painting edited six times, so they line up to the pixel and
any pixel can change from one to the next: that is what lets code turn a reflection, drop a
mirror or run daylight over the water. His sword stands in the last two of them, where he left it;
the builder takes it out of both and cuts it out as a small plate of its own (`sword`), which the
game turns as a flat thing in space, with its reflection. The eye's plates come from stills of one film clip; the
lids part by bending the folds aside, and the small eyes and the water are drawn by code.

## Review

`?devScene=battle&preset=late_act&seed=42&descent=1` with

- `&devNode=boss&difficulty=dusk`: the Lieutenant at the end of a road
- `&devNode=gate&difficulty=hard`: the Lieutenant at his door
- `&devNode=boss&difficulty=hard&rite=12`: the eye (`rite` below 6 Broken, 6 to 9 Spoken, 10 up
  Answered)

Tests: `OpenPicture` (the deadline, a painter that fails, the clock), `PictureCodeStalled` (a
download that never answers), `BossPicturePainters` (beats, plates, painters on every screen), `BossPictures` (when each
plays, what is said over it, failed plates), `e2e/boss-pictures.spec.js` (the real battle).
