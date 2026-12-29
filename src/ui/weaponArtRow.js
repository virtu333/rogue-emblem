import { hpTextColor } from './healthBar.js';

function part(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** Upright, the list's own heading: "Weapon arts", then who pays and what they have left. */
export function weaponArtTitle(unit) {
  const title = part('div', 'mb-art-title mb-upright-only', '');
  title.append(part('h2', '', 'Weapon arts'), part('span', 'mb-art-unit', unit.name));
  const hp = part('span', 'mb-art-hp', `${unit.currentHP}/${unit.stats.HP} HP`);
  hp.style.color = hpTextColor(unit.currentHP / unit.stats.HP);
  title.append(hp);
  return title;
}

/**
 * A weapon art as a row of the battle rail's list: its name, what it does, and its price in
 * red at the row's end. The weapon is named only when the list mixes several, and the uses
 * only once some are spent (docs/ui-principles.md, "Say it once").
 *
 * `art` is what WeaponArtController puts on the row:
 * `{ name, weaponName, effects, cost, usesLeft, reason }`; the plain attack has no `cost`.
 */
export function fillWeaponArtRow(button, art) {
  button.classList.add('mb-art-row');
  button.replaceChildren(part('span', 'mb-art-name', art.name));
  if (art.cost > 0) {
    const cost = part('span', 'mb-art-cost', `−${art.cost} HP`);
    button.append(' ', cost);
  }
  const lines = [
    [art.weaponName, art.effects].filter(Boolean).join(' · '),
    [art.reason, art.usesLeft].filter(Boolean).join(' · '),
  ];
  lines.forEach((text, i) => {
    if (text)
      button.append(part('small', `mb-item-summary mb-art-${i ? 'limit' : 'effects'}`, text));
  });
  if (art.selected) button.setAttribute('aria-current', 'true');
}
