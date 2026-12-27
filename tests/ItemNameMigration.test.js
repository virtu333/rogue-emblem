// Item renames in saved runs (src/engine/ItemNameMigration.js). The ways it can
// fail, each caught below:
//   - a composed name loses its forge level or imbue word, or gains a second one;
//   - some place in the save is not walked (bag, convoy, shop, reward, battle
//     checkpoint, its entry state, a rewind patch, a siege weapon string), so an
//     old name survives and the next name lookup misses;
//   - the equipped weapon loses its link to the bag copy;
//   - an unrelated string is renamed (a skill, a deed, a unit), or a new save is
//     migrated twice;
//   - a renamed legendary no longer passes its weapon art's legendary gate;
//   - a renamed item keeps text the catalog changed with it (Gust Blade's rule).
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import {
  ITEM_RENAMES,
  ITEM_NAMES_REVISION,
  migrateSavedItemNames,
  renameItemName,
  renameItemsDeep,
} from '../src/engine/ItemNameMigration.js';
import { RunManager } from '../src/engine/RunManager.js';
import { canUseWeaponArt } from '../src/engine/WeaponArtSystem.js';

const gameData = loadGameData();
const weapon = (name) => structuredClone(gameData.weapons.find((w) => w.name === name));
// A copy of a current item as an old save held it: its old name and its old text.
const legacy = (name, oldName, fields = {}) => ({ ...weapon(name), name: oldName, ...fields });

describe('composed names', () => {
  it.each([
    ['Killing Edge', {}, 'Keen Sword'],
    ['Killing Edge +2', {}, 'Keen Sword +2'],
    ['Doublebow +1', {}, "Hermit's Bow +1"],
    // Imbued with the crit imbue, whose word changed: both parts change.
    ['Keen Killing Edge +1', { imbueId: 'keen' }, 'Cruel Keen Sword +1'],
    ['Keen Iron Sword', { imbueId: 'keen' }, 'Cruel Iron Sword'],
    ['Sundering Bolganone', { imbueId: 'armorbane' }, 'Armorbane Conflagration'],
    // Imbued with an imbue whose word stayed: only the base changes.
    ['Vampiric Soulreaver +3', { imbueId: 'vampiric' }, 'Vampiric Namethief +3'],
    ['Vampiric Iron Axe', { imbueId: 'vampiric' }, 'Vampiric Iron Axe'],
    ['Keen Imbuing Stone', {}, 'Cruel Imbuing Stone'],
  ])('%s', (name, opts, expected) => {
    expect(renameItemName(name, opts)).toBe(expected);
  });

  it('leaves names that only look like items alone', () => {
    const knownBases = new Set(gameData.weapons.map((w) => w.name));
    expect(renameItemName('Renewal Aura', { knownBases })).toBe('Renewal Aura');
    expect(renameItemName('Keen Edge', { knownBases })).toBe('Keen Edge');
    expect(renameItemName('Edric', { knownBases })).toBe('Edric');
    // Already new: a second pass changes nothing.
    for (const next of Object.values(ITEM_RENAMES))
      expect(renameItemName(next, { knownBases }), next).toBe(next);
  });
});

describe('the rename table', () => {
  it('every old name is gone from the catalog and every new one is in it', () => {
    const names = new Set(
      [
        ...gameData.weapons,
        ...gameData.consumables,
        ...gameData.accessories,
        ...(gameData.whetstones?.whetstones || gameData.whetstones || []),
      ].map((w) => w?.name),
    );
    const stones = new Set((gameData.imbues?.imbues || []).map((i) => i.stone?.name));
    const arts = new Set(gameData.weaponArts.arts.map((a) => a.name));
    for (const [oldName, newName] of Object.entries(ITEM_RENAMES)) {
      expect(names.has(oldName) || arts.has(oldName), oldName).toBe(false);
      expect(names.has(newName) || stones.has(newName) || arts.has(newName), newName).toBe(true);
    }
  });

  it('no new name is another item old name (a rename could never chain)', () => {
    for (const newName of Object.values(ITEM_RENAMES))
      expect(Object.hasOwn(ITEM_RENAMES, newName), newName).toBe(false);
  });
});

function legacyRun() {
  const rm = new RunManager(gameData);
  rm.startRun();
  const unit = rm.roster[0];
  const edge = legacy('Keen Sword', 'Killing Edge');
  const forged = legacy('Twinsworn', 'Gemini +1', { _baseName: 'Gemini', _forgeLevel: 1 });
  unit.inventory = [edge, forged];
  unit.weapon = edge;
  const saved = JSON.parse(JSON.stringify(rm.toJSON()));
  delete saved.itemNamesRevision;
  // Old saves had no item uids: the equipped link is found by signature.
  for (const item of [saved.roster[0].weapon, ...saved.roster[0].inventory]) delete item._uid;
  saved.convoy = {
    weapons: [
      legacy('Gust Blade', 'Wind Sword', {
        special: 'Throwable, lower stats',
        lore: 'Throw it at the second rank, soldier.',
      }),
    ],
    consumables: [],
  };
  saved.shopStateByNodeId = {
    n1: { items: [{ item: legacy('Keen Lance', 'Killer Lance'), price: 1 }] },
  };
  saved.pendingBattleReward = {
    version: 1,
    choices: [{ type: 'weapon', item: legacy('Firstwind', 'Excalibur') }],
  };
  saved.difficultyModifiers = {
    ...saved.difficultyModifiers,
    siegeWeaponConfig: { weaponName: 'Bolting' },
  };
  // A node of the save's route map: fromJSON keeps only those maps.
  saved.battleConfigsByNodeId = {
    [saved.nodeMap.nodes[1].id]: { enemySpawns: [{ className: 'Mage', siegeWeapon: 'Bolting' }] },
  };
  return saved;
}

describe('RunManager.fromJSON on an old save', () => {
  it('renames items everywhere and keeps the equipped link', () => {
    const rm = RunManager.fromJSON(legacyRun(), gameData);
    const unit = rm.roster[0];
    expect(unit.inventory.map((w) => w.name)).toEqual(['Keen Sword', 'Twinsworn +1']);
    expect(unit.inventory[1]._baseName).toBe('Twinsworn');
    expect(unit.inventory[1]._forgeLevel).toBe(1);
    expect(unit.weapon).toBe(unit.inventory[0]);
    expect(rm.convoy.weapons[0].name).toBe('Gust Blade');
    expect(rm.shopStateByNodeId.n1.items[0].item.name).toBe('Keen Lance');
    expect(rm.pendingBattleReward.choices[0].item.name).toBe('Firstwind');
    expect(rm.difficultyModifiers.siegeWeaponConfig.weaponName).toBe('Breachbolt');
    expect(rm.battleConfigsByNodeId[rm.nodeMap.nodes[1].id].enemySpawns[0].siegeWeapon).toBe(
      'Breachbolt',
    );
  });

  it('a renamed item takes the text the catalog changed with it; run state stays', () => {
    const rm = RunManager.fromJSON(legacyRun(), gameData);
    const gust = rm.convoy.weapons[0];
    expect(gust.special).toBe('Wind gust at range, lower stats');
    expect(gust.lore).toBe(weapon('Gust Blade').lore);
  });

  it('a renamed legendary still passes its weapon art gate', () => {
    const rm = RunManager.fromJSON(legacyRun(), gameData);
    const unit = rm.roster[0];
    const twin = unit.inventory[1];
    const art = gameData.weaponArts.arts.find((a) => a.legendaryWeaponIds?.includes('Twinsworn'));
    expect(art).toBeTruthy();
    const result = canUseWeaponArt(unit, twin, art, { weaponArts: gameData.weaponArts });
    expect(result.reason).not.toBe('legendary_weapon_required');
  });

  it('writes the revision, and a new save is left as it is', () => {
    const rm = RunManager.fromJSON(legacyRun(), gameData);
    const again = JSON.parse(JSON.stringify(rm.toJSON()));
    expect(again.itemNamesRevision).toBe(ITEM_NAMES_REVISION);
    // A current save holding a name that looks old (a unit called "Aura") is untouched.
    again.roster[0].inventory[0].name = 'Killing Edge';
    RunManager.fromJSON(again, gameData);
    expect(again.roster[0].inventory[0].name).toBe('Killing Edge');
  });
});

describe('battle checkpoint and rewind timeline', () => {
  it('renames units, entry state, siege params and patch leaves; skills and deeds stay', () => {
    const save = {
      battleInProgress: {
        nodeId: 'n3',
        battleParams: { siegeWeaponConfig: { weaponName: 'Bolting' } },
        entryBattleState: { convoy: { weapons: [legacy('Adder Blade', 'Venin Blade')] } },
        checkpoint: {
          _battleSession: 1,
          version: 2,
          playerUnits: [
            {
              name: 'Edric',
              weapon: legacy('Oathblade', 'Brave Sword'),
              inventory: [legacy('Oathblade', 'Brave Sword')],
              skills: ['sol'],
              deeds: { earned: [{ id: 'keen_edge', name: 'Keen Edge' }] },
              activated: [{ id: 'renewal_aura', name: 'Renewal Aura' }],
            },
          ],
          enemyUnits: [{ name: 'Soldier', weapon: legacy('Horsebane', 'Horseslayer') }],
        },
        timeline: {
          snapshots: [
            // fromJSON hands the walk whole states (a patch is decoded first:
            // tests/TimelinePatchMigration.test.js).
            { state: { playerUnits: [{ weapon: legacy('Glimmer', 'Lightning') }] } },
            { state: { history: [{ weapon: 'Swordreaver' }] } },
          ],
        },
      },
    };
    migrateSavedItemNames(save, gameData);
    const bip = save.battleInProgress;
    expect(bip.battleParams.siegeWeaponConfig.weaponName).toBe('Breachbolt');
    expect(bip.entryBattleState.convoy.weapons[0].name).toBe('Adder Blade');
    const edric = bip.checkpoint.playerUnits[0];
    expect(edric.name).toBe('Edric');
    expect(edric.weapon.name).toBe('Oathblade');
    expect(edric.inventory[0].name).toBe('Oathblade');
    expect(edric.deeds.earned[0].name).toBe('Keen Edge');
    expect(edric.activated[0].name).toBe('Renewal Aura');
    expect(bip.checkpoint.enemyUnits[0].weapon.name).toBe('Horsebane');
    expect(bip.timeline.snapshots[0].state.playerUnits[0].weapon.name).toBe('Glimmer');
    expect(bip.timeline.snapshots[1].state.history[0].weapon).toBe('Axehook');
    expect(save.itemNamesRevision).toBe(ITEM_NAMES_REVISION);
  });

  it('counts what it changed, and a second walk changes nothing', () => {
    const tree = { a: [legacy('Keen Axe', 'Killer Axe'), { weaponName: 'Luce' }] };
    expect(renameItemsDeep(tree, gameData)).toBe(2);
    expect(renameItemsDeep(tree, gameData)).toBe(0);
  });
});

// Revision 2 (the rebuilt naming pass, 2026-11-09): supplies, gear, staves, skill and art
// scrolls. A revision-1 save (written between the two passes) must take every revision-2 name,
// keep the plain words that are not items, and say a random legendary's skill as it is now.
describe('revision 2 on a save written after revision 1', () => {
  const consumable = (name) => structuredClone(gameData.consumables.find((c) => c.name === name));
  const accessory = (name) => structuredClone(gameData.accessories.find((a) => a.name === name));
  const old = (item, oldName, fields = {}) => ({ ...item, name: oldName, ...fields });

  function revisionOneRun() {
    const rm = new RunManager(gameData);
    rm.startRun();
    const saved = JSON.parse(JSON.stringify(rm.toJSON()));
    saved.itemNamesRevision = 1;
    const unit = saved.roster[0];
    unit.consumables = [old(consumable('Poultice'), 'Vulnerary', { lore: 'old words' })];
    unit.recruitBlessingGrants = ['field_kit:Vulnerary', 'field_kit:Elixir'];
    // A unit's history keeps a plain word that is no item: it must stay.
    unit.deeds = { earned: [{ id: 'recover_deed', name: 'Recover' }] };
    unit.inventory = [
      ...unit.inventory,
      old(weapon('Unbinding'), 'Restore'),
      old(weapon('Iron Sword'), 'Iron Sword', {
        _isRandomLegendary: true,
        _grantedSkill: 'sol',
        special: 'Grants Sol to wielder',
      }),
    ];
    saved.convoy = {
      weapons: [old(weapon("Reaper's Due Scroll"), 'Lifetaker Scroll', { special: 'old' })],
      consumables: [old(consumable('Sovereign Seal'), 'Master Seal')],
    };
    saved.accessories = [old(accessory('Onrush Charm'), 'Galeforce Charm')];
    return saved;
  }

  it('renames supplies, staves, scrolls and gear, and refreshes their text', () => {
    const rm = RunManager.fromJSON(revisionOneRun(), gameData);
    const unit = rm.roster[0];
    expect(unit.consumables[0].name).toBe('Poultice');
    expect(unit.consumables[0].lore).toBe(consumable('Poultice').lore);
    expect(unit.inventory.some((w) => w.name === 'Unbinding')).toBe(true);
    expect(unit.inventory.some((w) => w.name === 'Restore')).toBe(false);
    expect(rm.convoy.weapons[0].name).toBe("Reaper's Due Scroll");
    expect(rm.convoy.weapons[0].special).toBe(weapon("Reaper's Due Scroll").special);
    expect(rm.convoy.consumables[0].name).toBe('Sovereign Seal');
    expect(rm.accessories.map((a) => a.name)).toContain('Onrush Charm');
  });

  it('renames a recruit grant key, so the renamed Poultice is never granted twice', () => {
    const rm = RunManager.fromJSON(revisionOneRun(), gameData);
    expect(rm.roster[0].recruitBlessingGrants).toEqual(['field_kit:Poultice', 'field_kit:Elixir']);
  });

  it('renames the scrolls a boon handed out, in a save the last build stamped too', () => {
    const saved = revisionOneRun();
    saved.itemNamesRevision = 3;
    saved.blessingHistory = [
      {
        stage: 'run_start',
        eventType: 'effect',
        effectType: 'starting_scroll',
        details: { grantedCount: 1, granted: ['Windsweep Scroll'] },
      },
      {
        stage: 'run_start',
        eventType: 'gift',
        details: { granted: [{ kind: 'scroll', name: 'Wrath Strike Scroll' }] },
      },
    ];
    const history = RunManager.fromJSON(saved, gameData).toJSON().blessingHistory;
    expect(history[0].details.granted).toEqual(['Gale Cut Scroll']);
    expect(history[1].details.granted).toEqual([{ kind: 'scroll', name: 'Grim Stroke Scroll' }]);
  });

  it('keeps a plain word that is not an item', () => {
    // The walk itself (fromJSON then sanitizes deeds by its own rules).
    const saved = revisionOneRun();
    migrateSavedItemNames(saved, gameData);
    expect(saved.roster[0].deeds.earned[0].name).toBe('Recover');
    expect(saved.roster[0].consumables[0].name).toBe('Poultice');
  });

  it("says a random legendary's granted skill by its name today", () => {
    const rm = RunManager.fromJSON(revisionOneRun(), gameData);
    const legend = rm.roster[0].inventory.find((w) => w._isRandomLegendary);
    expect(legend.special).toBe('Grants Reclaim to wielder');
  });

  it('a save already at revision 2 is left alone', () => {
    const saved = revisionOneRun();
    saved.itemNamesRevision = ITEM_NAMES_REVISION;
    migrateSavedItemNames(saved, gameData);
    expect(saved.roster[0].consumables[0].name).toBe('Vulnerary');
  });
});
