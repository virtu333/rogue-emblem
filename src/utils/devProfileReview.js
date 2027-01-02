// The review of a boss's page in the Compendium (docs/specs/profiles.md), dev server and deploy
// previews only: `?devScene=nodemap&preset=profile` opens the route map one step before the Iron
// Wall with every clue but the question found, and `&story=ready` with that answered too
// (`named`: he has been talked to already). `?devScene=battle&preset=profile&devNode=boss` opens
// his battle. Either way the commander starts it two steps from him.

import { addReviewArmy } from './devReviewArmy.js';

export function applyProfileReviewMeta(meta, gameData, story = 'open') {
  for (const act of ['reachedAct1', 'reachedAct2', 'reachedAct3']) meta.milestones.add(act);
  meta.storyFlags.bossSlain = { 'Dark Rider': 1, 'Iron Wall': 1 };
  meta.placesWalked = {
    the_breach: [2, '', 0],
    the_riders_cross: [1, '', 0],
    a_drowned_village: [2, '', 1],
  };
  // About what a save has found by its third run or so, the answer among them.
  const skills = (gameData?.skills || []).map(({ id }) => id);
  meta.skillsSeen = skills.filter((id, i) => i % 3 === 0 || id === 'defiant').sort();
  meta.profiles = {
    iron_wall: {
      met: true,
      answered: story === 'open' ? [] : ['stand'],
      misses: 0,
      named: story === 'named',
    },
  };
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
}
