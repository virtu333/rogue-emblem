import { describe, it, expect, vi } from 'vitest';
import { loadGameData } from './testData.js';
import {
  parseDevStartupConfig,
  buildDevStartupRoute,
  devRoutesEnabled,
} from '../src/utils/devStartup.js';
import { installFakeStorage } from './helpers/fakeStorage.js';

function createRegistry() {
  const store = new Map();
  return {
    get(key) {
      return store.get(key);
    },
    set(key, value) {
      store.set(key, value);
      return value;
    },
  };
}

describe('where dev routes run', () => {
  it('the dev server and deploy previews (VITE_DEV_ROUTES), never production', () => {
    expect(devRoutesEnabled({ DEV: true })).toBe(true);
    expect(devRoutesEnabled({ DEV: false, VITE_DEV_ROUTES: 'true' })).toBe(true);
    expect(devRoutesEnabled({ DEV: false })).toBe(false);
    expect(devRoutesEnabled({ DEV: false, VITE_DEV_ROUTES: 'false' })).toBe(false);
    expect(devRoutesEnabled({ DEV: false, VITE_DEV_ROUTES: '1' })).toBe(false);
  });
});

describe('dev startup helpers', () => {
  it('parses dev scene config from query string in dev mode', () => {
    const config = parseDevStartupConfig(
      '?devScene=battle&preset=battle_smoke&seed=123&devTools=1',
      { devMode: true },
    );
    expect(config).toEqual({
      enabled: true,
      sceneKey: 'Battle',
      preset: 'battle_smoke',
      seed: 123,
      difficultyId: 'normal',
      devTools: true,
      qaStep: null,
      qaDescription: null,
      nodeType: null,
    });
  });

  it('devNode=boss routes straight into the act boss battle (ceremony review)', () => {
    const config = parseDevStartupConfig('?devScene=battle&preset=late_act&seed=7&devNode=boss', {
      devMode: true,
    });
    expect(config.nodeType).toBe('boss');
    const route = buildDevStartupRoute(loadGameData(), createRegistry(), config);
    expect(route.key).toBe('Battle');
    expect(route.data.isBoss).toBe(true);
    expect(route.data.battleParams.objective).toBe('seize');
    expect(parseDevStartupConfig('?devScene=battle&devNode=shop', { devMode: true }).nodeType).toBe(
      null,
    );
  });

  it('devNode=gate routes to the Lieutenant’s door on the Descent, never the act’s last battle', () => {
    const route = (node) => {
      const config = parseDevStartupConfig(
        `?devScene=battle&preset=late_act&seed=42&descent=1&difficulty=hard&devNode=${node}`,
        { devMode: true },
      );
      return buildDevStartupRoute(loadGameData(), createRegistry(), config);
    };
    const gate = route('gate');
    expect(gate.key).toBe('Battle');
    expect(gate.data.battleParams).toMatchObject({ bossRole: 'gate', bossName: 'The Lieutenant' });
    expect(gate.data.isBoss).toBe(true);
    expect(route('boss').data.battleParams.bossRole).toBe('finale');
  });

  it('devNode=boss&act=4 fights the Emperor, and his door the Lieutenant, with a late army', () => {
    const route = (query) =>
      buildDevStartupRoute(
        loadGameData(),
        createRegistry(),
        parseDevStartupConfig(`?devScene=battle&preset=late_act&seed=42&${query}`, {
          devMode: true,
        }),
      ).data;
    for (const query of [
      'act=4&difficulty=hard&devNode=boss',
      'act=5&descent=1&difficulty=hard&devNode=gate',
    ]) {
      const { runManager } = route(query);
      expect(runManager.currentAct).toBe(query.startsWith('act=4') ? 'act4' : 'finalBoss');
      expect(runManager.roster).toHaveLength(8);
      expect(runManager.roster.find((u) => u.name === 'Edric')).toMatchObject({
        className: 'Great Lord',
        weapon: { tier: 'Silver' },
      });
    }
  });

  it('devNode=recruit routes into a recruit battle with its previewed recruit', () => {
    const config = parseDevStartupConfig(
      '?devScene=battle&preset=battle_smoke&seed=42&devNode=recruit',
      { devMode: true },
    );
    expect(config.nodeType).toBe('recruit');
    const route = buildDevStartupRoute(loadGameData(), createRegistry(), config);
    expect(route.key).toBe('Battle');
    const node = route.data.runManager.nodeMap.nodes.find((n) => n.id === route.data.nodeId);
    expect(node.type).toBe('recruit');
    expect(route.data.battleParams.isRecruitBattle).toBe(true);
    expect(route.data.battleParams.recruitPreview?.className).toBeTruthy();
  });

  it('preset=prologue_end: the gate is won by all four, on a first save; preset=hunted: the stop after it', () => {
    const registry = createRegistry();
    registry.set('activeSlot', 2);
    const open = (query) =>
      buildDevStartupRoute(
        loadGameData(),
        registry,
        parseDevStartupConfig(query, { devMode: true }),
      );
    const end = open('?devScene=nodemap&preset=prologue_end');
    const rm = end.data.runManager;
    expect(end.key).toBe('NodeMap');
    expect(rm.mode).toBe('prologue');
    expect(rm.isActComplete()).toBe(true);
    expect(rm.roster.map((u) => u.name)).toEqual(['Edric', 'Gaspar', 'Tamsin', 'Sera']);
    const meta = registry.get('meta');
    expect(meta.getRunsStarted()).toBe(0);
    expect(registry.get('activeSlot')).toBeNull();

    meta.recordMilestone('marchSighting');
    const hunt = open('?devScene=battle&preset=hunted&seed=3');
    expect(hunt.data.battleParams).toMatchObject({ isRecruitBattle: true, roadHunters: true });
    expect(meta.hasMilestone('marchSighting')).toBe(false);
    expect(registry.get('activeSlot')).toBeNull();
  });

  it('preset=event stands the party one click from an event (the event review route)', () => {
    const config = parseDevStartupConfig(
      '?devScene=nodemap&preset=event&seed=42&event=abandoned_armory',
      { devMode: true },
    );
    expect(config).toMatchObject({
      preset: 'event',
      event: 'abandoned_armory',
      sceneKey: 'NodeMap',
    });
    const registry = createRegistry();
    const route = buildDevStartupRoute(loadGameData(), registry, config);
    expect(route.key).toBe('NodeMap');
    const run = route.data.runManager;
    const event = run.nodeMap.nodes.find((n) => n.type === 'event');
    expect(event.row).toBeGreaterThanOrEqual(2);
    expect(event.battleParams).toBeNull();
    // The party stands on a completed node that leads to it: the event is one step on.
    expect(run.getAvailableNodes().map((n) => n.id)).toContain(event.id);
    expect(run.nodeMap.nodes.find((n) => n.id === run.currentNodeId).edges).toContain(event.id);
    expect(run.gold).toBeGreaterThanOrEqual(1000);
    // Only the named event (and the fallback) can be picked; its first-time note teaches.
    expect(run.gameData.events.events.map((e) => e.id).sort()).toEqual([
      'abandoned_armory',
      'quiet_road',
    ]);
    expect(registry.get('hints').hasSeen('guide_first_event')).toBe(false);
    // The same seed builds the same road.
    const again = buildDevStartupRoute(loadGameData(), createRegistry(), config).data.runManager;
    expect(again.nodeMap.nodes.find((n) => n.type === 'event').id).toBe(event.id);
    // Without &event=, the whole catalog stays.
    const open = buildDevStartupRoute(
      loadGameData(),
      createRegistry(),
      parseDevStartupConfig('?devScene=nodemap&preset=event&seed=42', { devMode: true }),
    ).data.runManager;
    expect(open.gameData.events.events.length).toBeGreaterThan(5);
  });

  it('the event review extras: act, node kind, burdens, contract, omen, units and the dev fixtures', () => {
    const build = (query) =>
      buildDevStartupRoute(
        loadGameData(),
        createRegistry(),
        parseDevStartupConfig(`?devScene=nodemap&preset=event&seed=42&${query}`, { devMode: true }),
      ).data.runManager;
    // A later act: that act's map, the event waits there.
    const act2 = build('act=2&event=sunken_mine');
    expect(act2.currentAct).toBe('act2');
    expect(act2.nodeMap.nodes.find((n) => n.type === 'event')).toBeTruthy();
    // A church to Cleanse at, carrying burdens (Debt with its figure, a wound on the first lord).
    const church = build('as=church&burdens=ill_omen:2,debt:450,wounded');
    expect(church.getAvailableNodes().some((n) => n.type === 'church')).toBe(true);
    expect(church.burdens.map((b) => [b.id, b.battles ?? b.owed ?? null])).toEqual([
      ['ill_omen', 2],
      ['debt', 450],
      ['wounded', 2],
    ]);
    expect(church.burdens[2].unitUid).toBe(church.roster.find((u) => u.isLord).unitUid);
    // The arena, an open contract, and a Dark Omen node that has already fallen.
    expect(
      build('as=colosseum')
        .getAvailableNodes()
        .some((n) => n.type === 'colosseum'),
    ).toBe(true);
    expect(build('contract=noLosses').contract).toMatchObject({ goal: 'noLosses' });
    const omen = build('omen=1').nodeMap.nodes.find((n) => n.darkOmen);
    expect(omen).toMatchObject({ type: 'event', eclipse: { fromType: 'event', seen: true } });
    // Roster additions and a review fixture (the only event on the road, its Thief aboard).
    const fixture = build('event=dev_mine');
    expect(fixture.gameData.events.events.map((e) => e.id).sort()).toEqual([
      'dev_mine',
      'quiet_road',
    ]);
    expect(fixture.roster.some((u) => u.name === 'Mira' && u.className === 'Thief')).toBe(true);
    expect(build('units=Mage,Nonsense').roster.filter((u) => u.className === 'Mage').length).toBe(
      1,
    );
  });

  it('ignores unknown scene aliases', () => {
    const config = parseDevStartupConfig('?devScene=unknown', { devMode: true });
    expect(config).toBeNull();
  });

  it('resolves qaStep without explicit scene', () => {
    const config = parseDevStartupConfig('?qaStep=4&devTools=1', { devMode: true });
    expect(config.sceneKey).toBe('NodeMap');
    expect(config.preset).toBe('weapon_arts');
    expect(config.qaStep).toBe(4);
    expect(config.devTools).toBe(true);
  });

  it('resolves new UI qaStep checkpoints', () => {
    const config = parseDevStartupConfig('?qaStep=10&devTools=1', { devMode: true });
    expect(config.sceneKey).toBe('Battle');
    expect(config.preset).toBe('battle_smoke');
    expect(config.qaStep).toBe(10);
    expect(config.devTools).toBe(true);
  });

  it('builds NodeMap route with weapon art preset state', () => {
    const gameData = loadGameData();
    const registry = createRegistry();
    const config = parseDevStartupConfig('?devScene=nodemap&preset=weapon_arts&seed=9&devTools=1', {
      devMode: true,
    });
    const route = buildDevStartupRoute(gameData, registry, config);

    expect(route.key).toBe('NodeMap');
    expect(route.data.runManager).toBeTruthy();
    expect(route.data.runManager.scrolls.length).toBeGreaterThan(0);
    expect(route.data.runManager.gold).toBeGreaterThan(0);
    expect(registry.get('devToolsEnabled')).toBe(true);
  });

  it('the victory review routes show each road: First Light, Dusk, a saved Dusk, Nightfall', () => {
    // Failure: `route=emperor` still means Dusk and so shows the Lieutenant's ending, leaving the
    // Emperor's ending (which saved four-act Dusk runs still end on) with no way to review it.
    const gameData = loadGameData();
    const road = (route) => {
      const config = parseDevStartupConfig(`?devScene=victory&route=${route}&seed=3`, {
        devMode: true,
      });
      const { data } = buildDevStartupRoute(gameData, createRegistry(), config);
      expect(data.result).toBe('victory');
      return { difficultyId: data.runManager.difficultyId, acts: data.runManager.actSequence };
    };
    const to = ['act1', 'act2', 'act3'];
    expect(road('lieutenant')).toEqual({ difficultyId: 'normal', acts: [...to, 'finalBoss'] });
    expect(road('dusk')).toEqual({ difficultyId: 'dusk', acts: [...to, 'act4', 'finalBoss'] });
    expect(road('emperor')).toEqual({ difficultyId: 'dusk', acts: [...to, 'act4'] });
    expect(road('entity')).toEqual({ difficultyId: 'hard', acts: [...to, 'act4', 'finalBoss'] });
  });

  it('builds battle smoke route with node and roster payload', () => {
    const gameData = loadGameData();
    const registry = createRegistry();
    const config = parseDevStartupConfig('?devScene=battle&preset=battle_smoke&seed=42', {
      devMode: true,
    });
    const route = buildDevStartupRoute(gameData, registry, config);

    expect(route.key).toBe('Battle');
    expect(route.data.nodeId).toBeTruthy();
    expect(Array.isArray(route.data.roster)).toBe(true);
    expect(route.data.roster.length).toBeGreaterThan(0);
    expect(route.data.battleParams?.act).toBeTruthy();
  });

  it('builds late-act QA battle route from qaStep', () => {
    const gameData = loadGameData();
    const registry = createRegistry();
    const config = parseDevStartupConfig('?qaStep=7', { devMode: true });
    const route = buildDevStartupRoute(gameData, registry, config);

    expect(route.key).toBe('Battle');
    expect(config.qaStep).toBe(7);
    expect(route.data.battleParams).toBeTruthy();
    expect(route.data.runManager.currentAct).toBeTruthy();
  });
});

describe('combat action review preset', () => {
  it('uses real skills and weapons, deploys five units, and disconnects the save slot', () => {
    const gameData = loadGameData();
    const original = JSON.stringify(gameData);
    const registry = createRegistry();
    registry.set('activeSlot', 3);
    const config = parseDevStartupConfig('?devScene=battle&preset=combat_actions&seed=42', {
      devMode: true,
    });
    const route = buildDevStartupRoute(gameData, registry, config);
    expect(registry.get('activeSlot')).toBeNull();
    expect(route.data.battleParams.act).toBe('act2');
    expect(route.data.roster.map((u) => u.name)).toEqual([
      'Edric',
      'Sera',
      'Utility',
      'Support',
      'Patient',
    ]);
    for (const u of route.data.roster) {
      for (const skill of u.skills) expect(gameData.skills.some((s) => s.id === skill)).toBe(true);
      for (const weapon of u.inventory)
        expect(gameData.weapons.some((w) => w.name === weapon.name)).toBe(true);
    }
    expect(JSON.stringify(gameData)).toBe(original);
  });
  it('cannot be enabled in a production build', () => {
    expect(
      parseDevStartupConfig('?devScene=battle&preset=combat_actions', { devMode: false }),
    ).toBeNull();
  });
});

it('combat review ignores alternate saved lords without rewriting their selection', () => {
  const gameData = loadGameData();
  const registry = createRegistry();
  const effects = { startingLords: { commander: 'Sera', partner: 'Kira' }, commanderChoiceTier: 2 };
  registry.set('meta', { getActiveEffects: () => effects });
  const config = parseDevStartupConfig('?devScene=battle&preset=combat_actions&seed=42', {
    devMode: true,
  });
  const route = buildDevStartupRoute(gameData, registry, config);
  expect(route.data.roster.slice(0, 2).map((u) => u.name)).toEqual(['Edric', 'Sera']);
  expect(effects.startingLords).toEqual({ commander: 'Sera', partner: 'Kira' });
});

describe('phone review routes (deploy previews)', () => {
  const route = (query, registry = createRegistry()) =>
    buildDevStartupRoute(loadGameData(), registry, parseDevStartupConfig(query, { devMode: true }));

  it('fog_ambush: a foggy battle, Sera with Canto and staves, no save slot', () => {
    const registry = createRegistry();
    registry.set('activeSlot', 2);
    const r = route('?devScene=battle&preset=fog_ambush&seed=42', registry);
    expect(r.key).toBe('Battle');
    expect(r.data.battleParams).toMatchObject({ fogEnabled: true, devScenario: 'fog_ambush' });
    const sera = r.data.roster.find((u) => u.name === 'Sera');
    expect(sera.skills).toContain('canto');
    expect(sera.inventory.map((w) => w.name)).toContain('Deliverance Staff');
    expect(registry.get('activeSlot')).toBeNull();
  });

  it('crits: a battle with the bar that plays each critical hit, no save slot', () => {
    const registry = createRegistry();
    registry.set('activeSlot', 2);
    const r = route('?devScene=battle&preset=crits&seed=8', registry);
    expect(r.key).toBe('Battle');
    expect(r.data.battleParams.devScenario).toBe('crits');
    expect(registry.get('activeSlot')).toBeNull();
  });

  it('contract HUD review: &contract= opens a contract on a battle route, &par=N shortens its par', () => {
    const r = route('?devScene=battle&preset=battle_smoke&seed=42&contract=noLosses&par=2');
    expect(r.key).toBe('Battle');
    // The contract settles on the very node the battle is fought at.
    expect(r.data.runManager.contract).toMatchObject({ goal: 'noLosses' });
    expect(r.data.runManager.openBattleNode(r.data.nodeId)).not.toBeNull();
    expect(r.data.battleParams).toMatchObject({ devScenario: 'short_par', devPar: 2 });
    // Neither is on by default, and a goal that is no goal opens nothing.
    const plain = route('?devScene=battle&preset=battle_smoke&seed=42');
    expect(plain.data.runManager.contract).toBeNull();
    expect(plain.data.battleParams.devScenario).toBeUndefined();
    expect(
      route('?devScene=battle&preset=battle_smoke&seed=42&contract=bogus').data.runManager.contract,
    ).toBeNull();
    // Another review scenario keeps its own setup (par is not stacked on it).
    expect(
      route('?devScene=battle&preset=fog_ambush&seed=42&par=3').data.battleParams.devScenario,
    ).toBe('fog_ambush');
  });

  it('roster_checks: an Oath in its slot, a skill on the bench, one to meet the cap, Edric in a robe at 1 HP', () => {
    const registry = createRegistry();
    const r = route('?devScene=nodemap&preset=roster_checks&seed=1', registry);
    expect(r.key).toBe('NodeMap');
    const roster = r.data.runManager.roster;
    const bramwell = roster.find((u) => u.name === 'Bramwell');
    expect(bramwell.tier).toBe('promoted');
    expect(bramwell.deeds.oath).toMatchObject({ skillId: 'pavise' });
    expect(bramwell.skills).toContain('pavise');
    expect(bramwell.benchedSkills).toContain('colossus');
    expect(bramwell.benchedUnseen).toContain('colossus');
    const corwin = roster.find((u) => u.name === 'Corwin');
    expect(corwin.skills).toHaveLength(5);
    expect(corwin.consumables.map((c) => c.name)).toEqual(['Sovereign Seal']);
    const edric = roster.find((u) => u.name === 'Edric');
    expect(edric.accessory?.name).toBe("Sisters' Mantle");
    expect(edric.currentHP).toBe(1);
    expect(edric.consumables.map((c) => c.name)).toEqual(['Elixir', 'Poultice']);
    expect(registry.get('activeSlot')).toBeNull();
    // First-time lessons teach once, in memory (no slot): the skill bench's included.
    const hints = registry.get('hints');
    expect(hints.shouldShow('roster_skill_benched')).toBe(true);
    expect(hints.shouldShow('roster_skill_benched')).toBe(false);
    expect(hints.hasSeen('roster_skill_benched')).toBe(true);
    // Nothing else interrupts the review (the route map's own first-visit notes).
    expect(hints.shouldShow('nodemap_intro')).toBe(false);
    expect(hints.hasSeen('guide_prepare')).toBe(true);
  });

  it('roster_checks keeps a real save slot’s hints, and hints off stays off', () => {
    const kept = { shouldShow: () => false };
    const registry = createRegistry();
    registry.set('hints', kept);
    route('?devScene=nodemap&preset=roster_checks&seed=1', registry);
    expect(registry.get('hints')).toBe(kept);

    const off = createRegistry();
    off.set('settings', { getHints: () => false });
    route('?devScene=nodemap&preset=roster_checks&seed=1', off);
    expect(off.get('hints').shouldShow('roster_skill_benched')).toBe(false);
  });

  it('ladder: Dusk and Nightfall open on the difficulty screen', () => {
    const registry = createRegistry();
    const r = route('?devScene=difficulty&preset=ladder', registry);
    expect(r.key).toBe('DifficultySelect');
    const milestones = registry.get('meta').milestones;
    expect(milestones.has('beatGame')).toBe(true);
    expect(milestones.has('beatDusk')).toBe(true);
    expect(milestones.has('beatHard')).toBe(false);
  });

  it.each([
    ['lieutenant', 'normal', 'finalBoss'],
    ['emperor', 'dusk', 'act4'],
    ['entity', 'hard', 'finalBoss'],
  ])('victory&route=%s: a won %s run at its last act', (routeName, difficultyId, lastAct) => {
    const registry = createRegistry();
    registry.set('activeSlot', 1);
    const r = route(`?devScene=victory&route=${routeName}`, registry);
    expect(r.key).toBe('RunComplete');
    expect(r.data.result).toBe('victory');
    const rm = r.data.runManager;
    expect(rm.difficultyId).toBe(difficultyId);
    expect(rm.actSequence.at(-1)).toBe(lastAct);
    expect(rm.actIndex).toBe(rm.actSequence.length - 1);
    expect(registry.get('activeSlot')).toBeNull();
  });
});

describe('the set-piece review route', () => {
  const battleRoute = (query) =>
    buildDevStartupRoute(
      loadGameData(),
      createRegistry(),
      parseDevStartupConfig(`?devScene=battle&preset=battle_smoke&seed=7&${query}`, {
        devMode: true,
      }),
    );

  it('builds the battle as an event fight would: id, objective, cap and forced fog', () => {
    const r = battleRoute('setPiece=toll_house');
    expect(r.key).toBe('Battle');
    expect(r.data.battleParams).toMatchObject({
      setPiece: 'toll_house',
      objective: 'rout',
      deployCap: 5,
      fogEnabled: true,
      isEventBattle: true,
      firstBattleFightersOnly: false,
    });
    expect(r.data.battleParams.templateId).toBeUndefined();
  });

  it('fights in a later act with &act=, and ignores an unknown id', () => {
    expect(battleRoute('setPiece=toll_crossing&act=3').data.battleParams).toMatchObject({
      act: 'act3',
      setPiece: 'toll_crossing',
      deployCap: 6,
    });
    expect(battleRoute('setPiece=nowhere').data.battleParams.setPiece).toBeUndefined();
  });
});

describe('the map-template review route', () => {
  const battleRoute = (query) =>
    buildDevStartupRoute(
      loadGameData(),
      createRegistry(),
      parseDevStartupConfig(`?devScene=battle&preset=battle_smoke&seed=7&${query}`, {
        devMode: true,
      }),
    );

  it('fights on the named template, switched off or not, with its pool objective', () => {
    expect(battleRoute('template=corner_camp&act=2').data.battleParams).toMatchObject({
      act: 'act2',
      templateId: 'corner_camp',
      objective: 'rout',
    });
    expect(battleRoute('template=three_roads_keep&act=3').data.battleParams).toMatchObject({
      act: 'act3',
      templateId: 'three_roads_keep',
      objective: 'seize',
    });
  });

  it('holds a chest, and a Thief to steal from it, only when the route asks', () => {
    const asked = battleRoute('template=open_field&act=1&chest=1');
    expect(asked.data.battleParams.hasChest).toBe(true);
    const thief = asked.data.roster.find((u) => u.className === 'Thief');
    expect(thief.skills).toContain('steal');
    // Every seed: a run's own stops hold them, and the guards would move a spec's foes.
    for (let seed = 1; seed <= 12; seed++) {
      const { data } = buildDevStartupRoute(
        loadGameData(),
        createRegistry(),
        parseDevStartupConfig(`?devScene=battle&preset=battle_smoke&seed=${seed}`, { devMode: true }), // prettier-ignore
      );
      expect(data.battleParams.hasChest, `seed ${seed}`).toBeUndefined();
    }
  });

  it('holds a hidden shop, and the gold to buy, only when the route asks', () => {
    const asked = battleRoute('template=open_field&act=1&shop=1');
    expect(asked.data.battleParams.hasHiddenShop).toBe(true);
    expect(asked.data.runManager.gold).toBeGreaterThanOrEqual(2500);
    const plain = battleRoute('template=open_field&act=1');
    expect(plain.data.battleParams.hasHiddenShop).toBeUndefined();
  });

  it('holds a village of some kind only when the route asks', () => {
    const asked = battleRoute('template=open_field&act=1&village=healer');
    expect(asked.data.battleParams).toMatchObject({ hasVillage: true, villageKind: 'healer' });
    for (let seed = 1; seed <= 12; seed++) {
      const { data } = battleRoute(`template=open_field&act=2&seed=${seed}`);
      expect(data.battleParams.villageKind, `seed ${seed}`).toBeUndefined();
    }
  });

  it("reaches the template's first act when no act is named, with the act's whole pool", () => {
    // The smoke preset's battle is its run's first, which draws Fighters only; a template review
    // shows the act's whole pool (the owner's Corner Camp review met six Fighters).
    const bare = battleRoute('template=corner_camp').data.battleParams;
    expect(bare).toMatchObject({ act: 'act2', templateId: 'corner_camp' });
    expect(bare.firstBattleFightersOnly).toBe(false);
    // Snowbound Woods is Act IV only: a bare link on a rung with an Act IV is an Act IV battle.
    expect(battleRoute('template=snowbound_woods&difficulty=hard').data.battleParams.act).toBe(
      'act4',
    );
    // A named act still wins.
    expect(battleRoute('template=snowbound_woods&act=3').data.battleParams.act).toBe('act3');
  });

  it("fields the act's full army at the act's levels, so the map meets a real battle's foe count", () => {
    // The owner's review met 5 foes with 3 starter units: the enemy count follows the deploy.
    const act2 = battleRoute('template=warband&act=2').data;
    expect(act2.roster).toHaveLength(5); // DEPLOY_LIMITS.act2.max
    const starterNames = new Set(battleRoute('').data.roster.map((u) => u.name));
    // The run's own units at the act's level, the added ones at recruits.json act2's top (8).
    // (the veteran starts promoted, as in a run, and keeps his level).
    for (const unit of act2.roster.filter((u) => u.tier !== 'promoted')) expect(unit.level).toBe(8);
    for (const unit of act2.roster.filter((u) => !starterNames.has(u.name))) {
      expect(unit.currentHP).toBe(unit.stats.HP);
      expect(unit.weapon?.tier).toBe('Steel');
    }
    expect(new Set(act2.roster.map((u) => u.name)).size).toBe(5);
    // Act III's pool is promoted: those recruits are promoted units.
    const act3 = battleRoute('template=warband&act=3').data.roster;
    expect(act3).toHaveLength(7);
    for (const unit of act3.filter((u) => !starterNames.has(u.name)))
      expect(unit.tier).toBe('promoted');
    // The same link adds the same units (the lords' growths are the run's own roll);
    // `&army=0` keeps the starter roster, `&army=N` sets it.
    const added = (roster) => roster.filter((u) => !starterNames.has(u.name));
    const again = battleRoute('template=warband&act=2').data.roster;
    expect(added(again).map((u) => [u.name, u.className, u.stats])).toEqual(
      added(act2.roster).map((u) => [u.name, u.className, u.stats]),
    );
    const starter = battleRoute('').data.roster.length;
    expect(battleRoute('template=warband&act=2&army=0').data.roster).toHaveLength(starter);
    expect(battleRoute('template=warband&act=2&army=6').data.roster).toHaveLength(6);
    // Other battle reviews keep their roster.
    expect(battleRoute('setPiece=toll_house&act=2').data.roster).toHaveLength(starter);
  });

  it('fights a rescue template as the Rescue it is: a recruit knot, with its prisoner', () => {
    for (const act of [2, 3]) {
      const { battleParams, nodeId, runManager } = battleRoute(`template=rescue_camp&act=${act}`).data; // prettier-ignore
      expect(battleParams).toMatchObject({
        act: `act${act}`,
        templateId: 'rescue_camp',
        objective: 'rout',
        isRecruitBattle: true,
        rescue: true,
      });
      const node = runManager.nodeMap.nodes.find((n) => n.id === nodeId);
      expect(node.type).toBe('recruit');
      expect(battleParams.recruitPreview.name).toBe(node.recruitPreview.name);
    }
    expect(battleRoute('template=corner_camp&act=2').data.battleParams.rescue).toBeUndefined();
  });

  it('ignores an unknown template id: the node keeps the template it drew', () => {
    expect(battleRoute('template=nowhere').data.battleParams.templateId).toBe(
      battleRoute('').data.battleParams.templateId,
    );
  });
});

describe('a battle review route that names no map', () => {
  const gameData = loadGameData();
  const captained = (data) =>
    data.mapTemplates.rout.filter((t) => t.zones.some((z) => z.group?.captain)).map((t) => t.id);
  const pageData = (query) =>
    buildDevStartupRoute(
      gameData,
      createRegistry(),
      parseDevStartupConfig(`?devScene=battle&${query}`, { devMode: true }),
    ).data.gameData;

  it('draws no captains map, so a fixture that clears the field has not won', () => {
    const before = structuredClone(gameData.mapTemplates);
    const left = captained(pageData('preset=combat_actions&seed=42'));
    const rescues = gameData.mapTemplates.rout.filter((t) => t.rescue).map((t) => t.id);
    expect(left.sort()).toEqual(rescues.sort()); // only a prisoner stop draws these
    expect(gameData.mapTemplates).toEqual(before); // this page's copy only
  });

  it('a route that names its map fights it with its captains', () => {
    expect(captained(pageData('preset=battle_smoke&template=warband&seed=42'))).toEqual(
      captained(gameData),
    );
  });
});

describe('the Act V review route (&descent=1)', () => {
  const route = (query, source = loadGameData()) => {
    const config = parseDevStartupConfig(`?devScene=nodemap&preset=fresh&${query}`, {
      devMode: true,
    });
    return { config, source, built: buildDevStartupRoute(source, createRegistry(), config) };
  };

  it('is dev routes only: production reads no config at all, whatever the query says', () => {
    expect(
      parseDevStartupConfig('?devScene=nodemap&descent=1&rite=7', { devMode: false }),
    ).toBeNull();
  });

  it('enters Act V on its Descent route with the Rite and progress it was asked for', () => {
    const { config, built } = route('descent=1&difficulty=hard&rite=7&descentRow=4&seed=42');
    expect(config).toMatchObject({ descent: true, riteWords: 7, descentRow: 4 });
    const rm = built.data.runManager;
    expect(rm.currentAct).toBe('finalBoss');
    expect(rm.nodeMap.descent).toMatchObject({ routeId: 'entity', finale: 'entity' });
    expect(rm.rite.words).toBe(7);
    // Rows 0..3 are walked (one node each on the road), row 4 (the gate) is next.
    const walked = rm.nodeMap.nodes.filter((n) => n.completed).map((n) => n.row);
    expect(walked.sort()).toEqual([0, 1, 2, 3]);
    expect(rm.getAvailableNodes().map((n) => n.descentKey)).toEqual(['gate']);
  });

  it('switches the Descent on for this page only: the loaded data is never changed', () => {
    // The shipped data has it on; a copy switched off proves the route lights only its own.
    expect(loadGameData().descent.enabled).toBe(true);
    const loaded = loadGameData();
    const source = { ...loaded, descent: { ...structuredClone(loaded.descent), enabled: false } };
    const { built } = route('descent=1&seed=42', source);
    expect(built.data.gameData.descent.enabled).toBe(true);
    expect(built.data.gameData.descent).not.toBe(source.descent);
    expect(source.descent.enabled).toBe(false);
    // Another review option rides along (a contract opened on the Descent's route).
    expect(
      route('descent=1&seed=42&contract=noLosses').built.data.runManager.contract,
    ).toMatchObject({
      goal: 'noLosses',
    });
    // Without the flag the review route is today's Act I run.
    const plain = route('seed=42').built.data.runManager;
    expect(plain.currentAct).toBe('act1');
    expect(plain.rite).toBeNull();
  });
});

describe('the NG+ review route (?devScene=homebase&preset=ngplus)', () => {
  const config = () => parseDevStartupConfig('?devScene=homebase&preset=ngplus', { devMode: true });

  it("opens Home Base on a Black Sun win's survivors, every kit item and skill real", () => {
    const gameData = loadGameData();
    const registry = createRegistry();
    const route = buildDevStartupRoute(gameData, registry, config());
    expect(route.key).toBe('HomeBase');
    const meta = registry.get('meta');
    expect(meta.hasMilestone('beatLunatic')).toBe(true);
    expect(meta.ngPlusUnlockBlock()).toBeNull();
    const ride = meta.getNgPlus().pendingRide;
    expect(ride.candidates.map((c) => [c.kind, c.name])).toEqual([
      ['lord', 'Edric'],
      ['lord', 'Sera'],
      ['recruit', 'Bjorn'],
      ['recruit', 'Lyra'],
      ['recruit', 'Oren'],
    ]);
    const skillIds = new Set(gameData.skills.map((s) => s.id));
    const itemNames = new Set([...gameData.weapons, ...gameData.consumables].map((i) => i.name));
    for (const c of ride.candidates) {
      expect(c.items.length).toBeGreaterThan(0);
      for (const i of c.items) expect(itemNames.has(i.name)).toBe(true);
      expect(c.skills.length).toBeGreaterThan(0);
      for (const id of c.skills) expect(skillIds.has(id)).toBe(true);
    }
  });

  it('a ride already chosen (in part or whole) is not offered again when the route reloads', () => {
    installFakeStorage();
    const gameData = loadGameData();
    const registry = createRegistry();
    buildDevStartupRoute(gameData, registry, config());
    const meta = registry.get('meta');
    expect(meta.unlockNgPlus()).toEqual({ ok: true });
    expect(meta.chooseNgPlusRide([{ ref: 'dev-bjorn', skillId: 'vantage' }]).ok).toBe(true);
    buildDevStartupRoute(gameData, registry, config());
    expect(meta.getNgPlus().pendingRide.picked).toEqual(['dev-bjorn']);
    expect(meta.chooseNgPlusRide([]).ok).toBe(true);
    buildDevStartupRoute(gameData, registry, config());
    expect(meta.getNgPlus().pendingRide).toBeNull();
    expect(meta.getNgPlus().barracks.map((r) => r.name)).toEqual(['Bjorn']);
    vi.unstubAllGlobals();
  });
});
