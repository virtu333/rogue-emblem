// The Compendium's "???" pages: every thing not met yet says a riddle and where to look, and
// neither names the thing, sends the player to a wrong place, nor tells what the last battle
// holds (data/compendiumHints.js, ui/compendiumHintModel.js).
import { describe, expect, it } from 'vitest';
import { loadGameData } from './testData.js';
import {
  DEED_HINTS,
  ITEM_PLACES,
  ITEM_RIDDLES,
  OUT_OF_PRINT,
  SKILL_PLACES,
  SKILL_RIDDLES,
} from '../src/data/compendiumHints.js';
import { isSkillClosed } from '../src/engine/ClosedContent.js';
import { getImbueStoneItems } from '../src/engine/ImbueSystem.js';
import { deedMysteryDetail, itemSources, mysteryDetail } from '../src/ui/compendiumHintModel.js';
import { detailLines } from '../src/ui/referenceDetailModel.js';

const data = loadGameData();
const weapons = data.weapons.filter((w) => !OUT_OF_PRINT.includes(w.name));
const things = [
  ...weapons,
  ...data.consumables,
  ...data.accessories.filter((a) => !a.retired),
  ...data.whetstones,
  ...getImbueStoneItems(data.imbues),
];
const skills = data.skills.filter((s) => !isSkillClosed(s.id));
const partOf = (detail, kind) => detail.parts.filter((p) => p.kind === kind);
const riddleOf = (detail) => partOf(detail, 'lore')[0]?.text;
const weapon = (name) => data.weapons.find((w) => w.name === name);
const page = (item, options) => mysteryDetail('weapons', item, data, options);
const skillPage = (id, options) =>
  mysteryDetail(
    'skills',
    data.skills.find((s) => s.id === id),
    data,
    options,
  );
const everyone = { metLord: () => true };

// Words that say a kind of thing, which the page shows anyway.
const KINDS = new Set(
  'blade lance spear bow axe sword scroll staff light ring stone cloak band charm arrow shot thrust cut strike with that this after down over under for the and one end step wood'.split(
    ' ',
  ),
);
/** Words of `text` that give `name` away: a shared word, or a piece of a compound name. */
function giveaways(name, text) {
  const squashed = name.toLowerCase().replace(/[^a-z]/g, '');
  const nameWords = name.toLowerCase().match(/[a-z]+/g);
  return (text.toLowerCase().match(/[a-z]{4,}/g) || []).filter(
    (word) =>
      !KINDS.has(word) &&
      (squashed.includes(word) ||
        nameWords.some((n) => n.length >= 5 && !KINDS.has(n) && word.startsWith(n))),
  );
}

/** Is `name` said whole? ("Every Dancer" does not say "Dance".) */
const says = (detail, name) =>
  detailLines(detail)
    .join(' ')
    .split(/[^\w']+/)
    .join(' ')
    .match(new RegExp(`(^| )${name}( |$)`)) !== null;

describe('a mystery page', () => {
  it('has a riddle and a place for every item, and neither says its name', () => {
    for (const item of things) {
      const detail = page(item);
      expect(riddleOf(detail), item.name).toBeTruthy();
      expect(partOf(detail, 'fact'), item.name).toHaveLength(1);
      expect(giveaways(item.name, riddleOf(detail)), item.name).toEqual([]);
      expect(says(detail, item.name), item.name).toBe(false);
    }
  });

  it('has a riddle and a place for every skill, and neither says its name', () => {
    // A retired skill (skills.json `retired`) has no place: its page shows only once met.
    for (const skill of skills.filter((s) => s.retired !== true)) {
      const detail = skillPage(skill.id);
      expect(riddleOf(detail), skill.id).toBeTruthy();
      expect(partOf(detail, 'fact').length, skill.id).toBeGreaterThan(0);
      expect(giveaways(skill.name, riddleOf(detail)), skill.id).toEqual([]);
      expect(says(detail, skill.name), skill.id).toBe(false);
    }
  });

  it('has a riddle and a way for every deed, with the numbers of its condition', () => {
    for (const deed of data.deeds.deeds) {
      const detail = deedMysteryDetail(deed);
      expect(giveaways(deed.name, riddleOf(detail)), deed.id).toEqual([]);
      const [how] = partOf(detail, 'fact');
      expect(how.text, deed.id).not.toMatch(/[{}]|undefined/);
      expect(how.text, deed.id).not.toContain(deed.name);
      const conditions = deed.condition.of || [deed.condition];
      // "a boss", "a comrade", "to 1 HP": a count of one needs no number.
      for (const { min } of conditions.filter((c) => c.min > 1))
        expect(how.text.match(/\d+/g), deed.id).toContain(String(min));
    }
  });

  it('keeps to the style guide: short, one line, no double quotes', () => {
    const riddles = [
      ...Object.values(ITEM_RIDDLES),
      ...Object.values(SKILL_RIDDLES),
      ...Object.values(DEED_HINTS).flatMap((h) => h.riddle || []),
    ];
    for (const line of riddles) {
      expect(line.length, line).toBeLessThanOrEqual(85);
      expect(line, line).not.toMatch(/["\n]/);
      // The closing twists that made a hundred lines sound like one narrator.
      expect(line, line).not.toMatch(
        /\bneither\b|don't ask|do not ask|(does|is) not [^.]*\. (It|They)\b/i,
      );
    }
    expect(new Set(riddles).size).toBe(riddles.length);
  });

  it('names only things that exist', () => {
    const itemNames = new Set([...data.weapons, ...things].map((i) => i.name));
    for (const name of [...Object.keys(ITEM_RIDDLES), ...Object.keys(ITEM_PLACES), ...OUT_OF_PRINT])
      expect(itemNames.has(name), name).toBe(true);
    const skillIds = new Set(data.skills.map((s) => s.id));
    for (const id of [...Object.keys(SKILL_RIDDLES), ...Object.keys(SKILL_PLACES)])
      expect(skillIds.has(id), id).toBe(true);
    const deedIds = data.deeds.deeds.map((d) => d.id).sort();
    expect(Object.keys(DEED_HINTS).sort()).toEqual(deedIds);
  });

  it('tells nothing of the last battle', () => {
    const all = [
      ...things.map((i) => page(i, everyone)),
      ...skills.map((s) => skillPage(s.id, everyone)),
      ...data.deeds.deeds.map((d) => deedMysteryDetail(d)),
    ]
      .flatMap(detailLines)
      .join('\n');
    expect(all).not.toMatch(/lieutenant|entity|sleeper|far side of the glass/i);
  });
});

describe('where to look', () => {
  it('follows the loot tables', () => {
    const [place] = partOf(page(weapon('Witchfire')), 'fact');
    expect(place).toMatchObject({
      label: 'Last seen',
      text: "From the imperial roads to the capital, on a shop's bookshelf, or in a fallen mage's satchel.",
    });
    expect(page(weapon('Witchfire')).meta).toEqual(['Acts II–IV']);
    // Move it to Act I alone and the page follows.
    const moved = structuredClone(data);
    for (const act of ['act2', 'act3', 'act4'])
      moved.lootTables[act].weapons = moved.lootTables[act].weapons.filter(
        (e) => (e.name ?? e) !== 'Witchfire',
      );
    moved.lootTables.act1.weapons.push('Witchfire');
    const after = mysteryDetail('weapons', weapon('Witchfire'), moved);
    expect(after.meta).toEqual(['Act I']);
    expect(partOf(after, 'fact')[0].text).toMatch(/^On the border, on a shop/);
  });

  it('never promises a shop for what no shop sells', () => {
    for (const name of ['Starfall', 'Canticle', 'Tallyblade'])
      expect(partOf(page(weapon(name)), 'fact')[0].text, name).toMatch(/No shop|only one/);
    for (const name of ['Mightroot', 'Swiftsoles'])
      expect(
        itemSources(
          data.consumables.find((c) => c.name === name),
          data,
        ).sold,
      ).toBe(false);
    for (const stone of data.whetstones) expect(itemSources(stone, data).sold).toBe(false);
  });

  it('an authored place is only for what no spoils or shop holds', () => {
    for (const name of Object.keys(ITEM_PLACES).filter((n) => n !== 'Gold Pouch'))
      expect(itemSources(weapon(name), data).acts, name).toEqual([]);
    for (const name of OUT_OF_PRINT) expect(itemSources(weapon(name), data).acts).toEqual([]);
  });

  it('sends a trophy hunter to its boss', () => {
    const detail = page(weapon('Treatybreaker'));
    expect(partOf(detail, 'fact')[0].text).toMatch(/^Beat the Warchief/);
    expect(detail.meta).toEqual(['Acts I–IV']);
    expect(page(weapon('Futuresold')).meta).toEqual(['Act IV']);
  });

  it('names a lord only once met', () => {
    const [rapier] = partOf(page(weapon('Rapier')), 'fact');
    expect(rapier.text).not.toContain('Edric');
    expect(partOf(page(weapon('Rapier'), everyone), 'fact')[0].text).toContain('Edric');
    const lords = data.lords.map((l) => l.name);
    for (const skill of skills)
      for (const { text } of partOf(skillPage(skill.id), 'fact'))
        expect(
          lords.some((name) => text.split(/\W+/).includes(name)),
          skill.id,
        ).toBe(false);
  });

  it('says who knows a skill and who teaches it', () => {
    expect(partOf(skillPage('vantage'), 'fact')).toEqual([
      { kind: 'fact', label: 'Learned by', text: 'A Myrmidon, at level 10.' },
      {
        kind: 'fact',
        label: 'Written on',
        text: 'A scroll. From the fens to the capital (Acts III–IV).',
      },
    ]);
    expect(partOf(skillPage('pavise'), 'fact').map((f) => f.label)).toEqual([
      'Known to',
      'Sworn by',
    ]);
    expect(partOf(skillPage('ride_down', everyone), 'fact').map((f) => f.text)).toEqual([
      'Rowan, by nature.',
      'A Paladin, at level 10.',
    ]);
  });
});
