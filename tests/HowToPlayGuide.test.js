// How to Play: four short pages of whole paragraphs (the UI polish review's item 10).
// Ways it can fail, one test each: a page loses its summary or paragraphs; a number in the
// prose drifts from the rule it describes; the touch wording or the desktop key leaks to the
// wrong input; the guide grows a search field or a one-tab strip; upright reading rejoins
// paragraphs that are already whole; the canvas fallback stops showing a page's words.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { HOW_TO_PLAY_PAGES, howToPlayParagraphText } from '../src/data/helpContent.js';
import { HowToPlayOverlay, howToPlayEntries } from '../src/ui/HowToPlayOverlay.js';
import { GAME_TITLE } from '../src/utils/gameIdentity.js';
import {
  DOUBLE_ATTACK_SPD_THRESHOLD,
  LOOT_CHOICES,
  MAX_ABILITIES,
  MAX_SKILLS,
  PROMOTION_MIN_LEVEL,
  WEAPON_TRIANGLE,
} from '../src/utils/constants.js';
import { DIFFICULTY_UNLOCKS } from '../src/engine/DifficultyEngine.js';
import { installFakeDom } from './helpers/fakeDom.js';
import { loadGameData } from './testData.js';

const prose = (page, key = 'text') => page.paragraphs.map((p) => p[key] ?? p.text).join(' ');
const page = (title) => HOW_TO_PLAY_PAGES.find((p) => p.title === title);
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six'];

describe('the guide reads as short paragraphs', () => {
  it('four pages, each with a summary and whole sentences', () => {
    expect(HOW_TO_PLAY_PAGES.map((p) => p.title)).toEqual([
      'The Run',
      'Combat Basics',
      'Getting Stronger',
      'Between Runs',
    ]);
    for (const p of HOW_TO_PLAY_PAGES) {
      expect(p.summary, p.title).toMatch(/\S/);
      expect(p.lines, p.title).toBeUndefined();
      expect(p.paragraphs.length, p.title).toBeGreaterThanOrEqual(4);
      for (const { lead, text, mobileText } of p.paragraphs) {
        // A lead is a few words that close with a stop: "The weapon triangle."
        if (lead) expect(lead, p.title).toMatch(/^[A-Z][^.]{2,24}\.$/);
        for (const t of [text, mobileText].filter(Boolean)) {
          expect(t, p.title).toMatch(/^[A-Z$]/);
          expect(t, p.title).toMatch(/[.!?)]$/);
          // Short enough to read on a phone in one look.
          expect(t.length, t).toBeLessThanOrEqual(330);
          expect(t, 'no canvas-era hard wraps').not.toMatch(/\n| {2}/);
        }
      }
    }
  });

  it('opens by naming the game', () => {
    expect(
      HOW_TO_PLAY_PAGES[0].paragraphs[0].text.startsWith(`${GAME_TITLE} is a tactical RPG`),
    ).toBe(true);
  });

  it("its numbers are the rules' numbers", () => {
    const combat = prose(page('Combat Basics'));
    const { hit, damage } = WEAPON_TRIANGLE.advantage;
    expect(combat).toContain(`+${hit} Hit and +${damage} damage`);
    for (const [winner, loser] of Object.entries(WEAPON_TRIANGLE.matchups))
      expect(combat.toLowerCase()).toContain(`${winner}s beat ${loser}s`.toLowerCase());
    expect(combat).toContain(`With ${DOUBLE_ATTACK_SPD_THRESHOLD} more than your foe`);

    const stronger = prose(page('Getting Stronger'));
    expect(stronger).toContain(`From level ${PROMOTION_MIN_LEVEL}`);
    expect(stronger).toContain(`up to ${MAX_SKILLS} skills and ${MAX_ABILITIES} abilities`);
    expect(stronger).toContain(`one of ${WORDS[LOOT_CHOICES]} reward cards`);

    const modes = loadGameData().difficulty.modes;
    const labels = Object.fromEntries(Object.entries(modes).map(([id, d]) => [id, d.label]));
    expect(DIFFICULTY_UNLOCKS.dusk.reason).toBe(`Win on ${labels.normal} to unlock`);
    expect(DIFFICULTY_UNLOCKS.hard.reason).toBe(`Win on ${labels.dusk} to unlock`);
    expect(prose(page('Between Runs'))).toContain(
      `Win on ${labels.normal} to unlock ${labels.dusk}, then ${labels.hard} and ${labels.lunatic}.`,
    );
  });

  it('the Danger paragraph names the key or the button, and the status staff edge', () => {
    const combat = page('Combat Basics');
    const danger = combat.paragraphs.find((p) => p.lead === 'Danger.');
    expect(danger.text).toMatch(/^Press D /);
    expect(danger.mobileText).toMatch(/^Tap Danger /);
    for (const t of [danger.text, danger.mobileText])
      expect(t).toMatch(/purple edge marks a status staff/i);
  });
});

describe('the guide on screen', () => {
  afterEach(() => vi.unstubAllGlobals());

  function domScene({ mobile = false } = {}) {
    const dom = installFakeDom(vi);
    dom.doc.documentElement = dom.doc.createElement('html');
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const handlers = {};
    const scene = {
      isMobileInput: mobile,
      registry: { get: () => null },
      events: {
        once: (name, fn) => (handlers[name] = fn),
        on: () => {},
        off: (name) => delete handlers[name],
      },
    };
    return { dom, scene };
  }

  it('entries carry the summary and whole paragraphs, worded for the input in use', () => {
    const desk = howToPlayEntries({ isMobileInput: false });
    const touch = howToPlayEntries({ isMobileInput: true });
    expect(desk.map((e) => e.summary)).toEqual(HOW_TO_PLAY_PAGES.map((p) => p.summary));
    expect(desk.every((e) => e.prose === true)).toBe(true);
    const deskText = desk.flatMap((e) => e.lines).join(' ');
    const touchText = touch.flatMap((e) => e.lines).join(' ');
    expect(deskText).toContain('Press D');
    expect(deskText).toContain('Press R');
    expect(deskText).not.toContain('Tap Danger');
    expect(touchText).toContain('Tap Danger');
    expect(touchText).toContain('Tap Rewind');
    expect(touchText).not.toContain('Press D');
    expect(desk[0].lines).toEqual(HOW_TO_PLAY_PAGES[0].paragraphs.map((p) => p.text));
    expect(desk[1].leads).toEqual(HOW_TO_PLAY_PAGES[1].paragraphs.map((p) => p.lead ?? null));
  });

  it('opens with no search field and no one-tab strip, four rows with their summaries', () => {
    const { scene } = domScene();
    const overlay = new HowToPlayOverlay(scene, vi.fn());
    overlay.show();
    const root = overlay.domMenu.surface.root;
    expect(root.querySelectorAll('input')).toHaveLength(0);
    expect(root.querySelectorAll('nav')).toHaveLength(0);
    const rows = root.querySelectorAll('.re-row');
    expect(rows.map((r) => r.querySelector('strong').textContent)).toEqual(
      HOW_TO_PLAY_PAGES.map((p) => p.title),
    );
    expect(rows.map((r) => r.querySelector('small').textContent)).toEqual(
      HOW_TO_PLAY_PAGES.map((p) => p.summary),
    );
    // The '/' key has no field to jump to, and does not throw.
    expect(overlay.domMenu.surface.onKey({ key: '/' })).toBe(false);
    overlay.hide();
  });

  it('upright, a page shows its paragraphs exactly as written', () => {
    const { dom, scene } = domScene({ mobile: true });
    dom.doc.documentElement.classList.add('portrait-ui');
    vi.stubGlobal('matchMedia', (q) => ({ matches: q === '(orientation: portrait)' }));
    const overlay = new HowToPlayOverlay(scene, vi.fn());
    overlay.show();
    const menu = overlay.domMenu;
    menu.openEntry(1);
    const shown = menu.detail.querySelectorAll('p').map((p) => p.textContent);
    expect(shown).toEqual(
      HOW_TO_PLAY_PAGES[1].paragraphs.map((p) => howToPlayParagraphText(p, true)),
    );
    // Each lead is its own bold run at the head of its paragraph.
    expect(menu.detail.querySelectorAll('strong.re-lead').map((b) => b.textContent)).toEqual(
      HOW_TO_PLAY_PAGES[1].paragraphs.map((p) => p.lead).filter(Boolean),
    );
    overlay.hide();
  });

  it('upright, an entry marked as prose is never rejoined; canvas-era lines still are', async () => {
    const { dom, scene } = domScene({ mobile: true });
    dom.doc.documentElement.classList.add('portrait-ui');
    vi.stubGlobal('matchMedia', (q) => ({ matches: q === '(orientation: portrait)' }));
    const { ReferenceMenu } = await import('../src/ui/ReferenceMenu.js');
    const lines = ['A paragraph that ends without a stop', 'and one that opens in lowercase.'];
    const shownFor = (entry) => {
      const menu = new ReferenceMenu(
        scene,
        'Guide',
        [{ label: 'One' }],
        () => [entry],
        () => {},
      );
      const shown = menu.detail.querySelectorAll('p').map((p) => p.textContent);
      menu.destroy();
      return shown;
    };
    expect(shownFor({ name: 'Prose', lines, prose: true })).toEqual(lines);
    expect(shownFor({ name: 'Old', lines })).toEqual([lines.join(' ')]);
  });

  it('the other reference menus keep their search and category strip', async () => {
    const { scene } = domScene();
    const { ReferenceMenu } = await import('../src/ui/ReferenceMenu.js');
    const menu = new ReferenceMenu(
      scene,
      'Help',
      [{ label: 'Rules' }, { label: 'Meta' }],
      () => [{ name: 'Par', lines: ['Target turns.'] }],
      () => {},
    );
    expect(menu.surface.root.querySelectorAll('input')).toHaveLength(1);
    expect(menu.surface.root.querySelectorAll('nav')).toHaveLength(1);
    menu.setQuery('par');
    expect(menu.input.value).toBe('par');
    menu.destroy();
  });
});

describe('the canvas fallback (no page to draw on)', () => {
  it('pages through the paragraphs, wrapped to the panel', () => {
    const texts = [];
    const obj = () => {
      const o = {
        height: 30,
        setDepth: () => o,
        setInteractive: () => o,
        setStrokeStyle: () => o,
        setOrigin: () => o,
        setColor: () => o,
        on: () => o,
        destroy: () => {},
        lineStyle: () => o,
        beginPath: () => o,
        moveTo: () => o,
        lineTo: () => o,
        strokePath: () => o,
      };
      return o;
    };
    const scene = {
      isMobileInput: false,
      cameras: { main: { centerX: 320, centerY: 240 } },
      add: {
        rectangle: obj,
        graphics: obj,
        text: (x, y, text, style) => {
          const o = obj();
          texts.push({ y, text, style });
          return o;
        },
      },
    };
    const overlay = new HowToPlayOverlay(scene, vi.fn());
    overlay._draw();
    const page0 = HOW_TO_PLAY_PAGES[0].paragraphs.map((p) => howToPlayParagraphText(p));
    const drawn = texts.filter((t) => page0.includes(t.text));
    expect(drawn.map((t) => t.text)).toEqual(page0);
    for (const t of drawn) expect(t.style.wordWrap.width).toBeGreaterThan(400);
    // Each paragraph sits below the one before it.
    for (let i = 1; i < drawn.length; i++) expect(drawn[i].y).toBeGreaterThan(drawn[i - 1].y);
  });
});
