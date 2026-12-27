// A save that failed is heard by whoever asked for it.
//
// A device can refuse a write (storage full, private browsing), and the calls below say so in
// what they return. A screen that throws the answer away tells the player "Skill removed." when
// nothing was. So a call to one of them whose result goes nowhere fails here, unless the list
// below says how the player hears of it instead. (That the answer itself is honest is
// tests/MetaSaveCensus.test.js.)
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseAst } from 'vite';

/** Calls whose result is the only word of a failed save. */
const SAVES = new Set([
  // the run
  'saveRun',
  'saveServiceRun',
  'clearBattleInProgressInSave',
  'settleAndPersistEndRun',
  // what a player asks for at Home Base
  'spendValor',
  'buyUpgrade',
  'purchaseUpgrade',
  'refundUpgrade',
  'assignSkill',
  'unassignSkill',
  'setCommander',
  'setPartner',
  'buyLordOutfit',
  'setLordOutfit',
  'unlockNgPlus',
  'buyNgPlusUpgrade',
  'chooseNgPlusRide',
  'passNgPlusRide',
  'releaseNgPlusVeteran',
  'setNgPlusBring',
  'setNgPlusPack',
  'setNgPlusItemHome',
  // the prologue
  'setPrologueState',
  'completePrologue',
]);

const PAYOUT = 'endRunPayoutPending is asked next, and an unpaid run is kept to be paid later';
const PROLOGUE_BEGUN =
  'the run has already opened; unsaved, the slot only offers the prologue again at its next Begin Run';
const NEXT_SAVE = 'the screen that follows saves the same run again, and says so if that fails';

/** `file > call`: how many such calls the file has, and how the player hears of a failure. */
const HEARD_ANOTHER_WAY = {
  'scenes/BattleScene.js > settleAndPersistEndRun': [1, PAYOUT],
  'scenes/NodeMapScene.js > settleAndPersistEndRun': [2, PAYOUT],
  'ui/TransitionRecoveryController.js > settleAndPersistEndRun': [2, PAYOUT],
  'scenes/RunCompleteScene.js > saveRun': [1, PAYOUT],
  'scenes/NodeMapScene.js > saveServiceRun': [1, NEXT_SAVE],
  'ui/BossRecruitResume.js > saveServiceRun': [1, NEXT_SAVE],
  'ui/LordArrivalOverlay.js > saveServiceRun': [1, NEXT_SAVE],
  'ui/LordArrivalResume.js > saveServiceRun': [1, NEXT_SAVE],
  'utils/firstRunFastPath.js > setPrologueState': [2, PROLOGUE_BEGUN],
};

const SRC = fileURLToPath(new URL('../src/', import.meta.url));

/** The saves whose result `code` throws away: `save();`, `await save();`, `void save();`. */
function unheardSaves(code) {
  const found = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(visit);
    if (node.type === 'ExpressionStatement') {
      let call = node.expression;
      while (['AwaitExpression', 'UnaryExpression', 'ChainExpression'].includes(call.type))
        call = call.argument ?? call.expression;
      const name = call.callee?.property?.name ?? call.callee?.name;
      if (call.type === 'CallExpression' && SAVES.has(name)) found.push(name);
    }
    for (const child of Object.values(node)) visit(child);
  };
  visit(parseAst(code));
  return found;
}

describe('a save that failed', () => {
  it('the check tells a dropped result from a used one', () => {
    expect(
      unheardSaves(`
        saveRun(run);
        async () => { await meta?.buyUpgrade('x'); void saveServiceRun(scene); };
        const saved = saveRun(run);
        if (!meta.buyUpgrade('x')) tell();
        const later = () => saveServiceRun(scene);
      `),
    ).toEqual(['saveRun', 'buyUpgrade', 'saveServiceRun']);
  });

  it('is never dropped by the code that asked for it', () => {
    const unheard = {};
    for (const file of readdirSync(SRC, { recursive: true })) {
      if (!file.endsWith('.js')) continue;
      const code = readFileSync(SRC + file, 'utf8');
      if (![...SAVES].some((name) => code.includes(name))) continue;
      for (const name of unheardSaves(code)) {
        const key = `${file.replaceAll('\\', '/')} > ${name}`;
        unheard[key] = (unheard[key] || 0) + 1;
      }
    }
    const listed = Object.fromEntries(
      Object.entries(HEARD_ANOTHER_WAY).map(([key, [count]]) => [key, count]),
    );
    expect(unheard, 'use what the save returns: tell the player when it failed').toEqual(listed);
  });
});
