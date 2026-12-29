import { describe, it, expect } from 'vitest';
import { HELP_TABS } from '../src/data/helpContent.js';
import { getEffectivenessMultiplier } from '../src/engine/Combat.js';
import { DARK_CLASSES } from '../src/utils/constants.js';

function getWeaponArtsHelpPage() {
  const armsTab = HELP_TABS.find((tab) => tab?.label === 'Arms');
  if (!armsTab) return null;
  return armsTab.pages?.find((page) => page?.title === 'Weapon Arts') || null;
}

describe('Weapon Arts help content', () => {
  it('includes discovery path from battle action menu', () => {
    const page = getWeaponArtsHelpPage();
    expect(page).toBeTruthy();
    const lines = (page?.lines || []).map((line) => line?.text || '');
    expect(lines).toContain('Attack -> Weapon Arts -> choose an art.');
  });

  it('clarifies proficiency requirements and unlock-source semantics', () => {
    const page = getWeaponArtsHelpPage();
    const lines = (page?.lines || []).map((line) =>
      [line.term, line.text].filter(Boolean).join(': '),
    );
    expect(lines).toContain('Status text shows why an art is unavailable.');
    expect(lines).toContain('Req Prof: Base proficiency for that weapon.');
    expect(lines).toContain('Req Mast: Mastery proficiency for that weapon.');
    expect(lines).toContain('Act unlocks apply during the current run.');
    expect(lines).toContain('Meta unlocks are active from run start.');
  });
});

// These bonuses are on no weapon card, so Help is the one place that tells them.
describe('Item Tags: who a weapon is strong against', () => {
  const told = (name) =>
    HELP_TABS.flatMap((tab) => tab.pages)
      .flatMap((page) => page.lines)
      .find((line) => line.term === name)?.text;

  it('names every foe that counts as Dark', () => {
    const text = told('x3 vs Dark');
    for (const name of DARK_CLASSES)
      expect(text, name).toContain(name.startsWith('Dragon') ? 'dragons' : name);
  });

  it('tells the bonus every bow and every Light tome has', () => {
    const flier = { moveType: 'Flying', className: 'Pegasus Knight' };
    expect(getEffectivenessMultiplier({ type: 'Bow' }, flier)).toBe(3);
    expect(told('Every bow')).toBe('Triple might against fliers.');
    for (const className of ['Zombie', 'Revenant']) {
      const foe = { moveType: 'Infantry', className };
      expect(getEffectivenessMultiplier({ type: 'Light' }, foe)).toBe(3);
      expect(told('Every Light tome')).toContain(className);
    }
  });
});
