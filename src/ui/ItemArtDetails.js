import { resolveWeaponArtIds } from './WeaponArtVisibility.js';
import { foldCard } from './foldCard.js';
import { weaponArtCard } from './weaponArtCard.js';
import { SCROLLS_HELP, WEAPON_ARTS_HELP } from './helpTopics.js';
import { button, element } from './MenuSurface.js';
import { helpPreviewContent } from './ContextHelp.js';
import { bindHoverPreview, FINE_HOVER_MEDIA } from './infoAffordance.js';

// A mouse hover previews what a click would show; touch and gamepad keep the click.
const HOVER = { media: FINE_HOVER_MEDIA, align: 'start' };

const helpButton = (label, blocks, open) => {
  const link = button(label, () => open(), 'item-art-help');
  bindHoverPreview(link, () => helpPreviewContent(blocks), HOVER);
  return link;
};

/**
 * An item's weapon arts as disclosures: each names the art and its HP price, and opens to its
 * card (weaponArtCard.js). A scroll gets a "How scrolls work" line instead. With `openHelp`
 * ((title, blocks) => void) the shared rules sit one tap away, in the first art only: they
 * are the same for all of them.
 * `termsOf(art)`: `{ hpCost, mapLimit }` as the unit holding it has them, where it is known.
 * Native disclosure works with a tap or keyboard; no hover/long-press knowledge required.
 */
export function appendItemArtDetails(parent, item, catalog = [], { openHelp, termsOf } = {}) {
  if (!item) return;
  if (item.type === 'Scroll') {
    if (openHelp)
      parent.append(
        helpButton('How scrolls work', SCROLLS_HELP, () => openHelp('Scrolls', SCROLLS_HELP)),
      );
    return;
  }
  let offerHelp = !!openHelp;
  const arts = resolveWeaponArtIds(item, catalog)
    .map((id) => catalog.find((entry) => entry.id === id))
    .filter(Boolean);
  // Several arts share one heading, so each line is its name and its price.
  if (arts.length > 1) parent.append(element('p', 'Weapon arts', 'item-art-heading'));
  for (const art of arts) {
    // The disclosure names the art, so its card doesn't.
    const terms = termsOf?.(art) || {};
    const hpCost = terms.hpCost ?? art.hpCost;
    const card = () => weaponArtCard(art, { weapon: item, titled: false, ...terms });
    const title = arts.length > 1 ? art.name : `Weapon art: ${art.name}`;
    const details = foldCard(title, card(), {
      className: 'item-art-details',
      glance: hpCost > 0 ? `\u2212${hpCost} HP` : null,
    });
    const summary = details.querySelector('summary');
    // Open, the card is already on screen: only a closed disclosure previews itself.
    bindHoverPreview(
      summary,
      () => (details.open ? null : { content: [card()], footer: 'Click to expand' }),
      HOVER,
    );
    if (offerHelp)
      details.append(
        helpButton('How weapon arts work', WEAPON_ARTS_HELP, () =>
          openHelp('Weapon arts', WEAPON_ARTS_HELP),
        ),
      );
    offerHelp = false;
    parent.append(details);
  }
}
