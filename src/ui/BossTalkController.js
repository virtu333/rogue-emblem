// BossTalkController — a boss with a page in the Compendium, in his own battle.
//
// The rules are engine/Profiles.js (docs/specs/profiles.md): his page opens when the army first
// stands before him; once he has been talked to he goes by his own name; and while his page
// waits for nothing else, a lord beside him has Talk.
//
// Talking wins the battle as killing him would: the same gold and EXP, to the lord who spoke,
// and the trophy he leaves behind. Nothing is given before the last line is read, so an app
// closed in the middle of it opens on the battle as it stood before Talk. The page itself is
// filled by PostCombatController.recordBossFall, once the win is on disk.

import { bossTalkEntries, bossTalkTarget, knownBossName } from '../engine/Profiles.js';
import { isPrologueRun } from '../engine/ScriptedBattle.js';
import { battleSession, isCurrentBattleSession } from './BattleSession.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';

export const BOSS_LEAVES_MS = 900;

const metaOf = (scene) =>
  scene.runManager && !isPrologueRun(scene.runManager) ? scene.registry?.get?.('meta') : null;

/** The battle has its units: open the boss's page, and call him by the name the save knows. */
export function greetBoss(scene) {
  const meta = metaOf(scene);
  const boss = scene.isBoss ? (scene.enemyUnits || []).find((unit) => unit.isBoss) : null;
  if (!meta || !boss) return;
  const known = knownBossName(meta, boss.name);
  if (known) boss.knownAs = known;
  meta.meetProfile?.(boss.name);
}

/** The Talk command for a lord beside a boss who would listen, as `[label, run]`, or null. */
export function bossTalkCommand(scene, lord) {
  const boss = scene.isBoss ? bossTalkTarget(metaOf(scene), lord, scene.enemyUnits) : null;
  return boss ? ['Talk', () => talkToBoss(scene, lord, boss)] : null;
}

/** The weapon a boss leaves behind when he goes, as a fresh copy, or null. */
function trophyOf(gameData, boss) {
  const weapon = (gameData?.weapons || []).find((entry) => entry?.trophyOf === boss.name);
  return weapon ? structuredClone(weapon) : null;
}

async function talkToBoss(scene, lord, boss) {
  const session = battleSession(scene);
  scene.hideActionMenu();
  scene.commitVisionSnapshotIfPending();
  scene._clearCombatRollSession?.();
  scene.battleState = 'COMBAT_RESOLVING';
  const lordPortrait = scene._getPortraitKey?.(lord);
  const lines = bossTalkEntries(boss.name, lord.name).map((entry) =>
    entry.speaker === lord.name && lordPortrait ? { ...entry, portrait: lordPortrait } : entry,
  );
  await safeBattlePresentation(
    'boss talk',
    () => scene._showStorySequence(lines, { cast: 'exact' }),
    { scene },
  );
  if (!isCurrentBattleSession(scene, session)) return;
  await safeBattlePresentation('boss leaves', () => walkOut(scene, boss), { scene });
  if (!isCurrentBattleSession(scene, session)) return;

  await scene.awardXP(lord, boss, true, boss.currentHP, boss.currentHP);
  if (!isCurrentBattleSession(scene, session)) return;
  scene._applyKillRewards(boss, lord);
  scene.enemyUnits.splice(scene.enemyUnits.indexOf(boss), 1);
  const trophy = trophyOf(scene.gameData, boss);
  if (trophy) scene.runManager._keepMigratedItem(trophy);
  scene._talkedDown = { boss: boss.name, trophy: trophy?.name ?? null };
  safeBattlePresentation('boss gone', () => scene.removeUnitGraphic(boss), { scene });
  scene.onVictory();
}

/** He fades from the map; with Reduce motion he is simply gone. */
function walkOut(scene, boss) {
  scene._bossPresence?.hide?.();
  const still = scene.registry?.get?.('settings')?.getReduceMotion?.();
  const shapes = [
    boss.graphic,
    boss.label,
    boss.factionIndicator,
    boss.hpBar?.bg,
    boss.hpBar?.fill,
  ];
  const targets = shapes.filter((shape) => shape?.active);
  if (still || !targets.length || !scene.tweens?.add) return undefined;
  return new Promise((resolve) => {
    scene.tweens.add({
      targets,
      alpha: 0,
      duration: BOSS_LEAVES_MS,
      ease: 'Sine.easeIn',
      onComplete: resolve,
      onStop: resolve,
    });
  });
}
