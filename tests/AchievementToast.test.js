// The unlock card's manners: it waits for a story card, then says its piece once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFakeDom } from './helpers/fakeDom.js';

let announce;
vi.mock('../src/engine/AchievementStore.js', () => ({
  onAchievementsUnlocked: (fn) => {
    announce = fn;
    return () => {};
  },
}));
const { installAchievementToasts, TOAST_HOLD_MS } = await import('../src/ui/AchievementToast.js');
const { achievementEntries } = await import('../src/engine/Achievements.js');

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
