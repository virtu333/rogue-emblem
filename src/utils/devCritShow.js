// The review of the critical hits drawn for classes and lords (`?devScene=battle&preset=crits`,
// dev server and Netlify deploy previews only): a bar over the battle that plays any of them,
// at a foe to either side, above or below. Two units of the battle stand in for everyone, so
// nothing here is saved, and no blow is real: the map shows one and nobody is hurt.
import { castOf } from '../art/critMoves/index.js';
import { readyCrit } from '../ui/critSheets.js';

/** [who, sprite, weapon] in the order "Play all" shows them. */
export const CRIT_SHOW = Object.freeze([
  ['Edric', 'lord_edric', 'Steel Sword'],
  ['Rowan', 'lord_rowan', 'Godsend'],
  ['Cael', 'lord_cael', 'Holdfast'],
  ['Voss', 'lord_voss', 'Last Watch'],
  ['Kira', 'lord_kira', 'Endgame'],
  ['Sera', 'lord_sera', 'Threadlight'],
  ['Astrid', 'lord_astrid', 'Windward'],
  ['Myrmidon', 'myrmidon-myrmidon_c', 'Steel Sword'],
  ['Enemy Myrmidon', 'enemy_myrmidon', 'Steel Sword'],
  ['Thief', 'thief-thief_a', 'Steel Sword'],
  ['Mercenary', 'mercenary-mercenary_a', 'Steel Sword'],
  ['Hero', 'hero-mercenary_a', 'Steel Sword'],
  ['Dancer', 'dancer-dancer_a', 'Steel Sword'],
  ['Bard', 'bard-dancer_a', 'Steel Sword'],
  ['Fighter', 'fighter-fighter_a', 'Steel Axe'],
  ['Soldier', 'soldier-soldier_a', 'Steel Lance'],
  ['Knight', 'knight-knight_a', 'Steel Lance'],
  ['Cavalier', 'cavalier-cavalier_a', 'Steel Lance'],
  ['Wyvern Rider', 'wyvern_rider-wyvern_a', 'Steel Lance'],
  ['Pegasus Knight', 'pegasus_knight-pegasus_a', 'Steel Lance'],
  ['Archer', 'archer-archer_a', 'Steel Bow'],
  ['Mage', 'mage-mage_a', 'Breachbolt'],
  ['Blade Lord', 'boss_blade_lord', 'Silver Sword'],
  ['The Lieutenant', 'boss_the_lieutenant', 'Foregone'],
]);
const SIDES = { right: [1, 0], left: [-1, 0], above: [0, -1], below: [0, 1] };
const FAR = ['Bow', 'Tome', 'Light'];

/** Two units of the battle on open ground, and the bar that has them fight. */
export function showCrits(scene) {
  const striker = scene.playerUnits?.[0];
  const foe = (scene.enemyUnits || []).find((u) => !u.isBoss) || scene.enemyUnits?.[0];
  if (!striker || !foe || typeof document === 'undefined') return null;
  const middle = openGround(scene, [striker, foe]);
  let stopped = false;
  let busy = false;

  const play = async ([who, sprite, weapon], side) => {
    const { move } = castOf(sprite);
    const far = FAR.includes(move.weapon) ? 2 : 1;
    const [dx, dy] = onTheMap(scene.grid, SIDES[side]);
    dress(scene, striker, who, sprite, { name: weapon, type: move.weapon });
    place(scene, striker, middle.col, middle.row);
    place(scene, foe, striker.col + dx * far, middle.row + dy * far);
    // its drawings are fetched and coloured while the battle idles
    for (let i = 0; i < 60 && !stopped; i++) {
      if (readyCrit(striker, { weaponType: move.weapon, distance: far })) break;
      await new Promise((done) => setTimeout(done, 100));
    }
    if (stopped) return;
    await scene.animateStrike(
      {
        type: 'strike',
        attackerSide: 'attacker',
        attacker: striker.name,
        target: foe.name,
        damage: 21,
        miss: false,
        isCrit: true,
        targetHPAfter: foe.currentHP,
        skillActivations: [],
      },
      striker,
      foe,
      { strikeIndex: 0 },
    );
    scene._combatFx?.finishStrike(striker, foe);
  };

  const bar = critBar(async (from, count, side, onPlay) => {
    if (busy) return;
    busy = true;
    for (let i = from; i < from + count && !stopped; i++) {
      onPlay(i);
      await play(CRIT_SHOW[i], side);
      if (count > 1) await new Promise((done) => setTimeout(done, 500));
    }
    busy = false;
  });
  document.body.append(bar);
  const destroy = () => {
    stopped = true;
    bar.remove();
  };
  scene.events?.once?.('shutdown', destroy);
  return { bar, middle, destroy };
}

/** A step on the screen as a step on the map, which an upright phone turns on its side. */
function onTheMap(grid, [dx, dy]) {
  const from = grid.gridToPixel(0, 0);
  return Object.values(SIDES).find(([col, row]) => {
    const to = grid.gridToPixel(col, row);
    return Math.sign(to.x - from.x) === dx && Math.sign(to.y - from.y) === dy;
  });
}

/** Another fighter's name, face, sprite and weapon on a unit that stands in for it. */
function dress(scene, unit, who, sprite, weapon) {
  unit.name = who;
  unit.isLord = sprite.startsWith('lord_');
  if (!unit.isLord) unit.className = who;
  unit.weapon = { ...unit.weapon, ...weapon };
  unit.graphic.setTexture(`traced-${sprite}`, 'idle0').setFlipX(false);
}

function place(scene, unit, col, row) {
  Object.assign(unit, { col, row });
  scene.updateUnitPosition(unit);
}

/** The tile nearest the map's middle with open ground two tiles about it, and nobody there. */
function openGround(scene, ours) {
  const { grid } = scene;
  const others = [...scene.playerUnits, ...scene.enemyUnits, ...(scene.npcUnits || [])].filter(
    (u) => !ours.includes(u),
  );
  const rough = (col, row) => {
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return 9;
    if (others.some((u) => u.col === col && u.row === row)) return 9;
    return grid.getTerrainAt(col, row)?.name === 'Plain' ? 0 : 1;
  };
  let best = null;
  for (let row = 2; row < grid.rows - 2; row++)
    for (let col = 3; col < grid.cols - 3; col++) {
      let cost = (Math.abs(col - grid.cols / 2) + Math.abs(row - grid.rows / 2)) / 20;
      for (let y = -2; y <= 2; y++) for (let x = -3; x <= 3; x++) cost += rough(col + x, row + y);
      if (!best || cost < best.cost) best = { col, row, cost };
    }
  return best ?? { col: grid.cols >> 1, row: grid.rows >> 1 };
}

function critBar(run) {
  const bar = document.createElement('div');
  bar.className = 'dev-crit-show';
  bar.style.cssText =
    'position:fixed;z-index:9000;left:50%;transform:translateX(-50%);display:flex;gap:4px;' +
    'top:calc(4px + env(safe-area-inset-top));padding:4px;background:var(--re-shade-deep);' +
    'border:1px solid var(--re-gilt);touch-action:manipulation';
  const look =
    'min-height:44px;padding:0 8px;font:14px/1 system-ui,sans-serif;color:var(--re-accent-text);' +
    'background:var(--re-raised);border:1px solid var(--re-line)';
  const select = (label, options) => {
    const el = document.createElement('select');
    el.setAttribute('aria-label', label);
    el.style.cssText = look;
    for (const [value, text] of options) el.add(new Option(text, value));
    bar.append(el);
    return el;
  };
  const button = (text, action) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = text;
    el.style.cssText = look;
    el.addEventListener('click', action);
    bar.append(el);
  };
  const who = select(
    'Whose critical hit',
    CRIT_SHOW.map(([name], i) => [i, name]),
  );
  const side = select(
    'Where the foe stands',
    Object.keys(SIDES).map((name) => [name, `foe ${name}`]),
  );
  const go = (from, count) => run(from, count, side.value, (i) => (who.value = String(i)));
  button('Play', () => go(Number(who.value), 1));
  button('Next', () => go((Number(who.value) + 1) % CRIT_SHOW.length, 1));
  button('All', () => go(0, CRIT_SHOW.length));
  for (const type of ['pointerdown', 'pointerup', 'keydown'])
    bar.addEventListener(type, (e) => e.stopPropagation());
  return bar;
}
