// The Roster's unit page header (rosterHeroModel.js says what it shows): the recruit card's
// look, so a unit reads the same in the draft and in the army. The portrait with its crest and
// idle map sprite, the kicker, the name in the ceremonial face, the class, level and HP with the
// EXP row and weapon marks; on the Stats tab the attributes with their growths, and Move. Other tabs
// draw it compact (no sprite, marks or stats), so identity stays in view without a large card
// repeated over every list. The hooks other code and specs read stay: `.mr-summary`, its h3
// (the name), `.mr-portrait`, `.mr-crest`, `.mr-epithet`, `.re-health`, `.re-xp-row`,
// `.mr-stats` with a dt and dd per stat.

import './rosterHero.css';
import { choiceSprite, weaponRow } from './choiceCards.js';
import { crestElement } from './crestArt.js';
import { weaponGlyph } from './growthGlyphs.js';
import { rosterHeroModel } from './rosterHeroModel.js';

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

/** The stats as `dl.mr-stats`: one row per stat, its label, value and growth (a bar and its %). */
export function heroStatList(rows) {
  const list = el('dl', null, 'mr-stats mr-hero-stats');
  if (!rows.some((row) => row.growth)) list.classList.add('is-plain');
  for (const row of rows) {
    const item = el('div', null, `mr-stat${row.best ? ' is-best' : ''}`);
    item.dataset.stat = row.stat;
    item.title = row.title;
    item.append(el('dt', row.name), el('dd', String(row.value)));
    if (row.growth) {
      const bar = el('span', null, 'mr-stat-bar');
      bar.setAttribute('aria-hidden', 'true');
      const fill = el('span', null, `mr-stat-fill is-${row.growth.tier}`);
      fill.style.setProperty('--mr-fill', row.growth.fill.toFixed(3));
      bar.append(fill);
      const growth = el('dd', `${row.growth.value}%`, 'mr-stat-growth');
      growth.setAttribute('aria-label', `${row.growth.value}% growth`);
      item.append(bar, growth);
    }
    list.append(item);
  }
  return list;
}

/** What the bars and the gold are, in one line; null when the list shows neither. */
function heroStatLegend(rows) {
  const line = el('p', null, 'mr-stat-legend');
  if (rows.some((row) => row.growth))
    line.append(el('span', 'chance to rise each level', 'mr-legend-growth'));
  if (rows.some((row) => row.best)) {
    const best = el('span');
    best.append(el('b', 'Gold'), ' best in the army');
    line.append(best);
  }
  return line.children.length ? line : null;
}

/**
 * The hero card. `portrait` is the sheet's portrait node (or null), `xpRow` its EXP row (null
 * for foes and NPCs), `badge` the health-bars badge text for a boss with stones, `epithet` the
 * unit's title. `compact` leaves out the sprite, the marks and the stats; `stats` adds the
 * stat list (the Stats tab).
 */
export function rosterHero({
  scene = null,
  unit,
  units = [],
  level,
  portrait = null,
  healthBar = null,
  xpRow = null,
  badge = '',
  epithet = '',
  epithetLabel = '',
  compact = false,
  stats = false,
  still = false,
}) {
  const model = rosterHeroModel(unit, { units, level });
  const hero = el('section', null, `mr-summary mr-hero${compact ? ' is-compact' : ''}`);
  if (still) hero.classList.add('is-still');

  const figure = el('span', null, 'mr-hero-figure');
  if (portrait) figure.append(portrait);
  else figure.classList.add('is-empty');
  const crest = crestElement(unit?.className, { className: 'mr-crest', label: true });
  if (crest) figure.append(crest);
  if (!compact) {
    const sprite = choiceSprite(scene, unit);
    if (sprite) figure.append(sprite);
  }
  hero.append(figure);

  const id = el('div', null, 'mr-hero-id');
  if (model.kicker.length) {
    const kicker = el('p', null, 'mr-hero-kicker');
    model.kicker.forEach((part, i) => kicker.append(el('span', i ? `· ${part}` : part)));
    id.append(kicker);
  }
  id.append(el('h3', model.name, 'mr-hero-name'));
  if (epithet) {
    const line = el('p', epithet, 're-epithet mr-epithet');
    if (epithetLabel) line.setAttribute('aria-label', epithetLabel);
    id.append(line);
  }
  id.append(el('p', model.className, 'mr-hero-class'));
  // "Lv 10 · HP 17/29" in pieces, so upright each stands on the line of what it measures.
  const facts = el('p', null, 'mr-hero-facts');
  facts.append(
    el('span', model.facts.level, 'mr-hero-level'),
    el('span', ' · ', 'mr-hero-dot'),
    el('span', 'HP ', 'mr-hero-hp'),
    el('span', model.facts.hp, 'mr-hero-hp-value'),
  );
  if (badge) facts.append(' ', el('span', badge, 'mb-hp-bars'));
  id.append(facts);
  if (healthBar) id.append(healthBar);
  if (xpRow) id.append(xpRow);
  if (!compact) {
    const meta = el('p', null, 'mr-hero-meta');
    const marks = weaponRow(model.weapons);
    marks.setAttribute('aria-hidden', 'true');
    meta.append(marks);
    id.append(meta);
  }
  hero.append(id);
  if (stats) {
    hero.append(heroStatList(model.stats));
    const legend = unit?.faction === 'enemy' ? null : heroStatLegend(model.stats);
    if (legend) hero.append(legend);
  }
  return hero;
}

/** Number tiles (the combat baseline): `dl.mr-tiles`, a label over each value. */
export function numberTiles(tiles) {
  const list = el('dl', null, 'mr-tiles');
  for (const tile of tiles) {
    const item = el('div', null, 'mr-tile');
    item.dataset.tile = tile.key;
    item.append(el('dt', tile.label), el('dd', String(tile.value)));
    list.append(item);
  }
  return list;
}

/**
 * Class mastery as a track (rosterHeroModel.masteryTrack): one pip per battle, or a bar
 * past the pip limit, then the count and the perk it unlocks (dashed) or has (lit).
 */
export function masteryTrackElement(track, { perkName = '', perkText = '' } = {}) {
  const root = el('div', null, `mr-mastery${track.mastered ? ' is-mastered' : ''}`);
  const pips = el('span', null, track.pips ? 'mr-pips' : 'mr-pips is-bar');
  pips.setAttribute('aria-hidden', 'true');
  if (track.pips)
    for (let i = 0; i < track.pips; i += 1)
      pips.append(el('span', null, `mr-pip${i < track.done ? ' is-on' : ''}`));
  else {
    const fill = el('span', null, 'mr-pips-fill');
    fill.style.setProperty('--mr-fill', track.fill.toFixed(3));
    pips.append(fill);
  }
  const foot = el('div', null, 'mr-mastery-foot');
  const perk = el('p', null, `mr-mastery-perk${track.mastered ? ' is-active' : ''}`);
  if (perkName) perk.append(el('strong', perkName), perkText ? ` ${perkText}` : '');
  foot.append(perk, el('p', track.count, 'mr-mastery-count'));
  root.append(pips, foot);
  return root;
}

/** Weapon proficiencies as chips: the weapon's glyph, its type and the rank. */
export function proficiencyChipsElement(chips) {
  const list = el('ul', null, 'mr-profs');
  for (const chip of chips) {
    const item = el('li', null, `mr-prof${chip.master ? ' is-master' : ''}`);
    item.dataset.weapon = chip.type;
    item.append(
      weaponGlyph(chip.type, 'mr-prof-glyph'),
      el('span', chip.type, 'mr-prof-type'),
      ' ',
      el('span', chip.rank, 'mr-prof-rank'),
    );
    list.append(item);
  }
  return list;
}
