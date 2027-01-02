// Every map sprite with every weapon in the game, at every range it has and in every
// direction: an ordinary blow is struck with that weapon and not with the one drawn into the
// sprite, and a critical hit has a move of its own (the class's, a lord's, or the shared one).
// A new sprite, class or weapon is checked here without being named.
import { describe, it, expect } from 'vitest';
import table from '../src/art/spriteRig/rigs.json';
import {
  armFor,
  armThrown,
  boundsOf,
  heldBy,
  rigFor,
  rigSprite,
} from '../src/art/spriteRig/index.js';
import { castOf, critFor, sharedFor } from '../src/art/critMoves/index.js';
import { fxFamilyIdForWeapon } from '../src/art/combatFx/fxFamilies.js';
import { parseRange } from '../src/engine/Combat.js';
import { getWeaponByTier, parseWeaponProficiencies } from '../src/engine/UnitManager.js';
import { loadGameData } from './testData.js';
import { SPRITE_KEYS, restPicture } from './helpers/tracedAtlas.js';

/** How a body moves with each kind of weapon. */
const KIND = {
  Sword: 'sword',
  Axe: 'axe',
  Lance: 'lance',
  Bow: 'bow',
  Tome: 'tome',
  Light: 'tome',
};
const SPELLS = ['Tome', 'Light'];
/** The most a skill, a blessing or an accessory adds to a range. */
const MORE_RANGE = 2;

/**
 * Sprites whose weapon is part of the drawing: what they fight with in the game is what is
 * drawn. The dragons have their breath.
 */
const DRAWN_WITH = {
  boss_warchief: ['Axe'],
  boss_berserker_king: ['Axe'],
  enemy_iron_guardian: ['Axe'],
  enemy_entity: [],
  boss_the_entity: [],
  dragon: [],
  dragon_lord: [],
  enemy_dragon: [],
  enemy_dragon_lord: [],
};
const plain = (key) => key.replace(/-corrupt$/, '');
/** Too large for the critical moves, which are drawn at the size of a person: the ordinary one. */
const LARGE = (key) => rigFor(key).size !== 128;

const { weapons, classes, enemies } = loadGameData();
/** One of each [type, effect family, tiles away] the weapons can strike with. */
const blows = (() => {
  const out = new Map();
  for (const weapon of weapons.filter((w) => KIND[w.type])) {
    const { min, max } = parseRange(String(weapon.range));
    for (let distance = min; distance <= max + MORE_RANGE; distance++) {
      const familyId = fxFamilyIdForWeapon(weapon, { distance });
      out.set(`${weapon.type} ${familyId} ${distance}`, { weapon, familyId, distance });
    }
  }
  return [...out];
})();

const uses = (key, type) => DRAWN_WITH[plain(key)]?.includes(type) ?? true;

describe('every sprite with every weapon', () => {
  it('has all kinds of blows to go through', () => {
    const names = blows.map(([name]) => name).join('\n');
    for (const one of ['Lance thrownLance 2', 'Axe thrownAxe 2', 'Sword bladeWave 2', 'Tome'])
      expect(names).toContain(one);
    for (const type of Object.keys(KIND)) expect(names).toContain(`${type} `);
    expect(SPRITE_KEYS.length).toBeGreaterThan(300);
  });

  it('strikes an ordinary blow with the weapon in its hand, and lets go of what it throws', () => {
    const wrong = [];
    for (const key of SPRITE_KEYS)
      for (const [name, { weapon }] of blows) {
        if (!uses(key, weapon.type)) continue;
        const rig = rigFor(key);
        const arm = armFor(rig, weapon.type);
        const kind = heldBy(arm)?.kind ?? rig.pose;
        // a staff is raised for a spell as a book is
        const right =
          kind === KIND[weapon.type] || (kind === 'staff' && SPELLS.includes(weapon.type));
        if (!right) wrong.push(`${key}: ${name} as ${kind}`);
        if (!/thrown/.test(name) || DRAWN_WITH[plain(key)]) continue;
        const empty = heldBy(armThrown(rig, weapon.type));
        if (empty?.kind !== KIND[weapon.type] || empty.pts) wrong.push(`${key}: ${name} kept`);
      }
    expect(wrong).toEqual([]);
  });

  it('has a critical move for it, to one side, upward and downward', () => {
    const without = new Set();
    for (const key of SPRITE_KEYS)
      for (const [name, { weapon, familyId, distance }] of blows) {
        if (!uses(key, weapon.type) || LARGE(key)) continue;
        for (const steep of [null, 'up', 'down']) {
          const blow = { weaponType: weapon.type, familyId, distance, steep };
          const crit = critFor(key, blow) ?? sharedFor(rigFor(key), blow);
          // what strikes from afar has to find a foe that is not to one side
          const reaches = crit && (!crit.far || !steep || crit.move.anywhere);
          const own = crit && [crit.move.weapon, crit.move.also].includes(weapon.type);
          const any = crit && ['spell', 'ride'].includes(crit.name);
          if (!reaches || !(own || any)) without.add(`${key}: ${name} ${steep ?? 'beside'}`);
        }
      }
    expect([...without]).toEqual([]);
  });

  it('gives the bosses with a critical hit of their own the weapon it is made for', () => {
    const bosses = Object.values(enemies.bosses).flat();
    for (const [key, name] of [
      ['boss_iron_captain', 'Iron Captain'],
      ['boss_warchief', 'Warchief'],
      ['boss_knight_commander', 'Knight Commander'],
      ['boss_archmage', 'Archmage'],
      ['boss_dark_rider', 'Dark Rider'],
      ['boss_blade_lord', 'Blade Lord'],
      ['boss_iron_wall', 'Iron Wall'],
      ['boss_berserker_king', 'Berserker King'],
      ['boss_the_emperor', 'The Emperor'],
    ]) {
      const boss = bosses.find((b) => b.name === name);
      const cls = classes.find((c) => c.name === boss.className);
      const { type } = getWeaponByTier(
        parseWeaponProficiencies(cls.weaponProficiencies),
        weapons,
        'Silver',
      );
      expect(critFor(key, { weaponType: type, distance: 1 })?.name, name).toBe(castOf(key).name);
      // thrown, it is anybody's
      if (!SPELLS.includes(type))
        expect(critFor(key, { weaponType: type, distance: 2 }), name).toBeNull();
    }
  });

  it('leaves out only sprites that never hold anything else', () => {
    const typesOf = (name) => {
      const cls = classes.find((c) => c.name === name);
      return []
        .concat(cls.weaponProficiencies)
        .join(' ')
        .match(/Sword|Axe|Lance|Bow|Tome|Light/g);
    };
    const bosses = Object.values(enemies.bosses).flat();
    for (const [key, name] of [
      ['boss_warchief', 'Warchief'],
      ['boss_berserker_king', 'Berserker King'],
    ])
      expect(typesOf(bosses.find((b) => b.name === name).className), key).toEqual(DRAWN_WITH[key]);
    expect(typesOf('Iron Guardian')).toEqual(DRAWN_WITH.enemy_iron_guardian);
    expect(
      SPRITE_KEYS.filter((key) => LARGE(key))
        .map(plain)
        .sort(),
    ).toEqual(['boss_the_entity', 'enemy_entity', 'enemy_iron_guardian', 'enemy_iron_guardian']);
    // of those only the Guardian has poses drawn for it, and they are for the axe it always holds
    for (const key of SPRITE_KEYS.filter(LARGE)) {
      const guardian = plain(key) === 'enemy_iron_guardian';
      expect(castOf(key)?.move.weapon ?? null, key).toBe(guardian ? 'Axe' : null);
    }
  });
});

describe('the weapon a body takes up', () => {
  const bodies = table.bodies.map((_, i) => SPRITE_KEYS.find((k) => table.sprites[k] === i));
  const sights = [
    ['side', 'cock'],
    ['side', 'hit'],
    ['up', 'hit'],
    ['down', 'hit'],
  ];
  it.each(['Sword', 'Axe', 'Lance', 'Bow'])(
    'is there to be seen: %s',
    async (type) => {
      const hidden = [];
      for (const key of bodies) {
        const arm = armFor(rigFor(key), type);
        if (!arm) continue;
        const held = heldBy(arm);
        const rest = await restPicture(key);
        const sprite = rigSprite(rest, rigFor(key), { arm: held });
        const bare = rigSprite(rest, rigFor(key), { arm: { kind: held.kind } });
        for (const [set, name] of sights) {
          const [{ img, weapon }, hands] = [sprite.pose(set, name), bare.pose(set, name).img];
          const shown = img.px.reduce((n, c, i) => n + (c && c !== hands.px[i] ? 1 : 0), 0);
          // a good part of it stands out from the body, and all of it is near the hand
          if (!weapon || shown < held.pts.length * 0.35)
            hidden.push(`${key} ${set}-${name} ${shown}`);
          // and the body is still whole
          const [a, b] = [boundsOf(img), boundsOf(rest)];
          if (a.y + a.h < b.y + b.h - 4) hidden.push(`${key} ${set}-${name} has no feet`);
        }
      }
      expect(hidden).toEqual([]);
    },
    60000,
  );
});
