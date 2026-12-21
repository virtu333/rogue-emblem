// The Merchant Caravan's map sprite (tools/art/caravan/draw.mjs): the art it replaced carried
// opaque black columns down both sides, which showed as bars on the battlefield.
import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import {
  battleUnitSpriteKey,
  CARAVAN_SPRITE_KEY,
  caravanSpriteKey,
} from '../src/ui/BattleUnitVisuals.js';
import manifest from '../src/ui/TracedSpriteManifest.json';

describe('the caravan sprite', () => {
  it('stands on the baked sprites’ canvas and foot row, with nothing but air round it', async () => {
    const { data, info } = await sharp('assets/sprites/characters/merchant_caravan.png')
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect([info.width, info.height]).toEqual([96, 96]);
    const rows = [];
    const cols = [];
    for (let i = 0; i < data.length / 4; i++) {
      if (!data[i * 4 + 3]) continue;
      expect(data[i * 4 + 3]).toBe(255);
      rows.push(Math.floor(i / 96));
      cols.push(i % 96);
    }
    expect(Math.max(...rows)).toBe(manifest.footRow - 1);
    // At most a quarter tile over each neighbour (a tile is 48 art px, 24..71).
    expect(Math.min(...cols)).toBeGreaterThanOrEqual(12);
    expect(Math.max(...cols)).toBeLessThanOrEqual(83);
  });

  it('is what a caravan shows, and a key BattleScene draws at the baked size', () => {
    const scene = { textures: { exists: (key) => key === CARAVAN_SPRITE_KEY } };
    const caravan = { isCaravan: true, className: 'Merchant', faction: 'npc' };
    expect(battleUnitSpriteKey(scene, caravan)).toBe(CARAVAN_SPRITE_KEY);
    expect(CARAVAN_SPRITE_KEY.startsWith('rebuilt-')).toBe(true);
  });

  it('loads under no rebuilt name in the classic comparison', () => {
    expect(caravanSpriteKey('?spriteArt=classic')).toBe('merchant_caravan');
    expect(caravanSpriteKey('?spriteArt=rebuilt')).toBe(CARAVAN_SPRITE_KEY);
    expect(caravanSpriteKey('')).toBe(CARAVAN_SPRITE_KEY);
  });
});
