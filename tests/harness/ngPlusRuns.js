// NG+ runs dealt from a seed: a Barracks whose kept items differ in forges, wear, imbues, lent
// skills and age, an army with little or no room left, and the things a run then does to it. The
// save tests read these runs; a hand-made one holds only what its author thought of.
import { createSeededRng } from '../../src/engine/SeededRng.js';
import { RunManager } from '../../src/engine/RunManager.js';
import { applyForge, canForge, canForgeStat } from '../../src/engine/ForgeSystem.js';
import { applyWear, canWear, repairWeapon } from '../../src/engine/WeaponWear.js';
import { applyImbue, canImbue } from '../../src/engine/ImbueSystem.js';
import { bindAccessorySkill } from '../../src/engine/AccessorySkills.js';
import { carriedCopy, dormantForgeCount } from '../../src/engine/KeptForges.js';
import { wakeShopWeapon } from '../../src/engine/ShopForgeWake.js';
import { serializeUnit } from '../../src/engine/UnitSerialization.js';
import { CONVOY_WEAPON_TYPES } from '../../src/utils/constants.js';
import { lordRecordId, normalizeNgPlusState, runStartOf } from '../../src/engine/NgPlusState.js';

const STATS = ['might', 'hit', 'crit', 'weight'];
const SKILLS = ['sol', 'luna', 'astra', 'vantage', 'wrath', 'adept', 'miracle', 'guard'];

/** Something with an edge: no staff, no scroll. */
const isCombatWeapon = (item) => CONVOY_WEAPON_TYPES.has(item.type) && item.type !== 'Staff';

/** What a Barracks filled before an item's rules changed still holds (engine/SavedItemRules.js). */
const OLD_COPY = {
  Oathblade: (item) => {
    item.might -= 6;
    item.crit -= 20;
    item.special = 'Attacks twice consecutively';
  },
  "Hermit's Bow": (item) => {
    item.weaponArtIds = ['legend_starfall_volley'];
    item.weaponArtSources = ['innate'];
    item.weaponArtId = 'legend_starfall_volley';
    item.weaponArtSource = 'innate';
  },
  Breachbolt: (item) => {
    item.perBattleUses = 1;
  },
  // Their numbers before the balance pass of December 2026, whatever the catalog says now.
  Twinsworn: (item) => {
    item.might = 11;
  },
  Conflagration: (item) => {
    item.weight = 6;
  },
  Crownlight: (item) => {
    item.weight = 5;
  },
};

export function dealNgPlusRun(data, seed) {
  const rng = createSeededRng(seed);
  const int = (n) => Math.floor(rng() * n);
  const pick = (list) => list[int(list.length)];
  const combat = data.weapons.filter(isCombatWeapon);
  const isLegend = (w) => w.tier === 'Legend' || w.tier === 'Epic';
  const [legends, plain] = [combat.filter(isLegend), combat.filter((w) => !isLegend(w))];
  let made = 0;
  const own = (item) => ({ ...structuredClone(item), uid: `itm_deal_${seed}_${made++}` });

  /** Up to `n` forges: scattered, or one stat to its end first (a limit is where rules meet). */
  const forge = (weapon, n) => {
    const first = rng() < 0.6 ? pick(STATS) : null;
    for (; n > 0 && canForge(weapon); n--) {
      const open = STATS.filter((s) => canForgeStat(weapon, s));
      if (!open.length) return;
      applyForge(weapon, open.includes(first) ? first : pick(open), 0, { free: true });
    }
  };
  const weapon = (item) => {
    if (rng() < 0.25 && canImbue(item)) applyImbue(item, pick(data.imbues.imbues));
    if (rng() < 0.8) forge(item, int(16));
    else if (rng() < 0.5) {
      const stat = pick(STATS);
      if (canWear(item, stat)) applyWear(item, stat);
    }
    return item;
  };
  const changed = combat.filter((w) => OLD_COPY[w.name]);
  // Only the Barracks holds copies from before a rule changed: what a run finds is today's.
  const aged = (item) => {
    if (rng() < 0.7) OLD_COPY[item.name]?.(item);
    return item;
  };
  const keptWeapon = () => carriedCopy(weapon(aged(own(pick(pick([changed, legends, plain]))))));
  const consumable = () => own(pick(data.consumables.filter((c) => c.uses > 0)));
  const accessory = () => {
    const item = own(pick(data.accessories.filter((a) => !a.retired)));
    bindAccessorySkill(item, 'act3', data, null, { chance: rng() < 0.4 ? 1 : 0 });
    return item;
  };
  const kept = (id, kind, name) => ({
    id,
    kind,
    name,
    keptSkills: SKILLS.slice(0, int(SKILLS.length + 1)),
    skillKinds: Object.fromEntries(SKILLS.map((s) => [s, 'skill'])),
    keptItems: [
      ...Array.from({ length: int(6) }, keptWeapon),
      ...Array.from({ length: int(4) }, consumable),
      ...(rng() < 0.7 ? [accessory()] : []),
    ],
    rides: 1 + int(9),
  });
  const veteran = (name, className) => ({
    ...kept(`vet-${name}`, 'recruit', name),
    className,
    growths: { HP: 60, STR: 50, MAG: 10, SKL: 45, SPD: 45, DEF: 40, RES: 20, LCK: 30 },
    growthsBasis: rng() < 0.7 ? 'innate' : undefined,
    traits: [],
  });
  const state = normalizeNgPlusState({
    v: 1,
    barracks: [
      kept(lordRecordId('Edric'), 'lord', 'Edric'),
      kept(lordRecordId('Sera'), 'lord', 'Sera'),
      veteran('Bram', 'Soldier'),
      veteran('Odile', 'Archer'),
    ],
    bring: ['vet-Bram', 'vet-Odile'],
  });
  const run = new RunManager(data, { deadlyArsenal: 1, convoyCapacityBonus: pick([0, 5]) });
  run.startRun({
    runSeed: seed,
    difficultyId: 'lunatic',
    autoSelectBlessing: false,
    applyBlessingsAtStart: false,
    ngPlus: runStartOf(state),
  });
  // The convoy empty, part full or full, of things this run found.
  for (const make of [() => weapon(own(pick(plain))), consumable])
    for (let n = pick([0, 5, 99]); n > 0 && run.addToConvoy(make()); n--);
  run.addGold(5000);

  return { run, steps: Array.from({ length: 14 }, () => [pick(Object.keys(STEPS)), int(1 << 30)]) };
}

/** Every combat weapon the army can work on, in one order whatever order the bags are in. */
const weaponsOf = (run) =>
  [...run.roster.flatMap((u) => u.inventory || []), ...run.convoy.weapons]
    .filter(isCombatWeapon)
    .sort((a, b) => (a.uid < b.uid ? -1 : 1));

/** What a run does to its army between two saves. Each takes its choices from `rng` alone. */
export const STEPS = {
  forge(run, rng) {
    const open = weaponsOf(run).filter(canForge);
    const weapon = open[Math.floor(rng() * open.length)];
    const stats = weapon ? STATS.filter((s) => canForgeStat(weapon, s)) : [];
    if (stats.length) applyForge(weapon, stats[Math.floor(rng() * stats.length)]);
  },
  wake(run, rng) {
    const asleep = weaponsOf(run).filter((w) => dormantForgeCount(w) > 0);
    const weapon = asleep[Math.floor(rng() * asleep.length)];
    if (weapon) wakeShopWeapon(run, weapon, { wakeLimit: 9 });
  },
  wear(run, rng) {
    const all = weaponsOf(run);
    const weapon = all[Math.floor(rng() * all.length)];
    const stats = weapon ? STATS.filter((s) => canWear(weapon, s)) : [];
    if (stats.length) applyWear(weapon, stats[Math.floor(rng() * stats.length)]);
  },
  repair(run) {
    const worn = weaponsOf(run).find((w) => w._wear?.length);
    if (worn) repairWeapon(worn, 0, { free: true });
  },
  /** A battle that costs one unit that is not the commander. */
  fall(run) {
    const node = run.getAvailableNodes()[0];
    const others = run.roster.filter((u) => u.name !== 'Edric');
    if (!node || others.length < 2) return;
    const fallen = others.at(-1).name;
    run.completeBattle(
      run.roster.filter((u) => u.name !== fallen).map((u) => serializeUnit(u)),
      node.id,
      0,
    );
  },
  act(run) {
    if (run.currentAct !== 'act4') run.advanceAct();
  },
};
