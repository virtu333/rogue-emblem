// Help's search: every category at once, the matched words marked, and what was being read
// back in place when the search is cleared.
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { HelpOverlay } from '../src/ui/HelpOverlay.js';
import { HELP_TABS } from '../src/data/helpContent.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { installMenuDom, menuScene, press } from './helpers/menuDom.js';

let dom, overlay, menu;
beforeEach(() => {
  _resetInputFocus();
  dom = installMenuDom(vi);
  overlay = new HelpOverlay(menuScene(), vi.fn(), { descent: { enabled: true } });
  overlay.show();
  menu = overlay.domMenu;
});
afterEach(() => {
  overlay.hide();
  _resetInputFocus();
  vi.unstubAllGlobals();
});

/** Type into the search field, as the input event reports it. */
function type(text) {
  menu.input.value = text;
  menu.input.dispatchEvent(new dom.FakeEvent('input'));
}
const rows = () => menu.list.querySelectorAll('.re-row');
const root = () => menu.surface.root;

describe('HelpOverlay search', () => {
  it('"Par:" finds pages in any category, shows the first and marks the matched words', () => {
    type('Par:');
    expect(rows().length).toBeGreaterThan(0);
    const shown = menu.detail.querySelectorAll('p').map((p) => p.textContent);
    expect(shown.some((line) => line.includes('Par: target turns'))).toBe(true);
    const marks = menu.detail.querySelectorAll('mark').map((m) => m.textContent.toLowerCase());
    expect(marks.length).toBeGreaterThan(0);
    expect(new Set(marks)).toEqual(new Set(['par:']));
    // A hit says which category it is in.
    const labels = HELP_TABS.map((t) => t.label);
    for (const row of rows())
      expect(labels.some((l) => row.querySelector('small').textContent.startsWith(l))).toBe(true);
  });

  it('says when nothing matches', () => {
    type('zzzz_no_result_term');
    expect(rows()).toHaveLength(0);
    expect(menu.detail.textContent).toBe('No matching help entries.');
  });

  it('choosing a category after a search leaves the search', () => {
    type('Par');
    press(root(), HELP_TABS[1].label);
    expect(menu.input.value).toBe('');
    expect(rows().map((r) => r.querySelector('strong').textContent)).toEqual(
      HELP_TABS[1].pages.map((p) => p.title),
    );
    expect(menu.detail.querySelector('h3').textContent).toBe(HELP_TABS[1].pages[0].title);
  });

  it('clearing the search goes back to the page that was open', () => {
    const tab = HELP_TABS.findIndex((t) => t.pages.length > 1);
    press(root(), HELP_TABS[tab].label);
    rows()[1].click();
    const reading = HELP_TABS[tab].pages[1].title;
    expect(menu.detail.querySelector('h3').textContent).toBe(reading);
    type('zzzz_no_result_term');
    type('');
    expect(menu.detail.querySelector('h3').textContent).toBe(reading);
  });

  it("'/' jumps to the field, and typing there never moves the list", () => {
    root().querySelector('button').focus();
    const slash = dom.key('/');
    expect(slash.defaultPrevented).toBe(true);
    expect(dom.doc.activeElement).toBe(menu.input);
    dom.key('ArrowDown');
    expect(dom.doc.activeElement).toBe(menu.input);
    expect(overlay.visible).toBe(true);
  });
});
