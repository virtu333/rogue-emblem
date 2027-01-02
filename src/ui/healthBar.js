import { unitDisplayName } from '../engine/DeedTitles.js';
import { HP_BAR_COLORS, getHPBarColor } from '../utils/uiStyles.js';

/** The theme colour for HP written as text, at the bars' own cutoffs. */
export function hpTextColor(ratio) {
  const color = getHPBarColor(ratio);
  if (color === HP_BAR_COLORS.high) return 'var(--re-good)';
  return color === HP_BAR_COLORS.medium ? 'var(--re-warn)' : 'var(--re-bad)';
}

/**
 * A unit's HP bar. `projectedHP` hatches what a planned fight would take; `healedHP` lights
 * what a planned heal would give back (healTargetPreview's `to`).
 */
export function createHealthBar(unit, projectedHP = null, { healedHP = null } = {}) {
  const max = Math.max(1, Number(unit.stats?.HP) || 1);
  const current = Math.max(0, Math.min(max, Number(unit.currentHP) || 0));
  const ratio = current / max;
  const bar = document.createElement('span');
  bar.className = 're-health';
  bar.setAttribute('role', 'meter');
  bar.setAttribute('aria-label', `${unitDisplayName(unit)} HP`);
  bar.setAttribute('aria-valuemin', '0');
  bar.setAttribute('aria-valuemax', String(max));
  bar.setAttribute('aria-valuenow', String(current));
  bar.setAttribute('aria-valuetext', `${current} of ${max} HP`);
  const fill = document.createElement('span');
  fill.className = 're-health-fill';
  fill.style.width = `${ratio * 100}%`;
  fill.style.backgroundColor = `#${getHPBarColor(ratio).toString(16).padStart(6, '0')}`;
  bar.append(fill);
  if (Number.isFinite(projectedHP)) {
    const remaining = Math.max(0, Math.min(current, projectedHP));
    const loss = document.createElement('span');
    loss.className = 're-health-projection';
    loss.style.left = `${(remaining / max) * 100}%`;
    loss.style.width = `${((current - remaining) / max) * 100}%`;
    loss.setAttribute('aria-hidden', 'true');
    bar.append(loss);
    bar.setAttribute(
      'aria-valuetext',
      `${current} of ${max} HP; estimated ${remaining} HP if all hits land without critical hits or skill procs`,
    );
  }
  if (Number.isFinite(healedHP) && healedHP > current) {
    const after = Math.min(max, healedHP);
    const gain = document.createElement('span');
    gain.className = 're-health-gain';
    gain.style.left = `${ratio * 100}%`;
    gain.style.width = `${((after - current) / max) * 100}%`;
    gain.setAttribute('aria-hidden', 'true');
    bar.append(gain);
    bar.setAttribute('aria-valuetext', `${current} of ${max} HP; ${after} after the heal`);
  }
  return bar;
}
