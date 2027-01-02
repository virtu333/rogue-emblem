// The review of the Compendium's pages with blanks (docs/specs/profiles.md), dev server and deploy
// previews only: `?devScene=nodemap&preset=profile` opens the route map one step before the Iron
// Wall with every clue of his but the question found, and the held pages open too: the
// Lieutenant's with his three questions to answer, Sera's two blanks in. `&story=ready` has every
// page one blank from full, `named` every page full. `?devScene=battle&preset=profile&devNode=boss`
// opens the Iron Wall's battle. Either way the commander starts it two steps from him.

import { showHeldProfiles } from '../engine/Profiles.js';
import { addReviewArmy } from './devReviewArmy.js';

const PLACES_WALKED = Object.freeze({
  the_breach: [2, '', 0],
  the_riders_cross: [1, '', 0],
  the_copying_room: [1, '', 1],
  a_drowned_village: [2, '', 1],
  the_novices_wing: [1, '', 0],
  the_dry_way: [1, '', 0],
  two_bells_chapel: [1, '', 0],
  cockcrow_chapel: [1, '', 0],
  birchwick: [1, '', 0],
  the_chapter_house: [1, '', 0],
});
const BOOKS_FOUND = Object.freeze([
  'Drill Primer',
  'Quickstep Scroll',
  'Lunge Scroll',
  'Gale Cut Scroll',
  'Riposte Scroll',
  'Pass Scroll',
  'Witchcut Scroll',
  'Vengeance Scroll',
]);

export function applyProfileReviewMeta(meta, gameData, story = 'open') {
  showHeldProfiles();
  const acts = ['reachedAct1', 'reachedAct2', 'reachedAct3', 'reachedAct4', 'reachedFinalBoss'];
  for (const act of acts) meta.milestones.add(act);
  meta.storyFlags.bossSlain = { 'Dark Rider': 1, 'Iron Wall': 1 };
  meta.placesWalked = structuredClone(PLACES_WALKED);
  // About what a save has found by its third run or so, the answers among them.
  const skills = (gameData?.skills || []).map(({ id }) => id);
  meta.skillsSeen = skills.filter((id, i) => i % 3 === 0 || id === 'defiant').sort();
  meta.itemsSeen = [...BOOKS_FOUND].sort();
  const answered = (ids) => (story === 'open' ? [] : ids);
  const page = { met: true, misses: 0, named: false };
  meta.profiles = {
    iron_wall: { ...page, answered: answered(['stand']), named: story === 'named' },
    the_lieutenant: {
      ...page,
      answered: answered(['book:Lunge Scroll', 'slept:the_chapter_house', 'years']),
    },
    sera: { ...page, answered: answered(['twice:cockcrow_chapel']) },
  };
  if (story === 'open') return;
  meta.placesWalked.the_chapter_house = [2, '', 1];
  if (story === 'named')
    for (const end of ['lastThread:named', 'lastThread:done']) meta.milestones.add(end);
}

/** Act III, an army its size, and every stop up to the boss walked. */
export function prepareProfileReviewRun(runManager) {
  while (
    runManager.currentAct !== 'act3' &&
    runManager.actIndex < runManager.actSequence.length - 1
  )
    runManager.advanceAct();
  addReviewArmy(runManager, { act: runManager.currentAct, seed: runManager.runSeed });
  const { nodes, bossNodeId } = runManager.nodeMap;
  const boss = nodes.find((node) => node.id === bossNodeId);
  const into = (id) => nodes.find((node) => node.edges?.includes(id));
  const road = [];
  for (let node = into(boss.id); node; node = into(node.id)) road.unshift(node);
  for (const node of road) runManager.markNodeComplete(node.id);
  // Him whatever the draw says, so the page's every state can be met; two steps away.
  boss.battleParams.bossName = 'Iron Wall';
  boss.battleParams.devScenario = 'beside_boss'; // devScenarios.js
  // A second visit: Sera speaks there once the battle is won, which fills a blank of hers.
  boss.place = 'the_chapter_house';
}
