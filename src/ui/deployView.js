// What the deploy screen shows (PartyMenus.showDeploymentMenu owns the choice): a slot for
// every place on the field with the face that took it, and a card for every unit.
import { getDisplayLevel } from '../engine/UnitManager.js';
import { createHealthBar } from './healthBar.js';
import { menuGlyph } from './menuGlyphs.js';
import { button, element } from './MenuSurface.js';
import { unitPortrait } from './unitPortrait.js';
import './deployMenu.css';

/** From this many places on the slots' faces are 32px, so ten still fit one phone row. */
const SMALL_SLOTS_FROM = 8;

/** The objective, its first word (or "Rout:") standing out from what it asks. */
export function objectiveHeading(line) {
  const [, word, rest] = /^([^:\s]+:?)\s*(.*)$/s.exec(line) || [null, line, ''];
  const heading = element('p', null, 'dp-goal');
  const banner = menuGlyph('banner');
  if (banner) heading.append(banner);
  const text = element('span', null, 'dp-goal-text');
  text.append(element('strong', word), ` ${rest}`);
  heading.append(text);
  return heading;
}

/**
 * Bring the slots to `chosen` (in roster order): a taken place shows its unit's face, a place
 * the battle still needs is edged in gold, the rest are open. A face already in its place is
 * left alone, so a press never reloads the others.
 */
export function deploySlots(box, scene, gameData, { chosen, limits }) {
  const small = limits.max >= SMALL_SLOTS_FROM;
  box.classList.toggle('is-small', small);
  while (box.children.length < limits.max) box.append(element('span', null, 'dp-slot'));
  [...box.children].forEach((slot, i) => {
    const unit = chosen[i] || null;
    slot.classList.toggle('is-taken', !!unit);
    slot.classList.toggle('is-needed', !unit && i < limits.min);
    if (slot.unit === unit) return;
    slot.unit = unit;
    slot.replaceChildren();
    if (!unit) return;
    slot.append(
      unitPortrait(scene, gameData, unit, small ? 'dp-slot-face-small' : 'dp-slot-face') ||
        element('b', unit.name.slice(0, 1)),
    );
  });
}

/** One unit's card: face and level, name, class, and how hurt they are. */
export function deployUnitCard(scene, gameData, unit, { isCommander, onPress }) {
  const card = button(null, onPress, 're-btn re-row re-party-row dp-unit');
  const figure = element('span', null, 'dp-figure');
  const face = unitPortrait(scene, gameData, unit, 'dp-face');
  if (face) figure.append(face);
  const level = getDisplayLevel(unit);
  const badge = element('span', String(level), 'dp-level');
  badge.setAttribute('aria-hidden', 'true');
  figure.append(badge);
  const text = element('span', null, 'dp-text');
  const life = element('span', null, 'dp-life');
  life.setAttribute('aria-hidden', 'true');
  life.append(createHealthBar(unit), element('b', String(unit.currentHP)));
  text.append(
    element('strong', unit.name),
    element('small', unit.className),
    life,
    element(
      'span',
      ` · Lv ${level} · HP ${unit.currentHP}/${unit.stats.HP}${isCommander ? ' · Commander · Required' : ''}`,
      're-visually-hidden',
    ),
  );
  card.append(figure, text);
  const crown = isCommander ? menuGlyph('crown', 'dp-crown') : null;
  if (crown) card.append(crown);
  return card;
}

export function syncDeployCard(card, { chosen, fixed }) {
  card.setAttribute('aria-pressed', String(chosen));
  card.setAttribute('aria-disabled', String(fixed));
}
