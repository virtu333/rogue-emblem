// A forged, worn or imbued copy is still the same weapon. Its name says otherwise ("Vampiric
// Iron Lance +2"), and a rule that finds a weapon by its exact name forgets the copy: a second
// Iron Lance for a unit that carried a forged one (#292), a second copy of a one-per-run Legend
// (#302), Daybreak's light lost to an imbue (#475). Each was found by hand.
//
// Here every catalog weapon, in every decorated form, is put to every rule that reads a name,
// and must get the plain copy's answer. A new rule that keys on a weapon's name goes in RULES.
// (tests/WeaponWearNames.test.js holds the finer points of worn and forged names.)
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import { applyForge, canForge } from '../src/engine/ForgeSystem.js';
import { applyWear, canWear } from '../src/engine/WeaponWear.js';
import { applyImbue, canImbue } from '../src/engine/ImbueSystem.js';
import { canUseWeaponArt } from '../src/engine/WeaponArtSystem.js';
import { itemKeywords } from '../src/engine/ItemKeywords.js';
import { itemIconId } from '../src/ui/itemIcons.js';
import { fxFamilyIdForWeapon } from '../src/art/combatFx/fxFamilies.js';
import { itemCatalogNames } from '../src/engine/CompendiumDiscovery.js';
import { isDuplicateLegendary, recordLegendaryGrant } from '../src/engine/LegendaryOwnership.js';
import { leavesRemains } from '../src/engine/ZombieRemains.js';
import { isSignatureWeapon, promotionGiftFor } from '../src/engine/SignatureWeapons.js';
import { getClassChangeWeaponGrants } from '../src/engine/RosterCommands.js';
import { ITEM_RENAMES, renameItemsDeep } from '../src/engine/ItemNameMigration.js';

const gameData = loadGameData();
const WEAPON_TYPES = ['Sword', 'Lance', 'Axe', 'Bow', 'Tome', 'Light', 'Breath', 'Staff'];
const weapons = gameData.weapons.filter((w) => WEAPON_TYPES.includes(w.type));
const imbues = gameData.imbues.imbues;

const forge = (w) => (canForge(w) ? applyForge(w, 'might', 0, { free: true }) : null);
const wear = (w) => (canWear(w, 'hit') ? applyWear(w, 'hit') : null);
const imbue = (def) => (w) => (canImbue(w) ? applyImbue(w, def) : null);
/** Every way play renames a weapon, in the orders play allows. */
const DECORATIONS = {
  forged: [forge],
  worn: [wear],
  'imbued, then forged': [imbue(imbues[0]), forge],
  'forged, then imbued': [forge, imbue(imbues[0])],
  'worn, then imbued': [wear, imbue(imbues[0])],
  ...Object.fromEntries(imbues.map((def) => [`imbued (${def.id})`, [imbue(def)]])),
};

function copies(weapon) {
  return Object.entries(DECORATIONS).flatMap(([how, steps]) => {
    const copy = structuredClone(weapon);
    for (const step of steps) step(copy);
    return copy.name === weapon.name ? [] : [{ how, copy }];
  });
}

const wielder = (weapon) => ({
  name: 'Someone',
  faction: 'player',
  className: 'Hero',
  tier: 'promoted',
  level: 20,
  stats: { HP: 60, STR: 20, MAG: 20, SKL: 20, SPD: 20, DEF: 10, RES: 10, LCK: 10 },
  currentHP: 60,
  skills: [],
  proficiencies: WEAPON_TYPES.map((type) => ({ type, rank: 'Mast' })),
  inventory: [weapon],
  weapon,
});
const names = (list) => list.map((item) => item.name);

const RULES = {
  'its weapon arts': (w) =>
    gameData.weaponArts.arts
      .filter((art) => canUseWeaponArt(wielder(w), w, art, { isInitiating: true }).ok)
      .map((art) => art.id),
  'its rule tags': (w) => itemKeywords(w).filter((tag) => (tag.id ?? tag) !== 'imbued'),
  'its icon': (w) => itemIconId(w),
  'its strike effect': (w) => fxFamilyIdForWeapon(w),
  'its compendium entry': (w) => itemCatalogNames(w),
  'whose personal weapon it is': (w) => isSignatureWeapon(w),
  'whether its kill ends the undead for good': (w) =>
    leavesRemains({ className: 'Zombie' }, wielder(w)),
  'whether it is the one copy a run may hold': (w) => {
    const plain = gameData.weapons.find((c) => w.name.includes(c.name) && c.lore === w.lore);
    return isDuplicateLegendary({ gameData, roster: [wielder(w)] }, structuredClone(plain));
  },
  'the ledger line it leaves': (w) => {
    const run = { gameData };
    recordLegendaryGrant(run, w);
    return run.legendaryGrants ?? [];
  },
  'the starter weapon a class change still owes': (w) =>
    names(getClassChangeWeaponGrants(wielder(w), new Set(), gameData)),
  'the gift a promoted lord still waits for': (w) =>
    gameData.lords.map((l) => promotionGiftFor({ ...wielder(w), name: l.name, isLord: true }, gameData)?.name ?? null), // prettier-ignore
};

// Found by this file on 2026-12-27 and reported, not fixed yet: both read the name without its
// suffix but keep the imbue's word, so the unit is handed a second copy. The test fails once a
// rule is right for imbued copies too: delete its line then.
const WRONG_WHEN_IMBUED = new Set([
  'the starter weapon a class change still owes',
  'the gift a promoted lord still waits for',
]);

describe('a forged, worn or imbued copy gets the answer its plain copy gets', () => {
  for (const [rule, ask] of Object.entries(RULES))
    it(rule, () => {
      const wrong = [];
      const known = [];
      for (const weapon of weapons) {
        const plain = JSON.stringify(ask(structuredClone(weapon)));
        for (const { how, copy } of copies(weapon)) {
          const answer = JSON.stringify(ask(copy));
          if (answer === plain) continue;
          const list = copy._imbueId && WRONG_WHEN_IMBUED.has(rule) ? known : wrong;
          list.push(`${copy.name} (${how}): ${answer}, plain ${plain}`);
        }
      }
      expect(wrong).toEqual([]);
      expect(known.length > 0).toBe(WRONG_WHEN_IMBUED.has(rule));
    });

  it('and an old save’s renamed weapon is found under every one of its names', () => {
    const wrong = [];
    for (const [old, current] of Object.entries(ITEM_RENAMES)) {
      const weapon = weapons.find((w) => w.name === current);
      if (!weapon) continue;
      for (const { how, copy } of copies({ ...weapon, name: old })) {
        const expected = copies(weapon).find((c) => c.how === how).copy.name;
        const saved = { roster: [{ inventory: [structuredClone(copy)] }] };
        renameItemsDeep(saved, gameData);
        const got = saved.roster[0].inventory[0].name;
        if (got !== expected) wrong.push(`${copy.name}: ${got}, not ${expected}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('the copies are really renamed, and every catalog weapon has some', () => {
    const plain = weapons.filter((w) => !copies(w).length).map((w) => w.type);
    expect([...new Set(plain)].filter((type) => type !== 'Staff')).toEqual([]);
    expect(copies(weapons.find((w) => w.name === 'Iron Lance')).map((c) => c.copy.name)).toEqual(
      expect.arrayContaining(['Iron Lance +1', 'Iron Lance -1']),
    );
  });
});
