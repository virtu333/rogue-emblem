// homeBaseModel.js - what Home Base says about its lords (docs/ui-principles.md). Pure: the
// words and numbers of the open card, where everyone stands in the camp, and what this save
// may change about the pair. MobileHomeBase draws it; the rules stay in MetaProgressionManager.
import { metLords } from '../engine/LordsMet.js';
import { lordRemarkText } from './lordBio.js';

/** Where the lords stand in the camp plate, their feet in percent of its box. */
const PAIR_SPOTS = [
  { x: 33, y: 93 },
  { x: 63, y: 93 },
];
/** The five places round them, the near ones first: a lord met stands closer than a shape. */
const OTHER_SPOTS = [
  { met: { x: 10, y: 90 }, unmet: { x: 7, y: 77 } },
  { met: { x: 91, y: 90 }, unmet: { x: 94, y: 79 } },
  { met: { x: 18, y: 69 }, unmet: { x: 18, y: 66 } },
  { met: { x: 77, y: 69 }, unmet: { x: 82, y: 67 } },
  { met: { x: 49, y: 64 }, unmet: { x: 49, y: 61 } },
];

const CARD_STATS = ['HP', 'STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES', 'LCK'];

/**
 * Who stands where: the starting pair at the fire, the lords met but not chosen round them,
 * and one shape for each lord still to meet (never named, to anyone).
 */
export function campView(lords, selection, isMet) {
  const pair = [selection.commander, selection.partner]
    .map((name) => lords.find((l) => l.name === name))
    .map((lord, i) => lord && { lord, role: i ? 'partner' : 'commander', ...PAIR_SPOTS[i] })
    .filter(Boolean);
  const chosen = new Set(pair.map((p) => p.lord));
  const met = metLords(lords, isMet);
  const spares = met.filter((l) => !chosen.has(l));
  const unmet = lords.filter((l) => !met.includes(l) && !chosen.has(l));
  return {
    pair,
    spares: spares.map((lord, i) => ({ lord, role: null, ...OTHER_SPOTS[i % 5].met })),
    unmet: unmet.map((lord, i) => ({ lord, ...OTHER_SPOTS[(spares.length + i) % 5].unmet })),
  };
}

/** How far a personal skill reaches, when its rule is about tiles; else null. */
export function reachOf(rule) {
  const within = /within (\d+) tiles?/i.exec(rule);
  if (within) return Number(within[1]);
  return /^adjacent /i.test(rule) ? 1 : null;
}

const upgradeName = (meta, id, fallback) =>
  meta.upgradesData?.find?.((u) => u.id === id)?.name || fallback;

/**
 * The open lord's card.
 * @returns {{ name, line, gear, skill: { name, rule, reach }, remark: string|null,
 *   bio: string|null, stats: Array<{ key, value, delta }>|null, against: string|null, lead: boolean, join: boolean, locked: string|null }}
 *   `stats` only once this save chooses who leads: that is when lords are compared. `delta` is
 *   against the commander, null on the commander's own card.
 */
export function lordCard({ lord, lords, selection, tier, meta, isMet }) {
  const role =
    lord.name === selection.commander
      ? 'Commander'
      : lord.name === selection.partner
        ? 'Partner'
        : null;
  const [skill, ...rest] = String(lord.personalSkill || '').split(': ');
  const rule = rest.join(': ');
  const weapons = String(lord.weapon || '')
    .split(',')
    .map((w) => w.trim().split(' ')[0])
    .join(', ');
  const leads = role === 'Commander';
  const commander = lords.find((l) => l.name === selection.commander);
  let locked = null;
  if (!role && tier < 1)
    locked = `${upgradeName(meta, 'commander_choice', 'Banner of Command')}, in Upgrades, lets another lord lead.`;
  else if (!role && tier < 2)
    locked = `${upgradeName(meta, 'partner_choice', 'Chosen Companions')}, in Upgrades, lets you choose the partner.`;
  return {
    name: lord.name,
    line: [role, lord.class].filter(Boolean).join(' · '),
    gear: `${weapons} · Move ${lord.baseStats.MOV}`,
    skill: { name: skill, rule, reach: reachOf(rule) },
    bio: lord.bio || null,
    remark: lordRemarkText(lord, lords, isMet) || null,
    stats:
      tier >= 1
        ? CARD_STATS.map((key) => ({
            key,
            value: lord.baseStats[key],
            delta: leads || !commander ? null : lord.baseStats[key] - commander.baseStats[key],
          }))
        : null,
    against: tier >= 1 && !leads && commander ? commander.name : null,
    lead: !leads && tier >= 1,
    join: !role && tier >= 2,
    locked,
  };
}
