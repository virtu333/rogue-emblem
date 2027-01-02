// What a "???" page of the Compendium says: a riddle for what the thing is and where to look
// for it (words: data/compendiumHints.js). Pure. Where a thing is found is read from the loot
// tables, the classes, the lords and the deeds, so a page can't send a player to the wrong
// place after a rebalance.
import {
  DEED_HINTS,
  ITEM_PLACES,
  ITEM_RIDDLES,
  OUT_OF_PRINT,
  SKILL_PLACES,
  SKILL_RIDDLES,
} from '../data/compendiumHints.js';
import { isClassClosed } from '../engine/ClosedContent.js';
import { bossActOf, isEpicWeapon } from '../engine/EpicWeapons.js';
import { actArtScrollPool } from '../engine/LootSystem.js';
import { getClassInnateSkills, parsePersonalSkillId } from '../engine/UnitManager.js';
import { romanNumeral } from '../utils/actNames.js';

// The final act's own shop and battles draw from Act IV's table, so four acts say it all.
const ACTS = ['act1', 'act2', 'act3', 'act4'];
const PLACES = {
  act1: { at: 'On the border', name: 'the border' },
  act2: { at: 'On the imperial roads', name: 'the imperial roads' },
  act3: { at: 'In the fens', name: 'the fens' },
  act4: { at: 'In the capital', name: 'the capital' },
};
// What a shop's shelves are filled from (LootSystem.generateShopInventory). The rest of an
// act's lists are won in battle only.
const SHOP_LISTS = ['weapons', 'healing', 'promotion', 'accessories', 'skillScroll'];
const SPOILS_LISTS = ['statBooster', 'forge', 'legendaryWeapon', 'epicWeapons'];

// Where a shop's wares and a battle's spoils turn up, by kind of thing.
const STALLS = {
  weapon: 'for sale in a shop, or left where a battle ended',
  Tome: "on a shop's bookshelf, or in a fallen mage's satchel",
  Light: "on a shop's bookshelf, or in a fallen cleric's satchel",
  Staff: 'propped in the corner of a shop, or left where a battle ended',
  Scroll: "rolled up in a shop, or in a fallen officer's case",
  Accessory: "in a shop's glass case, or among a battle's spoils",
  Consumable: "on a shop's shelf, or in the packs a battle leaves",
};

const names = (list) => (Array.isArray(list) ? list : []).map((e) => e?.name ?? e);
const fact = (label, text) => ({ kind: 'fact', label, text });
const listed = (list, word) =>
  list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} ${word} ${list.at(-1)}`;
const article = (word) => (/^[aeiou]/i.test(word) ? 'An' : 'A');

/** Nothing gives this any more; the Compendium lists it only once a save has met it. */
export const isOutOfPrint = (item) => OUT_OF_PRINT.includes(item?.name);

/** The acts whose spoils or shops hold `item`, and whether a shop does. */
export function itemSources(item, gameData) {
  const { lootTables = {}, weapons = [], weaponArts } = gameData || {};
  let sold = false;
  const acts = ACTS.filter((act) => {
    const table = lootTables[act];
    if (!table) return false;
    const shelved =
      SHOP_LISTS.some(
        (key) => !names(table.lootOnly).includes(key) && names(table[key]).includes(item.name),
      ) || actArtScrollPool(table, weapons, weaponArts?.arts).includes(item.name);
    if (shelved && item.price > 0) sold = true;
    return (
      shelved ||
      [...SPOILS_LISTS, ...names(table.lootOnly)].some((key) =>
        names(table[key]).includes(item.name),
      )
    );
  });
  return { acts, sold };
}

/** "Act III", "Acts I–II" ('' for none). The loot tables' acts always run on without a gap. */
export function actSpan(acts) {
  if (!acts.length) return '';
  const [first, last] = [acts[0], acts.at(-1)].map((act) => romanNumeral(ACTS.indexOf(act) + 1));
  return first === last ? `Act ${first}` : `Acts ${first}–${last}`;
}

function placeSpan(acts) {
  if (acts.length === ACTS.length) return 'Anywhere the army marches';
  if (acts.length === 1) return PLACES[acts[0]].at;
  return `From ${PLACES[acts[0]].name} to ${PLACES[acts.at(-1)].name}`;
}

/** Where an item is found: `{ text, meta }`, or null where nothing says. */
function itemPlace(item, gameData, metLord) {
  const authored = ITEM_PLACES[item.name];
  if (authored) return authored;
  if (item.signatureOf)
    return {
      text: metLord(item.signatureOf)
        ? `Made for ${item.signatureOf}'s hand. Deadly Arsenal, at Home Base, arms a commander with it.`
        : "Made for one lord's hand. You have not met them.",
    };
  if (item.trophyOf) {
    const boss = item.trophyOf.replace(/^The /, '');
    const from = ACTS.slice(ACTS.indexOf(bossActOf(item.trophyOf, gameData?.enemies)));
    return {
      text: `Beat the ${boss}, and it may surface among the spoils after. There is only one.`,
      meta: actSpan(from),
    };
  }
  const { acts, sold } = itemSources(item, gameData);
  if (!acts.length) return null;
  let how = 'in the packs a battle leaves. No shop sells it.';
  if (sold) how = `${STALLS[item.type] || STALLS.weapon}.`;
  else if (isEpicWeapon(item)) how = 'among the spoils, once in a long while. There is only one.';
  else if (item.tier === 'Legend') how = 'among the spoils, and rarely. No shop has ever had it.';
  return { text: `${placeSpan(acts)}, ${how}`, meta: actSpan(acts) };
}

/** Who knows a skill and where it is taught, the surest ways first, two at most. */
function skillPlaces(skill, gameData, metLord) {
  if (SKILL_PLACES[skill.id]) return [fact('Last seen', SKILL_PLACES[skill.id])];
  const { classes = [], lords = [], weapons = [], deeds } = gameData || {};
  const open = classes.filter((c) => !isClassClosed(c.name));
  const ways = [];
  // One learned at level 1 is as good as known from the start.
  const born = open
    .filter(
      (c) =>
        getClassInnateSkills(c.name, [skill]).length ||
        c.learnableSkills?.some((learn) => learn.skillId === skill.id && learn.level <= 1),
    )
    .map((c) => c.name);
  if (born.length) ways.push(fact('Known to', `Every ${listed(born, 'and')}.`));
  for (const lord of lords) {
    const byNature = parsePersonalSkillId(lord.personalSkill) === skill.id;
    if (!byNature && lord.personalSkillL20?.skillId !== skill.id) continue;
    const who = metLord(lord.name) ? lord.name : 'One lord you have not met';
    ways.push(fact('Known to', byNature ? `${who}, by nature.` : `${who}, in time (level 20).`));
  }
  const byLevel = new Map();
  for (const c of open)
    for (const { skillId, level } of c.learnableSkills || [])
      if (skillId === skill.id && level > 1)
        byLevel.set(level, [...(byLevel.get(level) || []), c.name]);
  for (const [level, who] of byLevel)
    ways.push(fact('Learned by', `${article(who[0])} ${listed(who, 'or')}, at level ${level}.`));
  const scroll = weapons.find((w) => w.skillId === skill.id && !isOutOfPrint(w));
  const { acts } = scroll ? itemSources(scroll, gameData) : { acts: [] };
  if (acts.length)
    ways.push(fact('Written on', `A scroll. ${placeSpan(acts)} (${actSpan(acts)}).`));
  if ((deeds?.deeds || []).some((deed) => deed.oathSkill === skill.id))
    ways.push(fact('Sworn by', 'One promoted with the right deed to their name.'));
  return ways.slice(0, 2);
}

/** What an item's page says of it: its own story, unless that says its name. */
const riddleOf = (item) => ITEM_RIDDLES[item.name] || item.lore;

/** A mystery page's parts, without the count of what is found (referenceDetailModel's shape). */
function mysteryParts(riddle, facts) {
  return [...(riddle ? [{ kind: 'lore', text: riddle }] : []), ...facts];
}

/**
 * The page of a thing not met yet, for the tab `key` (weapons, items or skills). `metLord`
 * says whether a lord may be named; `foundLine` closes the page.
 */
export function mysteryDetail(key, item, gameData, { metLord = () => false, foundLine = '' } = {}) {
  const count = foundLine ? [{ kind: 'note', text: foundLine }] : [];
  if (key === 'skills') {
    const scroll = (gameData?.weapons || []).find((w) => w.skillId === item.id);
    const riddle = SKILL_RIDDLES[item.id] || (scroll && riddleOf(scroll));
    return { parts: [...mysteryParts(riddle, skillPlaces(item, gameData, metLord)), ...count] };
  }
  const place = itemPlace(item, gameData, metLord);
  return {
    kicker: item.type || '',
    meta: place?.meta ? [place.meta] : [],
    parts: [
      ...mysteryParts(riddleOf(item), place ? [fact('Last seen', place.text)] : []),
      ...count,
    ],
  };
}

/** The numbers of a deed's condition, in order: what `{n}` and `{m}` stand for. */
function deedNumbers(condition) {
  const parts = condition?.type === 'all' ? condition.of : [condition];
  return (parts || []).map((part) => part?.min ?? part?.max);
}

/** The page of a deed nobody has done yet. */
export function deedMysteryDetail(deed, { foundLine = '' } = {}) {
  const hint = DEED_HINTS[deed.id];
  const [n, m] = deedNumbers(deed.condition);
  const how = (hint?.how || '').replace('{n}', n).replace('{m}', m);
  return {
    kicker: '★'.repeat(deed.prestige || 0),
    parts: [
      ...mysteryParts(hint?.riddle || deed.lore, how ? [fact('To earn it', how)] : []),
      ...(foundLine ? [{ kind: 'note', text: foundLine }] : []),
    ],
  };
}
