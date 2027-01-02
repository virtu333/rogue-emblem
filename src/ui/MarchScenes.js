// MarchScenes — what the player is told of the Lieutenant's hunt at the run's first recruit stop
// of Act I (engine/MarchStory.js says which stop that is): the recruit's first words, and the
// Lieutenant on a far ridge once the battle is won, over his picture (ui/HollowSunPicture.js).
// Each is once a save, remembered as a meta milestone; without a meta neither is said.
// Presentation only.

import { MARCH_MILESTONES, huntedRecruitLine, sightingLines } from '../engine/MarchStory.js';
import { isRescueBattle } from '../engine/RescueObjective.js';
import { hasDOMHost } from '../utils/domUI.js';
import { battleSession, isCurrentBattleSession } from './BattleSession.js';
import { openPictureInTime } from './openPicture.js';

const CLOSE_MS = 700;

function due(scene, milestone) {
  const meta = scene.registry?.get?.('meta');
  return Boolean(
    scene.battleParams?.roadHunters &&
    meta?.recordMilestone &&
    meta.hasMilestone?.(milestone) === false,
  );
}

/** The recruit who has just joined: what they say of the road, or null for their own line. */
export function huntedTalkLine(scene, npc) {
  if (npc?.isLord || !due(scene, MARCH_MILESTONES.recruit)) return null;
  const line = huntedRecruitLine(scene.gameData?.dialogue, {
    captive: isRescueBattle(scene.battleParams),
  });
  if (line) scene.registry.get('meta').recordMilestone(MARCH_MILESTONES.recruit);
  return line;
}

/** This win is the one he is seen after. */
export const sightingDue = (scene) => due(scene, MARCH_MILESTONES.sighting);

/** The stop is won and saved: he is seen. Resolves whether he was. */
export async function presentSighting(scene) {
  if (!sightingDue(scene)) return false;
  const run = scene.runManager;
  const entries = sightingLines(scene.gameData?.dialogue, {
    roster: run?.roster,
    pair: run?.getStartingLordNames?.(),
  });
  if (!entries.length) return false;
  const session = battleSession(scene);
  const live = () => isCurrentBattleSession(scene, session);
  const picture = hasDOMHost()
    ? await openPictureInTime(
        () => import('./HollowSunPicture.js'),
        ({ WatchPicture }) => (live() ? new WatchPicture(scene, scene._getCeremonies()) : null),
      )
    : null;
  if (!live()) return false;
  try {
    void picture?.play('watch');
    await scene._showStoryDialogueOnce('march:sighting', entries);
    // Heard only once read, so a closed app costs nothing.
    if (live()) scene.registry.get('meta').recordMilestone(MARCH_MILESTONES.sighting);
  } catch (err) {
    console.warn('[BattleScene] the sighting failed:', err);
  } finally {
    if (live()) await picture?.close(CLOSE_MS);
    else picture?.destroy();
  }
  return true;
}
