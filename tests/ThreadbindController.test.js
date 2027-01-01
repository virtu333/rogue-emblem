// Sera's threads on the board (ui/ThreadbindController.js, docs/specs/threadbind.md §5): the
// drawing follows who is held without being told, never moves a sprite anyone can see moved,
// says nothing of a foe the fog hides, and never costs or changes a burn.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyCondition, removeCondition } from '../src/engine/StatusConditionSystem.js';
import { bindWithThreads } from '../src/engine/ThreadBind.js';
import { attachThreadbind, processThreadBurns } from '../src/ui/ThreadbindController.js';
import {
  bindingRuns,
  dropAt,
  liftAt,
  RED_THREAD_SHADES,
  strandRuns,
  THREAD_LIFT,
  THREAD_SHADES,
} from '../src/ui/threadbindModel.js';

afterEach(() => vi.restoreAllMocks());

function fakeObject(kind) {
  const o = { kind, scene: {}, visible: true, alpha: 1, runs: 0 };
  o.clear = () => ((o.runs = 0), o);
  o.fillStyle = () => o;
  o.fillRect = () => (o.runs++, o);
  o.setDepth = (d) => ((o.depth = d), o);
  o.setVisible = (v) => ((o.visible = v), o);
  o.setAlpha = (a) => ((o.alpha = a), o);
  o.setPosition = (x, y) => ((o.x = x), (o.y = y), o);
  o.setOrigin = () => o;
  o.destroy = () => (o.scene = null);
  return o;
}

function setup({ reduceMotion = false } = {}) {
  const handlers = {};
  const made = [];
  const texts = [];
  const seen = { all: true };
  const scene = {
    _battleSession: 1,
    time: { now: 1000 },
    enemyUnits: [],
    grid: {
      fogEnabled: true,
      isVisible: () => seen.all,
      isRevealed: () => seen.all,
      gridToPixel: (col, row) => ({ x: col * 32 + 16, y: row * 32 + 16 }),
    },
    events: {
      on: (name, fn) => (handlers[name] ||= []).push(fn),
      once: (name, fn) => (handlers[name] ||= []).push(fn),
      off: (name, fn) => (handlers[name] = (handlers[name] || []).filter((h) => h !== fn)),
    },
    add: {
      graphics: () => {
        const g = fakeObject('graphics');
        made.push(g);
        return g;
      },
      text: (x, y, text) => {
        const t = fakeObject('text');
        t.text = text;
        texts.push(t);
        return t;
      },
    },
    tweens: { add: () => {} },
    updateHPBar: vi.fn(),
    _reduceMotion: () => reduceMotion,
    _awaitSceneDelay: vi.fn(async (ms) => {
      scene.time.now += ms;
      emit('postupdate');
    }),
  };
  const emit = (name) => (handlers[name] || []).slice().forEach((fn) => fn());
  const foe = (name, col = 3) => {
    const unit = {
      name,
      faction: 'enemy',
      col,
      row: 2,
      currentHP: 20,
      stats: { HP: 20 },
      graphic: { x: col * 32 + 16, y: 80, depth: 10, displayHeight: 64, scene, visible: true, alpha: 1 }, // prettier-ignore
    };
    scene.enemyUnits.push(unit);
    return unit;
  };
  const drawn = () => made.filter((g) => g.scene && g.visible && g.runs > 0);
  const run = (ms, step = 40) => {
    for (let t = 0; t < ms; t += step) {
      scene.time.now += step;
      emit('postupdate');
    }
  };
  return { scene, foe, emit, run, drawn, made, texts, seen, threads: attachThreadbind(scene) };
}

describe('the binding follows the hold', () => {
  it('appears on a foe the threads hold, lifts it only while the frame renders, and comes off', () => {
    const { foe, emit, run, drawn } = setup();
    const [held, free] = [foe('Held'), foe('Free', 5)];
    bindWithThreads(held, { phases: 1, burn: 5 });
    run(400);
    expect(drawn()).toHaveLength(2); // the half behind it and the half before it
    const [back, front] = drawn();
    expect(back.depth).toBeLessThan(10);
    expect(front.depth).toBeGreaterThan(10);

    emit('prerender');
    expect(held.graphic.y).toBeLessThanOrEqual(80 - THREAD_LIFT);
    expect(free.graphic.y).toBe(80);
    emit('render');
    expect(held.graphic.y).toBe(80);
    // A frame that threw half way (no `render`) is put right by the next, never added to.
    emit('prerender');
    emit('prerender');
    emit('render');
    expect(held.graphic.y).toBe(80);

    removeCondition(held, 'root'); // a cure, the end of the hold, a rewind
    run(400);
    expect(drawn()).toHaveLength(0);
    emit('prerender');
    expect(held.graphic.y).toBe(80);
  });

  it('is not worn by a foe another art rooted, nor drawn on one the fog hides', () => {
    const { foe, run, drawn, seen } = setup();
    applyCondition(foe('Vines'), 'root', 2, { recoveryChance: 0 });
    const held = foe('Held', 5);
    bindWithThreads(held, { phases: 1, burn: 5 });
    run(400);
    expect(drawn()).toHaveLength(2);
    seen.all = false;
    run(80);
    expect(drawn()).toHaveLength(0);
  });

  it('is worn by one of the army the Lieutenant’s threads hold, in red and not in her gold', () => {
    const { scene, foe, run, drawn, threads } = setup();
    const sera = foe('Sera');
    scene.enemyUnits = [];
    scene.playerUnits = [sera];
    bindWithThreads(sera, { phases: 1, burn: 0 });
    run(400);
    expect(drawn()).toHaveLength(2);
    expect(threads.bindings.get(sera).shades).toBe(RED_THREAD_SHADES);
    bindWithThreads(foe('Held', 5), { phases: 1, burn: 5 });
    run(400);
    expect(threads.bindings.get(scene.enemyUnits[0]).shades).toBe(THREAD_SHADES);
  });

  it('leaves with a foe that falls', () => {
    const { foe, run, made, threads } = setup();
    const held = foe('Held');
    bindWithThreads(held, { phases: 1, burn: 5 });
    run(200);
    held.graphic.scene = null; // removeUnit destroyed it
    run(80);
    expect(made.every((g) => !g.scene)).toBe(true);
    expect(threads.bindings.size).toBe(0);
  });
});

describe('the cast', () => {
  it('runs a strand to each seen foe, lets go, and leaves nothing behind', async () => {
    const { foe, scene, threads, made } = setup();
    const sera = { graphic: { x: 16, y: 80, displayHeight: 64 } };
    const [a, b] = [foe('A'), foe('B', 4)];
    const hidden = foe('Hidden', 5);
    hidden.graphic.visible = false;
    await threads.cast(sera, [a, b, hidden], { x: 100, y: 80 });
    expect(made).toHaveLength(2);
    expect(made.every((g) => g.runs > 0)).toBe(true);
    bindWithThreads(a, { phases: 1, burn: 5 });
    threads.slip(b);
    await threads.letGo();
    expect(threads.casting).toBeNull();
    expect(made.slice(0, 2).every((g) => !g.scene)).toBe(true);
    expect(scene.time.now).toBeLessThan(1000 + 1200); // never holds the battle up
  });

  it('a cast cut short clears its own strands', async () => {
    const { foe, threads, run } = setup();
    await threads.cast({ graphic: { x: 16, y: 80 } }, [foe('A')], { x: 100, y: 80 });
    run(7000, 200);
    expect(threads.casting).toBeNull();
  });
});

describe('the burn at the start of the foes’ phase', () => {
  it('settles every burn before it draws, with one number each and one wait', async () => {
    const { scene, foe, texts } = setup();
    const held = [foe('A'), foe('B', 4), foe('Free', 6)];
    for (const unit of held.slice(0, 2)) bindWithThreads(unit, { phases: 1, burn: 5 });
    const hpWhenDrawn = [];
    scene.updateHPBar.mockImplementation(() => hpWhenDrawn.push(held.map((u) => u.currentHP)));
    vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('drew from the battle stream');
    });
    await processThreadBurns(scene, held);
    expect(hpWhenDrawn).toEqual([
      [15, 15, 20],
      [15, 15, 20],
    ]);
    expect(texts.map((t) => t.text)).toEqual(['-5', '-5']);
    expect(scene._awaitSceneDelay).toHaveBeenCalledTimes(1);
  });

  it('a foe the fog hides burns unseen, and a drawing that throws costs no one a burn', async () => {
    const dark = setup();
    const hidden = dark.foe('Hidden');
    bindWithThreads(hidden, { phases: 1, burn: 5 });
    dark.seen.all = false;
    await processThreadBurns(dark.scene, [hidden]);
    expect(hidden.currentHP).toBe(15);
    expect(dark.texts).toEqual([]);
    expect(dark.scene._awaitSceneDelay).not.toHaveBeenCalled();

    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { scene, foe } = setup();
    const [a, b] = [foe('A'), foe('B', 4)];
    for (const unit of [a, b]) bindWithThreads(unit, { phases: 1, burn: 5 });
    scene.updateHPBar.mockImplementation(() => {
      throw new Error('no canvas');
    });
    await processThreadBurns(scene, [a, b]);
    expect([a.currentHP, b.currentHP]).toEqual([15, 15]);
  });
});

describe('the shapes', () => {
  const box = { half: 19, wide: 13, ground: 24 };
  const whole = (runs) => runs.every((run) => run.every(Number.isInteger));

  it('are whole pixels, the same for the same moment, and still under Reduce motion', () => {
    const { back, front } = bindingRuns(box, 700);
    expect(whole(back) && whole(front)).toBe(true);
    expect(bindingRuns(box, 700)).toEqual({ back, front });
    const still = (ms) => bindingRuns(box, ms, { still: true });
    expect(still(100)).toEqual(still(900));
    expect(bindingRuns(box, 100)).not.toEqual(bindingRuns(box, 900));
    expect(liftAt(0, { still: true })).toBe(liftAt(5000, { still: true }));
    expect(whole(strandRuns({ x: 0, y: 0 }, { x: 90, y: -31 }, { reach: 0.6 }))).toBe(true);
  });

  it('the tethers reach the ground the foe was lifted off, and the drop ends on it', () => {
    const lowest = Math.max(...bindingRuns(box, 700).front.map(([, y]) => y));
    expect(lowest - box.ground).toBeGreaterThanOrEqual(0);
    expect(lowest - box.ground).toBeLessThanOrEqual(2);
    expect(dropAt(1000, THREAD_LIFT)).toBe(0);
  });

  it('a strand grows from the hand and is drawn off from it', () => {
    const [from, to] = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ];
    const span = (options) => {
      const xs = strandRuns(from, to, { taut: 1, ...options }).flatMap(([x, , w]) => [x, x + w]);
      return [Math.min(...xs), Math.max(...xs)];
    };
    expect(span({ reach: 0.5 })[0]).toBeLessThan(2);
    expect(span({ reach: 0.5 })[1]).toBeLessThan(55);
    expect(span({ gone: 0.5 })[0]).toBeGreaterThan(45);
    expect(strandRuns(from, to, { gone: 1, reach: 1 })).toEqual([]);
  });
});
