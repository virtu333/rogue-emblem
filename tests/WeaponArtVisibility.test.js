import { describe, it, expect } from 'vitest';
import {
  getWeaponArtTooltipLines,
  hasWeaponArt,
  resolveWeaponArtIds,
  summarizeWeaponArtEffect,
} from '../src/ui/WeaponArtVisibility.js';

function makeArt(overrides = {}) {
  return {
    id: 'art_1',
    name: 'Art One',
    weaponType: 'Sword',
    unlockAct: 'act2',
    requiredRank: 'Prof',
    hpCost: 2,
    perTurnLimit: 1,
    perMapLimit: 3,
    combatMods: { hitBonus: 15, critBonus: 5 },
    ...overrides,
  };
}

describe('WeaponArt visibility helpers', () => {
  it('summarizes combat mods and falls back to description', () => {
    expect(summarizeWeaponArtEffect(makeArt({ combatMods: { atkBonus: 4, hitBonus: -10 } }))).toBe(
      'Mt +4, Hit -10',
    );
    expect(
      summarizeWeaponArtEffect(makeArt({ combatMods: {}, description: 'Fallback text' })),
    ).toBe('Fallback text');
  });

  it('resolveWeaponArtIds supports explicit, legacy, and legendary bindings', () => {
    const arts = [
      makeArt({ id: 'explicit_art', name: 'Explicit Art' }),
      makeArt({ id: 'legacy_art', name: 'Legacy Art' }),
      makeArt({ id: 'legend_art', name: 'Legend Art', legendaryWeaponIds: ['Twinsworn'] }),
    ];

    expect(
      resolveWeaponArtIds({ name: 'Iron Sword', weaponArtIds: ['explicit_art'] }, arts),
    ).toEqual(['explicit_art']);
    expect(resolveWeaponArtIds({ name: 'Iron Sword', weaponArtId: 'legacy_art' }, arts)).toEqual([
      'legacy_art',
    ]);
    expect(resolveWeaponArtIds({ name: 'Twinsworn' }, arts)).toEqual(['legend_art']);
  });

  it('resolveWeaponArtIds fails closed for unresolved IDs when catalog is provided', () => {
    const arts = [makeArt({ id: 'known_art', name: 'Known Art' })];
    const weapon = { name: 'Iron Sword', weaponArtIds: ['missing_art'] };
    expect(resolveWeaponArtIds(weapon, arts)).toEqual([]);
    expect(hasWeaponArt(weapon, arts)).toBe(false);
  });

  it('getWeaponArtTooltipLines returns formatted art summary lines', () => {
    const arts = [
      makeArt({
        id: 'curved',
        name: 'Arcing Shot',
        combatMods: { rangeBonus: 1, hitBonus: 15 },
      }),
    ];
    const lines = getWeaponArtTooltipLines({ name: 'Short Bow', weaponArtId: 'curved' }, arts);
    expect(lines).toEqual(['Art: Arcing Shot - Hit +15, Range +1']);
  });
});

it('Phantom Rush summary names the line and the dash, without a post-combat HP penalty', async () => {
  const { loadGameData } = await import('./testData.js');
  const art = loadGameData().weaponArts.arts.find((a) => a.id === 'legend_phantom_rush');
  const summary = summarizeWeaponArtEffect(art);
  expect(summary).toContain('a 75% blow to each enemy up to 2 tiles behind the target');
  expect(summary).toContain(
    'On hit: dash on through the target and the 2 tiles behind it, landing as far as 3 tiles past it',
  );
  expect(summary).not.toContain('HP becomes');
  expect(art.hpCost).toBe(8);
});
