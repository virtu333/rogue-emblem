// The gold a run holds, in a page's header: a stack of coins and the number. One look on every
// page. Stacked coins, never one round one, which beside the Eclipse reads as its sun.
import './goldPurse.css';
import './purse.css'; // the coins' colours
import { showRunGold } from './countUp.js';
import { element } from './MenuSurface.js';
import { menuGlyph } from './menuGlyphs.js';
import { withCommas } from '../utils/numberText.js';

/** `{ el, show(run) }`: `show` counts from what was last on screen to the run's gold. */
export function goldPurse(className = 'shop-gold') {
  const el = element('span', null, `gold-purse ${className}`);
  const coins = menuGlyph('coins');
  const amount = element('span');
  if (coins) el.append(coins);
  el.append(amount, element('span', ' gold', 're-visually-hidden'));
  return { el, show: (run) => showRunGold(amount, run, withCommas) };
}
