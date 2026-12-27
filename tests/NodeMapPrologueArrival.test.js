// A prologue played twice in one sitting (a second save, no reload): Phaser keeps one
// NodeMapScene object, so what the first prologue's arrivals left on it must not count for
// the second. Tamsin joins at the fork each time, and the shop still opens after her.
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({
  default: {
    Scene: class {},
    Math: { Clamp: (v, min, max) => Math.min(max, Math.max(min, v)) },
  },
}));
vi.mock('../src/ui/serviceSave.js', () => ({ saveServiceRun: vi.fn(() => '') }));

import { NodeMapScene } from '../src/scenes/NodeMapScene.js';
import { RunManager } from '../src/engine/RunManager.js';
import { loadGameData } from './testData.js';

const data = loadGameData();

function runAtTheFork() {
  const rm = new RunManager(data, null);
  rm.startPrologue(data, data.prologue);
  rm.completeBattle(rm.roster, 'prologue_0', 0);
  rm.completeBattle(rm.roster, 'prologue_1', 0);
  return rm;
}

const names = (rm) => rm.roster.map((u) => u.name);

describe('two prologues in one sitting', () => {
  it('Tamsin joins at the fork both times, then the service opens', async () => {
    const scene = Object.create(NodeMapScene.prototype);
    const registry = new Map();
    Object.assign(scene, {
      registry: { get: (k) => registry.get(k), set: (k, v) => registry.set(k, v) },
      sys: { isActive: () => true },
      handleShop: vi.fn(),
      handleChurch: vi.fn(),
    });
    for (const id of ['prologue_2a', 'prologue_2b'].flatMap((n) => [n, n])) {
      scene.handleShop.mockClear();
      scene.handleChurch.mockClear();
      const rm = runAtTheFork();
      scene.init({ gameData: data, runManager: rm });
      scene._sceneShuttingDown = false;
      scene.isSceneReady = true;
      expect(names(rm)).not.toContain('Tamsin');
      const node = rm.nodeMap.nodes.find((n) => n.id === id);
      scene.onNodeClick(node, { departureChecked: true });
      await vi.waitFor(() =>
        expect(scene.handleShop.mock.calls.length + scene.handleChurch.mock.calls.length).toBe(1),
      );
      expect(names(rm)).toContain('Tamsin');
    }
  });
});
