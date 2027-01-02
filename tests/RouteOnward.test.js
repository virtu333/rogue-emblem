// After a shop, church or ruins the route map points at the next stop. It can go wrong by:
// staying on the finished stop (the gold button reads Re-enter); fighting a player who taps the
// finished stop to go back in; or moving a selection that was already on the road ahead.
import { describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
import { NodeMapMenu } from '../src/ui/NodeMapMenu.js';

const nodes = [{ id: 'shop' }, { id: 'a' }, { id: 'b' }];
function menu({ selected = null, onward = ['a', 'b'], reenter = true } = {}) {
  const m = Object.create(NodeMapMenu.prototype);
  m.selected = selected;
  m.scene = {
    runManager: {
      currentNodeId: 'shop',
      getAvailableNodes: () => nodes.filter((n) => onward.includes(n.id)),
      canReenterService: () => reenter,
    },
  };
  m.select = () => m._selectOnward(nodes, new Set(['shop', ...onward]));
  return m;
}

describe('the route map after a service', () => {
  it('opens on, or steps off to, the first stop ahead', () => {
    const fresh = menu();
    fresh.select();
    expect(fresh.selected).toBe('a');
    const back = menu({ selected: 'shop' });
    back.select();
    expect(back.selected).toBe('a');
  });

  it('a tap on the finished stop holds: re-entering stays one tap away', () => {
    const m = menu({ selected: 'shop' });
    m.select();
    m.selected = 'shop';
    m.select();
    expect(m.selected).toBe('shop');
  });

  it('steps off a finished event or Colosseum, which nothing re-enters', () => {
    const m = menu({ selected: 'done', reenter: false });
    const stops = [{ id: 'done', type: 'event', completed: true }, ...nodes.slice(1)];
    m.scene.runManager.currentNodeId = 'done';
    m._selectOnward(stops, new Set(['a', 'b']));
    expect(m.selected).toBe('a');
    // A tap back on it stays, so what was chosen there can be read again.
    m.selected = 'done';
    m._selectOnward(stops, new Set(['a', 'b']));
    expect(m.selected).toBe('done');
  });

  it('leaves a choice on the road ahead alone, and a stop with nowhere to go on to', () => {
    const chosen = menu({ selected: 'b' });
    chosen.select();
    expect(chosen.selected).toBe('b');
    const held = menu({ selected: 'shop', onward: [] });
    held.select();
    expect(held.selected).toBe('shop');
  });
});
