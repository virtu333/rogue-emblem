import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { CampaignMapOverlay } from '../src/ui/CampaignMapOverlay.js';
import { partyKnotLabels } from '../src/ui/CampaignMapMenu.js';
import { PauseOverlay } from '../src/ui/PauseOverlay.js';
import { describeLoomNode } from '../src/ui/loomModel.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { buttonNames, installMenuDom, menuScene, press } from './helpers/menuDom.js';

let dom;
beforeEach(() => {
  _resetInputFocus();
  dom = installMenuDom(vi);
});
afterEach(() => {
  _resetInputFocus();
  vi.unstubAllGlobals();
});

function makeNodeMap() {
  // 3-row map: start (row 0) → mid (row 1) → boss (row 2)
  return {
    actId: 'act1',
    startNodeId: 'act1_0_2',
    bossNodeId: 'act1_2_2',
    nodes: [
      {
        id: 'act1_0_2',
        row: 0,
        col: 2,
        type: 'battle',
        edges: ['act1_1_1', 'act1_1_3'],
        completed: true,
      },
      { id: 'act1_1_1', row: 1, col: 1, type: 'shop', edges: ['act1_2_2'], completed: false },
      { id: 'act1_1_3', row: 1, col: 3, type: 'recruit', edges: ['act1_2_2'], completed: false },
      { id: 'act1_2_2', row: 2, col: 2, type: 'boss', edges: [], completed: false },
    ],
  };
}

/** The map over a battle on the shop knot, unless told otherwise. */
function open(options = {}) {
  const onClose = vi.fn();
  const overlay = new CampaignMapOverlay(menuScene(), {
    nodeMap: makeNodeMap(),
    currentNodeId: 'act1_0_2',
    actId: 'act1',
    activeNodeId: 'act1_1_1',
    onClose,
    ...options,
  });
  overlay.show();
  const root = overlay.domMenu.surface.root;
  const knots = () => root.querySelectorAll('.re-node');
  return {
    overlay,
    onClose,
    root,
    knots,
    knot: (id) => knots().find((b) => b.dataset.node === id),
    heading: () => root.querySelector('.re-loom-title').getAttribute('aria-label'),
  };
}

describe('CampaignMapOverlay', () => {
  it('draws every knot in its state: where the party fights, walked, next and closed', () => {
    const { knots, knot } = open();
    expect(knots()).toHaveLength(4);
    expect(knot('act1_0_2').getAttribute('aria-label')).toContain('Completed');
    const party = knot('act1_1_1');
    expect(party.getAttribute('aria-label')).toContain('Current battle');
    expect(party.querySelectorAll('.re-loom-here')).toHaveLength(1);
    expect(knots().filter((b) => b.classList.contains('is-current'))).toEqual([party]);
    // The next choice is a thread ahead; the road not taken is not.
    expect(knots().filter((b) => b.classList.contains('is-available'))).toEqual([knot('act1_2_2')]);
    expect(knot('act1_1_3').classList.contains('is-completed')).toBe(false);
    expect(knot('act1_1_3').classList.contains('is-cut')).toBe(true);
  });

  it("the party's knot reads as current even once it is completed", () => {
    const nodeMap = makeNodeMap();
    const { knot, knots } = open({ nodeMap, activeNodeId: 'act1_0_2' });
    expect(knot('act1_0_2').classList.contains('is-current')).toBe(true);
    expect(knots().filter((b) => b.classList.contains('is-available'))).toHaveLength(2);
  });

  it('with no party on the map, only the start is ahead', () => {
    const nodeMap = makeNodeMap();
    nodeMap.nodes[0].completed = false;
    const { knots, knot } = open({ nodeMap, currentNodeId: null, activeNodeId: null });
    expect(knots().filter((b) => b.classList.contains('is-current'))).toHaveLength(0);
    expect(knots().filter((b) => b.classList.contains('is-available'))).toEqual([knot('act1_0_2')]);
  });

  it('hide() takes the map away and calls onClose once', () => {
    const { overlay, onClose } = open();
    expect(overlay.visible).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    overlay.hide();
    expect(overlay.visible).toBe(false);
    expect(dom.host.querySelector('.re-live-menu')).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
    overlay.hide();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('does not call onClose if not previously visible', () => {
    const onClose = vi.fn();
    new CampaignMapOverlay(menuScene(), { nodeMap: makeNodeMap(), actId: 'act1', onClose }).hide();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('opens on a map with no nodes, and on no map at all', () => {
    for (const nodeMap of [
      { actId: 'act1', nodes: [], startNodeId: null, bossNodeId: null },
      null,
    ]) {
      const { overlay, knots } = open({ nodeMap, currentNodeId: null, activeNodeId: null });
      expect(overlay.visible).toBe(true);
      expect(knots()).toHaveLength(0);
      overlay.hide();
    }
  });

  it('is headed by its act, and opens without one', () => {
    expect(open({ actId: 'act2' }).heading()).toBe('Act II · Old Kingdom Roads');
    expect(() => open({ actId: undefined })).not.toThrow();
  });
});

describe('PauseOverlay campaign map button', () => {
  const pauseRoot = (extra) => {
    const overlay = new PauseOverlay(menuScene(), {
      onResume: vi.fn(),
      onSaveAndExit: vi.fn(),
      onAbandon: vi.fn(),
      ...extra,
    });
    overlay.show();
    return { overlay, root: dom.host.querySelector('.mp-backdrop') };
  };

  it('opens the map when campaignMapData is provided', () => {
    const { overlay, root } = pauseRoot({
      campaignMapData: {
        nodeMap: makeNodeMap(),
        currentNodeId: 'act1_0_2',
        actId: 'act1',
        activeNodeId: 'act1_1_1',
      },
    });
    press(root, 'View Campaign Map');
    expect(overlay.campaignMapOverlay.visible).toBe(true);
    expect(dom.host.querySelectorAll('.re-node')).toHaveLength(4);
  });

  it('is not offered when there is no campaignMapData', () => {
    expect(buttonNames(pauseRoot().root)).not.toContain('View Campaign Map');
  });
});

// --- The party's knot: battle copy only mid-battle ---

describe('partyKnotLabels', () => {
  const BATTLE = { currentLabel: 'Current battle', activeLabel: 'The party fights here' };

  it('names an unfinished knot the current battle when opened from a battle', () => {
    expect(partyKnotLabels({ id: 'n1', type: 'battle', completed: false })).toEqual(BATTLE);
    // A village ambush is fought on a shop knot: the pause map still says battle.
    expect(partyKnotLabels({ id: 'n2', type: 'shop', completed: false })).toEqual(BATTLE);
  });

  it('uses plain copy when opened from a village, shop, church or ruins', () => {
    for (const type of ['shop', 'church', 'ruins']) {
      const labels = partyKnotLabels({ id: 'n3', type, completed: false }, { service: true });
      expect(labels).toEqual({ currentLabel: 'You are here', activeLabel: null });
    }
  });

  it('never says battle for a walked knot or when there is no party knot', () => {
    const plain = { currentLabel: 'You are here', activeLabel: null };
    expect(partyKnotLabels({ id: 'n4', type: 'battle', completed: true })).toEqual(plain);
    expect(partyKnotLabels(null)).toEqual(plain);
    expect(partyKnotLabels(undefined, { service: true })).toEqual(plain);
  });

  it("gives the service card the travel screen's resting line", () => {
    const node = { id: 'n5', type: 'shop', row: 1, col: 0, edges: [] };
    const { activeLabel } = partyKnotLabels({ ...node, completed: false }, { service: true });
    const info = describeLoomNode(node, { state: 'current', activeLabel });
    expect(info.stateLine.text).toBe('The party rests here');
  });
});

describe('CampaignMapOverlay service flag', () => {
  const opts = { nodeMap: { nodes: [] }, currentNodeId: null, activeNodeId: null, actId: 'act1' };

  it('defaults to a battle map and keeps a service flag it is given', () => {
    expect(new CampaignMapOverlay(menuScene(), opts).service).toBe(false);
    expect(new CampaignMapOverlay(menuScene(), { ...opts, service: true }).service).toBe(true);
  });
});
