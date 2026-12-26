// The moments around items: service vignettes, blessing card paintings, the reward
// reveal. Presentation only — these tests pin which painting a screen shows, that every
// blessing and service has one, the budget, and the reveal's timing and skip rules.
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import manifest from '../src/ui/momentArtManifest.json';
import {
  SERVICE_VIGNETTES,
  serviceVignetteFor,
  vignetteMotion,
  vignetteUrl,
  blessingCardUrl,
  hasBlessingPainting,
  rungSkyUrl,
  prefersStill,
} from '../src/ui/itemMoments.js';
import {
  playRewardReveal,
  rarestIndex,
  revealDuration,
  rewardRevealPending,
  REVEAL_TURN_MS,
  REVEAL_STAGGER_MS,
} from '../src/ui/rewardReveal.js';
import { decodePng } from '../tools/art/icons/lib/png.mjs';
import { SHAPES, paintRung } from '../tools/art/rungs/paint.mjs';
import { DIFFICULTY_IDS } from '../src/engine/DifficultyEngine.js';
import { loadGameData } from './testData.js';

const data = loadGameData();

// Blessings that wait for a card painting (the card wears the plain medallion meanwhile; art
// never gates play). A new blessing goes on this list until its painting ships and comes off it
// in the commit that ships the painting. These six are the retired "(old)" cards (weight 0, never
// offered again), so they keep the medallion.
const PAINTING_PENDING = [
  'ember_lantern',
  'captains_whistle',
  'standard_of_the_sun',
  'chronicle',
  'kingmakers_oath',
  'hollow_sun_favor',
];
const paintedBlessings = data.blessings.blessings.filter((b) => !PAINTING_PENDING.includes(b.id));

describe('moment art coverage and budget', () => {
  it('the list of blessings still waiting for a painting only names real blessings with none yet', () => {
    const ids = data.blessings.blessings.map((b) => b.id);
    for (const id of PAINTING_PENDING) {
      expect(ids, `${id} is not a blessing`).toContain(id);
      expect(manifest.cards[id], `${id} has art now: take it off the pending list`).toBeUndefined();
      expect(hasBlessingPainting(id), id).toBe(false);
      expect(blessingCardUrl(id), `${id}: no painting, no URL (the medallion)`).toBeNull();
    }
  });

  it('every blessing has a card painting and every service a vignette', () => {
    for (const b of paintedBlessings) {
      expect(hasBlessingPainting(b.id), b.id).toBe(true);
      expect(blessingCardUrl(b.id)).toMatch(new RegExp(`moments/cards/${b.id}\\.png\\?v=`));
    }
    expect([...SERVICE_VIGNETTES].sort()).toEqual(
      ['arena', 'caravan', 'church', 'forge', 'ruins', 'shop'].sort(),
    );
  });

  it('every gift with a catch has a card painting of its own', () => {
    for (const gift of data.blessings.gifts.list) {
      expect(blessingCardUrl(gift.id), gift.id).toMatch(
        new RegExp(`moments/cards/${gift.id}\\.png\\?v=`),
      );
    }
  });

  it('every rung of the ladder has a sky in both shapes, and no two are the same picture', () => {
    const hashes = [];
    for (const id of DIFFICULTY_IDS)
      for (const shape of ['tall', 'wide']) {
        expect(rungSkyUrl(id, shape)).toMatch(new RegExp(`moments/rungs/${id}-${shape}\\.png`));
        const file = fs.readFileSync(`assets/ui/moments/rungs/${id}-${shape}.png`);
        expect(fs.readFileSync(`public/assets/ui/moments/rungs/${id}-${shape}.png`)).toEqual(file);
        expect(file.length).toBeLessThanOrEqual(6 * 1024);
        hashes.push(manifest.rungs[id][shape]);
      }
    expect(new Set(hashes).size).toBe(DIFFICULTY_IDS.length * 2);
    expect(rungSkyUrl('no_such_rung')).toBeNull();
  });

  it('the dark covers more of the sun on every rung', () => {
    const lit = DIFFICULTY_IDS.map((id) => {
      const { sun, r } = SHAPES.tall;
      const { px, w } = paintRung(id);
      let bright = 0;
      for (let y = -r; y <= r; y++)
        for (let x = -r; x <= r; x++) {
          if (Math.hypot(x, y) > r - 1) continue;
          const c = px[(sun[1] + y) * w + sun[0] + x];
          if ((c & 255) + ((c >> 8) & 255) + ((c >> 16) & 255) > 330) bright++;
        }
      return bright;
    });
    expect(lit[0]).toBeGreaterThan(lit[1]);
    expect(lit[1]).toBeGreaterThan(lit[2]);
    expect(lit[2]).toBeGreaterThan(lit[3]);
    expect(lit[3]).toBe(0);
  });

  it('paintings ship at display size as small palette PNGs (lazy, never at boot)', () => {
    const check = (dir, [w, h], maxKB) => {
      for (const f of fs.readdirSync(`assets/ui/moments/${dir}`)) {
        const buf = fs.readFileSync(`assets/ui/moments/${dir}/${f}`);
        const png = decodePng(buf);
        expect([png.width, png.height], f).toEqual([w, h]);
        expect(buf.length, f).toBeLessThanOrEqual(maxKB * 1024);
        expect(fs.readFileSync(`public/assets/ui/moments/${dir}/${f}`).equals(buf)).toBe(true);
      }
    };
    check('cards', manifest.card, 24);
    check('vignettes', manifest.vignette, 64);
    // One vignette decoded at a time (640x360x4) and at most four cards on screen.
    expect(manifest.vignette[0] * manifest.vignette[1] * 4).toBeLessThanOrEqual(1024 * 1024);
    expect(4 * manifest.card[0] * manifest.card[1] * 4).toBeLessThanOrEqual(1024 * 1024);
    const boot = fs.readFileSync('src/scenes/BootScene.js', 'utf8');
    expect(boot).not.toMatch(/assets\/ui\/(items|moments)/);
    expect(boot).not.toMatch(/icon_\$\{name\}/);
  });
});

describe('service vignettes', () => {
  it('picks the place from the screen', () => {
    expect(serviceVignetteFor({})).toBe('shop');
    expect(serviceVignetteFor({ tab: 'forge' })).toBe('forge');
    expect(serviceVignetteFor({ caravan: true, tab: 'forge' })).toBe('caravan');
    expect(serviceVignetteFor({ ruins: true })).toBe('ruins');
    expect(serviceVignetteFor({ service: 'arena' })).toBe('arena');
    expect(serviceVignetteFor({ service: 'nowhere' })).toBe('shop');
    expect(vignetteMotion('forge')).toBe('sparks');
    expect(vignetteMotion('church')).toBe('candles');
    expect(vignetteMotion('shop')).toBeNull();
    expect(vignetteUrl('forge')).toMatch(/moments\/vignettes\/forge\.png\?v=[0-9a-f]{8}$/);
    expect(vignetteUrl('nowhere')).toBeNull();
  });

  it('reduce motion follows the game setting', () => {
    const scene = (on) => ({ registry: { get: () => ({ getReduceMotion: () => on }) } });
    expect(prefersStill(scene(true))).toBe(true);
    expect(typeof prefersStill(scene(false))).toBe('boolean');
  });
});

describe('reward reveal', () => {
  const original = globalThis.document;
  afterEach(() => {
    globalThis.document = original;
  });
  const fakeDom = () => {
    const make = () => {
      const node = {
        classes: new Set(),
        children: [],
        props: {},
        listeners: {},
        classList: {
          add: (...c) => c.forEach((x) => node.classes.add(x)),
          remove: (...c) => c.forEach((x) => node.classes.delete(x)),
        },
        style: { setProperty: (k, v) => (node.props[k] = v) },
        setAttribute() {},
        append: (c) => {
          c.parent = node;
          node.children.push(c);
        },
        remove() {
          if (node.parent) node.parent.children = node.parent.children.filter((c) => c !== node);
        },
        addEventListener: (t, fn) => (node.listeners[t] = fn),
        removeEventListener: (t) => delete node.listeners[t],
      };
      return node;
    };
    globalThis.document = { createElement: make };
    return make;
  };
  const clock = () => {
    const timers = [];
    return {
      setTimeout: (fn, ms) => timers.push({ fn, ms }) && timers.length,
      clearTimeout: (id) => (timers[id - 1] = null),
      run: () => {
        for (const t of [...timers].sort((a, b) => (a?.ms ?? 0) - (b?.ms ?? 0))) t?.fn();
      },
      timers,
    };
  };

  it('ranks the rarest card and times the turns', () => {
    expect(rarestIndex(['Iron', 'Legend', 'Rare'])).toBe(1);
    expect(rarestIndex(['Iron', 'Steel', null])).toBe(-1);
    expect(rarestIndex(['Silver', 'Silver'])).toBe(0);
    expect(revealDuration(0)).toBe(0);
    expect(revealDuration(4, false)).toBe(120 + 3 * REVEAL_STAGGER_MS + REVEAL_TURN_MS);
  });

  it('turns cards face up in order and ends on its own', () => {
    const make = fakeDom();
    const container = make();
    const cards = [make(), make(), make()];
    const c = clock();
    let done = 0;
    const state = playRewardReveal(container, cards, {
      tiers: ['Iron', 'Legend', 'Steel'],
      setTimeout: c.setTimeout,
      clearTimeout: c.clearTimeout,
      onDone: () => (done += 1),
    });
    expect(container.classes.has('ia-revealing')).toBe(true);
    expect(cards.every((card) => card.classes.has('ia-face-down'))).toBe(true);
    expect(cards.map((card) => card.props['--ia-i'])).toEqual(['0', '1', '2']);
    expect(cards.every((card) => card.children.length === 1)).toBe(true);
    c.run();
    expect(state.done).toBe(true);
    expect(done).toBe(1);
    expect(cards.some((card) => card.classes.has('ia-face-down'))).toBe(false);
    expect(cards.every((card) => card.children.length === 0)).toBe(true);
    expect(container.listeners.pointerdown).toBeUndefined();
  });

  it('a tap skips to the end state without reaching the cards', () => {
    const make = fakeDom();
    const container = make();
    const cards = [make(), make()];
    const c = clock();
    const state = playRewardReveal(container, cards, {
      setTimeout: c.setTimeout,
      clearTimeout: c.clearTimeout,
    });
    let stopped = false;
    container.listeners.pointerdown({
      type: 'pointerdown',
      preventDefault() {},
      stopPropagation() {
        stopped = true;
      },
    });
    expect(stopped).toBe(true);
    // The click that follows the skipping tap is swallowed, not sent to a card.
    let clickStopped = false;
    container.listeners.click({
      preventDefault() {},
      stopPropagation: () => (clickStopped = true),
    });
    expect(clickStopped).toBe(true);
    expect(state.done).toBe(true);
    expect(cards.some((card) => card.classes.has('ia-face-down'))).toBe(false);
  });

  it('rows that only select let the skipping tap through', () => {
    const make = fakeDom();
    const container = make();
    const cards = [make(), make()];
    const c = clock();
    const state = playRewardReveal(container, cards, {
      passThrough: true,
      setTimeout: c.setTimeout,
      clearTimeout: c.clearTimeout,
    });
    let stopped = false;
    container.listeners.pointerdown({
      type: 'pointerdown',
      preventDefault: () => (stopped = true),
      stopPropagation: () => (stopped = true),
    });
    expect(stopped).toBe(false);
    expect(container.listeners.click).toBeUndefined();
    expect(state.done).toBe(true);
    expect(cards.some((card) => card.classes.has('ia-face-down'))).toBe(false);
  });

  it('reduce motion and instant speed show the end state at once', () => {
    const make = fakeDom();
    const container = make();
    const cards = [make()];
    let done = false;
    const state = playRewardReveal(container, cards, { still: true, onDone: () => (done = true) });
    expect(state.done).toBe(true);
    expect(done).toBe(true);
    expect(cards[0].classes.size).toBe(0);
  });

  it('plays once per battle: not after it played, a pick, or a restored choice', () => {
    const fresh = { choices: [{}], claimed: [], draft: { selected: 0, path: [] } };
    expect(rewardRevealPending(fresh)).toBe(true);
    // A record saved before the reveal existed has no flag: it reveals once.
    expect(rewardRevealPending({ choices: [{}], claimed: [] })).toBe(true);
    expect(rewardRevealPending({ ...fresh, revealed: true })).toBe(false);
    expect(rewardRevealPending({ ...fresh, claimed: [0] })).toBe(false);
    expect(rewardRevealPending({ ...fresh, draft: { selected: 0, path: [{ index: 1 }] } })).toBe(
      false,
    );
    expect(rewardRevealPending(null)).toBe(false);
    expect(rewardRevealPending(undefined)).toBe(false);
  });
});
