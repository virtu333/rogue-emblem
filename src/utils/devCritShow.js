// The review of the critical hits drawn for classes and lords, and of the shared ones (`?devScene=battle&preset=crits`,
// dev server and Netlify deploy previews only): a bar over the battle that plays any of them,
// at a foe to either side, above or below. Two units of the battle stand in for everyone, so
// nothing here is saved, and no blow is real: the map shows one and nobody is hurt.
import { castOf } from '../art/critMoves/index.js';
import { readyCrit } from '../ui/critSheets.js';
import { bodyCenter } from '../engine/EntitySystem.js';

/** [who, sprite, weapon (its type and the distance, if not its move's)] in "Play all"'s order. */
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
  ['Myrmidon 2', 'myrmidon-myrmidon_a', 'Steel Sword'],
  ['Soldier 2', 'soldier-soldier_b', 'Steel Lance'],
  ['Mercenary 2', 'mercenary-mercenary_d', 'Steel Sword'],
  ['Thief 2', 'thief-thief_c', 'Steel Sword'],
  ['Archer 2', 'archer-archer_d', 'Steel Bow'],
  ['Mage 2', 'mage-mage_b', 'Breachbolt'],
  ['Fighter 2', 'fighter-fighter_e', 'Steel Axe'],
  ['Knight 2', 'knight-knight_c', 'Steel Lance'],
  ['Cavalier 2', 'cavalier-cavalier_d', 'Steel Lance'],
  ['Wyvern Rider 2', 'wyvern_rider-wyvern_e', 'Steel Lance'],
  ['Dancer 2', 'dancer-dancer_e', 'Steel Sword'],
  ['Bishop', 'bishop-cleric_b', 'Glimmer'],
  ['Bishop 2', 'bishop-cleric_c', 'Glimmer'],
  ['Paladin', 'paladin-soldier_a', 'Steel Lance'],
  ['Swordmaster', 'swordmaster-myrmidon_e', 'Steel Sword'],
  ['General', 'general-knight_a', 'Steel Lance'],
  ['Warrior', 'warrior-fighter_c', 'Steel Axe'],
  ['Sniper', 'sniper-archer_a', 'Steel Bow'],
  ['Sage', 'sage-mage_b', 'Breachbolt'],
  ['Falcon Knight', 'falcon_knight-wyvern_e', 'Steel Lance'],
  ['Assassin', 'assassin-thief_a', 'Steel Sword'],
  ['Wyvern Lord', 'wyvern_lord-wyvern_e', 'Steel Lance'],
  ['Swordmaster 2', 'swordmaster-myrmidon_a', 'Steel Sword'],
  ['Hero 2', 'hero-mercenary_d', 'Steel Sword'],
  ['Wyvern Lord 2', 'wyvern_lord-pegasus_d', 'Steel Lance'],
  ['Falcon Knight 2', 'falcon_knight-pegasus_d', 'Steel Lance'],
  ['Duelist', 'duelist-myrmidon_c', 'Steel Sword'],
  ['Duelist 2', 'duelist-soldier_b', 'Steel Sword'],
  ['Berserker', 'berserker-fighter_c', 'Steel Axe'],
  ['Paladin 2', 'paladin-soldier_b', 'Steel Lance'],
  ['Great Knight', 'great_knight-knight_a', 'Steel Lance'],
  ['Dark Knight', 'dark_knight-cavalier_b', 'Steel Lance'],
  ['Warlock', 'warlock-mage_b', 'Breachbolt'],
  ['Trickster', 'trickster-thief_e', 'Steel Sword'],
  ['Hunter', 'hunter-mercenary_a', 'Steel Sword'],
  ['Battle Monk', 'battle_monk-cleric_a', 'Glimmer'],
  ['General 2', 'general-knight_c', 'Steel Lance'],
  ['Warrior 2', 'warrior-fighter_d', 'Steel Axe'],
  ['Sniper 2', 'sniper-archer_d', 'Steel Bow'],
  ['Sage 2', 'sage-mage_e', 'Breachbolt'],
  ['Assassin 2', 'assassin-thief_c', 'Steel Sword'],
  ['Berserker 2', 'berserker-fighter_e', 'Steel Axe'],
  ['Great Knight 2', 'great_knight-knight_c', 'Steel Lance'],
  ['Dark Knight 2', 'dark_knight-cavalier_d', 'Steel Lance'],
  ['Warlock 2', 'warlock-mage_e', 'Breachbolt'],
  ['Trickster 2', 'trickster-thief_c', 'Steel Sword'],
  ['Hunter 2', 'hunter-mercenary_d', 'Steel Sword'],
  ['Battle Monk 2', 'battle_monk-cleric_c', 'Glimmer'],
  ['Bard 2', 'bard-dancer_e', 'Steel Sword'],
  ['Pegasus Knight 2', 'pegasus_knight-pegasus_d', 'Steel Lance'],
  ['Fighter 3', 'fighter-fighter_c', 'Steel Axe'],
  ['Mercenary 3', 'mercenary-mercenary_b', 'Steel Sword'],
  ['Dancer 3', 'dancer-dancer_c', 'Steel Sword'],
  ['Iron Captain', 'boss_iron_captain', 'Steel Lance'],
  ['Warchief', 'boss_warchief', 'Steel Axe'],
  ['Knight Commander', 'boss_knight_commander', 'Steel Lance'],
  ['Archmage', 'boss_archmage', 'Breachbolt'],
  ['Dark Rider', 'boss_dark_rider', 'Steel Lance'],
  ['Blade Lord', 'boss_blade_lord', 'Silver Sword'],
  ['Iron Wall', 'boss_iron_wall', 'Steel Lance'],
  ['Berserker King', 'boss_berserker_king', 'Steel Axe'],
  ['The Lieutenant', 'boss_the_lieutenant', 'Foregone'],
  ['The Emperor', 'boss_the_emperor', 'Silver Lance'],
  ['Iron Guardian', 'enemy_iron_guardian', 'Ironfall Maul'],
  ['The Entity', 'boss_the_entity', 'Silver Sword', 'Sword', 3],
]);
/**
 * The ones everybody has with a weapon (critMoves/shared.js), on some of those who play them:
 * [who, sprite, weapon, its type, how far the foe stands]. First in the bar.
 */
export const SHARED_SHOW = Object.freeze([
  ['Hunter, bow', 'hunter-mercenary_a', 'Steel Bow', 'Bow', 2],
  ['Assassin, bow', 'assassin-thief_a', 'Steel Bow', 'Bow', 2],
  ['Warrior, bow', 'warrior-fighter_a', 'Steel Bow', 'Bow', 2],
  ['Bow Knight, bow', 'bow_knight-archer_a', 'Steel Bow', 'Bow', 2],
  ['Bow Knight, sword', 'bow_knight-archer_a', 'Steel Sword', 'Sword', 1],
  ['Paladin, sword', 'paladin-soldier_a', 'Steel Sword', 'Sword', 1],
  ['Falcon Knight, sword', 'falcon_knight-pegasus_a', 'Steel Sword', 'Sword', 1],
  ['Hero, axe', 'hero-mercenary_a', 'Steel Axe', 'Axe', 1],
  ['General, axe', 'general-knight_a', 'Steel Axe', 'Axe', 1],
  ['Wyvern Lord, axe', 'wyvern_lord-wyvern_a', 'Steel Axe', 'Axe', 1],
  ['Duelist, lance', 'duelist-myrmidon_a', 'Steel Lance', 'Lance', 1],
  ['Dark Knight, tome', 'dark_knight-cavalier_a', 'Breachbolt', 'Tome', 2],
  ['Soldier, javelin', 'soldier-soldier_a', 'Javelin', 'Lance', 2],
  ['Pegasus Knight, javelin', 'pegasus_knight-pegasus_a', 'Javelin', 'Lance', 2],
  ['Fighter, hand axe', 'fighter-fighter_a', 'Hand Axe', 'Axe', 2],
  ['Great Knight, hand axe', 'great_knight-knight_a', 'Hand Axe', 'Axe', 2],
  ['Myrmidon, Gale Blade', 'myrmidon-myrmidon_a', 'Gale Blade', 'Sword', 2],
  ['Edric, Thunderbrand', 'lord_edric', 'Thunderbrand', 'Sword', 2],
  ['Edric, lance', 'lord_edric_promoted', 'Steel Lance', 'Lance', 1],
  ['Kira, sword', 'lord_kira_promoted', 'Steel Sword', 'Sword', 1],
  ['Enemy Soldier', 'enemy_soldier', 'Steel Lance', 'Lance', 1],
  ['Enemy Fighter', 'enemy_fighter', 'Steel Axe', 'Axe', 1],
  ['Enemy Mercenary', 'enemy_mercenary', 'Steel Sword', 'Sword', 1],
]);
const LARGE = ['enemy_iron_guardian']; // fills 2x2 tiles
const SHOW = [...SHARED_SHOW, ...CRIT_SHOW];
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

  const play = async ([who, sprite, weapon, shared, distance], side) => {
    const type = shared ?? castOf(sprite).move.weapon;
    const far = distance ?? (FAR.includes(type) ? 2 : 1);
    const range = far > 1 ? `1-${far}` : '1';
    const [dx, dy] = onTheMap(scene.grid, SIDES[side]);
    dress(scene, striker, who, sprite, { name: weapon, type, range });
    place(scene, striker, middle.col, middle.row);
    const past = far + (dx + dy > 0 ? striker.footprint.width - 1 : 0);
    place(scene, foe, striker.col + dx * past, middle.row + dy * past);
    // its drawings are fetched and coloured while the battle idles
    for (let i = 0; i < 60 && !stopped; i++) {
      if (readyCrit(striker, { weaponType: type, distance: far })) break;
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
      await play(SHOW[i], side);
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
  unit.name = who.split(',')[0];
  unit.isLord = sprite.startsWith('lord_');
  if (!unit.isLord) unit.className = unit.name.replace(/ \d$/, '');
  const body = LARGE.includes(sprite) ? 2 : 1;
  unit.footprint = { width: body, height: body };
  unit.weapon = { ...unit.weapon, ...weapon };
  unit.graphic.setTexture(`traced-${sprite}`, 'idle0').setFlipX(false);
}

function place(scene, unit, col, row) {
  Object.assign(unit, { col, row });
  scene.updateUnitPosition(unit);
  const center = bodyCenter(unit);
  const { x, y } = scene.grid.gridToPixel(center.col, center.row);
  unit.graphic.setPosition(x, y);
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
    SHOW.map(([name], i) => [i, name]),
  );
  const side = select(
    'Where the foe stands',
    Object.keys(SIDES).map((name) => [name, `foe ${name}`]),
  );
  const go = (from, count) => run(from, count, side.value, (i) => (who.value = String(i)));
  button('Play', () => go(Number(who.value), 1));
  button('Next', () => go((Number(who.value) + 1) % SHOW.length, 1));
  button('All', () => go(0, SHOW.length));
  for (const type of ['pointerdown', 'pointerup', 'keydown'])
    bar.addEventListener(type, (e) => e.stopPropagation());
  return bar;
}
