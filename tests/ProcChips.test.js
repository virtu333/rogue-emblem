// The name chips of a strike's procs (ui/ProcBannerController.js): where a weapon art's name
// stands, and that it is written once.
import { describe, it, expect, vi } from 'vitest';
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1, NORMAL: 0 } } }));
import { ProcBannerController } from '../src/ui/ProcBannerController.js';
import { PROC_CATEGORY } from '../src/ui/ProcVisualTheme.js';
import { makeObject, makeScene, unit } from './helpers/combatStage.js';

const ART = { id: 'weapon_art', name: 'Phantom Rush', category: PROC_CATEGORY.ART };
const SUNDER = { id: 'luna', name: 'Sunder', category: PROC_CATEGORY.OFFENSE };

function stage(settings) {
  const scene = makeScene(settings);
  const chips = [];
  scene.add.text = vi.fn((x, y, text) => {
    const chip = Object.assign(makeObject('text', x, y), { text, width: 80, height: 16 });
    chips.push(chip);
    return chip;
  });
  scene.add.rectangle = vi.fn(() => makeObject('rectangle'));
  scene.add.container = vi.fn(() => makeObject('container'));
  scene._pinToScreen = () => {};
  scene.cameras.main.worldView = { x: 0, y: 0, width: 640, height: 480 };
  return { scene, chips, banners: new ProcBannerController(scene) };
}
const hero = (col = 5, row = 5) => unit('Edric', 'player', col, row);
const feet = (u) => u.row * 32 + 32;

describe("a weapon art's name chip", () => {
  it('stands under its user, clear of the swing', () => {
    const { banners, chips } = stage();
    const edric = hero();
    banners.showStrikeProcChips({ striker: [ART], target: [] }, edric, unit('F', 'enemy', 6, 5));
    expect(chips.map((c) => c.text)).toEqual(['Phantom Rush']);
    expect(chips[0].y).toBeGreaterThanOrEqual(feet(edric));
  });

  it('goes over the head when the foe stands below, and a proc alone is always there', () => {
    const { banners, chips } = stage();
    const edric = hero();
    const below = unit('F', 'enemy', 5, 6);
    banners.showStrikeProcChips({ striker: [ART], target: [] }, edric, below);
    banners.showStrikeProcChips({ striker: [SUNDER], target: [] }, edric, below);
    for (const chip of chips) expect(chip.y).toBeLessThan(edric.row * 32);
  });

  it('stays inside the view at the edge of the map', () => {
    const { banners, chips } = stage();
    banners.showStrikeProcChips({ striker: [ART], target: [] }, hero(0, 14), null);
    const [chip] = chips;
    expect(chip.x - chip.width / 2).toBeGreaterThanOrEqual(0);
    expect(chip.y + chip.height / 2).toBeLessThanOrEqual(480);
  });

  it('is left to the portrait that names it; the procs beside it are not', () => {
    const { banners, chips } = stage();
    const split = { striker: [ART, SUNDER], target: [] };
    banners.showStrikeProcChips(split, hero(), null, { artNamed: true });
    expect(chips.map((c) => c.text)).toEqual(['Sunder']);
  });

  it('is written where no portrait comes: at Instant, or right after another', async () => {
    const split = { striker: [ART], target: [] };
    const instant = stage({ speed: 'instant' });
    instant.banners.showStrikeProcChips(split, hero(), null, { artNamed: true });
    expect(instant.chips).toHaveLength(1);
    const again = stage();
    await again.banners.showCutIn({ unitName: 'Edric', label: 'x', category: 'art', side: 'left' });
    again.chips.length = 0;
    again.banners.showStrikeProcChips(split, hero(), null, { artNamed: true });
    expect(again.chips.map((c) => c.text)).toEqual(['Phantom Rush']);
  });
});
