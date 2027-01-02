// Real runs, saved at every stop: the saves the save-format tests read (every place a played run
// stores something, without a list of the places).
import { installStatefulSeed, restoreStatefulRandom } from '../../sim/lib/StatefulRNG.js';
import { ClaimingRunDriver } from '../sim/ClaimingRunDriver.js';

const copy = (value) => JSON.parse(JSON.stringify(value));
/** Set and cleared inside one node, so they are caught as they are set. */
const INSIDE_A_NODE = ['pendingBattleReward', 'pendingBossRecruit', 'contractOwed'];

/** Play one run and return its saves: whenever it is given something to hold, and after each node. */
export async function playedSaves(data, { seed, difficultyId }) {
  const saves = [];
  installStatefulSeed(seed);
  // The run's own seed too: left out, startRun takes the clock's and every test run differs.
  const driver = new ClaimingRunDriver(data, {
    invincibility: true,
    runOptions: { difficultyId, runSeed: seed },
  });
  driver.init();
  const run = driver.runManager;
  let reward = null;
  const take = () => {
    const saved = copy(run.toJSON());
    // The driver takes a boss's reward before its recruit; the game offers the recruit first and
    // saves both at the victory (PostCombatController), so the reward is put back beside it.
    if (saved.pendingBossRecruit) saved.pendingBattleReward ||= reward;
    reward = saved.pendingBattleReward || reward;
    saves.push(saved);
  };
  take();
  // A recruit gets its face as the battle map draws it (ui/BattlePortraitVariants.js), so it has
  // one by the victory. The driver draws nothing.
  // And nothing is saved halfway through settling a battle: what is set inside it (a contract owed)
  // is saved once it is done, when the Eclipse has taken what the battle's shadow owes it.
  const completeBattle = run.completeBattle.bind(run);
  let settling = false;
  let owed = false;
  run.completeBattle = (...args) => {
    settling = true;
    let result;
    try {
      result = completeBattle(...args);
    } finally {
      settling = false;
    }
    run.ensurePortraitVariants();
    if (owed) take();
    owed = false;
    return result;
  };
  for (const key of INSIDE_A_NODE) {
    let held = run[key];
    Object.defineProperty(run, key, {
      enumerable: true,
      configurable: true,
      get: () => held,
      set(value) {
        held = value;
        if (!value) return;
        if (settling) owed = true;
        else take();
      },
    });
  }
  const afterNode = driver._afterNode.bind(driver);
  driver._afterNode = (...args) => {
    const result = afterNode(...args);
    take();
    return result;
  };
  await driver.run();
  restoreStatefulRandom();
  return saves;
}
