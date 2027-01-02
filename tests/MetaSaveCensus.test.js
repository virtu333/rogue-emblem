// Every way the Home Base save can change, held to the two rules that kept being broken one
// method at a time (#419, #421, #495; #239, #355, #487, #522):
//
//   1. When the device refuses the write, nothing changed and nobody is told it did. A retry
//      then really does it.
//   2. When another tab saved first, the change lands on top of that newer save: the slot ends
//      exactly as if both had been done in one tab. Spent Valor stays spent, a refunded tier
//      stays refunded, and what the older tab learned is kept.
//
// The first test is the census: a new method on MetaProgressionManager fails it until it is
// listed below, as a read or as a change with its case. MetaSaveTransactions.test.js explains
// single bugs; this file is why the next method cannot repeat them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadGameData } from './testData.js';
import { MetaProgressionManager } from '../src/engine/MetaProgressionManager.js';
import { achievementTotals } from '../src/engine/AchievementFacts.js';
import { LORD_OUTFIT_PRICE } from '../src/engine/LordOutfits.js';
import { getMetaKey } from '../src/engine/SlotManager.js';
import { normalizeNgPlusState } from '../src/engine/NgPlusState.js';
import { devNgPlusRide } from '../src/utils/devNgPlusFixtures.js';

const data = loadGameData();
const KEY = getMetaKey(1);
const RECRUITS = ['dev-bjorn', 'dev-lyra'];

let store;
let refuseWrites;
beforeEach(() => {
  store = new Map();
  refuseWrites = false;
  vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
  vi.stubGlobal('localStorage', {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      if (refuseWrites) throw new DOMException('full', 'QuotaExceededError');
      store.set(key, String(value));
    },
    removeItem: (key) => void store.delete(key),
    get length() {
      return store.size;
    },
    key: (i) => [...store.keys()][i] ?? null,
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const openTab = () => new MetaProgressionManager(data.metaUpgrades, KEY);

/** What a save says, apart from when it was written. */
const contents = (payload) => {
  const { savedAt: _savedAt, ...rest } = JSON.parse(JSON.stringify(payload));
  return rest;
};
const inMemory = (meta) => contents(meta._payload());
const onDisk = () => contents(JSON.parse(store.get(KEY)));

// --- The save every case starts from ------------------------------------------------------

const upgradeWith = (test) => data.metaUpgrades.find((u) => (u.effects || []).some(test));
const skillUpgrade = upgradeWith((e) => e?.unlockSkill);
const skillId = skillUpgrade.effects[0].unlockSkill;
const commanderUpgrades = data.metaUpgrades.filter((u) =>
  (u.effects || []).some((e) => Number(e?.commanderChoiceTier) > 0),
);
const [BOUGHT, OTHER] = data.metaUpgrades.filter(
  (u) => !u.requires && !u.repeatable && ![skillUpgrade, ...commanderUpgrades].includes(u),
);

/** A slot far enough along that every change below is allowed. */
function savedSlot() {
  const meta = openTab();
  meta.addValor(60_000);
  meta.addSupply(60_000);
  for (const m of [
    'beatAct1',
    'beatAct2',
    'beatAct3',
    'beatDusk',
    'beatHard',
    'beatLunatic',
    'wonWith:Edric',
  ])
    meta.recordMilestone(m);
  meta.recordLordsMet(['Kira', 'Voss']);
  // Prerequisites are not the subject: the tiers are set, then saved by the next change.
  for (const upgrade of [BOUGHT, skillUpgrade]) meta._setUpgradeLevel(upgrade.id, 1);
  for (const upgrade of commanderUpgrades)
    meta._setUpgradeLevel(upgrade.id, upgrade.effects.length);
  meta.ngPlus = normalizeNgPlusState({ ...meta.ngPlus, pendingRide: devNgPlusRide(data) });
  meta.addValor(0);
  return meta;
}

const withNgPlus = (meta) => meta.unlockNgPlus();
/** Both recruits in the Barracks, each with an item kept. */
function withVeterans(meta) {
  withNgPlus(meta);
  const { candidates } = meta.getNgPlus().pendingRide;
  const picks = RECRUITS.map((ref) => {
    const c = candidates.find((entry) => entry.ref === ref);
    return { ref, skillId: c.skills[0] ?? null, itemUid: c.items[0]?.uid ?? null };
  });
  const result = meta.chooseNgPlusRide(picks);
  if (!result.ok) throw new Error(`set-up: ${result.reason}`);
}
const veteran = (meta) => meta.getNgPlus().barracks.find((r) => r.kind === 'recruit');
const outfit = data.lordOutfits?.outfits?.find((o) => o.lord === 'Edric')?.id ?? 'ashen_crown';

/** A finished run that leaves these recruits to remember. */
const runEndWith = (...names) => ({
  runId: 'run-1',
  candidates: names.map((name) => ({ name, className: 'Archer', from: 'act1', battles: 5 })),
  marched: [],
});

// --- The census ---------------------------------------------------------------------------

/**
 * Every change: how to make it (`run`), and what the save needs first (`given`). `run` is
 * called on a tab, and may be called again after a refused write.
 */
const CHANGES = {
  addValor: { run: (m) => m.addValor(50) },
  spendValor: { run: (m) => m.spendValor(50) },
  addSupply: { run: (m) => m.addSupply(50) },
  incrementRunsCompleted: { run: (m) => m.incrementRunsCompleted() },
  incrementRunsStarted: { run: (m) => m.incrementRunsStarted() },
  setPrologueState: { run: (m) => m.setPrologueState('skipped') },
  recordPrologueChapter: { run: (m) => m.recordPrologueChapter('P1') },
  recordProloguePractised: { run: (m) => m.recordProloguePractised(['lesson']) },
  completePrologue: {
    run: (m) => m.completePrologue({ grant: { valor: 50, supply: 35 }, chaptersCompleted: ['P1'] }),
  },
  recordMilestone: { run: (m) => m.recordMilestone('beatGame') },
  unlockNgPlus: { run: (m) => m.unlockNgPlus() },
  buyNgPlusUpgrade: { given: withNgPlus, run: (m) => m.buyNgPlusUpgrade('barracks_wing') },
  chooseNgPlusRide: {
    given: withNgPlus,
    run: (m) => m.chooseNgPlusRide([{ ref: 'dev-lyra', skillId: 'sol', itemUid: 'itm_dev_ng_6' }]),
  },
  passNgPlusRide: { given: withNgPlus, run: (m) => m.passNgPlusRide() },
  releaseNgPlusVeteran: {
    given: withVeterans,
    run: (m) => m.releaseNgPlusVeteran(veteran(m)?.id),
  },
  setNgPlusBring: { given: withVeterans, run: (m) => m.setNgPlusBring([veteran(m).id]) },
  setNgPlusPack: {
    given: withVeterans,
    run: (m) => m.setNgPlusPack(veteran(m).id, { convoy: [veteran(m).keptItems[0].uid] }),
  },
  setNgPlusItemHome: {
    given: withVeterans,
    run: (m) => m.setNgPlusItemHome(veteran(m).id, veteran(m).keptItems[0].uid, true),
  },
  recordNgPlusRunEnd: {
    given: withVeterans,
    run: (m) => m.recordNgPlusRunEnd({ fallenIds: [veteran(m)?.id] }),
  },
  recordRememberedRunEnd: { run: (m) => m.recordRememberedRunEnd(runEndWith('Petra', 'Oskar')) },
  rememberName: {
    given: (m) => m.recordRememberedRunEnd(runEndWith('Petra', 'Oskar')),
    run: (m) => m.rememberName('Petra'),
  },
  setNameCall: {
    given: (m) => {
      m.recordRememberedRunEnd(runEndWith('Petra'));
      m.rememberName('Petra');
    },
    run: (m) => m.setNameCall('Petra', 'act3'),
  },
  buyLordOutfit: { run: (m) => m.buyLordOutfit(outfit) },
  setLordOutfit: {
    given: (m) => m.buyLordOutfit(outfit),
    run: (m) => m.setLordOutfit('Edric', null),
  },
  recordLinesPlayed: { run: (m) => m.recordLinesPlayed(['line:a']) },
  recordBossSlain: { run: (m) => m.recordBossSlain('Warchief') },
  recordDeedsEarned: { run: (m) => m.recordDeedsEarned(['first_blood']) },
  recordAchievementFacts: { run: (m) => m.recordAchievementFacts({ prologueComplete: true }) },
  reconcileAchievements: { run: (m) => m.reconcileAchievements(achievementTotals(data)) },
  recordLordsMet: { run: (m) => m.recordLordsMet(['Astrid']) },
  recordDiscoveries: { run: (m) => m.recordDiscoveries({ items: ['Iron Axe'], skills: ['sol'] }) },
  recordRoad: { run: (m) => m.recordRoad('dusk', 2.4) },
  recordPlacesWalked: {
    run: (m) =>
      m.recordPlacesWalked({
        runRecordId: 'a_run',
        nodeMap: { nodes: [{ id: 'n', type: 'battle', place: 'wendhall', completed: true }] },
      }),
  },
  recordPlaceTalk: { run: (m) => m.recordPlaceTalk('wendhall', 0) },
  markDialogueSeen: { run: (m) => m.markDialogueSeen('scene') },
  recordRunEnd: {
    run: (m) => m.recordRunEnd({ result: 'defeat', act: 'act2', lordFalls: ['Kira'] }),
  },
  purchaseUpgrade: { run: (m) => m.purchaseUpgrade(OTHER.id) },
  buyUpgrade: { run: (m) => m.buyUpgrade(OTHER.id) },
  refundUpgrade: {
    given: (m) => m.buyUpgrade(OTHER.id),
    run: (m) => m.refundUpgrade(OTHER.id),
  },
  assignSkill: { run: (m) => m.assignSkill('Edric', skillId) },
  unassignSkill: {
    given: (m) => m.assignSkill('Edric', skillId),
    run: (m) => m.unassignSkill('Edric', skillId),
  },
  setCommander: { run: (m) => m.setCommander('Kira') },
  setPartner: { run: (m) => m.setPartner('Voss') },
  reset: { run: (m) => m.reset() },
  rememberDifficulty: { run: (m) => m.rememberDifficulty('hard') },
  applyRunPayout: {
    run: (m) =>
      m.applyRunPayout((meta) => {
        meta.addValor(300);
        meta.markRunSettled('run-1');
      }),
  },
};

/** Changes nothing: only answers. */
const READS = `
  getTotalValor getTotalSupply getRunsCompleted hasSettledRun getRunsStarted getPrologueState
  getPrologue hasCompletedPrologueChapter getUpgradeLevel getNextCost getCurrencyForUpgrade
  canAfford isMaxed hasMilestone getMilestones getNgPlus isNgPlusUnlocked ngPlusUnlockBlock
  ngPlusUpgradeTier ngPlusUpgradeBlock ngPlusBringLimit ngPlusRunStart getLordOutfits
  wornLordOutfit ownsLordOutfit hasWonWithLord lordOutfitBlock getNarrativeSeen getStoryFlags
  getBossSlainCount getDefeatedByCount hasSeenDialogue hasEarnedDeed getAchievements hasMetLord
  getLordsMet hasSeenItem hasSeenSkill meetsPrerequisites getPrerequisiteInfo isMilestoneLocked
  getUnlockedSkills getUnlockedWeaponArts getSkillAssignments getStartingSkillSlots
  getSkillHolder getCommanderChoiceTier getLordSelection getActiveEffects getDependentUpgrades
  canRefund getRememberedNames calledNameLimit calledNamesStart
`
  .trim()
  .split(/\s+/);

/** Changes the save only as part of another change's one write, and says so in its comment. */
const PART_OF_A_PAYOUT = ['markRunSettled', 'recordRunEndAchievements'];

describe('the census', () => {
  it('lists every public method of MetaProgressionManager once', () => {
    const real = Object.getOwnPropertyNames(MetaProgressionManager.prototype).filter(
      (name) => name !== 'constructor' && !name.startsWith('_'),
    );
    const listed = [...Object.keys(CHANGES), ...READS, ...PART_OF_A_PAYOUT];
    expect(
      real.filter((name) => !listed.includes(name)),
      'new: list it here as a read, or as a change with its case',
    ).toEqual([]);
    expect(listed.filter((name) => !real.includes(name))).toEqual([]);
    expect(new Set(listed).size).toBe(listed.length);
  });
});

// --- The two rules ------------------------------------------------------------------------

/** Did the caller hear that it worked? (`undefined` promises nothing.) */
function saysItWorked(result) {
  if (result && typeof result === 'object' && !Array.isArray(result))
    return result.ok === true || result.success === true || result.paid === true;
  return Array.isArray(result) ? result.length > 0 : result === true;
}

const start = (given) => {
  const meta = savedSlot();
  given?.(meta);
};

describe.each(Object.entries(CHANGES))('%s', (name, { given, run }) => {
  it('a refused write changes nothing and is not called done; the retry is saved', () => {
    start(given);
    const meta = openTab();
    const before = inMemory(meta);
    const disk = store.get(KEY);

    refuseWrites = true;
    expect(saysItWorked(run(meta)), 'told the player it worked').toBe(false);
    expect(inMemory(meta), 'kept in memory').toEqual(before);
    expect(store.get(KEY)).toBe(disk);

    refuseWrites = false;
    run(meta);
    expect(onDisk(), 'the retry did nothing').not.toEqual(contents(JSON.parse(disk)));
    expect(onDisk()).toEqual(inMemory(meta));
  });

  it('made in a tab another tab has overtaken, it lands on the newer save', () => {
    // What the other tab did: money spent, a tier handed back, things learned.
    const otherTab = (meta) => {
      expect(meta.spendValor(1234)).toEqual({ ok: true });
      expect(meta.refundUpgrade(BOUGHT.id).success).toBe(true);
      meta.recordMilestone('bestHeat');
      meta.recordDiscoveries({ items: ['Iron Sword'] });
    };
    start(given);
    const slot = new Map(store);

    const one = openTab();
    otherTab(one);
    run(one);
    const inOneTab = onDisk();

    store = new Map(slot);
    const older = openTab();
    otherTab(openTab());
    run(older);
    expect(onDisk()).toEqual(inOneTab);
  });
});

it('the outfit case can pay for itself', () => {
  savedSlot();
  expect(openTab().getTotalValor()).toBeGreaterThan(LORD_OUTFIT_PRICE + 1234);
});
