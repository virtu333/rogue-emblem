// The two currencies a run pays, as Home Base and Upgrades show them: the picture, the
// amount, the name. A purchase counts the amount down from what either screen showed last.
import { showCount } from './countUp.js';
import { menuGlyph } from './menuGlyphs.js';
import './purse.css';
import { withCommas } from '../utils/numberText.js';

export const currencyName = (currency) => (currency === 'valor' ? 'Valor' : 'Supply');

export const heldOf = (meta, currency) =>
  currency === 'valor' ? meta.totalValor : meta.totalSupply;

export function purse(meta, currency) {
  const box = document.createElement('span');
  box.className = 'mu-purse';
  box.dataset.currency = currency;
  const picture = menuGlyph(currency);
  const amount = document.createElement('b');
  showCount(amount, heldOf(meta, currency), {
    key: `${currency}:${meta.storageKey || ''}`,
    format: withCommas,
  });
  const sum = document.createElement('span');
  sum.className = 'mu-purse-sum';
  if (picture) sum.append(picture);
  sum.append(amount);
  const name = document.createElement('span');
  name.className = 'mu-purse-name';
  name.textContent = currencyName(currency);
  box.append(sum, ' ', name);
  return box;
}
