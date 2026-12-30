// One name, one thing. Skills, arts, mastery perks, traits, affixes, blessings, upgrades
// and the rest are named in a dozen files, and the player meets them on the same few
// screens. The Lord's mastery bonus was once "Resolve", the same word as Voss's skill and
// a bar of the run grade, each with its own effect (2026-12-29). The ways this comes back,
// each caught below:
//   - a new entry takes a name already used for something with another effect, in another
//     data file or under another spelling ("Shield Wall" / "Shieldwall");
//   - a rename leaves the old name in the help pages, the stat help or an upgrade's text;
//   - a battle map ships under its working title, which the player reads on the map.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadGameData } from './testData.js';
import { GRADE_BARS } from '../src/engine/RunGrade.js';
import { HELP_TABS } from '../src/data/helpContent.js';
import { GENERATED_HELP_TABS } from '../src/data/generated/mechanicsHelp.js';
import { ITEM_RENAMES } from '../src/engine/ItemNameMigration.js';
import { placesOf } from '../src/engine/PlaceNames.js';
import { relocatePrompt } from '../src/engine/StaffRelocation.js';

const data = loadGameData();
const achievements = JSON.parse(readFileSync('data/achievements.json', 'utf8')).achievements;

// Letters and digits only, so spacing, case and hyphens never hide a clash.
const key = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '');

const named = [];
const add = (kind, list, nameOf = (x) => x.name) => {
  const before = named.length;
  for (const entry of list)
    named.push({ kind, id: entry.id ?? nameOf(entry), name: nameOf(entry) });
  if (named.length === before) throw new Error(`no ${kind} found: has its data moved?`);
};
add('skill', data.skills);
add('weapon art', data.weaponArts.arts);
add('class', data.classes);
add(
  'mastery perk',
  data.classes.filter((c) => c.masteryPerk),
  (c) => c.masteryPerk.name,
);
add('trait', data.traits);
add('mark', data.marks);
add('affix', data.affixes.affixes);
add('imbue', Object.values(data.imbues.imbues));
// A retired card (weight 0) is hidden; it stays only so old saves load.
add(
  'blessing',
  data.blessings.blessings.filter((b) => b.weight > 0),
);
add('gift', data.blessings.gifts.list);
add('burden', Object.values(data.events.burdens), (b) => b.label);
add('Knot', data.difficulty.omens.list);
add('upgrade', data.metaUpgrades);
add('grade bar', GRADE_BARS, (b) => b.label);
add('achievement', achievements);
add('item', data.weapons);
add('item', data.accessories);
add('item', data.consumables);
add('item', data.whetstones);
// The route map's places, and the kinds of map they stand on (the card shows both).
add('place', placesOf());
add(
  'battle map',
  Object.values(data.mapTemplates)
    .flat()
    .filter((t) => t?.id && t.name),
);

// The same name on purpose: both sides are one thing, or one is a nod to the other.
const SAME_ON_PURPOSE = {
  unfathomed: 'the achievement for felling the Entity is named for its skill',
};
const isUnlockOf = (upgrade, skill) => upgrade.id === `unlock_${skill.id}`;

function clashes(entries) {
  const byKey = new Map();
  for (const e of entries) byKey.set(key(e.name), [...(byKey.get(key(e.name)) || []), e]);
  const found = [];
  for (const [k, group] of byKey) {
    if (group.length < 2 || SAME_ON_PURPOSE[k]) continue;
    // An upgrade that unlocks a skill carries the skill's name.
    const skill = group.find((e) => e.kind === 'skill');
    const rest = skill
      ? group.filter((e) => e !== skill && !(e.kind === 'upgrade' && isUnlockOf(e, skill)))
      : group;
    if (skill && rest.length === 0) continue;
    found.push(group.map((e) => `${e.kind} "${e.name}" (${e.id})`).join(' = '));
  }
  return found;
}

describe('one name, one thing', () => {
  it('no two different effects share a name', () => {
    expect(clashes(named)).toEqual([]);
  });

  it('sees the clashes that shipped, whatever the spelling', () => {
    const shipped = [
      { kind: 'mastery perk', id: 'Lord', name: 'Resolve' },
      { kind: 'grade bar', id: 'resolve', name: 'Resolve' },
      { kind: 'blessing', id: 'shield_wall', name: 'Shield Wall' },
      { kind: 'upgrade', id: 'deploy_limit', name: 'Tactical Advantage' },
      { kind: 'affix', id: 'berserker', name: 'Berserker' },
    ];
    for (const old of shipped) expect(clashes([...named, old]), old.name).toHaveLength(1);
  });

  it('every exception is still needed', () => {
    for (const k of Object.keys(SAME_ON_PURPOSE))
      expect(named.filter((e) => key(e.name) === k).length, k).toBeGreaterThan(1);
  });
});

describe('text the player reads uses the names things have now', () => {
  // Old item names that are also plain words (Restore, Mend, Boots) can't be told from prose.
  const oldItems = Object.keys(ITEM_RENAMES).filter((n) => /\s/.test(n));
  const RETIRED = [...oldItems, 'Crit+15', 'Random Legendary', 'Vulnerary', 'Master Seal'];
  const texts = {
    help: JSON.stringify([HELP_TABS, GENERATED_HELP_TABS]),
    'stat help': readFileSync('src/ui/statReference.js', 'utf8'),
    upgrades: data.metaUpgrades.map((u) => u.description).join('\n'),
    blessings: data.blessings.blessings.map((b) => b.description).join('\n'),
    skills: data.skills.map((s) => s.description).join('\n'),
    arts: data.weaponArts.arts.map((a) => a.description).join('\n'),
  };

  it('no retired item, skill or feature name', () => {
    expect(oldItems.length).toBeGreaterThan(20);
    const found = [];
    for (const [where, text] of Object.entries(texts))
      for (const old of RETIRED) if (text.includes(old)) found.push(`${where}: ${old}`);
    expect(found).toEqual([]);
  });

  it('the relocation staves and the Keen weapons go by name, not by their old ones', () => {
    // "Warp to a free tile" is the verb; "Warp:" or "(Warp" was the staff.
    for (const [where, text] of Object.entries(texts))
      expect(text.match(/\bRescue\b|\bWarp\b(?! to)|\bKiller\b/g), where).toBeNull();
    for (const name of ['Deliverance Staff', 'Fold Staff']) {
      const staff = data.weapons.find((w) => w.name === name);
      expect(relocatePrompt(staff, { name: 'Sera' })).toMatch(/^Tap a green ally/);
    }
  });
});

describe('battle maps', () => {
  it('none is shown under a working title', () => {
    const maps = Object.values(data.mapTemplates)
      .flat()
      .filter((t) => t?.id && t.name);
    expect(maps.length).toBeGreaterThan(25);
    for (const map of maps)
      expect(map.name, map.id).not.toMatch(/\b(boss|intent|test|dev|template)\b/i);
  });
});
