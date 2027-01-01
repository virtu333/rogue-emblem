// The poses added to a sprite's texture while a battle runs (ui/unitPoses.js), with a real
// sprite's pixels, a pixel canvas and a stand-in for Phaser's Texture: what is added, that it
// draws what the rig drew, that nothing is left behind, and that a browser which cannot do it
// keeps the unit in its idle frame.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  loadUnitPoses,
  poseFrame,
  poseKind,
  posePoint,
  releaseUnitPoses,
  warmUnitPoses,
} from '../src/ui/unitPoses.js';
import { followSpriteSampling } from '../src/ui/spriteSampling.js';
import { drawnFor, rigFor, rigSprite } from '../src/art/spriteRig/index.js';
import { installPixelDocument } from './helpers/pixelCanvas.js';
import { restPicture, tracedTexture as texture } from './helpers/tracedAtlas.js';

const unitOf = (tex) => ({ graphic: { texture: tex, visible: true } });

/** A frame back as a whole cell. */
function cellOf(frame) {
  const out = new Uint32Array(frame.realWidth * frame.realHeight);
  const { image } = frame.source;
  for (let y = 0; y < frame.cutHeight; y++)
    for (let x = 0; x < frame.cutWidth; x++)
      out[(frame.y + y) * frame.realWidth + frame.x + x] =
        image.pixels()[(frame.cutY + y) * image.width + frame.cutX + x];
  return out;
}

beforeEach(() => installPixelDocument(vi));
afterEach(() => {
  releaseUnitPoses();
  vi.unstubAllGlobals();
});

describe('unit poses', () => {
  it('has none until the rig engine is loaded', async () => {
    vi.resetModules();
    const fresh = await import('../src/ui/unitPoses.js');
    const { graphic } = unitOf(await texture('lord_edric'));
    expect(fresh.poseFrame(graphic, 'side', 'hit')).toBeNull();
    expect(await fresh.loadUnitPoses()).toBe(true);
    expect(fresh.poseFrame(graphic, 'side', 'hit')).toBe('pose-side-hit');
    fresh.releaseUnitPoses();
  });

  it('adds a set of poses that are exactly what the rig draws', async () => {
    await loadUnitPoses();
    const tex = await texture('enemy_myrmidon');
    const { graphic } = unitOf(tex);
    expect(poseFrame(graphic, 'side', 'hit')).toBe('pose-side-hit');
    expect(poseFrame(graphic, 'side', 'swing2')).toBe('pose-side-swing2');
    expect(poseFrame(graphic, 'side', 'hit', { kind: 'smear' })).toBe('smear-side-hit');
    const rig = rigSprite(await restPicture('enemy_myrmidon'), rigFor('enemy_myrmidon'));
    for (const name of rig.names('side'))
      expect(cellOf(tex.get(`pose-side-${name}`))).toEqual(rig.pose('side', name).img.px);
    expect(poseFrame(graphic, 'side', 'no-such-pose')).toBeNull();
    // built once: asking again adds nothing
    expect(tex.source).toHaveLength(2);
    poseFrame(graphic, 'side', 'cock');
    expect(tex.source).toHaveLength(2);
  });

  it('draws the poses made for a sprite in place of the rig’s, in the strikes that have them', async () => {
    await loadUnitPoses();
    const tex = await texture('lord_edric');
    const { graphic } = unitOf(tex);
    const drawn = drawnFor('lord_edric');
    const rig = rigSprite(await restPicture('lord_edric'), rigFor('lord_edric'));
    poseFrame(graphic, 'side', 'hit');
    poseFrame(graphic, 'up', 'hit');
    for (const name of ['cock', 'coil', 'swing', 'hit', 'follow', 'recover']) {
      const frame = tex.get(`pose-side-${name}`);
      const { img, x, y } = drawn.pose('side', name);
      const { image } = frame.source;
      const shown = [];
      for (let j = 0; j < frame.cutHeight; j++)
        for (let i = 0; i < frame.cutWidth; i++)
          shown.push(image.pixels()[(frame.cutY + j) * image.width + frame.cutX + i]);
      expect(shown, name).toEqual([...img.px]);
      // placed in the same 128 px cell as the standing sprite, so the feet do not jump
      expect([frame.realWidth, frame.realHeight, frame.x, frame.y]).toEqual([128, 128, x, y]);
    }
    expect(cellOf(tex.get('pose-up-hit'))).toEqual(rig.pose('up', 'hit').img.px);
    // a second blow shows the first one's pictures without storing them twice
    const [one, two] = ['hit', 'hit2'].map((n) => tex.get(`pose-side-${n}`));
    expect([two.cutX, two.cutY]).toEqual([one.cutX, one.cutY]);
    expect(tex.has('smear-side-hit2')).toBe(true);
  });

  it('builds nothing when asked only for what is ready', async () => {
    await loadUnitPoses();
    const tex = await texture('lord_edric');
    const { graphic } = unitOf(tex);
    expect(poseFrame(graphic, 'side', 'hit', { ready: true })).toBeNull();
    expect(tex.source).toHaveLength(1);
    poseFrame(graphic, 'side', 'hit');
    expect(poseFrame(graphic, 'side', 'hit', { ready: true })).toBe('pose-side-hit');
  });

  it('is read as the rest of the sprite is, hard-edged or averaged', async () => {
    await loadUnitPoses();
    // Phaser.Textures.FilterMode: NEAREST 1 at the opening zoom of 2, LINEAR 0 zoomed out
    for (const [zoom, filter] of [
      [2, 1],
      [1, 0],
    ]) {
      const stop = followSpriteSampling({ game: {}, cameras: { main: { zoom } } }, 2);
      const tex = await texture('lord_edric');
      poseFrame(unitOf(tex).graphic, 'side', 'hit');
      expect(tex.source[1].filter).toBe(filter);
      stop();
    }
  });

  it("knows where a blade's point is in a pose it has built, facing either way", async () => {
    await loadUnitPoses();
    const { graphic } = unitOf(await texture('lord_edric'));
    Object.assign(graphic, { originX: 0.5, originY: 0.5, scaleX: 0.5, scaleY: 0.5 });
    graphic.frame = graphic.texture.get('idle0');
    expect(posePoint(graphic, 'side', 'cock')).toBeNull(); // not built yet

    // Drawn back, the point is what reaches furthest to the left of anything in the picture.
    const frame = graphic.texture.get(poseFrame(graphic, 'side', 'cock'));
    const at = [...cellOf(frame).entries()]
      .filter(([, color]) => color >>> 24)
      .map(([i]) => [i % frame.realWidth, Math.floor(i / frame.realWidth)])
      .reduce((far, one) => (one[0] < far[0] ? one : far));
    const point = posePoint(graphic, 'side', 'cock');
    expect(Math.abs(point.x - (at[0] - 64) / 2)).toBeLessThan(4);
    expect(Math.abs(point.y - (at[1] - 64) / 2)).toBeLessThan(4);
    graphic.flipX = true;
    expect(posePoint(graphic, 'side', 'cock')).toEqual({ x: -point.x, y: point.y });

    const mage = unitOf(await texture('mage-mage_a')).graphic;
    mage.frame = mage.texture.get('idle0');
    poseFrame(mage, 'side', 'cock');
    expect(posePoint(mage, 'side', 'cock')).toBeNull(); // a spell comes from the hand
  });

  it('gives a kind with one way to strike the same poses in every direction', async () => {
    await loadUnitPoses();
    const { graphic } = unitOf(await texture('mage-mage_a'));
    expect(poseKind(graphic)).toMatch(/tome|staff/);
    expect(poseFrame(graphic, 'up', 'hit')).toBe('pose-side-hit');
  });

  it('readies units on the map a little at a time, then has nothing more to do', async () => {
    await loadUnitPoses();
    let clock = 0;
    vi.stubGlobal('performance', { now: () => (clock += 2) }); // every look at the clock is 2 ms
    const units = [unitOf(await texture('lord_edric')), unitOf(await texture('enemy_fighter'))];
    const hidden = unitOf(await texture('enemy_mage'));
    hidden.graphic.visible = false;
    let steps = 0;
    while (warmUnitPoses([...units, hidden]) && steps < 500) steps++;
    expect(steps).toBeGreaterThan(8);
    expect(steps).toBeLessThan(500);
    for (const { graphic } of units) {
      expect(graphic.texture.has('pose-side-hit')).toBe(true);
      expect(graphic.texture.has('pose-body-hurt')).toBe(true);
    }
    expect(hidden.graphic.texture.source).toHaveLength(1);
  });

  it('warms what an ally carries and an enemy holds, and the hand of what is thrown', async () => {
    await loadUnitPoses();
    const sword = { name: 'Iron Sword', type: 'Sword', range: '1' };
    const bow = { name: 'Iron Bow', type: 'Bow', range: '2' };
    const axe = { name: 'Hand Axe', type: 'Axe', range: '1-2' };
    const setsOf = async (key, faction, weapon, inventory) => {
      const unit = { ...unitOf(await texture(key)), faction, weapon, inventory };
      let steps = 0;
      while (warmUnitPoses([unit]) && steps < 800) steps++;
      const names = Object.keys(unit.graphic.texture.frames).filter((n) => n.endsWith('-hit'));
      releaseUnitPoses();
      return names.filter((n) => n.startsWith('pose-')).sort();
    };
    const all = ['pose-bow.side-hit', 'pose-side-hit'];
    expect(await setsOf('hunter-mercenary_a', 'player', sword, [sword, bow])).toEqual(all);
    expect(await setsOf('enemy_hunter', 'enemy', sword, [sword, bow])).toEqual(['pose-side-hit']);
    expect(await setsOf('enemy_hunter', 'enemy', bow, [bow])).toEqual(['pose-bow.side-hit']);
    expect(await setsOf('enemy_fighter', 'enemy', axe, [axe])).toEqual([
      'pose-open-axe.side-hit',
      'pose-side-hit',
    ]);
  });

  it('gives everything back when the battle stops', async () => {
    await loadUnitPoses();
    const tex = await texture('lord_edric');
    const { graphic } = unitOf(tex);
    poseFrame(graphic, 'side', 'hit');
    poseFrame(graphic, 'body', 'hurt');
    const own = tex.source.slice(1);
    expect(own).toHaveLength(2);
    releaseUnitPoses();
    expect(Object.keys(tex.frames)).toEqual(['idle0']);
    expect(tex.source).toHaveLength(1);
    expect(tex.source[0].destroyed).toBe(0); // the shared page stays
    for (const source of own) expect(source.destroyed).toBe(1);
    // and the next battle can build them again
    expect(poseFrame(graphic, 'side', 'hit')).toBe('pose-side-hit');
  });

  it('has no poses for a sprite without a rig, a classic sprite or no canvas', async () => {
    await loadUnitPoses();
    const strange = await texture('lord_edric');
    strange.key = 'traced-someone_new';
    expect(poseFrame({ texture: strange }, 'side', 'hit')).toBeNull();
    expect(poseFrame({ texture: { ...strange, key: 'myrmidon' } }, 'side', 'hit')).toBeNull();
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    expect(poseFrame({ texture: await texture('lord_edric') }, 'side', 'hit')).toBeNull();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => {
          throw new Error('no memory');
        },
      }),
    });
    expect(poseFrame({ texture: await texture('lord_edric') }, 'side', 'hit')).toBeNull();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
