// What each planned hit does in turn, from a combat forecast: the damage, HP drained and HP
// thrown back of every strike that lands without a crit or a proc. The hits of one side are not
// all alike: Shielded turns the first one aside, the Warden's Buckler cuts it to 1, an art's
// drain stops at its own strikes, and the last blow drains only the HP the foe had left. The
// forecast's words read this list (ui/forecastEffects.js), so they say what the fight will do.
// Pure; tests/ForecastEffects.test.js holds it to resolveCombat.
import { forecastStrikeGroups } from './Combat.js';

const whole = (value) => Math.max(0, Math.trunc(Number(value) || 0));
const hasNote = (side, id) => Boolean(side?.affixNotes?.some((note) => note.affixId === id));

/**
 * HP one landed hit of `damage` gives its striker (Combat.rollStrike without procs): the largest
 * of the weapon's, the percent and the flat drain, then an accessory's own.
 */
function healOf(side, group, damage, targetHP) {
  if (!(damage > 0)) return 0;
  const share = Math.floor(damage * (group.drainPercent || 0));
  const drained = Math.max(
    side.weaponDrains ? damage : 0,
    group.drainMaxPerHit > 0 ? Math.min(share, group.drainMaxPerHit) : share,
    group.drainPerHit || 0,
  );
  return Math.min(drained, targetHP) + whole(side.hitHeal);
}

/**
 * The landed hits of `which` ('attacker' | 'defender'), in order, up to the one that fells its
 * foe: [{ damage, heal, thorns, briar }]. The other side's hits land too, for the HP they give
 * the foe back.
 */
export function forecastLandedHits(forecast, which = 'attacker') {
  const sides = { attacker: forecast?.attacker, defender: forecast?.defender };
  const own = sides[which];
  if (!own || !sides.attacker || !sides.defender) return [];
  const foeOf = { attacker: 'defender', defender: 'attacker' };
  const hp = { attacker: whole(sides.attacker.hp), defender: whole(sides.defender.hp) };
  const shield = { attacker: hasNote(sides.attacker, 'shielded'), defender: hasNote(sides.defender, 'shielded') }; // prettier-ignore
  const ward = { attacker: Boolean(sides.attacker.ward), defender: Boolean(sides.defender.ward) };
  const groups = {
    attacker: forecastStrikeGroups(sides.attacker),
    defender: sides.defender.canCounter ? forecastStrikeGroups(sides.defender) : [],
  };
  const phase = { attacker: 0, defender: 0 };
  const landed = [];

  for (const side of forecast.display?.phases || ['attacker', 'defender', 'attacker', 'defender']) {
    const index = phase[side]++;
    const group = groups[side][index];
    const striker = sides[side];
    const foe = foeOf[side];
    for (let i = 0; i < (group?.count || 0); i++) {
      // The foe is down: that is all of this side's hits. (A striker the counters would fell
      // keeps its own: they may miss, and its row says what a hit of its would do.)
      if (hp[foe] <= 0) {
        if (side === which) return landed;
        break;
      }
      const chance = index === 0 && i === 0 ? (group.firstHit ?? group.hit) : group.hit;
      if (!(chance > 0)) continue;
      let damage = whole(group.damage);
      const briar = whole(striker.briar);
      let thorns = whole(group.thornsReflect) - briar;
      if (shield[foe]) {
        shield[foe] = false;
        damage = 0;
        thorns = 0;
      }
      if (ward[foe] && damage > 1) {
        ward[foe] = false;
        damage = 1;
      }
      const heal = healOf(striker, group, damage, hp[foe]);
      hp[foe] -= damage;
      if (hp[side] > 0) hp[side] = Math.max(1, hp[side] + heal - thorns - briar);
      if (side === which) {
        landed.push({ damage, heal, thorns, briar });
        // Teleporter: the first blow that hurts it is the last of the combat.
        if (damage > 0 && hasNote(sides[foe], 'teleporter')) return landed;
      }
    }
  }
  return landed;
}
