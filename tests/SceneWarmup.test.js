// Once the title shows, the scenes a player reaches next are fetched in the background, so
// the first route map and battle never wait on a download.
import { describe, expect, it } from 'vitest';
import { warmSceneModules, WARM_SCENES } from '../src/utils/sceneLoader.js';

describe('warmSceneModules', () => {
  it('fetches the scenes one after another, once a page, and survives a failed fetch', async () => {
    const order = [];
    const loaders = {
      HomeBase: async () => order.push('HomeBase'),
      NodeMap: async () => {
        order.push('NodeMap');
        throw new Error('offline');
      },
      Battle: async () => order.push('Battle'),
    };
    const wait = async () => {};
    const loaded = await warmSceneModules(WARM_SCENES, { loaders, wait, force: true });
    expect(order).toEqual(['HomeBase', 'NodeMap', 'Battle']);
    expect(loaded).toEqual(['HomeBase', 'Battle']);
    expect(await warmSceneModules(WARM_SCENES, { loaders, wait })).toEqual([]);
    expect(order).toHaveLength(3);
  });
});
