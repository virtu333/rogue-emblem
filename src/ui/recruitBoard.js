// Who joins, on an upright phone: the candidates' faces to pick from over the picked one in full
// (PartyMenus.showArrivalMenu owns the choice and every command). Sideways and on a computer the
// candidates stand side by side as cards instead (choiceCards.unitChoiceCard).

import './recruitBoard.css';
import { isCombatWeapon } from '../engine/ItemKeywords.js';
import { playerBattleUses } from '../engine/WeaponUses.js';
import {
  choiceButton,
  choicePortrait,
  lineNode,
  softList,
  unitCardLabel,
  weaponRow,
} from './choiceCards.js';
import { attachInfo } from './infoAffordance.js';
import { itemIcon } from './itemIcons.js';
import { itemKeywordRow } from './itemKeywordChips.js';
import { itemRowLine } from './itemRowLine.js';
import { element } from './MenuSurface.js';
import { statTiles } from './referenceDetail.js';
import { weaponRuleText, weaponStatRows } from './referenceDetailModel.js';
import { STAT_NAMES } from './rosterHeroModel.js';
import { resolveWeaponArtIds } from './WeaponArtVisibility.js';
import { weaponArtCard } from './weaponArtCard.js';

/** Faces at 96 px, 64 on a short phone (recruitBoard.css frames each size). */
const SHORT_FACE = [['(max-height: 700px)', 64]];

/**
 * A candidate to pick: face, name, class, a mercenary's price, and `mark` ("Remembered") when
 * the player called them. The picked one is lit.
 */
export function recruitPick({
  scene,
  gameData,
  unit,
  content,
  selected,
  onSelect,
  extra = '',
  price = '',
  mark = '',
}) {
  const pick = choiceButton(unitCardLabel(content, extra || mark), onSelect, 'rb-pick');
  pick.setAttribute('aria-pressed', String(Boolean(selected)));
  const face = element('span', null, 'rb-face-slot');
  const portrait = choicePortrait(scene, gameData, unit, { media: SHORT_FACE });
  if (portrait) face.append(portrait);
  pick.append(
    face,
    element('strong', content.name, 'rb-name'),
    element('span', content.className, 'rb-class'),
  );
  if (price) pick.append(element('span', price, 'rb-price'));
  if (mark) pick.append(element('span', mark, 'rb-mark'));
  return pick;
}

/** The stats as number tiles: gold leads the draft, an arrow grows fastest (`hints` only). */
function statBoard(board) {
  const rows = [board.hp, ...board.stats];
  const tiles = statTiles(
    [
      ...rows.map((r) => ({ label: STAT_NAMES[r.stat] || r.stat, value: r.value })),
      { label: 'Move', value: board.mov },
    ],
    { columns: 5 },
  );
  tiles.classList.add('rb-stats');
  rows.forEach((row, i) => {
    tiles.children[i].classList.toggle('is-best', Boolean(row.best));
    tiles.children[i].classList.toggle('is-grows', Boolean(row.grows));
  });
  tiles.children[rows.length].classList.add('is-move');
  return tiles;
}

function legend(count) {
  const line = element('p', null, 'rb-legend');
  const best = element('span', null, 'rb-legend-best');
  best.append(element('b', 'Gold'), ` best of the ${count === 2 ? 'two' : 'three'}`);
  line.append(best, element('span', 'grows fastest', 'rb-legend-grows'));
  return line;
}

/** What the unit fights with, as the roster shows it: picture, name, then its numbers. */
function heldWeapon(unit, gameData) {
  const item = unit?.weapon || unit?.inventory?.[0];
  if (!item) return null;
  const box = element('section', null, 'rb-weapon');
  const head = element('div', null, 'rb-weapon-head');
  const words = element('div');
  words.append(element('h4', item.name));
  head.append(itemIcon(item, { size: 32 }), words);
  box.append(head);
  if (!isCombatWeapon(item)) {
    words.append(element('p', itemRowLine({ item }, gameData)));
    return box;
  }
  const keys = itemKeywordRow(item);
  if (keys) box.append(keys);
  box.append(statTiles(weaponStatRows(item, { uses: playerBattleUses(item) }), { columns: 6 }));
  const rule = weaponRuleText(item);
  if (rule) box.append(element('p', rule));
  const arts = gameData?.weaponArts?.arts || [];
  for (const id of resolveWeaponArtIds(item, arts)) {
    const art = arts.find((entry) => entry.id === id);
    if (art) box.append(weaponArtCard(art, { weapon: item }));
  }
  return box;
}

/**
 * The picked candidate in full.
 * @param {object} options
 * @param {object} options.unit
 * @param {object} options.content its choiceContent.candidateCards entry
 * @param {number} options.count how many stand in the draft
 * @param {boolean} options.hints best and growth marks (off for a boss's reward)
 * @param {() => void} options.openDetails the unit's whole sheet, behind the ⓘ
 */
export function recruitDetail({ gameData, unit, content, count, hints, openDetails }) {
  const panel = element('section', null, 'rb-detail');
  const head = element('div', null, 'rb-head');
  head.append(element('span', `Level ${content.level ?? '?'}`, 'rb-level'));
  head.append(weaponRow(content.weapons));
  const manner = [
    content.moveType && content.moveType !== 'Infantry' ? content.moveType : null,
    content.temperament,
  ].filter(Boolean);
  if (manner.length) head.append(element('span', manner.join(' · '), 'rb-manner'));
  panel.append(head);
  const info = attachInfo(panel, { title: content.name, heading: head, open: openDetails });
  info.setAttribute('aria-label', 'Full unit details');
  panel.append(statBoard(content.board));
  if (hints && count > 1) panel.append(legend(count));
  if (content.lines.length) {
    const lines = element('div', null, 'rb-lines');
    for (const line of content.lines) lines.append(lineNode(line));
    panel.append(lines);
  }
  const weapon = heldWeapon(unit, gameData);
  if (weapon) panel.append(weapon);
  return softList(panel);
}
