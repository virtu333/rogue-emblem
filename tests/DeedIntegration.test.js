// Deeds & Epithets across the game's seams: serialization and saves, the
// run's completed-battle boundary, records, promotions (Oaths on every player
// path, never on silent engine promotions), and the presentation content.
import { describe, expect, it, vi } from 'vitest';
import { loadGameData } from './testData.js';
import { RunManager, serializeUnit } from '../src/engine/RunManager.js';
import { fallenRecord, mergeRunRecords } from '../src/engine/RunRecords.js';
import {
  createLordUnit,
  createUnit,
  promoteUnit,
  resolvePromotionTargets,
} from '../src/engine/UnitManager.js';
import { applyRosterClassChange } from '../src/engine/RosterCommands.js';
import { applyTrade, unitHolder } from '../src/engine/ItemTrade.js';
import { promoteAtChurch } from '../src/engine/ChurchCommands.js';
import {
  commitBattleDeeds,
  emptyBattleDeeds,
  recordKill,
  unitEpithet,
} from '../src/engine/DeedSystem.js';
import { deedCardContent, promotionPathContent, sealedBeats } from '../src/ui/growthContent.js';
import { cutInContent, fallenContent } from '../src/ui/ceremonyContent.js';
import { deedsOfTheMarchRows } from '../src/ui/deedDisplay.js';
import { DeedController } from '../src/ui/DeedController.js';
import { buildNarrativeContext, selectDialogueEntries } from '../src/engine/NarrativeDirector.js';
import dialogue from '../data/dialogue.json';

const data = loadGameData();
const cls = (name) => data.classes.find((c) => c.name === name);

let keySeq = 0;
function withDeed(unit, battle) {
  unit._battleDeeds = { ...emptyBattleDeeds(), ...battle };
  commitBattleDeeds([unit], data.deeds, { battleKey: `k:${++keySeq}` });
  return unit;
}
const fighter = (name = 'Garr') => createUnit(cls('Fighter'), 10, data.weapons, { name });
// Three enemy phases held on a bridge: "Who Held the Bridge", Oath → Shieldwall.
const bridge = { heldPhases: 3, heldPlaces: ['Bridge', 'Bridge', 'Bridge'] };

describe('serialization and saves', () => {
  it('serializeUnit strips battle scratch (and leaking fort streaks) and deep-copies deeds', () => {
    const unit = withDeed(fighter(), bridge);
    unit._battleDeeds = { ...emptyBattleDeeds(), kills: 2 };
    unit._fortHealStreak = 3;
    unit._slewAllies = ['x'];
    const saved = serializeUnit(unit);
    expect(saved._battleDeeds).toBeUndefined();
    expect(saved._fortHealStreak).toBeUndefined();
    expect(saved._slewAllies).toBeUndefined();
    expect(saved.deeds).toEqual(unit.deeds);
    expect(saved.deeds).not.toBe(unit.deeds);
    saved.deeds.earned[0].epithet = 'mutated';
    expect(unit.deeds.earned[0].epithet).toBe('Who Held the Bridge');
  });

  it('deeds round-trip through a run save; legacy units load without them', () => {
    const run = new RunManager(data);
    run.startRun({ runSeed: 7 });
    withDeed(run.roster[0], bridge);
    const json = JSON.parse(JSON.stringify(run.toJSON()));
    delete json.roster[1].deeds;
    const loaded = RunManager.fromJSON(json, data);
    expect(unitEpithet(loaded.roster[0])).toEqual({ id: 'held_the_line', text: 'Who Held the Bridge', form: 'who' }); // prettier-ignore
    expect('deeds' in loaded.roster[1]).toBe(false);
    // Idempotent: a second save/load is identical.
    const again = RunManager.fromJSON(JSON.parse(JSON.stringify(loaded.toJSON())), data);
    expect(again.roster[0].deeds).toEqual(loaded.roster[0].deeds);
  });

  it('a won battle stores deeds in the roster; the fallen keep the deeds they had', () => {
    const run = new RunManager(data);
    run.startRun({ runSeed: 11 });
    const node = run.getAvailableNodes().find((n) => n.type === 'battle' || n.type === 'recruit');
    const [lead, partner] = run.roster;
    withDeed(partner, { crits: 3 }); // an earlier victory
    const battleLead = structuredClone(lead);
    battleLead._battleDeeds = { ...emptyBattleDeeds(), ...bridge };
    commitBattleDeeds([battleLead], data.deeds, { battleKey: 'b1' }); // partner fell this battle
    run.completeBattle([battleLead], node.id, 0);
    expect(unitEpithet(run.roster[0]).text).toBe('Who Held the Bridge');
    expect(run.roster[0]._battleDeeds).toBeUndefined();
    const fallen = run.fallenUnits.find((u) => u.name === partner.name);
    expect(unitEpithet(fallen).text).toBe('the Keen Edge');
  });

  it('a unit that falls keeps what it did before it fell: kills, a boss, its weapon’s use', () => {
    const run = new RunManager(data);
    run.startRun({ runSeed: 11 });
    const node = run.getAvailableNodes().find((n) => n.type === 'battle' || n.type === 'recruit');
    const [lead, partner] = run.roster;
    withDeed(partner, { crits: 3 }); // an earlier victory: the Keen Edge
    const entryBattles = partner.deeds.stats.battles;
    const recordDeedsEarned = vi.fn();
    const s = {
      gameData: data,
      runManager: run,
      battleParams: { deployCount: 2 },
      nodeId: node.id,
      turnManager: { currentPhase: 'player', turnNumber: 3 },
      registry: { get: (k) => (k === 'meta' ? { recordDeedsEarned } : null) },
      _fallenBattleRecords: [],
      _battleRecruits: [],
    };
    const deeds = new DeedController(s);
    const [battleLead, battlePartner] = [structuredClone(lead), structuredClone(partner)];
    // Her own level, so the kill is no Giantslayer's.
    const boss = { faction: 'enemy', isBoss: true, name: 'Warchief', level: partner.level };
    const hit = { type: 'strike', miss: false, damage: 6 };
    // She crits the boss, takes its counter down to 1 HP (the brink), and finishes it.
    battlePartner.currentHP = 1;
    deeds.onCombat(battlePartner, boss, {
      events: [
        { ...hit, attackerSide: 'attacker', isCrit: true },
        { ...hit, attackerSide: 'defender' },
        { ...hit, attackerSide: 'attacker', targetHPAfter: 0 },
      ],
    });
    deeds.onUnitRemoved(boss, battlePartner);
    // Then she falls to another foe before the battle is won.
    battlePartner.currentHP = 0;
    deeds.onUnitRemoved(battlePartner, { faction: 'enemy', name: 'Brigand', level: 3 });
    deeds.commitVictory([battleLead]);
    run.completeBattle([battleLead], node.id, 0, { fallenBattleRecords: s._fallenBattleRecords });

    const fallen = run.fallenUnits.find((u) => u.name === partner.name);
    // Her two strikes, one of them a crit and the killing blow, and the boss.
    expect(fallen.deeds.stats).toMatchObject({ crits: 4, kills: 1, bossKills: 1 });
    // The battle she died in is not a battle survived (Veteran).
    expect(fallen.deeds.stats.battles).toBe(entryBattles);
    // Bane of the Warchief, posthumously; Would Not Fall is for survivors.
    expect(fallen.deeds.earned.map((e) => e.id)).toEqual(['keen_edge', 'bossbane']);
    expect(recordDeedsEarned).toHaveBeenCalledWith(['bossbane']);
    // Her weapon went to the convoy with the strikes and the kill it made.
    const weapon = run.convoy.weapons.find((w) => w.uid === partner.weapon.uid);
    expect(weapon).toMatchObject({ _strikes: 2, _kills: 1 });
    // Her victory-record entry carries the battle she died in, and where she fell.
    expect(fallenRecord(fallen)).toMatchObject({
      name: partner.name,
      tally: { kills: 1, bossKills: 1, crits: 4 },
      fellAt: { battle: run.completedBattles || 0 },
    });
  });

  describe('a unit that falls is saved with what it carried as it fell', () => {
    // One battle: the roster enters as copies, `during` plays out, the partner
    // falls (the removeUnit deed hook takes its death record), the lead wins.
    function battle(during, { record = true, before = () => {} } = {}) {
      const run = new RunManager(data);
      run.startRun({ runSeed: 11 });
      before(run.roster[1]);
      const node = run.getAvailableNodes().find((n) => n.type === 'battle' || n.type === 'recruit'); // prettier-ignore
      const [lead, partner] = run.roster.map((u) => structuredClone(u));
      const s = {
        gameData: data,
        runManager: run,
        battleParams: { deployCount: 2 },
        nodeId: node.id,
        turnManager: { currentPhase: 'player', turnNumber: 3 },
        _fallenBattleRecords: [],
        _battleRecruits: [],
      };
      const deeds = new DeedController(s);
      during(lead, partner);
      partner.currentHP = 0;
      if (record) deeds.onUnitRemoved(partner, { faction: 'enemy', name: 'Brigand', level: 3 });
      deeds.commitVictory([lead]);
      run.completeBattle([lead], node.id, 0, { fallenBattleRecords: s._fallenBattleRecords });
      const everywhere = (uid) =>
        [
          ...run.roster.flatMap((u) => [...u.inventory, ...(u.consumables || [])]),
          ...run.convoy.weapons,
          ...run.convoy.consumables,
          ...run.fallenUnits.flatMap((u) => [...u.inventory, ...(u.consumables || [])]),
        ].filter((i) => i.uid === uid);
      return { run, lead, partner, everywhere };
    }
    const give = (from, to, item) =>
      applyTrade(
        { context: 'battle' },
        { holder: unitHolder(from), bag: 'inventory', item },
        { holder: unitHolder(to), bag: 'inventory', item: null },
      );

    it('an item it gave away mid-battle is not duplicated into the convoy', () => {
      let uid;
      const { run, everywhere } = battle((lead, partner) => {
        uid = partner.inventory[0].uid;
        expect(give(partner, lead, partner.inventory[0]).ok).toBe(true);
      });
      expect(everywhere(uid)).toHaveLength(1);
      expect(run.roster[0].inventory.some((i) => i.uid === uid)).toBe(true);
    });

    it('an item it was given mid-battle is not lost', () => {
      let uid;
      const { run, everywhere } = battle((lead, partner) => {
        uid = lead.inventory[0].uid;
        expect(give(lead, partner, lead.inventory[0]).ok).toBe(true);
      });
      expect(everywhere(uid)).toHaveLength(1);
      expect(run.convoy.weapons.some((i) => i.uid === uid)).toBe(true);
    });

    it('a Poultice it drank stays drunk; one it finished does not come back', () => {
      const vulnerary = (uid, uses) => ({
        ...structuredClone(data.consumables.find((c) => c.name === 'Poultice')),
        uid,
        uses,
      });
      const { everywhere } = battle(
        (lead, partner) => {
          partner.consumables.find((c) => c.uid === 'sip').uses = 1;
          partner.consumables = partner.consumables.filter((c) => c.uid !== 'last');
        },
        // It enters the battle with two (the roster record), then drinks.
        {
          before: (partner) => (partner.consumables = [vulnerary('sip', 3), vulnerary('last', 1)]),
        },
      );
      expect(everywhere('sip').map((c) => c.uses)).toEqual([1]);
      expect(everywhere('last')).toEqual([]);
    });

    it('with no death record (a checkpoint from before them) it keeps the entry bags', () => {
      let uid;
      const { run, everywhere } = battle(
        (lead, partner) => {
          uid = partner.inventory[0].uid;
        },
        { record: false },
      );
      expect(everywhere(uid)).toHaveLength(1);
      expect(run.convoy.weapons.some((i) => i.uid === uid)).toBe(true);
    });
  });

  it('"Continue from Map" discards battle progress: the roster is still at entry', () => {
    const run = new RunManager(data);
    run.startRun({ runSeed: 3 });
    const entry = structuredClone(run.roster);
    const battleUnit = structuredClone(run.roster[0]);
    recordKill({ faction: 'enemy', isBoss: true, name: 'Warchief', level: 9 }, battleUnit, {});
    run.battleInProgress = { nodeId: 'n', checkpoint: { playerUnits: [battleUnit] } };
    expect(run.revertBattleInProgressToEntry()).toBe(true);
    expect(run.roster).toEqual(entry);
    expect(run.roster.some((u) => u.deeds || u._battleDeeds)).toBe(false);
  });
});

describe('victory records', () => {
  it('keep epithets through the whitelist, and older records stay unchanged', () => {
    const [record] = mergeRunRecords([
      {
        id: 'r1',
        endedAt: 5,
        roster: [
          { name: 'Edric', className: 'Great Lord', level: 9, isLord: true, epithet: 'Who Held the Bridge', epithetForm: 'who' }, // prettier-ignore
          { name: 'Kai', className: 'Hero', level: 4, epithet: '  ', epithetForm: 'who' },
          { name: 'Ann', className: 'Sage', level: 3, epithet: 'the Mender', epithetForm: '<b>' },
        ],
      },
    ]);
    expect(record.roster[0]).toMatchObject({ epithet: 'Who Held the Bridge', epithetForm: 'who' });
    expect('epithet' in record.roster[1]).toBe(false);
    expect(record.roster[2]).toMatchObject({ epithet: 'the Mender', epithetForm: 'the' });
  });

  it('a won run records each titled unit', () => {
    const run = new RunManager(data);
    run.startRun({ runSeed: 5 });
    withDeed(run.roster[0], bridge);
    const recordRunEnd = vi.fn();
    run.status = 'victory';
    const meta = {
      recordRunEnd,
      addValor() {},
      addSupply() {},
      incrementRunsCompleted() {},
      hasMilestone: () => false,
      recordMilestone() {},
    };
    run._applySettledRewardsToMeta(meta, { result: 'victory', valor: 0, supply: 0 });
    const record = recordRunEnd.mock.calls[0][0].victoryRecord;
    expect(record.roster[0]).toMatchObject({ epithet: 'Who Held the Bridge', epithetForm: 'who' }); // prettier-ignore
    expect('epithet' in record.roster[1]).toBe(false);
  });
});

describe('Oaths', () => {
  it('roster Sovereign Seal swears the Oath and reports it', () => {
    const unit = withDeed(fighter(), bridge);
    const seal = { name: 'Sovereign Seal', type: 'Consumable', effect: 'promote', uses: 1 };
    unit.consumables = [seal];
    const target = resolvePromotionTargets(unit, data.classes, data.lords)[0];
    const result = applyRosterClassChange({ roster: [unit] }, unit, seal, target, data);
    expect(result.ok).toBe(true);
    expect(unit.skills).toContain('pavise');
    expect(unit.deeds.oath).toMatchObject({ skillId: 'pavise', name: 'Oath of the Bridge' });
    expect(result.notices).toContain('Oath of the Bridge: learned Shieldwall.');
  });

  it('church promotion swears the Oath; at the skill cap it takes its own slot', () => {
    const run = new RunManager(data);
    run.gold = 99999;
    const unit = withDeed(fighter(), bridge);
    run.roster = [unit];
    const target = resolvePromotionTargets(unit, data.classes, data.lords)[0];
    const ok = promoteAtChurch(run, unit, 'c1', target, data);
    expect(ok.message).toContain('Oath of the Bridge: learned Shieldwall.');
    const full = withDeed(fighter('Bram'), bridge);
    full.skills = ['sol', 'luna', 'astra', 'vantage', 'wrath'];
    run.roster = [full];
    const capped = promoteAtChurch(run, full, 'c2', target, data);
    expect(capped.message).toContain('Oath of the Bridge: learned Shieldwall.');
    expect(capped.message).not.toContain('bench (all 5');
    expect(full.deeds.oath).toMatchObject({ skillId: 'pavise' });
    expect(full.deeds.waitingOath).toBeUndefined();
    expect(full.skills).toContain('pavise');
    expect(full.benchedSkills || []).not.toContain('pavise');
  });

  it('the path chooser and the rite preview the Oath exactly as applied', () => {
    const unit = withDeed(fighter(), bridge);
    const target = resolvePromotionTargets(unit, data.classes, data.lords)[0];
    const content = promotionPathContent(unit, target, data);
    expect(content.oath).toMatchObject({ name: 'Oath of the Bridge', skillId: 'pavise', learned: true }); // prettier-ignore
    expect(unit.skills).not.toContain('pavise'); // projection only
    expect(unit.deeds.oath).toBeUndefined();
    expect(sealedBeats(content).at(-1)).toEqual({
      kind: 'oath',
      title: 'Shieldwall',
      detail: 'Oath of the Bridge',
      skillId: 'pavise',
    });
  });

  it('battle Sovereign Seal: the PromotionController applies the Oath with the promotion', async () => {
    vi.resetModules();
    const { PromotionController } = await import('../src/ui/PromotionController.js');
    const edric = createLordUnit(data.lords.find((l) => l.name === 'Edric'), data.classes, data.weapons); // prettier-ignore
    edric.level = 10;
    withDeed(edric, bridge);
    const seal = structuredClone(data.consumables.find((i) => i.effect === 'promote'));
    edric.consumables = [seal];
    const scene = {
      _battleSession: 1,
      gameData: data,
      registry: { get: () => null },
      sys: { isActive: () => true },
      add: { text: () => ({ setOrigin: () => ({ setDepth: () => ({}) }) }) },
      showActionMenu: vi.fn(),
      removeUnitGraphic: vi.fn(),
      addUnitGraphic: vi.fn(),
      updateHPBar: vi.fn(),
      finishUnitAction: vi.fn(),
      showBriefBanner: vi.fn(async () => {}),
      showPromotionBanner: vi.fn(async () => {}),
      _captureSuspendCheckpoint: vi.fn(),
    };
    const controller = new PromotionController(scene);
    vi.spyOn(controller, '_executePromotionFlow');
    const LevelUpPopup = await import('../src/ui/LevelUpPopup.js');
    vi.spyOn(LevelUpPopup.LevelUpPopup.prototype, 'show').mockResolvedValue(undefined);
    await controller.executePromotion(edric, seal);
    expect(edric.className).toBe('Great Lord');
    expect(edric.skills).toContain('pavise');
    expect(edric.deeds.oath.skillId).toBe('pavise');
  });

  it('silent engine promotions (promoteUnit alone) never swear an Oath', () => {
    const unit = withDeed(fighter(), bridge);
    const target = resolvePromotionTargets(unit, data.classes, data.lords)[0];
    promoteUnit(unit, target, target.promotionBonuses, data.skills);
    expect(unit.skills).not.toContain('pavise');
    expect(unit.deeds.oath).toBeUndefined();
  });
});

describe('presentation content', () => {
  it('deed card content: name, epithet, count, oath teaser and the outranked note', () => {
    const unit = fighter('Elara');
    unit._battleDeeds = { ...emptyBattleDeeds(), ...bridge, crits: 3 };
    const entries = commitBattleDeeds([unit], data.deeds, {});
    const [held, keen] = entries.map((e, index) =>
      deedCardContent(e, { skills: data.skills, deeds: data.deeds, index, total: entries.length }),
    );
    expect(held).toMatchObject({
      kicker: 'Deed · Held the Line',
      name: 'Elara',
      epithet: 'Who Held the Bridge',
      appositive: true,
      titled: 'Elara, Who Held the Bridge',
      seal: 'H',
      ordinal: 'IV',
      note: '',
      oath: 'Oath at promotion · Shieldwall',
      count: '1 / 2',
    });
    expect(keen).toMatchObject({ appositive: false, count: '2 / 2' });
    expect(keen.note).toMatch(/greater title/);
    // Promoted units have sworn (or never will): no teaser.
    unit.tier = 'promoted';
    expect(deedCardContent(entries[0], { skills: data.skills, deeds: data.deeds }).oath).toBe('');
  });

  it('the fallen band and the crit cut-in carry the title', () => {
    const epithet = { text: 'Who Held the Bridge', form: 'who' };
    expect(fallenContent({ name: 'Edric', className: 'Lord', epithet }).sub).toBe(
      'Edric, Who Held the Bridge, has fallen',
    );
    expect(fallenContent({ name: 'Edric', className: 'Lord' }).sub).toBe('Edric · Lord');
    expect(cutInContent({ unitName: 'Edric', weaponName: 'Rapier', epithet: 'the Keen Edge' }))
      .toMatchObject({ word: 'CRITICAL', epithet: 'the Keen Edge' }); // prettier-ignore
    expect('epithet' in cutInContent({ unitName: 'Edric' })).toBe(false);
  });

  it('Deeds of the March lists titled units, living first, then the fallen', () => {
    const living = withDeed(fighter('Ann'), bridge);
    const fallen = withDeed(fighter('Bo'), { crits: 3 });
    const rows = deedsOfTheMarchRows({ roster: [fighter('Cy'), living], fallenUnits: [fallen] });
    expect(rows.map((r) => [r.name, r.epithet.text, r.fallen])).toEqual([
      ['Ann', 'Who Held the Bridge', false],
      ['Bo', 'the Keen Edge', true],
    ]);
    expect(deedsOfTheMarchRows({ roster: [], fallenUnits: [] })).toEqual([]);
  });

  it('Deeds of the March keeps the title of a unit laid to rest at the Echo', () => {
    const rested = withDeed(fighter('Bo'), { crits: 3 });
    const rows = deedsOfTheMarchRows({ roster: [], fallenUnits: [], laidToRest: [rested] });
    expect(rows.map((r) => [r.name, r.epithet.text, r.fallen])).toEqual([
      ['Bo', 'the Keen Edge', true],
    ]);
  });

  it('the {epithet} token names a titled commander, gated by commanderHasEpithet', () => {
    const edric = withDeed({ ...fighter('Edric'), isCommander: true }, bridge);
    const runManager = { roster: [edric], getStartingLordNames: () => ['Edric', 'Sera'] };
    const ctx = buildNarrativeContext({ runManager });
    expect(ctx.commanderTitled).toBe('Edric, Who Held the Bridge');
    const lines = selectDialogueEntries(dialogue.actTransitions.act2_to_act3, ctx);
    expect(lines.at(-1).line).toContain('Edric, Who Held the Bridge');
    const plain = selectDialogueEntries(
      dialogue.actTransitions.act2_to_act3,
      buildNarrativeContext({ runManager: { ...runManager, roster: [fighter('Edric')] } }),
    );
    expect(plain.some((e) => e.line.includes('{epithet}'))).toBe(false);
    expect(plain.at(-1).line).toBe("Corrupted or not, it's still ground. We can cross it.");
  });
});

describe('DeedController', () => {
  function scene(over = {}) {
    return {
      _battleSession: 1,
      gameData: data,
      runManager: { currentAct: 'act1', completedBattles: 2 },
      battleParams: { deployCount: 4 },
      nodeId: 'n7',
      turnManager: { currentPhase: 'player', turnNumber: 3 },
      grid: { getTerrainAt: () => ({ name: 'Forest' }) },
      playerUnits: [],
      ...over,
    };
  }

  it('records nothing without a run or in the tutorial', () => {
    const hero = fighter();
    new DeedController(scene({ runManager: null })).onRefresh(hero);
    new DeedController(scene({ battleParams: { prologueChapter: 'p1_banner_at_dawn' } })).onRefresh(
      hero,
    );
    expect(hero._battleDeeds).toBeUndefined();
  });

  it('kills use the killer’s terrain; commit keys the battle and flushes an open enemy phase', () => {
    const hero = { ...fighter(), isLord: true, col: 1, row: 1 };
    const s = scene({ playerUnits: [hero] });
    const deeds = new DeedController(s);
    deeds.onUnitRemoved({ faction: 'enemy', name: 'x', level: 1 }, hero);
    expect(hero._battleDeeds.killsByTerrain).toEqual({ Forest: 1 });
    hero._battleDeeds.phaseAttacks = 2;
    s.turnManager.currentPhase = 'enemy';
    deeds.commitVictory([hero]);
    expect(hero.deeds.lastBattle).toBe('act1:n7:2');
    expect(hero.deeds.earned).toEqual([]); // one held phase is not three
    expect(hero.deeds.stats).toMatchObject({ kills: 1, battles: 1 });
    expect(deeds.commitVictory([hero])).toEqual([]); // same battle: no-op
    expect(hero.deeds.stats.battles).toBe(1);
  });

  it('a victory tells the save which deeds its army earned (the Compendium lists them)', () => {
    const hero = fighter();
    hero._battleDeeds = { ...emptyBattleDeeds(), ...bridge };
    const recordDeedsEarned = vi.fn();
    const s = scene({ registry: { get: (k) => (k === 'meta' ? { recordDeedsEarned } : null) } });
    new DeedController(s).commitVictory([hero]);
    expect(recordDeedsEarned).toHaveBeenCalledWith(['held_the_line']);
  });

  it('a death leaves one record per unit, in any run battle (deeds or not), never in the tutorial', () => {
    const hero = { ...fighter('Bo'), unitUid: 'u-bo' };
    const killer = { faction: 'enemy', name: 'x', level: 1 };
    const s = scene({ _fallenBattleRecords: [] });
    const deeds = new DeedController(s);
    deeds.onUnitRemoved(hero, killer);
    deeds.onUnitRemoved(hero, killer); // a repeated removal of the same death
    expect(s._fallenBattleRecords.map((r) => r.unitUid)).toEqual(['u-bo']);
    // Without deed data the record (its bags) is still taken.
    const plain = scene({ gameData: {}, _fallenBattleRecords: [] });
    new DeedController(plain).onUnitRemoved(hero, killer);
    expect(plain._fallenBattleRecords[0].bags.inventory).toHaveLength(hero.inventory.length);
    const tutorial = scene({
      battleParams: { prologueChapter: 'p1_banner_at_dawn' },
      _fallenBattleRecords: [],
    });
    new DeedController(tutorial).onUnitRemoved(hero, killer);
    expect(tutorial._fallenBattleRecords).toEqual([]);
  });

  it('heals count only HP actually restored to someone else', () => {
    const cleric = fighter('Cleric');
    const ally = { ...fighter('Ally'), currentHP: 20 };
    const deeds = new DeedController(scene());
    deeds.onHeal(cleric, ally, 12);
    deeds.onHeal(cleric, cleric, 1);
    expect(cleric._battleDeeds.healed).toBe(8);
  });
});
