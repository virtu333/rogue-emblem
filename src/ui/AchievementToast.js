// AchievementToast — the small card that says an achievement was earned
// (docs/specs/achievements.md §6). Installed once at boot (main.js); it listens to
// AchievementStore's notices, which come only after the meta write that holds them landed.
// A boss's page in the Compendium opening or filling (engine/Profiles.js) has the same card.
//
// A card sits in the top corner over whatever is open (route map, battle, menu) for a few
// seconds and goes, or is swiped away up or to either side (ui/swipeAway.js). The card itself
// takes the pointer for that (the space around and between cards does not); it never pauses
// play and takes no input scope. A card under a finger stays until it is let go. Several at
// once stack, three at most on screen, the rest waiting their turn. The retroactive pass is one summary card. One chime per notice.
// Reduce motion: no slide, the card simply appears and goes. Timers only: no Phaser tween and
// never the RNG, so a card shown mid-battle changes nothing in it.
//
// An act title or the end-of-run card has the screen to itself: a card earned under one waits
// until it leaves, so "THE THREAD HOLDS" is never half covered by what the win earned. So does
// a card earned by a battle's end: the victory band, the deeds, the last words and the reward
// choice are read first, and the card comes with the route map.

import { element } from './MenuSurface.js';
import { achievementMedal } from './AchievementsTab.js';
import { unlockCards } from './achievementsModel.js';
import { attachSwipeAway } from './swipeAway.js';
import { profilePortrait } from './profilePage.js';
import { onAchievementsUnlocked } from '../engine/AchievementStore.js';
import { onProfileNews } from '../engine/Profiles.js';

export const TOAST_HOLD_MS = 4200;
export const TOAST_LEAVE_MS = 260;
export const TOAST_MAX_SHOWN = 3;
/** How often a waiting card looks again while a story card holds the screen. */
export const TOAST_RETRY_MS = 250;
export const TOAST_SFX = 'sfx_chime';

function defaultHost() {
  return document.getElementById('game-wrapper') || document.body;
}

/**
 * Start listening. Returns the uninstall (tests; the game keeps it for good).
 * @param {object} [options]
 * @param {() => object|null} [options.gameGetter]  the Phaser game (settings, audio)
 * @param {() => HTMLElement} [options.host]
 * @param {(fn: Function, ms: number) => any} [options.setTimer]
 */
export function installAchievementToasts({
  gameGetter = () => globalThis.window?.__emblemRogueGame || null,
  host = defaultHost,
  setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
} = {}) {
  const waiting = [];
  let shown = 0;
  let stack = null;

  const registry = () => gameGetter()?.registry || null;
  const reducedMotion = () => {
    try {
      return Boolean(registry()?.get?.('settings')?.getReduceMotion?.());
    } catch {
      return false;
    }
  };
  const chime = () => {
    try {
      registry()?.get?.('audio')?.playSFX?.(TOAST_SFX);
    } catch {
      /* sound is decoration */
    }
  };
  const stackEl = () => {
    if (stack?.isConnected) return stack;
    stack = element('div', null, 'ach-toasts');
    stack.setAttribute('role', 'status');
    stack.setAttribute('aria-live', 'polite');
    host().append(stack);
    return stack;
  };

  const battleEnding = () => {
    try {
      const battle = gameGetter()?.scene?.getScene?.('Battle');
      return battle?.battleState === 'BATTLE_END' && Boolean(battle.scene?.isActive?.());
    } catch {
      return false;
    }
  };
  const storyCardUp = () =>
    battleEnding() ||
    [...(host().querySelectorAll?.('.ce-story-layer') || [])].some(
      (layer) => !layer.classList.contains('is-leaving'),
    );
  let retrying = false;
  const retryIn = (ms) => {
    if (retrying) return;
    retrying = true;
    setTimer(() => {
      retrying = false;
      showNext();
    }, ms);
  };

  const showNext = () => {
    if (waiting.length && storyCardUp()) {
      retryIn(TOAST_RETRY_MS);
      return;
    }
    if (waiting.some((card) => card.chime)) chime();
    for (const card of waiting) card.chime = false;
    while (shown < TOAST_MAX_SHOWN && waiting.length) {
      const card = waiting.shift();
      const parent = stackEl();
      parent.classList.toggle('is-still', reducedMotion());
      const toast = element('div', null, 'ach-toast');
      if (card.tier) toast.dataset.tier = card.tier;
      toast.dataset.kind = card.kind;
      if (card.id) toast.dataset.id = card.id;
      const text = element('div', null, 'ach-toast-text');
      text.append(
        element('span', card.heading, 'ach-toast-heading'),
        element('strong', card.name, 'ach-toast-name'),
        element('span', card.rule, 'ach-toast-rule'),
      );
      const picture = card.portrait
        ? profilePortrait(card.portrait, 'ach-toast-portrait')
        : achievementMedal(card.tier);
      toast.append(...[picture, text].filter(Boolean));
      parent.append(toast);
      shown++;
      present(toast);
    }
  };

  /** Hold a card on screen, then let it leave: by its own clock, or thrown off by a swipe. */
  const present = (toast) => {
    let pressed = false;
    let due = false;
    let leaving = false;
    const drop = () => {
      toast.remove();
      shown--;
      if (!stack?.childElementCount) stack?.remove();
      showNext();
    };
    const leave = () => {
      leaving = true;
      // A card once dragged carries inline styles that would hold off its exit animation.
      for (const property of ['animation', 'transition', 'transform']) toast.style[property] = '';
      toast.classList.add('is-leaving');
      setTimer(drop, reducedMotion() ? 0 : TOAST_LEAVE_MS);
    };
    attachSwipeAway(toast, {
      still: reducedMotion,
      onPress: () => {
        pressed = true;
      },
      onRelease: () => {
        pressed = false;
        if (due && !leaving) leave();
      },
      onSwipe: () => {
        if (leaving) return;
        leaving = true;
        setTimer(drop, reducedMotion() ? 0 : TOAST_LEAVE_MS);
      },
    });
    setTimer(() => {
      due = true;
      if (!pressed && !leaving) leave();
    }, TOAST_HOLD_MS);
  };

  const queue = (makeCards) => {
    try {
      const cards = makeCards();
      if (!cards.length) return;
      cards[0].chime = true;
      waiting.push(...cards);
      // Next task: the run's end settles its rewards just before it opens its card.
      retryIn(0);
    } catch (error) {
      console.warn('[Achievements] card skipped:', error?.message || error);
    }
  };
  const stops = [
    onAchievementsUnlocked((ids, { retro = false } = {}) =>
      queue(() => unlockCards(ids, { retro })),
    ),
    onProfileNews((news) =>
      queue(() =>
        news.map(({ portrait, name, text, count }) => ({
          kind: 'profile',
          portrait,
          heading: 'Compendium',
          name,
          rule: `${text} · ${count}`,
        })),
      ),
    ),
  ];
  return () => stops.forEach((stop) => stop());
}
