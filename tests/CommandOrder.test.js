// The order of a unit's commands (both menus). It can go wrong by burying Seize or Talk under
// Equip and Trade, by leading with an Attack that cannot be done, by losing or repeating a
// command, or by letting Wait drift from the end.
import { describe, expect, it } from 'vitest';
import { inCommandOrder, isKeyCommand, isStoryCommand } from '../src/ui/battleMenuModel.js';

const order = (ids, blocked = []) =>
  inCommandOrder(
    ids.map((id) => ({ id })),
    (id) => blocked.includes(id),
  ).map((c) => c.id);

describe('inCommandOrder', () => {
  it('wins and one-time chances first, then deeds, then gear, Wait last', () => {
    expect(order(['attack', 'staff', 'equip', 'item', 'trade', 'talk', 'seize', 'wait'])).toEqual([
      'seize', 'talk', 'attack', 'staff', 'item', 'equip', 'trade', 'wait',
    ]); // prettier-ignore
  });
  it('a greyed Attack steps behind the Staff that works, still ahead of the gear', () => {
    expect(order(['attack', 'staff', 'equip', 'wait'], ['attack'])).toEqual([
      'staff', 'attack', 'equip', 'wait',
    ]); // prettier-ignore
  });
  it('keeps a command it does not know, before the gear and Wait', () => {
    expect(order(['equip', 'newthing', 'wait'])).toEqual(['newthing', 'equip', 'wait']);
  });
});

describe('the command the story waits for', () => {
  it('comes first, is gold, and is marked apart from the other gold ones', () => {
    const ids = inCommandOrder([{ id: 'attack' }, { id: 'wait' }, { id: 'ring' }]).map((c) => c.id);
    expect(ids).toEqual(['ring', 'attack', 'wait']);
    expect(isKeyCommand({ id: 'ring' })).toBe(true);
    expect(isStoryCommand({ id: 'ring' })).toBe(true);
    expect(isStoryCommand({ id: 'attack' })).toBe(false);
  });
});
