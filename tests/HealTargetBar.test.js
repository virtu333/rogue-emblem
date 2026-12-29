// The bar on each heal target (createHealthBar's healedHP): the HP they have, then what the
// heal gives back in a colour of its own. A Cure row promises no HP, so it has none.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { Scene: class {} } }));
import { installMenuDom } from './helpers/menuDom.js';
import { createHealthBar } from '../src/ui/healthBar.js';
import { MobileBattleHUD } from '../src/ui/MobileBattleHUD.js';

beforeEach(() => installMenuDom(vi));
afterEach(() => vi.unstubAllGlobals());

const edric = (currentHP, more = {}) => ({ name: 'Edric', currentHP, stats: { HP: 20 }, ...more });
const part = (bar, name) => bar.children.find((c) => c.className.includes(name));

describe('createHealthBar with a heal', () => {
  it('lights the restored part right after the HP the unit has', () => {
    const gain = part(createHealthBar(edric(14), null, { healedHP: 20 }), 're-health-gain');
    expect(gain.style.left).toBe('70%');
    expect(gain.style.width).toBe('30%');
  });

  it('never runs past full, and adds nothing for a heal that gives nothing', () => {
    const over = part(createHealthBar(edric(15), null, { healedHP: 30 }), 're-health-gain');
    expect(over.style.width).toBe('25%');
    expect(part(createHealthBar(edric(14), null, { healedHP: 14 }), 're-health-gain')).toBe(
      undefined,
    );
  });

  it('leaves the forecast’s bar as it was', () => {
    const bar = createHealthBar(edric(14), 5);
    expect(part(bar, 're-health-gain')).toBe(undefined);
    expect(part(bar, 're-health-projection')).toBeTruthy();
  });
});

describe('the heal target list', () => {
  const rows = (staff, target) => {
    const hud = Object.create(MobileBattleHUD.prototype);
    hud.body = document.createElement('div');
    hud.scene = {
      battleState: 'SELECTING_HEAL_TARGET',
      selectedUnit: { name: 'Sera', stats: { MAG: 1 }, weapon: staff },
      getActiveHealStaff: () => staff,
      healTargets: [target],
    };
    hud.appendHealTargetList();
    return hud.body.children[0].children;
  };

  it('puts the bar on a Heal row and none on a Cure row', () => {
    const heal = { type: 'Staff', healBase: 5 };
    const [row] = rows(heal, edric(14));
    expect(part(part(row, 're-health'), 're-health-gain').style.width).toBe('30%');
    const [cure] = rows(
      { ...heal, cureConditions: true },
      edric(14, { _conditions: [{ id: 'sleep' }] }),
    );
    expect(cure.textContent).toMatch(/sleep/i);
    expect(part(cure, 're-health')).toBe(undefined);
  });
});
