// Nothing promises the player the Bard or Dawn Dance while no run can reach them
// (engine/ClosedContent.js), and Help states the rules as they are.
import { describe, expect, it, vi } from 'vitest';

vi.mock('phaser', () => ({ default: { Scene: class {} } }));

import { loadGameData } from './testData.js';
import { HOW_TO_PLAY_PAGES, helpTabsFor } from '../src/data/helpContent.js';
import { CompendiumOverlay } from '../src/ui/CompendiumOverlay.js';
import { isAchievementClosed, isClassClosed, isSkillClosed } from '../src/engine/ClosedContent.js';
import { achievementEntries } from '../src/engine/Achievements.js';
import { helpBlockText } from '../src/ui/helpBlocks.js';

const gameData = loadGameData();
const compendium = () =>
  new CompendiumOverlay({ registry: { get: () => null } }, gameData, () => {});
const helpText = helpTabsFor(gameData)
  .flatMap((tab) => tab.pages)
  .flatMap((page) => [page.title, ...page.lines.map(helpBlockText)])
  .join('\n');

describe('closed content', () => {
  it('a skill, and an achievement that needs it, is closed exactly when its classes are', () => {
    const scrolls = new Set(gameData.weapons.map((w) => w.skillId).filter(Boolean));
    const learners = (id) =>
      gameData.classes.filter((c) => (c.learnableSkills || []).some((s) => s.skillId === id));
    const outOfReach = gameData.skills.filter(
      ({ id }) =>
        !scrolls.has(id) &&
        learners(id).length > 0 &&
        learners(id).every((c) => isClassClosed(c.name)),
    );
    expect(gameData.skills.filter((s) => isSkillClosed(s.id))).toEqual(outOfReach);
    expect(outOfReach.map((s) => s.name)).toEqual(['Dawn Dance']);
    expect(achievementEntries().filter((e) => isAchievementClosed(e.id))).toEqual(
      achievementEntries().filter((e) => /Dawn Dance/.test(e.rule)),
    );
  });

  it('Help and the Compendium class pages name neither', () => {
    expect(helpText).not.toMatch(/\bBard\b|Dawn Dance/);
    expect(JSON.stringify(HOW_TO_PLAY_PAGES)).not.toMatch(/\bBard\b|Dawn Dance/);
    const shown = compendium()._shownClasses();
    expect(shown.map((c) => c.name)).toContain('Dancer');
    expect(shown.map((c) => c.name)).not.toContain('Bard');
    for (const cls of shown)
      expect(compendium()._entryLines('classes', cls).join('\n'), cls.name).not.toMatch(/\bBard\b/);
  });

  it('the Compendium leaves Dawn Dance out until a save has met it', () => {
    const page = compendium();
    const skillIds = () => {
      for (let tab = 0; ; tab++) {
        const ids = page._getItemsForTab(tab).map((entry) => entry.id);
        if (ids.includes('dance')) return ids;
      }
    };
    page._discoveryView = () => ({ isSkillSeen: () => false, isItemSeen: () => false });
    expect(skillIds()).not.toContain('goddess_dance');
    page._discoveryView = () => ({
      isSkillSeen: (s) => s.id === 'goddess_dance',
      isItemSeen: () => false,
    });
    expect(skillIds()).toContain('goddess_dance');
  });
});

describe('Help says what the rules do', () => {
  it('a Fort and a Throne heal the share their terrain gives', () => {
    for (const name of ['Fort', 'Throne']) {
      const share = helpText.match(new RegExp(`^${name} .*(Heals \\d+% HP)`, 'm'))[1];
      expect(gameData.terrain.find((t) => t.name === name).special).toContain(share);
    }
  });

  it('Tactical Advantage lists the bonuses it gives', () => {
    const { effects, description } = gameData.skills.find((s) => s.id === 'tactical_advantage');
    for (const [key, value] of Object.entries(effects))
      expect(description, key).toContain(`+${value}`);
  });
});
