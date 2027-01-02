// Combat v2 runtime against a recording stub scene (no Phaser): step order and waits,
// cleanup (units home, untinted, scale 1, no live objects) and no battle-RNG use.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1, NORMAL: 0 } } }));
import { CombatChoreography } from '../src/ui/CombatChoreography.js';
import { CombatFxController } from '../src/ui/CombatFxController.js';
import { FxMotePool } from '../src/ui/FxMotePool.js';
import { battlefieldContrastEnabled } from '../src/ui/battlefieldArtFlags.js';
import { UI_HEX } from '../src/utils/uiStyles.js';
import { makeObject, makeScene, unit } from './helpers/combatStage.js';

const home = (u) => ({
  x: u.graphic.x,
  y: u.graphic.y,
  sx: u.graphic.scaleX,
  sy: u.graphic.scaleY,
});

let rng;
beforeEach(() => {
  rng = vi.spyOn(Math, 'random');
});
afterEach(() => rng.mockRestore());

async function strike(scene, opts) {
  const a = opts.a || unit('Edric', 'player', 2, 2);
  const b = opts.b || unit('Knight', 'enemy', 2 + (opts.distance || 1), 2);
  a.weapon = { name: opts.weapon || 'Iron Sword', type: opts.type || 'Sword' };
  const before = [home(a), home(b)];
  const calls = [];
  await new CombatChoreography(scene).playStrike({
    event: { miss: Boolean(opts.miss), isCrit: Boolean(opts.crit), damage: 5 },
    striker: a,
    target: b,
    split: { striker: [], target: [] },
    followUp: false,
    windUp: false,
    strikeIndex: 0,
    onContact: () => calls.push(['contact', [...scene.labels]]),
    onMiss: () => calls.push(['miss', [...scene.labels]]),
  });
  return { a, b, before, calls };
}

describe('CombatChoreography', () => {
  it('melee hit: lunge, contact, hit-stop, hold, recover; everything settles', async () => {
    const scene = makeScene();
    const { a, b, before, calls } = await strike(scene, {});
    expect(scene.labels).toEqual([
      'combat_fx_lunge_forward',
      'combat_fx_hit_stop',
      'animate_strike_hit_hold',
      'combat_fx_lunge_back',
    ]);
    // Numbers appear at contact, before the freeze.
    expect(calls).toEqual([['contact', ['combat_fx_lunge_forward']]]);
    expect([home(a), home(b)]).toEqual(before);
    expect(b.graphic.isTinted).toBe(false);
    expect(a.graphic._fxHomeX).toBeUndefined();
    const fx = scene._combatFx;
    expect(fx.liveObjects).toMatchObject({ strike: 0, tweens: 0, timers: 0, poses: 0 });
    // Overlays still animating finish on their own; a reset (rewind) drops them too.
    const sprites = scene.created.filter((o) => o.kind === 'sprite');
    expect(sprites.length).toBeGreaterThan(0);
    for (const o of sprites) expect(o.destroyed || fx._lingering.has(o)).toBe(true);
    fx.reset();
    for (const o of sprites) expect(o.destroyed).toBe(true);
    for (const t of scene.tweenLog) expect(t.removed || t.cfg.onComplete).toBeTruthy();
    expect(rng).not.toHaveBeenCalled();
  });

  describe("Kira's ice", () => {
    const ice = async (from, to, sceneOpts) => {
      const scene = makeScene(sceneOpts);
      const a = unit('Kira', 'player', ...from);
      const b = unit('Knight', 'enemy', ...to);
      await strike(scene, { a, b, distance: 2, weapon: 'Endgame', type: 'Tome' });
      const keys = scene.add.sprite.mock.calls.map((c) => String(c[3]));
      const spurs = scene.created.filter(
        (o, i) => o.kind === 'sprite' && keys[i]?.startsWith('fx_ice_spur/'),
      );
      return { a, b, keys, spurs };
    };

    it('leaves crystals standing on the ground from her to the target, then strikes', async () => {
      const near = await ice([2, 2], [4, 2]);
      const far = await ice([2, 2], [5, 2]);
      expect(near.keys.some((k) => k.startsWith('fx_proj_ice'))).toBe(true);
      expect(near.keys.some((k) => k.startsWith('fx_ice/'))).toBe(true);
      expect(near.spurs.length).toBeGreaterThan(1);
      expect(far.spurs.length).toBeGreaterThan(near.spurs.length);
      const xs = far.spurs.map((s) => s.x);
      expect(xs).toEqual([...xs].sort((p, q) => p - q));
      for (const s of far.spurs) {
        expect(s.x).toBeGreaterThan(far.a.graphic.x);
        expect(s.x).toBeLessThan(far.b.graphic.x);
        expect(s.y).toBe(far.spurs[0].y); // one line of ground, not the flight's height
        expect(s.depth).toBeLessThan(10); // under the units
      }
      expect(rng).not.toHaveBeenCalled();
    });

    it('steps them from side to side when it runs up or down the map', async () => {
      const { a, spurs } = await ice([4, 5], [4, 3]);
      const off = spurs.map((s) => Math.sign(s.x - a.graphic.x));
      expect(off.length).toBeGreaterThan(1);
      off.forEach((side, i) => i && expect(side).toBe(-off[i - 1]));
    });

    it('draws none of it on low effects', async () => {
      const { spurs } = await ice([2, 2], [4, 2], { quality: 'low' });
      expect(spurs).toEqual([]);
    });
  });

  // The Iron Guardian fills 2 x 2 tiles from (5, 5): from (7, 6) it is one tile away, as the
  // rules count it, though its corner is three.
  it('a blow by hand at, or by, a body of several tiles is drawn by hand', () => {
    const edric = unit('Edric', 'player', 7, 6);
    const guardian = { ...unit('Guardian', 'enemy', 5, 5), footprint: { width: 2, height: 2 } };
    edric.weapon = { name: 'Iron Sword', type: 'Sword', range: '1' };
    guardian.weapon = { name: 'Steel Axe', type: 'Axe', range: '1' };
    for (const [striker, target] of [
      [edric, guardian],
      [guardian, edric],
    ]) {
      const drawn = new CombatChoreography(makeScene()).describe({
        event: { damage: 5, isCrit: false },
        striker,
        target,
      });
      expect(drawn.family.projectile, striker.name).toBeFalsy();
    }
  });

  it('ranged: the arrow travels before contact and the archer settles without a wait', async () => {
    const scene = makeScene();
    const { a, b, before } = await strike(scene, { distance: 2, weapon: 'Iron Bow', type: 'Bow' });
    expect(scene.labels).toEqual([
      'combat_fx_lunge_forward',
      'combat_fx_travel',
      'combat_fx_hit_stop',
      'animate_strike_hit_hold',
    ]);
    expect(scene.created.some((o) => o.kind === 'sprite')).toBe(true);
    expect([home(a), home(b)]).toEqual(before);
    expect(rng).not.toHaveBeenCalled();
  });

  it('miss: dodge with an afterimage, the miss hold, recover', async () => {
    const scene = makeScene();
    const { a, b, before, calls } = await strike(scene, { miss: true });
    expect(scene.labels).toEqual([
      'combat_fx_lunge_forward',
      'animate_strike_miss_hold',
      'combat_fx_lunge_back',
    ]);
    expect(calls[0][0]).toBe('miss');
    expect([home(a), home(b)]).toEqual(before);
  });

  it('crit: longer freeze, ink vignette needs a canvas (skipped headless), shock + starburst', async () => {
    const scene = makeScene();
    await strike(scene, { crit: true });
    expect(
      scene._awaitSceneDelay.mock.calls.find(([, o]) => o.label === 'combat_fx_hit_stop')[0],
    ).toBe(110);
    expect(rng).not.toHaveBeenCalled();
  });

  it('Instant adds no waits beyond the legacy ones and draws no travel', async () => {
    const scene = makeScene({ speed: 'instant' });
    await strike(scene, { distance: 2, weapon: 'Iron Bow', type: 'Bow' });
    expect(scene.labels).toEqual([
      'combat_fx_lunge_forward',
      'animate_strike_hit_hold',
      'combat_fx_lunge_back',
    ]);
  });

  it('reduced motion: no displacement at all, only the hold', async () => {
    const scene = makeScene({ reduced: true });
    const { a, b, before } = await strike(scene, { crit: true });
    expect(scene.labels).toEqual(['animate_strike_hit_hold']);
    const moves = scene.tweenLog.filter((t) => 'x' in t.cfg || 'y' in t.cfg || 'scaleX' in t.cfg);
    expect(moves).toEqual([]);
    expect([home(a), home(b)]).toEqual(before);
  });

  it('low quality keeps motion but spawns no effect sprites', async () => {
    const scene = makeScene({ quality: 'low' });
    await strike(scene, { crit: true });
    expect(scene.created.filter((o) => o.kind === 'sprite')).toEqual([]);
    expect(scene.labels).toContain('combat_fx_hit_stop');
  });

  // The enemy phase: every player unit is spent (dimmed) as it begins. A blow's flash or a
  // counter's lunge used to end by clearing the tint, so a struck or countering unit lost
  // its grey while its neighbours kept theirs. A flash ends on the unit's resting look.
  it('a strike on, or a counter by, a spent unit leaves it dimmed (UnitRestAppearance)', async () => {
    const acted = battlefieldContrastEnabled() ? 0xb8b8b8 : UI_HEX.lineStrong;
    const spent = (u) => {
      u.hasActed = true;
      u.graphic.setTint(acted);
      return u;
    };
    for (const [striker, target] of [
      [unit('Knight', 'enemy', 2, 2), spent(unit('Edric', 'player', 3, 2))],
      [spent(unit('Edric', 'player', 2, 2)), unit('Knight', 'enemy', 3, 2)],
    ]) {
      const scene = makeScene();
      await strike(scene, { a: striker, b: target });
      const player = [striker, target].find((u) => u.faction === 'player');
      const enemy = [striker, target].find((u) => u.faction === 'enemy');
      expect(player.graphic.tint).toBe(acted);
      scene._combatFx.finishStrike(striker, target);
      expect(player.graphic.tint).toBe(acted);
      expect(enemy.graphic.isTinted).toBe(false);
    }
  });

  it('an interrupted strike (rewind mid-freeze) leaves units home, untinted, at scale 1', async () => {
    const scene = makeScene();
    let release;
    scene._awaitSceneDelay = vi.fn(
      (ms, { label } = {}) =>
        new Promise((resolve) => {
          scene.labels.push(label);
          if (label === 'combat_fx_hit_stop') release = resolve;
          else resolve();
        }),
    );
    const a = unit('Edric', 'player', 2, 2);
    const b = unit('Knight', 'enemy', 3, 2);
    const before = [home(a), home(b)];
    a.weapon = { name: 'Iron Sword', type: 'Sword' };
    const run = new CombatChoreography(scene).playStrike({
      event: { isCrit: true, damage: 9 },
      striker: a,
      target: b,
      split: { striker: [], target: [] },
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(scene.labels).toContain('combat_fx_hit_stop');
    // Mid-freeze: the target is flashed and the striker sits at its contact point.
    expect(b.graphic.isTinted).toBe(true);
    a.graphic.x += 10;
    a.graphic.scaleX = 1.18;
    scene._combatFx.reset();
    expect([home(a), home(b)]).toEqual(before);
    expect(b.graphic.isTinted).toBe(false);
    expect(scene._combatFx.liveObjects).toMatchObject({
      strike: 0,
      tweens: 0,
      timers: 0,
      lingering: 0,
    });
    // The rest of the strike belongs to the discarded timeline: it stops, drawing,
    // moving and waiting on nothing more.
    const createdAtReset = scene.created.length;
    const labelsAtReset = scene.labels.length;
    const tweensAtReset = scene.tweenLog.length;
    release();
    await run;
    expect(scene.created.length).toBe(createdAtReset);
    expect(scene.labels.length).toBe(labelsAtReset);
    expect(scene.tweenLog.length).toBe(tweensAtReset);
    expect([home(a), home(b)]).toEqual(before);
    expect(b.graphic.isTinted).toBe(false);
    expect(rng).not.toHaveBeenCalled();
  });

  for (const [label, interrupt] of [
    ['a shutdown mid-lunge', (scene) => scene._combatFx.destroy()],
    ['a rewind mid-flight', (scene) => scene._combatFx.reset()],
  ])
    it(`${label} stops the strike: nothing more is drawn, units home, untinted`, async () => {
      const scene = makeScene();
      const pending = [];
      scene._awaitSceneTween = vi.fn(
        (cfg, { label: l } = {}) =>
          new Promise((resolve) => {
            scene.labels.push(l);
            pending.push({ cfg, resolve });
          }),
      );
      const ranged = label.includes('flight');
      const a = unit('Edric', 'player', 2, 2);
      const b = unit('Knight', 'enemy', ranged ? 4 : 3, 2);
      a.weapon = ranged ? { name: 'Iron Bow', type: 'Bow' } : { name: 'Iron Sword', type: 'Sword' };
      const before = [home(a), home(b)];
      const contacts = [];
      const run = new CombatChoreography(scene).playStrike({
        event: { damage: 4 },
        striker: a,
        target: b,
        split: { striker: [], target: [] },
        onContact: () => contacts.push('contact'),
      });
      const settleOne = async () => {
        await Promise.resolve();
        const p = pending.shift();
        const targets = Array.isArray(p.cfg.targets) ? p.cfg.targets : [p.cfg.targets];
        for (const t of targets) for (const k of ['x', 'y', 'u']) if (k in p.cfg) t[k] = p.cfg[k];
        p.cfg.onUpdate?.();
        return p;
      };
      await Promise.resolve();
      // Mid-lunge (or mid-flight after the draw): interrupt, then let the await settle.
      let p = await settleOne();
      if (ranged) {
        p.resolve();
        await Promise.resolve();
        await Promise.resolve();
        p = await settleOne(); // the flight
        expect(scene.labels).toContain('combat_fx_travel');
      }
      interrupt(scene);
      const fx = scene._combatFx;
      const created = scene.created.length;
      p.resolve();
      await run;
      expect(scene.created.length).toBe(created);
      expect(contacts).toEqual([]);
      expect([home(a), home(b)]).toEqual(before);
      expect([a, b].map((u) => u.graphic.isTinted)).toEqual([false, false]);
      expect(fx.liveObjects).toMatchObject({ strike: 0, tweens: 0, timers: 0, poses: 0 });
      // Everything is gone except pooled motes, which are parked hidden for reuse.
      const pooled = new Set((fx.motes?.records || []).map((r) => r.image));
      for (const o of scene.created) {
        if (pooled.has(o)) expect(o.visible).toBe(false);
        else expect(o.destroyed).toBe(true);
      }
      expect(rng).not.toHaveBeenCalled();
    });

  it('a blow beside any tile of a large body is at hand, not thrown', () => {
    const choreo = new CombatChoreography(makeScene());
    const big = unit('Guardian', 'enemy', 2, 2);
    big.footprint = { width: 2, height: 2 };
    for (const [col, row] of [
      [1, 3],
      [4, 2],
      [4, 3],
      [2, 4],
      [3, 1],
    ]) {
      const a = unit('Edric', 'player', col, row);
      a.weapon = { name: 'Iron Sword', type: 'Sword' };
      for (const [striker, target] of [
        [a, big],
        [big, a],
      ])
        expect(choreo.describe({ event: {}, striker, target }).distance, `${col},${row}`).toBe(1);
    }
    const far = unit('Voss', 'player', 5, 3);
    expect(choreo.describe({ event: {}, striker: far, target: big }).distance).toBe(2);
  });

  it('a rewind while the lunge tween is still running stops it (the unit stays home)', async () => {
    // Traced sprites hold their pose from the start of the lunge, so a rewind can land
    // before contact, with the scene's lunge tween still carrying the striker forward.
    const scene = makeScene();
    const live = [];
    scene._awaitSceneTween = vi.fn(
      (cfg, { label: l } = {}) =>
        new Promise((resolve) => {
          scene.labels.push(l);
          const tween = {
            cfg,
            stopped: false,
            stop: vi.fn(() => {
              tween.stopped = true;
              cfg.onStop?.();
              resolve();
            }),
            finish() {
              // the game loop running the tween to its end
              const targets = Array.isArray(cfg.targets) ? cfg.targets : [cfg.targets];
              for (const t of targets) for (const k of ['x', 'y']) if (k in cfg) t[k] = cfg[k];
              resolve();
            },
          };
          live.push(tween);
        }),
    );
    scene.tweens.getTweensOf = vi.fn((g) =>
      live.filter((t) => !t.stopped && [].concat(t.cfg.targets).includes(g)),
    );
    const a = unit('Edric', 'player', 2, 2);
    const b = unit('Knight', 'enemy', 3, 2);
    a.weapon = { name: 'Iron Sword', type: 'Sword' };
    const before = [home(a), home(b)];
    const contacts = [];
    const run = new CombatChoreography(scene).playStrike({
      event: { damage: 4 },
      striker: a,
      target: b,
      split: { striker: [], target: [] },
      onContact: () => contacts.push('contact'),
    });
    await Promise.resolve();
    expect(scene.labels).toContain('combat_fx_lunge_forward');
    scene._combatFx.reset();
    // whatever the game loop still runs afterwards must not move anyone
    for (const t of live.filter((x) => !x.stopped)) t.finish();
    await run;
    expect(live[0].stop).toHaveBeenCalled();
    expect(contacts).toEqual([]);
    expect([home(a), home(b)]).toEqual(before);
    expect(scene._combatFx.liveObjects).toMatchObject({ poses: 0, tweens: 0 });
  });
});

describe('CombatFxController lifecycle', () => {
  it('lingering overlays finish on their own; reset and destroy drop them', () => {
    const scene = makeScene();
    const fx = new CombatFxController(scene);
    const playing = makeObject('sprite');
    playing._fxLinger = true;
    playing.anims.isPlaying = true;
    const idle = makeObject('sprite');
    fx._sprites.add(playing);
    fx._sprites.add(idle);
    fx.finishStrike();
    expect(idle.destroyed).toBe(true);
    expect(playing.destroyed).toBe(false);
    expect(fx.liveObjects.lingering).toBe(1);
    fx.destroy();
    expect(playing.destroyed).toBe(true);
    expect(fx.liveObjects.lingering).toBe(0);
  });

  it('releaseUnit frees a unit mid-death and restores its texture before removal', () => {
    const scene = makeScene();
    scene.textures.exists = (k) => k === 'fx_atlas' || k === 'fx-dissolve-x';
    scene.textures.remove = vi.fn();
    const fx = new CombatFxController(scene);
    const u = unit('Knight', 'enemy', 1, 1);
    u.graphic.texture.key = 'fx-dissolve-x';
    u.graphic.setTexture = vi.fn();
    fx._dissolves.set(u, {
      key: 'fx-dissolve-x',
      graphic: u.graphic,
      restoreKey: 'u',
      restoreFrame: 'idle0',
    });
    fx.releaseUnit(u);
    expect(u.graphic.setTexture).toHaveBeenCalledWith('u', 'idle0');
    expect(scene.textures.remove).toHaveBeenCalledWith('fx-dissolve-x');
    expect(fx.liveObjects.dissolves).toBe(0);
  });

  it('traced poses are held through a strike and always restore an idle frame', () => {
    const scene = makeScene();
    const fx = new CombatFxController(scene);
    const u = unit('Edric', 'player', 1, 1);
    u.graphic.texture.has = (f) =>
      ['idle0', 'idle1', 'pose-side-cock', 'pose-side-hit'].includes(f);
    u.graphic.frame = { name: 'idle1' };
    expect(fx.setPose(u, 'pose-side-cock')).toBe(true);
    expect(u.graphic.frame.name).toBe('pose-side-cock');
    fx.setPose(u, 'pose-side-hit');
    // The idle ticker repaints mid-lunge; the pose guard wins before render.
    u.graphic.frame = { name: 'idle2' };
    fx._reassertPoses();
    expect(u.graphic.frame.name).toBe('pose-side-hit');
    fx.finishStrike();
    expect(u.graphic.frame.name).toBe('idle1');
    expect(u.graphic._fxPose).toBeUndefined();
    expect(scene.events.off).toHaveBeenCalledWith('postupdate', expect.any(Function));
    // Units without traced frames fall back cleanly.
    const plain = unit('Knight', 'enemy', 2, 1);
    expect(fx.setPose(plain, 'pose-side-cock')).toBe(false);
  });
});

describe('ballista bolts', () => {
  for (const [speed, reduced] of [
    ['normal', false],
    ['fast', false],
    ['instant', false],
    ['normal', true],
  ])
    it(`fly, hold the impact, knock back and settle home (${speed}${reduced ? ', reduced' : ''})`, async () => {
      const scene = makeScene({ speed, reduced });
      const fx = new CombatFxController(scene);
      const target = unit('Edric', 'player', 5, 2);
      const before = home(target);
      await fx.ballistaShot({ col: 1, row: 2 }, target, { hit: true, seed: 7 });
      const full = speed !== 'instant' && !reduced;
      expect(scene.labels).toEqual(
        full
          ? ['combat_fx_travel', 'combat_fx_hit_stop']
          : speed === 'fast'
            ? ['combat_fx_hit_stop']
            : [],
      );
      expect(target.graphic.isTinted).toBe(true);
      // The settle timer ends the beat: home, untinted, no stale home left behind.
      for (const t of scene.time.delayedCall.mock.results.map((r) => r.value))
        if (!t.removed) t.cb();
      expect(home(target)).toEqual(before);
      expect(target.graphic.isTinted).toBe(false);
      expect(target.graphic._fxHomeX).toBeUndefined();
      expect(fx.liveObjects).toMatchObject({ tweens: 0, timers: 0, poses: 0 });
      expect(rng).not.toHaveBeenCalled();
    });
});

describe('FxMotePool', () => {
  it('is bounded, reuses images and retires motes without Math.random', () => {
    const scene = makeScene();
    const pool = new FxMotePool(scene, { capacity: 8 });
    let spawned = 0;
    for (let i = 0; i < 20; i++) if (pool.spawn({ x: 0, y: 0, dy: -10, lifeMs: 100 })) spawned++;
    expect(spawned).toBe(8);
    expect(scene.created.filter((o) => o.kind === 'image')).toHaveLength(8);
    scene.time.now = 50;
    pool.update();
    expect(pool.liveCount).toBe(8);
    scene.time.now = 200;
    pool.update();
    expect(pool.liveCount).toBe(0);
    expect(scene.events.off).toHaveBeenCalled();
    for (let i = 0; i < 4; i++) pool.spawn({ x: 0, y: 0, lifeMs: 100 });
    expect(scene.created.filter((o) => o.kind === 'image')).toHaveLength(8);
    pool.releaseAll();
    expect(pool.liveCount).toBe(0);
    pool.destroy();
    for (const o of scene.created) expect(o.destroyed).toBe(true);
    expect(rng).not.toHaveBeenCalled();
  });
});
