// Leaving the fork with Tamsin unarmed (engine/PrologueDeparture.js, ui/
// PrologueDepartureWarning.js, NodeMapScene.onNodeClick; docs/specs/prologue-chapter.md
// §6 "Route map, row 2"). The roster lesson can be skipped and never blocks travel, so
// a player could reach P3 with her bow still in the convoy. Travelling on from the node
// where she joined while she carries no combat weapon she can use asks once per Travel
// attempt: Open Roster (the roster, on her) or Continue anyway (travel). It never
// blocks: Continue anyway always travels, and without a DOM the road is simply open.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
    Math: { Clamp: (v, min, max) => Math.min(max, Math.max(min, v)) },
  },
}));
const { confirmPrologueDeparture } = vi.hoisted(() => ({ confirmPrologueDeparture: vi.fn() }));
vi.mock('../src/ui/PrologueDepartureWarning.js', async () => {
  const actual = await vi.importActual('../src/ui/PrologueDepartureWarning.js');
  return { ...actual, confirmPrologueDeparture };
});

import { loadGameData } from './testData.js';
import { RunManager } from '../src/engine/RunManager.js';
import { hasUsableWeapon, unpreparedDeparture } from '../src/engine/PrologueDeparture.js';
import { applyRewardFor } from '../src/engine/LootRewardCommands.js';
import { bindRosterArt } from '../src/engine/RosterArtCommands.js';
import { teachRosterScroll } from '../src/engine/RosterTransfers.js';
import { NodeMapScene } from '../src/scenes/NodeMapScene.js';
import { PROLOGUE_UNARMED_DEPARTURE } from '../src/data/prologueContent.js';
import { installMenuDom, menuScene } from './helpers/menuDom.js';

const data = loadGameData();
const weapon = (name) => structuredClone(data.weapons.find((w) => w.name === name));

/** The prologue run at a fork node, Tamsin joined there (her bow in the convoy). */
function atFork(nodeId = 'prologue_2a') {
  const rm = new RunManager(data, null);
  rm.startPrologue(data, data.prologue);
  rm.completeBattle(rm.roster, 'prologue_0', 0);
  rm.completeBattle(rm.roster, 'prologue_1', 0);
  rm.addToConvoy(weapon('Iron Bow'));
  rm.currentNodeId = nodeId;
  rm.arriveAtPrologueNode(nodeId);
  rm.markNodeComplete(nodeId);
  return rm;
}
const node = (rm, id) => rm.nodeMap.nodes.find((n) => n.id === id);
const tamsin = (rm) => rm.roster.find((u) => u.name === 'Tamsin');

describe('when the departure asks (pure)', () => {
  it('leaving either fork node for P3 with Tamsin unarmed', () => {
    for (const id of ['prologue_2a', 'prologue_2b']) {
      const rm = atFork(id);
      expect(tamsin(rm).inventory).toEqual([]);
      expect(unpreparedDeparture(rm, node(rm, 'prologue_3'))).toEqual({ unit: 'Tamsin' });
    }
  });

  it('never once she carries a weapon she can use', () => {
    const rm = atFork();
    tamsin(rm).inventory.push(weapon('Iron Bow'));
    expect(hasUsableWeapon(tamsin(rm))).toBe(true);
    expect(unpreparedDeparture(rm, node(rm, 'prologue_3'))).toBeNull();
  });

  it('a weapon she cannot wield, or a staff or a Poultice, is still no weapon', () => {
    const rm = atFork();
    tamsin(rm).inventory.push(weapon('Iron Lance'));
    tamsin(rm).consumables = [structuredClone(data.consumables.find((c) => c.name === 'Poultice'))]; // prettier-ignore
    expect(hasUsableWeapon(tamsin(rm))).toBe(false);
    expect(unpreparedDeparture(rm, node(rm, 'prologue_3'))).toEqual({ unit: 'Tamsin' });
  });

  it('armed, but the scroll picked after P2 is still unused: it names the scroll and who can use it', () => {
    for (const [scroll, use] of [
      ['Guard Scroll', (rm, edric, item) => teachRosterScroll(rm, edric, item, data.skills)],
      [
        'Grim Stroke Scroll',
        (rm, edric, item) => bindRosterArt(rm, edric, edric.weapon, item, data.weaponArts.arts),
      ],
    ]) {
      const rm = atFork();
      applyRewardFor(rm, { for: 'Edric', item: weapon(scroll) });
      // Her bow first: one question at a time.
      expect(unpreparedDeparture(rm, node(rm, 'prologue_3'))).toEqual({ unit: 'Tamsin' });
      tamsin(rm).inventory.push(weapon('Iron Bow'));
      expect(unpreparedDeparture(rm, node(rm, 'prologue_3'))).toEqual({ unit: 'Edric', scroll });
      const edric = rm.roster.find((u) => u.name === 'Edric');
      expect(use(rm, edric, rm.scrolls[0])).toMatchObject({ ok: true });
      expect(unpreparedDeparture(rm, node(rm, 'prologue_3'))).toBeNull();
      // Only at the fork, where the lesson is.
      applyRewardFor(rm, { for: 'Edric', item: weapon('Onslaught Scroll') });
      rm.currentNodeId = 'prologue_3';
      expect(unpreparedDeparture(rm, node(rm, 'prologue_4'))).toBeNull();
    }
  });

  it('not when re-entering the service she joined at, not from any other node, not in a real run', () => {
    const rm = atFork();
    expect(unpreparedDeparture(rm, node(rm, 'prologue_2a'))).toBeNull();
    rm.currentNodeId = 'prologue_3';
    expect(unpreparedDeparture(rm, node(rm, 'prologue_4'))).toBeNull();
    const standard = new RunManager(data, null);
    standard.startRun({ difficultyId: 'normal' });
    expect(unpreparedDeparture(standard, standard.getAvailableNodes()[0])).toBeNull();
  });
});

/** NodeMapScene's travel entry (onNodeClick) on the fork, with the battle launch stubbed. */
function sceneAt(rm) {
  const s = Object.create(NodeMapScene.prototype);
  Object.assign(s, {
    runManager: rm,
    gameData: data,
    isTransitioning: false,
    battleLaunchInFlight: false,
    isSceneReady: true,
    _sceneShuttingDown: false,
    _sceneLifecycleGeneration: 1,
    sys: { isActive: () => true },
    input: { enabled: true },
    _showNodeFlavor: vi.fn(),
    handleBattle: vi.fn(async () => true),
    _openRoster: vi.fn(),
  });
  return s;
}
const settle = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

beforeEach(() => confirmPrologueDeparture.mockReset());

describe('the route map asks once per Travel attempt, and never blocks', () => {
  it('Continue anyway travels, without asking again in the same attempt', async () => {
    const rm = atFork();
    const s = sceneAt(rm);
    confirmPrologueDeparture.mockResolvedValueOnce('go');
    s.onNodeClick(node(rm, 'prologue_3'));
    expect(s.handleBattle).not.toHaveBeenCalled();
    expect(confirmPrologueDeparture).toHaveBeenCalledWith(s, { unit: 'Tamsin' });
    await settle();
    expect(confirmPrologueDeparture).toHaveBeenCalledTimes(1);
    expect(s.handleBattle).toHaveBeenCalledTimes(1);
    expect(s.handleBattle.mock.calls[0][0].id).toBe('prologue_3');
  });

  it('Open Roster opens the roster on her and stays; the next Travel asks again', async () => {
    const rm = atFork();
    const s = sceneAt(rm);
    confirmPrologueDeparture.mockResolvedValueOnce('roster');
    s.onNodeClick(node(rm, 'prologue_3'));
    await settle();
    expect(s._openRoster).toHaveBeenCalledWith(tamsin(rm));
    expect(s.handleBattle).not.toHaveBeenCalled();
    // She is handed the bow in the roster: the next Travel goes straight on.
    tamsin(rm).inventory.push(weapon('Iron Bow'));
    s.onNodeClick(node(rm, 'prologue_3'));
    expect(confirmPrologueDeparture).toHaveBeenCalledTimes(1);
    expect(s.handleBattle).toHaveBeenCalledTimes(1);
  });

  it('dismissed: the map stays as it was, and a second press while it is open does nothing', async () => {
    const rm = atFork();
    const s = sceneAt(rm);
    let answer;
    confirmPrologueDeparture.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    s.onNodeClick(node(rm, 'prologue_3'));
    s.onNodeClick(node(rm, 'prologue_3'));
    expect(confirmPrologueDeparture).toHaveBeenCalledTimes(1);
    answer('stay');
    await settle();
    expect(s.handleBattle).not.toHaveBeenCalled();
    expect(s._openRoster).not.toHaveBeenCalled();
    expect(s._prologueDepartureBusy).toBe(false);
  });

  it('armed: no question, the road is open', () => {
    const rm = atFork();
    tamsin(rm).inventory.push(weapon('Iron Bow'));
    const s = sceneAt(rm);
    s.onNodeClick(node(rm, 'prologue_3'));
    expect(confirmPrologueDeparture).not.toHaveBeenCalled();
    expect(s.handleBattle).toHaveBeenCalledTimes(1);
  });

  it('the Travel button reaches it, and picking the node on the map does not', async () => {
    const dom = installMenuDom(vi);
    try {
      const rm = atFork();
      const s = Object.assign(sceneAt(rm), menuScene(), {
        cameras: { main: {} },
        children: { removeAll: vi.fn() },
      });
      s.drawMap();
      confirmPrologueDeparture.mockResolvedValue('stay');
      const root = dom.host.querySelector('.re-node-map');
      root
        .querySelectorAll('[data-node]')
        .find((b) => b.dataset.node === 'prologue_3')
        .click();
      expect(confirmPrologueDeparture).not.toHaveBeenCalled();
      for (const times of [1, 2]) {
        root.querySelector('.re-loom-travel').click();
        await settle();
        expect(confirmPrologueDeparture).toHaveBeenCalledTimes(times);
      }
      expect(s.handleBattle).not.toHaveBeenCalled();
      s.events.emit('shutdown');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('without a DOM host the question is the road: Continue', async () => {
    const actual = await vi.importActual('../src/ui/PrologueDepartureWarning.js');
    expect(await actual.confirmPrologueDeparture({}, { unit: 'Tamsin' })).toBe('go');
  });

  it('the copy names her, says what it costs, and offers both ways', () => {
    expect(PROLOGUE_UNARMED_DEPARTURE.body('Tamsin')).toMatch(/^Tamsin has no usable weapon\./);
    const unused = PROLOGUE_UNARMED_DEPARTURE.body('Edric', 'Guard Scroll');
    expect(unused).toMatch(/^The Guard Scroll is still unused\.\nEdric can learn it/);
    expect(PROLOGUE_UNARMED_DEPARTURE.roster).toBe('Open Roster');
    expect(PROLOGUE_UNARMED_DEPARTURE.go).toBe('Continue anyway');
  });
});
