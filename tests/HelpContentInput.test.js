import { describe, it, expect } from 'vitest';
import { HELP_TABS } from '../src/data/helpContent.js';

const inputTab = HELP_TABS.find((tab) => tab?.label === 'Input');

describe('Input (controls) help content', () => {
  it('has an Input tab with a gamepad page and a keyboard/mouse page', () => {
    expect(inputTab).toBeTruthy();
    const titles = (inputTab.pages || []).map((page) => page?.title);
    expect(titles).toEqual(['Gamepad Controls', 'Keyboard & Mouse']);
  });

  it('documents every gamepad verb wired in InputActions', () => {
    const rows = inputTab.pages[0].lines;
    const bindings = rows.filter((line) => line.kind === 'term').map((line) => line.term);
    // One entry per binding in src/utils/InputActions.js
    expect(bindings).toEqual(['D-Pad/Stick', 'A', 'B', 'X', 'Y', 'LB / RB', 'LT', 'Start']);
    // Verb mapping over letters: warn about the Nintendo A/B swap
    expect(rows.map((line) => line.text).join(' ')).toContain('Nintendo');
  });

  it('documents every battle keyboard shortcut bound in BattleScene', () => {
    const terms = inputTab.pages[1].lines.map((line) => line.term);
    // One entry per keyboard.on('keydown-*') gameplay binding in BattleScene
    for (const key of ['ESC', 'E', 'D', 'O', 'V', 'W', 'R', 'Left/Right', 'Right click']) {
      expect(terms).toContain(key);
    }
  });

  it('is searchable via controls/gamepad tags', () => {
    expect(inputTab.tags).toEqual(expect.arrayContaining(['controls', 'gamepad', 'keyboard']));
  });
});

// The screen wraps and aligns (ui/helpBlocks.js): text broken or padded by hand shows as
// ragged columns and sentences cut in two, on every screen width.
it('no help page lines text up by hand or breaks a sentence in two', () => {
  for (const tab of HELP_TABS) {
    for (const page of tab.pages) {
      const where = `${tab.label}: ${page.title}`;
      for (const line of page.lines) {
        for (const text of [line.term, line.text, line.mobileText, ...(line.cells || [])]) {
          if (!text) continue;
          expect(text, where).not.toMatch(/^\s|\s\s|\s$|^-{3}/);
        }
        // Generated pages (Adv) space their blocks with empty lines.
        if (tab.label !== 'Adv') expect(line.text || line.cells, where).toBeTruthy();
      }
      // A line that stops mid-clause and one that picks it up were once one sentence.
      page.lines.forEach((line, i) => {
        const next = page.lines[i + 1];
        if (line.kind || next?.kind || !line.text || !next?.text) return;
        expect(/[,;]$/.test(line.text) || /^[a-z]/.test(next.text), `${where}: ${line.text}`).toBe(
          false,
        );
      });
      // Every row of a table has its headings' columns.
      const tables = page.lines.filter((line) => line.cells);
      for (const row of tables) expect(row.cells, where).toHaveLength(tables[0].cells.length);
    }
  }
});

it('the help speaks of the game in its own words', () => {
  const text = HELP_TABS.flatMap((tab) => tab.pages)
    .flatMap((page) => page.lines)
    .flatMap((line) => [line.text, line.mobileText])
    .join('\n');
  // The button is "Rewind" and the run switch is "Army upgrades: Off".
  expect(text).not.toMatch(/restore costs|\(restore:|meta disabled/i);
  expect(text).toContain('Army upgrades: Off');
});
