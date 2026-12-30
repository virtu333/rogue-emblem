// A weapon art on its own card: its name and price on top, its bonuses as numbers, a
// labelled row per effect, and its flavour last, in italics. The words are weaponArtDisplay's.
import './weaponArtCard.css';
import { element } from './MenuSurface.js';
import {
  weaponArtBonuses,
  weaponArtCostParts,
  weaponArtEffectRows,
  weaponArtNeedsText,
  weaponArtStrikeRules,
} from './weaponArtDisplay.js';

/** Does whoever can wield `weapon` meet the art's own need? Then it goes without saying. */
function weaponCoversNeed(art, weapon) {
  if (!weapon) return false;
  const types = art.allowedTypes?.length ? art.allowedTypes : [art.weaponType];
  const rank = (value) => (value === 'Mast' ? 1 : 0);
  return types.includes(weapon.type) && rank(art.requiredRank) <= rank(weapon.rankRequired);
}

/**
 * `weapon`: the weapon the art is used from, when known. `titled: false` where the page or
 * disclosure around the card already names the art. `hpCost` and `mapLimit`: what it costs one
 * unit and how often a battle lets them, when that may differ from the art's own (Bloodless
 * Art, a Blood Gem).
 */
export function weaponArtCard(
  art,
  { weapon = null, titled = true, hpCost = null, mapLimit = undefined } = {},
) {
  const card = element('section', null, 'wa-card');
  const head = element('div', null, 'wa-head');
  if (titled) {
    const name = element('div', null, 'wa-name');
    name.append(element('p', 'Weapon art', 'wa-label'), element('h4', art.name));
    head.append(name);
  }
  const cost = weaponArtCostParts(art, { mapLimit });
  const price = element('p', null, 'wa-cost');
  const own = hpCost == null ? cost.hp : `${hpCost} HP`;
  const limits = own === cost.hp ? cost.limits : [`usually ${cost.hp}`, ...cost.limits];
  price.append(element('strong', `Costs ${own}`));
  if (limits.length) price.append(element('span', limits.join(' · ')));
  head.append(price);
  card.append(head);

  const bonuses = weaponArtBonuses(art);
  if (bonuses.length) {
    const list = element('p', null, 'wa-bonuses');
    for (const { label, value } of bonuses) {
      const bonus = element('span', null, 'wa-bonus');
      bonus.append(element('strong', value), element('span', label));
      list.append(bonus);
    }
    card.append(list);
  }

  const rows = [
    ...weaponArtStrikeRules(art, { weapon }).map((text) => ({ label: 'Strike', text })),
    ...weaponArtEffectRows(art),
    ...(weaponCoversNeed(art, weapon) ? [] : [{ label: 'Needs', text: weaponArtNeedsText(art) }]),
  ];
  if (rows.length) {
    const list = element('dl', null, 'wa-rows');
    rows.forEach(({ label, text }, i) => {
      // A label is said once for a run of rows ("On hit", then what else a hit does).
      list.append(element('dt', rows[i - 1]?.label === label ? '' : label), element('dd', text));
    });
    card.append(list);
  }
  if (art.description) card.append(element('p', art.description, 'wa-lore'));
  return card;
}
