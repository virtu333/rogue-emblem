// The unlock card's manners: it waits for a story card, then says its piece once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEvent, installFakeDom } from './helpers/fakeDom.js';

let announce;
vi.mock('../src/engine/AchievementStore.js', () => ({
  onAchievementsUnlocked: (fn) => {
    announce = fn;
    return () => {};
  },
}));
const { installAchievementToasts, TOAST_HOLD_MS } = await import('../src/ui/AchievementToast.js');
const { achievementEntries } = await import('../src/engine/Achievements.js');
const { announceProfileNews } = await import('../src/engine/Profiles.js');
const { swipeDirection } = await import('../src/ui/swipeAway.js');

const id = achievementEntries()[0].id;
let playSFX;
let dom;
let host;
let battle;

beforeEach(() => {
  vi.useFakeTimers();
  dom = installFakeDom(vi);
  host = dom.doc.createElement('div');
  dom.doc.body.append(host);
  playSFX = vi.fn();
  const registry = { get: (key) => (key === 'audio' ? { playSFX } : null) };
  battle = null;
  const scene = { getScene: (key) => (key === 'Battle' ? battle : null) };
  installAchievementToasts({ gameGetter: () => ({ registry, scene }), host: () => host });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const toasts = () => host.querySelectorAll('.ach-toast').length;

describe('achievement cards', () => {
  it("says when a boss's page in the Compendium opens or fills, with what it holds now", () => {
    announceProfileNews([
      { id: 'iron_wall', name: 'Iron Wall', text: 'Where he stood', count: '2 of 5' },
    ]);
    vi.advanceTimersByTime(1000);
    expect(toasts()).toBe(1);
    const card = host.querySelector('.ach-toast');
    expect(card.textContent).toBe('CompendiumIron WallWhere he stood · 2 of 5');
  });

  it('waits while the end-of-run card, opened just after the notice, has the screen', () => {
    announce([id]);
    const card = dom.doc.createElement('div');
    card.className = 'ce-layer ce-story-layer ce-runend-layer';
    host.append(card);
    vi.advanceTimersByTime(20_000);
    expect(toasts()).toBe(0);
    expect(playSFX).not.toHaveBeenCalled();
    card.classList.add('is-leaving');
    vi.advanceTimersByTime(300);
    expect(toasts()).toBe(1);
    expect(playSFX).toHaveBeenCalledTimes(1);
  });

  it("waits for the route map when a battle's end earned it", () => {
    let active = true;
    battle = { battleState: 'BATTLE_END', scene: { isActive: () => active } };
    announce([id]);
    vi.advanceTimersByTime(20_000);
    expect(toasts()).toBe(0); // the victory band, last words and rewards are being read
    active = false;
    vi.advanceTimersByTime(300);
    expect(toasts()).toBe(1);
  });

  it('shows at once anywhere else, three at a time, with one chime a notice', () => {
    announce(
      achievementEntries()
        .slice(0, 4)
        .map((e) => e.id),
    );
    vi.advanceTimersByTime(1);
    expect(toasts()).toBe(3);
    vi.advanceTimersByTime(TOAST_HOLD_MS + 300);
    expect(toasts()).toBe(1);
    expect(playSFX).toHaveBeenCalledTimes(1);
  });
});

/** A finger on a card: down, through the points (ms apart), then up or cancelled. */
function drag(toast, points, { ms = 200, end = 'pointerup' } = {}) {
  let t = 1000;
  const fire = (type, [x, y]) => {
    const event = new FakeEvent(type, {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      clientX: 200 + x,
      clientY: 100 + y,
      timeStamp: t,
    });
    toast.dispatchEvent(event);
  };
  fire('pointerdown', [0, 0]);
  for (const point of points) {
    t += ms;
    fire('pointermove', point);
  }
  t += 10;
  if (end) fire(end, points.at(-1) || [0, 0]);
}

describe('swiping a card away', () => {
  const show = (count = 1) => {
    announce(
      achievementEntries()
        .slice(0, count)
        .map((e) => e.id),
    );
    vi.advanceTimersByTime(1);
    return host.querySelectorAll('.ach-toast');
  };

  it.each([
    ['left', [-90, 6]],
    ['right', [90, -6]],
    ['up', [4, -50]],
  ])('goes when carried %s, long before its time', (_way, point) => {
    const [card] = show();
    drag(card, [point]);
    vi.advanceTimersByTime(300);
    expect(toasts()).toBe(0);
  });

  it.each([
    ['downward', [[0, 90]]],
    ['only a little way', [[-20, 0]]],
    [
      'out and back again',
      [
        [90, 0],
        [3, 0],
      ],
    ],
    ['nowhere (a tap)', []],
  ])('stays when carried %s, and still leaves on time', (_way, points) => {
    const [card] = show();
    drag(card, points);
    vi.advanceTimersByTime(300);
    expect(toasts()).toBe(1);
    expect(card.style.transform || 'translate(0px, 0px)').toBe('translate(0px, 0px)');
    vi.advanceTimersByTime(TOAST_HOLD_MS + 300);
    expect(toasts()).toBe(0);
  });

  // A browser may deliver no move at all for a quick gesture: the release alone must count.
  it.each([
    ['goes on a quick flick', 20, 0],
    ['stays after the same distance slowly', 200, 1],
  ])('with no move event, %s', (_what, ms, left) => {
    const [card] = show();
    const fire = (type, clientX, timeStamp) =>
      card.dispatchEvent(
        new FakeEvent(type, {
          pointerId: 1,
          button: 0,
          isPrimary: true,
          clientX,
          clientY: 100,
          timeStamp,
        }),
      );
    fire('pointerdown', 200, 1000);
    fire('pointerup', 220, 1000 + ms);
    vi.advanceTimersByTime(300);
    expect(toasts()).toBe(left);
  });

  it('waits under a finger past its time, and leaves once let go', () => {
    const [card] = show();
    drag(card, [], { end: null });
    vi.advanceTimersByTime(TOAST_HOLD_MS * 3);
    expect(toasts()).toBe(1);
    card.dispatchEvent(new FakeEvent('pointercancel', { pointerId: 1 }));
    vi.advanceTimersByTime(300);
    expect(toasts()).toBe(0);
  });

  it('brings on the next card, and the thrown card never counts twice', () => {
    const [first] = show(5);
    drag(first, [[-90, 0]]);
    vi.advanceTimersByTime(300);
    expect(toasts()).toBe(3); // two that stayed and the fourth
    // Past the thrown card's own clock: a second removal would let a fifth and sixth in.
    vi.advanceTimersByTime(TOAST_HOLD_MS - 300);
    expect(toasts()).toBeLessThanOrEqual(3);
  });
});

describe('what counts as a swipe', () => {
  it('takes a short quick flick, but not the same distance slowly', () => {
    expect(swipeDirection({ dx: 20, dy: 0, vx: 1 })).toBe('right');
    expect(swipeDirection({ dx: 20, dy: 0, vx: 0.1 })).toBe(null);
    expect(swipeDirection({ dx: 0, dy: -18, vy: -1 })).toBe('up');
    expect(swipeDirection({ dx: 0, dy: -18, vy: -0.1 })).toBe(null);
  });
  it('never throws on a flick back toward where it came from, or downward', () => {
    expect(swipeDirection({ dx: 20, dy: 0, vx: -1 })).toBe(null);
    expect(swipeDirection({ dx: 0, dy: 200, vy: 3 })).toBe(null);
  });
});
