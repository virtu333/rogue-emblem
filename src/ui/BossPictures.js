// BossPictures — two bosses who are met in a living picture (docs/specs/living-pictures.md):
// the Lieutenant among his mirrors, before his battle and again as he falls, and the thing
// below the stair opening its eyes. BattleScene and PostCombatController say when; the
// pictures themselves (ui/bossPictureKinds.js) load only for a battle that has one.
//
// Presentation only, and never a condition: no picture, or one that can't be had in time, and
// the battle opens and ends as it did before them (the card, then the lines, over the map).

import { buildNarrativeContext } from '../engine/NarrativeDirector.js';
import { isGateBossParams } from '../engine/Descent.js';
import { isScriptedBattle } from '../engine/ScriptedBattle.js';
import { hasDOMHost } from '../utils/domUI.js';
import { battleSession, isCurrentBattleSession } from './BattleSession.js';
import { duckMusic } from './ceremonyMusic.js';
import { openPictureInTime } from './openPicture.js';

const PICTURES = Object.freeze({ 'The Lieutenant': 'mirrors', 'The Entity': 'eye' });
const CLOSE_MS = 700;

/** The dialogue key of a boss's lines before the battle: with it, what was shown is known. */
export const bossLinesKey = (bossName) => `boss_pre_${bossName}`;

function kindFor(scene) {
  if (!scene?.isBoss || !scene.runManager || !hasDOMHost()) return null;
  if (isScriptedBattle(scene.battleParams)) return null;
  return PICTURES[scene._bossName] ?? null;
}

/** What the last mirror hides: daylight where he is the end of the road, else the way down. */
const beyondFor = (scene) => (isGateBossParams(scene.battleParams) ? 'door' : 'day');

/** This battle's boss has a picture: fetch it while the map is made ready. */
export function warmBossPicture(scene) {
  const kind = kindFor(scene);
  if (!kind) return;
  import('./bossPictureKinds.js')
    .then((m) => m.prefetchBossPicture(kind, { beyond: beyondFor(scene) }))
    .catch(() => {});
}

async function openPicture(scene, make) {
  const session = battleSession(scene);
  const live = () => isCurrentBattleSession(scene, session);
  const picture = await openPictureInTime(
    () => import('./bossPictureKinds.js'),
    (kinds) => (live() ? make(kinds, scene._getCeremonies()) : null),
  );
  if (picture && live()) return picture;
  picture?.destroy();
  return null;
}

/**
 * The picture a fresh battle opens on, its wordless moment seen, or null: no picture, or this
 * run has been here (a resume, back from the formation's Roster, the battle begun again).
 * The caller shows the boss's card and lines over it and closes it.
 */
export async function openBossPicture(scene) {
  const kind = kindFor(scene);
  if (!kind || scene._resumeCheckpoint || scene._formationReturn) return null;
  const bossName = scene._bossName;
  if (scene.runManager.hasShownDialogue?.(bossLinesKey(bossName))) return null;
  const { battleParams } = scene;
  const past = buildNarrativeContext({
    meta: scene.registry?.get?.('meta') || null,
    runManager: scene.runManager,
    battleParams,
    bossName,
    gameData: scene.gameData,
  });
  const again = past.bossSlainCount + past.bossKilledYouCount > 0;
  const picture = await openPicture(scene, (kinds, ceremonies) =>
    kind === 'eye'
      ? new kinds.EyePicture(scene, ceremonies, { band: battleParams?.riteBand ?? null })
      : new kinds.MirrorPicture(scene, ceremonies),
  );
  if (!picture) return null;
  duckMusic(scene, kind === 'eye' ? 0.05 : 0.22, { attack: 1.2, hold: 0, release: 0 });
  await picture.play(kind === 'eye' ? (again ? 'again' : 'wake') : again ? 'enterAgain' : 'enter');
  duckMusic(scene, 1, { attack: 1.6, hold: 0, release: 0 });
  // Its painter failed on the way: the boss is met as he is without a picture.
  if (!picture.painted) {
    picture.destroy();
    return null;
  }
  return {
    /** The eye is its own card: it has no name, and was just seen. */
    isCard: kind === 'eye',
    linesOver: (entries) => (kind === 'eye' ? withoutSilence(entries) : entries),
    close: () => picture.close(CLOSE_MS),
  };
}

/** Its lines without the "..." that stands for it where it isn't seen. */
export function withoutSilence(entries) {
  if (!Array.isArray(entries) || entries.length < 2) return entries;
  const [first, second, ...rest] = entries;
  if (first?.speaker || !/^[.…\s]*$/.test(first?.line ?? '')) return entries;
  // A pooled exchange is remembered by the key its first entry carries.
  return [first.lineKey ? { ...second, lineKey: first.lineKey } : second, ...rest];
}

/**
 * A boss's last words (PostCombatController.recordBossFall). The Lieutenant's are said over
 * his mirrors: all but one break, he speaks, the last one goes. At the end of the road the
 * picture stays up until the run's end card has the screen (`dropBossPicture`).
 */
export async function presentBossFall(scene, { bossName, entries, again = false }) {
  const session = battleSession(scene);
  const key = `boss_defeat_${bossName}`;
  const beyond = beyondFor(scene);
  const picture =
    kindFor(scene) === 'mirrors' && !scene.runManager.hasShownDialogue?.(key)
      ? await openPicture(
          scene,
          (kinds, ceremonies) =>
            new kinds.MirrorPicture(scene, ceremonies, { fallen: true, beyond }),
        )
      : null;
  if (!isCurrentBattleSession(scene, session)) return;
  if (!picture) return void (await scene._showStoryDialogueOnce(key, entries));
  const live = () => isCurrentBattleSession(scene, session);
  duckMusic(scene, 0.1, { attack: 0.8, hold: 0, release: 0 });
  try {
    await picture.play(again ? 'shatterAgain' : 'shatter');
    if (live()) await scene._showStoryDialogueOnce(key, entries);
    const last = beyond === 'door' ? 'lastDoor' : 'lastDay';
    if (live()) await picture.play(again ? `${last}Again` : last);
  } finally {
    if (live() && scene.runManager.isRunComplete?.()) scene._bossPicture = picture;
    else {
      duckMusic(scene, 1, { attack: 1.2, hold: 0, release: 0 });
      await picture.close(CLOSE_MS);
    }
  }
}

/** Take down the picture a finished run was left on (its end card could not open). */
export function dropBossPicture(scene) {
  scene?._bossPicture?.destroy();
  if (scene) scene._bossPicture = null;
}
