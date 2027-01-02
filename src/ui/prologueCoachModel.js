// prologueCoachModel — what the prologue's guide strip says right now (pure, no
// DOM/Phaser). docs/specs/prologue-chapter.md §2 "One voice".
//
// The strip speaks only when it has something the screen does not already show. While a
// beat's goal is live (prologueContent.PROLOGUE_COACH) it says that; in a first
// chapter's first turn (`basics`) it names the next tap; after that it stays quiet, but
// for a moment a new player could miss: an unmet objective, someone badly hurt, a turn
// left to end, foes that will not come. Null means nothing to say: the strip hides.

import { battleRail } from './battleRail.js';

/**
 * Which edge of the map the strip docks on: away from what it points at (an anchor in the
 * upper half sends it down; no anchor, up), then off the units. It leaves its edge only
 * when it covers someone there and nobody on the other, and stays where it is otherwise,
 * so it never swings back and forth as units pass.
 * @param {object} d  CSS px throughout
 * @param {{ top: number, height: number }} d.map      the map area
 * @param {{ left: number, width: number, height: number }} d.strip
 * @param {number} d.inset                             the strip's gap to the edge
 * @param {null|{ x: number, y: number }} d.anchor     center of the tile it points at
 * @param {Array<{ x: number, y: number }>} d.units    centers of the units on show
 * @param {number} d.tile                              a tile's side
 * @param {boolean|null} [d.current]                   the edge it is on for this message
 *   (true: the bottom), or null for a new one
 * @returns {boolean} true for the bottom edge
 */
export function coachDocksBottom({ map, strip, inset, anchor, units, tile, current = null }) {
  const away = Boolean(anchor && anchor.y < map.top + map.height * 0.5);
  const side = current ?? away;
  const half = tile / 2;
  const covers = (bottom) => {
    const top = bottom ? map.top + map.height - inset - strip.height : map.top + inset;
    return [...units, ...(anchor ? [anchor] : [])].some(
      (p) =>
        p.x + half > strip.left &&
        p.x - half < strip.left + strip.width &&
        p.y + half > top &&
        p.y - half < top + strip.height,
    );
  };
  return covers(side) && !covers(!side) ? !side : side;
}

/**
 * @param {object} s  plain snapshot built by PrologueCoach.snapshot()
 * @param {null|{id:string, goal:string, detail:string, anchor:object|null}} s.scripted
 *   the live beat's goal, if any
 * @param {boolean} s.gated         a guided step still blocks free play
 * @param {boolean} [s.basics]      the first turn of a chapter with guided steps
 * @param {string} s.phase          'player' | 'enemy'
 * @param {string} s.state          scene.battleState
 * @param {boolean} s.touch         phrase for taps instead of clicks
 * @param {string} s.commanderName  the lord who must do the talking
 * @param {Array<{name:string, acted:boolean, hp:number, maxHp:number, healer:boolean,
 *   healItem?:string|null}>} s.units  (`healItem`: the first item it carries that heals)
 * @param {number} s.enemies        enemies still standing
 * @param {string[]} [s.menu]       choosable labels in the open action menu
 * @param {string} [s.selected]     selected unit's name
 * @param {boolean} [s.selectionMenu] the tap-selected menu (unit can still move)
 * @param {string[]} [s.strikers] ready units that can strike a seen foe this turn
 * @param {Array<{name:string, col:number, row:number, waits:boolean}>} [s.foes] seen foes
 *   (`waits`: guards or holds its post rather than coming to the player)
 * @param {string[]} [s.recruitsPending] green units the rout requires in the army
 *   (RoutObjective.pendingRequiredRecruits): the goal once the field is clear
 * @returns {null | {id:string, goal:string, detail:string, scriptedStep?:boolean,
 *   anchor:null|{kind:'unit'|'tile'|'hud', name?:string, col?:number, row?:number, hud?:string}}}
 */
export function prologueCoachState(s) {
  if (!s) return null;
  if (s.scripted) return { anchor: null, ...s.scripted, scriptedStep: true };
  if (s.gated) return null; // between two guided steps
  const lord = s.commanderName || 'Edric';
  const pending = Array.isArray(s.recruitsPending) ? s.recruitsPending.filter(Boolean) : [];
  if (s.enemies <= 0) {
    // The field is clear but the chapter waits on a recruit (P3's Sera): the one
    // objective left, whatever is open. Without one the victory flow owns the screen.
    if (!pending.length) return null;
    const who = pending[0];
    return say('recruit-required', `Reach ${who} and Talk`, `${who} must join ${lord} first.`, {
      kind: 'unit',
      name: lord,
    });
  }
  if (s.phase === 'enemy')
    return s.basics ? say('enemy', 'Enemy turn', `${lord} strikes back when attacked.`) : null;
  const units = s.units || [];
  // A badly hurt ally a selected healer could mend: the heal goal holds through the
  // move and the menu.
  const hurt = units.find((u) => isBadlyHurt(u) && u.name !== s.selected);
  if (s.state === 'UNIT_ACTION_MENU') {
    if (s.selectionMenu) return null;
    const menu = s.menu || [];
    if (hurt && menu.some((label) => /^Heal\b|^Staff\b/.test(label)))
      return say('act-heal', `Heal ${hurt.name}`, 'Choose Staff.', { kind: 'hud', hud: 'actions' });
    if (s.basics && menu.includes('Attack'))
      return say('act-attack', 'Choose Attack', 'You see the odds before you commit.', {
        kind: 'hud',
        hud: 'attack',
      });
    return null;
  }
  if (s.state === 'UNIT_SELECTED') {
    const healer = units.some((u) => u.name === s.selected && u.healer);
    if (!healer || !hurt) return null;
    return say('heal', `Heal ${hurt.name}`, `Move next to ${hurt.name}, then Staff.`, {
      kind: 'unit',
      name: hurt.name,
    });
  }
  if (s.state?.startsWith?.('SELECTING_'))
    return s.basics ? say('target', `${s.touch ? 'Tap' : 'Click'} the enemy`) : null;
  if (s.state !== 'PLAYER_IDLE') return null;
  return idleState(s, units);
}

/** Nothing selected, the player's turn. */
function idleState(s, units) {
  const ready = units.filter((u) => !u.acted && u.hp > 0);
  if (units.length && !ready.length)
    return say('end-turn', 'End your turn', '', { kind: 'hud', hud: 'end-turn' });
  const wounded = units.find(isBadlyHurt);
  const healer = wounded && ready.find((u) => u.healer && u !== wounded);
  if (healer)
    return say('heal', `Heal ${wounded.name}`, `${healer.name} can, from the next tile.`, {
      kind: 'unit',
      name: healer.name,
    });
  if (wounded && !wounded.acted)
    return say('protect', `Protect ${wounded.name}`, protectAdvice(wounded, units), {
      kind: 'unit',
      name: wounded.name,
    });
  // Foes that hold their posts never come: without this a new player waits for them.
  const foes = Array.isArray(s.foes) ? s.foes : [];
  const stuck = Array.isArray(s.strikers) && !ready.some((u) => s.strikers.includes(u.name));
  if (stuck && foes.length && foes.every((f) => f.waits)) {
    const one = foes.length === 1;
    const nearest = nearestFoe(foes, ready);
    return say(
      'advance',
      s.enemies === 1 ? 'Advance on the last enemy' : 'Advance on the enemy',
      one
        ? 'It holds its post until you come close.'
        : 'They hold their posts until you come close.',
      { kind: 'tile', col: nearest.col, row: nearest.row },
    );
  }
  if (s.basics && ready.length)
    return say('select', `${s.touch ? 'Tap' : 'Click'} ${ready[0].name}`, '', {
      kind: 'unit',
      name: ready[0].name,
    });
  return null;
}

/** What a badly hurt unit can do: its own item, an ally's by Trade, or only distance. */
function protectAdvice(wounded, units) {
  if (wounded.healItem) return `Item → ${wounded.healItem}, or pull back.`;
  const donor = units.find((u) => u !== wounded && u.hp > 0 && u.healItem);
  if (donor) return `Trade for ${donor.name}'s ${donor.healItem}, or pull back.`;
  return 'Pull back out of reach.';
}

const isBadlyHurt = (u) => u.hp > 0 && u.hp <= u.maxHp * 0.5;

function say(id, goal, detail = '', anchor = null) {
  return { id, goal, detail, anchor };
}

/** The visible foe closest to any ready unit (grid steps). */
function nearestFoe(foes, units) {
  let best = null;
  let bestDistance = Infinity;
  for (const foe of foes)
    for (const unit of units) {
      if (!Number.isInteger(unit.col)) continue;
      const d = Math.abs(foe.col - unit.col) + Math.abs(foe.row - unit.row);
      if (d < bestDistance) [best, bestDistance] = [foe, d];
    }
  return best || foes[0] || null;
}

/**
 * Labels of the action-menu rows the player can choose right now: the phone rail's
 * items when it shows the menu, else the canvas rows (Phaser Text: the label is
 * `.text`). Greyed rows (Silenced, a guidance hold) are not offered.
 */
export function availableMenuLabels(scene) {
  const hudItems = battleRail(scene)?.menu?.items;
  if (Array.isArray(hudItems))
    return hudItems
      .filter((item) => item && !item.disabled && item.label)
      .map((item) => item.label);
  return (scene?.actionMenu || [])
    .filter((row) => typeof row?._action === 'function' && !row._menuDisabled && row.text)
    .map((row) => row.text);
}
