# The desktop battle screen

On a computer the map takes the whole window beside one side panel on the right, and nothing is
drawn over the board: turn, goal, unit, terrain, menus and the attack forecast are all in the
panel. It is the same layout at every window size. Phones keep their own rail
(`MobileBattleHUD`).

## Parts

| File | What it does |
|---|---|
| `ui/DesktopBattlePanel.js` | The panel (`scene._desktopPanel`): a view over BattleScene's own actions, no rules. Four sections, each redrawn only when its content changes. |
| `ui/desktopBattleModel.js` | What it says, as data: the turn line, the goal, the eight numbers of a unit, the hint, which layout a battle state gets, where an arrow key goes. |
| `ui/DesktopBattlefield.js` | The canvas takes the space beside the panel; the camera shows the whole board as large as fits (22 px clear, tiles at most 112 px). The view never moves. |
| `ui/battleRail.js` | `battleRail(scene)`: the phone's rail or the desktop's panel, whichever this battle has. |
| `ui/desktopBattle.css` | The look. Panel width `--dk-w`: 220 px at 640 wide, 284 at 1280, 304 at 1440, 360 from 1900. |

## What stands where

1. **Top**: turn ("Formation" while the army is placed), par and grade (an S says its last turn,
   "Par 8 · S to turn 5"; the tooltip has every grade's and what it pays), the goal (press it for
   help), then only what this battle has: waves, village, caravan, contract, double turn, boss, fog,
   the Eclipse. The goal's other lines follow it, but for those a part here says in short
   (`objectiveExtra`).
2. **Middle**: the prologue's guide when it speaks, then one unit (a clicked foe or a right-clicked
   unit, else under the mouse, else the target, else the selected one). Its tile and how many foes
   can reach it stand right under its HP: this part scrolls when it is short of room, and they are
   what a player choosing a tile reads. During an attack: the forecast.
   A foe's skills and affixes each say their rule in a line, since its card closes as the mouse
   leaves the map; an ally's are names, with the rule in a tooltip.
   In a list of weapons, items or arts: the full text of the row under the cursor.
3. **Army**: a face for each ally with its HP, dim once it has acted. A click selects it.
4. **Commands**: Danger, Roster, Rewind, Menu, End turn; or the open menu, the targets to choose
   from, Back and Attack. Holding the Danger button pins it, as on a phone: it then stays on when a
   unit is picked up and through the foes' turn. While the foes move, Roster, Rewind and Menu are greyed and Hold to speed
   up takes End turn's place.

## Keys

Rows that can be chosen carry the numbers 1 to 9. Arrows walk the menu as it is laid out (two
columns for commands, one for lists; whom to heal is listed worst hurt first), Enter presses, Esc goes back. D, O, R, V, T, N, E, Enter and
Esc do what they did before; each button shows its key. E ends the turn only while End turn is
shown (`offersEndTurn`). A click in the panel never takes the keyboard from the battle (`mousedown`
is cancelled there).

Every choice of one unit (Attack, Heal, Trade, Swap, Shove, Pull, Dance, a staff or an ability) is
such a list, and its cursor marks the unit's tile. A state not in `targetRows` or `PICKS` offers
the map alone.

The forecast is not a dialog: a second click on the target confirms, and the arrow keys change
weapon and target.

## Rules for changes

- Ask `battleRail(scene)` for "is there a DOM panel for this"; ask `scene._mobileBattleHud` only
  for touch: the phone's forecast is a dialog, its End turn asks first, and a selected unit's menu
  opens at once.
- `turnCounterText` and `objectiveText` still hold the words the panel reads; they
  and the canvas's buttons stay hidden. The panel works the par tooltip out itself
  (`formatParTooltip`).
- A row follows the mouse only when the mouse really moved (`onHover`): a row redrawn under a still
  mouse gets pointer events as well, and would take back what the arrow keys chose. Such a row
  (`.dk-tracked`) has no hover look of its own.
- End turn and its key ask once when nobody has acted this turn, in the button itself ("No one has
  acted. End turn?"); the same press again ends it, Back or a click on the board takes it back
  (`ui/endTurnAsk.js`). `forceEndTurn` never asks. A phone asks on its own page.
- End turn appears where Back or Wait was. It ignores a mouse press until the mouse has left the
  spot of the press before it (`stillPress`), so a double click there ends no turn.
- Desktop battles have a `_battleCamera` too, at a zoom other than 1. Turn a tile into a page
  position with `grid.gridToPixel`, `_worldToScreen` and the canvas's rectangle; never assume that
  a canvas pixel is a world pixel. `isMobileInput` tells a phone apart, not the camera.
- Check a change at 1440x900, 1280x720 and 640x480, with an 18-wide map and a prologue map.

Tests: `tests/DesktopBattlePanel.test.js`, `tests/DesktopBattlePanelSync.test.js`,
`tests/e2e/desktop-battle-panel.spec.js`, `tests/e2e/desktop-camera.spec.js`.
