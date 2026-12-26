/**
 * areaArtCast — what is seen of an area art beside its first strike: each foe it catches
 * (`presentAreaBlow`), and the cast of one that is aimed at the ground (Starfall Volley,
 * Stormcall) or leapt (Lionheart Thrust) before its blows are shown: its name and portrait,
 * as for any legendary art, then the cast or the leap itself (ui/ArtMoves.js). The strike is
 * already committed and paid for when this runs (AreaTargetingController), and nothing here
 * can change it.
 */
import { areaTilesFor } from '../engine/AreaShapes.js';
import { areaVictims } from '../engine/AreaDamage.js';
import { canInspectUnit } from '../engine/BattleInformation.js';
import { isLeapArt } from '../engine/AreaStrike.js';
import { getWeaponArtArea } from '../engine/WeaponArtSystem.js';
import { fxFamilyForWeapon } from '../art/combatFx/fxFamilies.js';
import { FX_TILE, fxSeed } from '../art/combatFx/strikePlan.js';
import { floatCombatNumber } from './CombatNumberFloat.js';
import { CombatFxController } from './CombatFxController.js';
import { ProcBannerController } from './ProcBannerController.js';
import { PROC_CATEGORY } from './ProcVisualTheme.js';
import { isCurrentBattleSession } from './BattleSession.js';
import { attachThreadbind } from './ThreadbindController.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';

const VAULT_MS = 260;
const PLAIN_LEAP_MS = 160;

const fxOf = (scene) => (scene._combatFx ||= new CombatFxController(scene));

/** Name the art over its user, and show the user's face for a legendary one. */
async function announce(scene, unit, art) {
  const banners = (scene._procBanner ||= new ProcBannerController(scene));
  const entry = { id: 'weapon_art', name: art.name, category: PROC_CATEGORY.ART };
  const legendary = art.tierAffinity === 'Legendary';
  const split = { striker: [entry], target: [] };
  banners.showStrikeProcChips(split, unit, null, { artNamed: legendary });
  if (!legendary) return;
  await banners.showCutIn({
    unit,
    unitName: unit.name,
    weaponName: unit.weapon?.name || '',
    portraitKey: scene._getPortraitKey?.(unit),
    label: art.name,
    category: 'art',
    side: unit.faction === 'player' ? 'left' : 'right',
  });
}

/** The point on a tile's ground where what falls on it lands. */
function ground(scene, { col, row }) {
  const at = scene.grid.gridToPixel(col, row);
  return { x: at.x, y: at.y + FX_TILE / 2 - 4 };
}

/** Awaited until the blows of an art aimed at `center` are due. */
export function presentAreaCast(scene, { unit, weapon, art, center, session }) {
  return safeBattlePresentation(
    'area cast',
    async () => {
      await announce(scene, unit, art);
      if (isLeapArt(art) || !isCurrentBattleSession(scene, session)) return;
      const bounds = { cols: scene.grid.cols, rows: scene.grid.rows };
      const area = getWeaponArtArea(art);
      const tiles = areaTilesFor(area, { attacker: unit, center }, bounds);
      const fx = fxOf(scene);
      await fx.arts.cast(unit, art, fxFamilyForWeapon(weapon, { distance: 2 }), {
        center: ground(scene, center),
        tiles: tiles.map((tile) => ground(scene, tile)),
        seed: fxSeed(unit.battleEntityId || unit.name, art.id, scene.turnManager?.turnNumber),
        bow: weapon?.type === 'Bow',
        draw: area.binds ? () => castThreads(scene, unit, area, center) : null,
        onSound: () => {
          if (scene.registry?.get?.('audio')) fx.playStrikeSound(scene.getWeaponSFX(unit));
        },
      });
    },
    { scene },
  );
}

/** Sera's Threadbind: her threads run out to every foe on the blast's tiles. */
function castThreads(scene, unit, area, center) {
  const world = scene._postCombatWorld();
  const foes = areaVictims({ source: unit, center, area, units: scene.enemyUnits, world });
  return attachThreadbind(scene)?.cast(unit, foes, ground(scene, center));
}

/** The blows of a cast are done: threads still in the caster's hand let go (awaited). */
export function presentAreaCastEnd(scene) {
  return safeBattlePresentation('area cast end', () => scene._threadbind?.letGo(), { scene });
}

/** An area art that rolls for each foe went by this one. */
export function presentAreaMiss(scene, unit) {
  if (!canInspectUnit(scene.grid, unit)) return;
  scene._threadbind?.slip(unit);
  scene._showStrikeMiss(unit, Boolean(scene._reduceMotion?.()));
}

/** How a settled leap is drawn: options for presentSettledMoves. */
export function leapPresentation(scene, unit, to) {
  const onStep = safeBattlePresentation(
    'leap flight',
    () => fxOf(scene).arts.vault(unit, scene.grid.gridToPixel(to.col, to.row)),
    { scene },
  );
  return typeof onStep === 'function'
    ? { duration: VAULT_MS, onStep }
    : { duration: PLAIN_LEAP_MS };
}

/** The leap has come down. */
export function presentLanding(scene, unit) {
  safeBattlePresentation('leap landing', () => fxOf(scene).arts.landed(unit), { scene });
}

const blowsNow = new WeakMap(); // unit -> { at, count } of the blows it took this instant

/**
 * One foe takes its share of an area art: the same number and flinch as the foe the art was
 * aimed at. An art that strikes a foe more than once stacks its numbers.
 */
export function presentAreaBlow(scene, unit, damage) {
  safeBattlePresentation(
    'area blow',
    () => {
      const at = scene.time?.now ?? 0;
      const last = blowsNow.get(unit);
      const count = last?.at === at ? last.count + 1 : 0;
      blowsNow.set(unit, { at, count });
      const pos = scene.grid.gridToPixel(unit.col, unit.row);
      floatCombatNumber(scene, {
        kind: 'strike',
        value: damage,
        x: pos.x,
        y: pos.y - 16 - count * 11,
        reducedMotion: Boolean(scene._reduceMotion?.()),
      });
      if (count === 0) fxOf(scene).arts.areaHit(unit);
    },
    { scene },
  );
}
