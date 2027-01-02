// Review links for the last thread (docs/specs/last-thread.md): `?devScene=lastthread[&part=…]`.
// Dev routes only (the dev server and deploy previews, never the production site). With no part,
// a page of links to each one (ui/lastThread/review.js).
//
//   part=camp         the camp after a few wins: five lords to choose from, three of them in the
//                     cloth (`&lords=7` every length woven)
//   part=captain      a captain's stop with what they carried (`&act=1..4`)
//   part=talks        the four talks at the acts' ends, one after another
//   part=landing      the night before his door, all four keepsakes held
//   part=gate         his door (`&keepsakes=3`: one is missing)
//   part=stair        the Ruins after it
//   part=door         the last door, with the rewinds to tie it
//   part=fight        the last battle from its first turn
//   part=bell         the same battle, one good hit from the moment it takes the fight back
//   part=blow         the same battle after the bell, one good hit from its end
//   part=ending       from the last blow to the last shot (`&from=` starts at a scene: one of
//                     Ending.js's ENDING_SCENES)
//
// The choices still open, on any of them: `&copies=6`, `&hp=180` (its second bar),
// `&cost=max|none`, `&seen=1` (a save that has seen the ending).
// They change this page's game data only.

import { deployLimitsForParams, runDeployLimits } from '../engine/BattleDeployCount.js';
import { MetaProgressionManager } from '../engine/MetaProgressionManager.js';
import { RunManager } from '../engine/RunManager.js';
import { buildStartingLord } from '../engine/StartingArmy.js';
import { keyedBattleRandom } from '../engine/BattleRng.js';
import { withEclipseSeed } from '../engine/EclipseSystem.js';
import {
  applyLevelUpGains,
  createUnit,
  getWeaponByTier,
  levelUp,
  promoteUnit,
  resolvePromotionTargets,
} from '../engine/UnitManager.js';
import {
  LAST_THREAD_MILESTONES,
  lastThreadRecord,
  writableLastThreadRecord,
} from '../engine/LastThread.js';
import { unitIdentityKey } from '../engine/UnitIdentity.js';
import { NODE_TYPES } from './constants.js';
import { ensureItemUid } from './itemUid.js';

const META_KEY = 'emblem_rogue_dev_last_thread';
const SEED = 42;
const ACTS = ['act1', 'act2', 'act3', 'act4'];
// Base class, name, the class they promoted to: a winning army for a first look at the fight.
const SOLDIERS = [
  ['Knight', 'Osric', 'General'],
  ['Archer', 'Juniper', 'Sniper'],
  ['Cleric', 'Hazel', 'Bishop'],
];
const LORDS = ['Voss', 'Kira', 'Cael'];

const number = (params, key) => {
  const raw = params.get(key);
  return raw === null || raw.trim() === '' || !Number.isFinite(Number(raw)) ? null : Number(raw);
};

/** What the address asks for (devRoutes.js keeps it on the startup config). */
export function parseLastThreadReview(search) {
  const params = new URLSearchParams(search || '');
  return {
    part: params.get('part') || 'page',
    act: number(params, 'act'),
    keepsakes: number(params, 'keepsakes'),
    lords: number(params, 'lords'),
    from: params.get('from') || null,
    hp: number(params, 'hp'),
    copies: number(params, 'copies'),
    cost: params.get('cost') || null,
    seen: params.get('seen') === '1',
  };
}

/** This page's game data with the review's switches (the loaded data is untouched). */
export function withLastThreadSwitches(gameData, review) {
  const config = structuredClone(gameData.lastThread);
  const { rules } = config;
  config.enabled = true;
  if (review.hp !== null) rules.secondBar = Math.max(20, Math.min(400, review.hp));
  if (review.copies !== null) rules.copies.max = Math.max(0, Math.min(8, review.copies));
  if (['current', 'max', 'none'].includes(review.cost)) rules.rewindCost = review.cost;
  return { ...gameData, lastThread: config };
}

function raise(unit, level, rng) {
  while (unit.level < level) {
    const gains = levelUp(unit, rng);
    if (!gains) break;
    applyLevelUpGains(unit, gains);
  }
}

function arm(unit, gameData) {
  const weapon = getWeaponByTier(unit.proficiencies, gameData.weapons, 'Silver');
  if (weapon) {
    const copy = ensureItemUid(structuredClone(weapon));
    unit.inventory = [copy, ...unit.inventory.filter((w) => w !== unit.weapon)].slice(0, 5);
    unit.weapon = copy;
  }
  const elixir = gameData.consumables.find((c) => c.name === 'Elixir');
  if (elixir) unit.consumables = [0, 1].map(() => ensureItemUid(structuredClone(elixir)));
  unit.currentHP = unit.stats.HP;
}

function promote(unit, className, gameData, rng) {
  raise(unit, 20, rng);
  const targets = resolvePromotionTargets(unit, gameData.classes, gameData.lords);
  const target = targets.find((c) => c.name === className) || targets[0];
  if (target) promoteUnit(unit, target, target.promotionBonuses || {}, gameData.skills);
  raise(unit, 18, rng);
}

/** Eight who could win it: five lords and three soldiers, promoted, in silver. */
function buildArmy(run) {
  const { gameData } = run;
  const rng = keyedBattleRandom(SEED, 'last-thread-review:army');
  run.roster = run.roster.filter((unit) => unit.isLord);
  for (const name of LORDS) {
    const def = gameData.lords.find((lord) => lord.name === name);
    if (def) run.roster.push(buildStartingLord(run, def, { isCommander: false }));
  }
  for (const [base, name] of SOLDIERS) {
    const classData = gameData.classes.find((c) => c.name === base);
    run.roster.push(createUnit(classData, 1, gameData.weapons, { name, rng }));
  }
  for (const unit of run.roster) {
    promote(unit, SOLDIERS.find(([, name]) => name === unit.name)?.[2], gameData, rng);
    arm(unit, gameData);
    run.assignUnitUid(unit);
  }
  for (const [name, className] of [
    ['Garrow', 'Soldier'],
    ['Maren', 'Mage'],
    ['Astrid', null],
  ]) {
    const lord = gameData.lords.find((entry) => entry.name === name);
    const unit = lord
      ? buildStartingLord(run, lord, { isCommander: false })
      : createUnit(
          gameData.classes.find((c) => c.name === className),
          7,
          gameData.weapons,
          { name, rng },
        );
    unit.currentHP = 0;
    run.assignUnitUid(unit);
    run.fallenUnits.push(unit);
  }
  run.ensurePortraitVariants();
}

function buildMeta(gameData, review) {
  try {
    globalThis.localStorage?.removeItem(META_KEY);
  } catch {
    /* no storage: a fresh record all the same */
  }
  const meta = new MetaProgressionManager(gameData.metaUpgrades, META_KEY);
  for (const won of ['beatAct1', 'beatAct2', 'beatAct3', 'beatGame', 'beatDusk', 'beatHard'])
    meta.milestones.add(won);
  if (review.seen) meta.milestones.add(LAST_THREAD_MILESTONES.done);
  const woven = review.lords ?? 3;
  const all = ['Edric', 'Sera', 'Voss', 'Kira', 'Rowan', 'Astrid', 'Cael'];
  const names = all.slice(0, woven);
  const soldier = (name) => ({
    name,
    className: 'Lord',
    level: 12,
    isLord: true,
    tier: 'promoted',
  });
  meta.lordsMet = all.slice(0, Math.max(5, woven)).sort();
  meta.runRecords = [
    { id: 'dev-lt-1', difficulty: 'hard', roster: names.slice(0, 2).map(soldier), fallen: [] },
    { id: 'dev-lt-2', difficulty: 'hard', roster: names.map(soldier), fallen: [] },
  ];
  return meta;
}

/** Walk the road to the first node `wanted` picks, and stand before it. */
function walkTo(run, wanted) {
  const byId = new Map(run.nodeMap.nodes.map((node) => [node.id, node]));
  const target = run.nodeMap.nodes.find(wanted);
  if (!target) return null;
  const parent = new Map([[run.nodeMap.startNodeId, null]]);
  const queue = [run.nodeMap.startNodeId];
  while (queue.length && !parent.has(target.id)) {
    const id = queue.shift();
    for (const edge of byId.get(id)?.edges || [])
      if (!parent.has(edge)) {
        parent.set(edge, id);
        queue.push(edge);
      }
  }
  const road = [];
  for (let id = parent.get(target.id); id; id = parent.get(id)) road.unshift(id);
  for (const id of road) run.markNodeComplete(id);
  return target;
}

function buildRun(gameData, meta, review) {
  const run = new RunManager(gameData, {
    ...(meta.getActiveEffects({ weaponArtCatalog: gameData.weaponArts?.arts || [] }) || {}),
    startingLords: { commander: 'Edric', partner: 'Sera' },
  });
  run.startRun({ runSeed: SEED, difficultyId: 'lunatic' });
  buildArmy(run);
  run.visionChargesRemaining = 6;
  run.visionCount = 5;
  const act = review.part === 'captain' ? Math.min(4, Math.max(1, review.act || 1)) : 5;
  run.markDialogueShown('runStart');
  run.completedBattles = (act - 1) * 4 + 1;
  while (run.actIndex < act - 1) run.advanceAct();
  const record = writableLastThreadRecord(run);
  const held = review.part === 'captain' ? act - 1 : (review.keepsakes ?? 4);
  record.keepsakes = ACTS.slice(0, Math.max(0, Math.min(4, held)));
  const uid = (name) => run.roster.find((unit) => unit.name === name)?.unitUid;
  record.undone = ['Edric', 'Edric', 'Voss', 'Juniper', 'Hazel', 'Osric']
    .map((name, i) => ({ uid: uid(name), name, battle: i + 1 }))
    .filter((entry) => entry.uid);
  return run;
}

const isFinale = (node) => node.battleParams?.bossRole === 'finale';
const STOPS = {
  landing: (node) => node.descentKey === 'landing' || node.title === 'The Landing',
  gate: (node) => node.battleParams?.bossRole === 'gate',
  stair: (node) => node.type === NODE_TYPES.RUINS,
  door: isFinale,
  fight: isFinale,
  bell: isFinale,
  blow: isFinale,
  ending: isFinale,
  talks: (node) => node.type === NODE_TYPES.BATTLE,
  captain: (node) => node.battleParams?.lieutenantMark === true,
};

/** The scene and its data for a review link (devStartup.js). */
export function buildLastThreadRoute(sourceData, registry, config) {
  const review = parseLastThreadReview(config.lastThread);
  const gameData = withLastThreadSwitches(sourceData, review);
  registry.set('activeSlot', null);
  const meta = buildMeta(gameData, review);
  registry.set('meta', meta);
  registry.set('lastThreadReview', review);
  if (review.part === 'camp') return { key: 'HomeBase', data: { gameData } };

  // The same army on every load: what it rolls is keyed here, not drawn from the page's dice.
  const run = withEclipseSeed('last-thread-review', () => buildRun(gameData, meta, review));
  const node = walkTo(run, STOPS[review.part] || isFinale);
  const record = lastThreadRecord(run);
  if (['stair', 'door', 'fight', 'bell', 'blow', 'ending'].includes(review.part)) {
    record.named = true;
    record.promised = true;
  }
  if (['fight', 'bell', 'blow', 'ending'].includes(review.part)) {
    record.tied = true;
    run.visionChargesRemaining = 2;
  }
  if (['page', 'landing', 'stair', 'door', 'talks'].includes(review.part) || !node)
    return { key: 'NodeMap', data: { gameData, runManager: run, difficultyId: 'lunatic' } };
  const battleParams = run.getBattleParams(node);
  // These start past the battle's opening: no placing the army, no picture of the boss, no lines.
  const further = ['captain', 'bell', 'blow', 'ending'].includes(review.part);
  if (further) {
    Object.assign(battleParams, { devScenario: `last_${review.part}`, devFrom: review.from });
    for (const unit of gameData.enemies?.bosses?.finalBoss || [])
      run.markDialogueShown(`boss_pre_${unit.name}`);
  }
  const { max } = runDeployLimits(run, deployLimitsForParams(battleParams));
  return {
    key: 'Battle',
    data: {
      gameData,
      runManager: run,
      roster: run.getRoster(),
      nodeId: node.id,
      battleParams,
      isBoss: node.type === NODE_TYPES.BOSS,
      isElite: battleParams.isElite === true,
      ...(further && {
        formationReturn: { deployed: run.getRoster().slice(0, max).map(unitIdentityKey) },
      }),
    },
  };
}
