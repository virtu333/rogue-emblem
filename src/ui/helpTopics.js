// Help dialog content (ContextHelp blocks), kept short: the answer first, the
// numbers as tiles, then one bulleted point per rule. Pure; no DOM.
import { getStaticCombatStats, isStaff, usesMagic } from '../engine/Combat.js';
import { STAT_DESCRIPTIONS } from '../data/helpContent.js';
import { DOUBLE_ATTACK_SPD_THRESHOLD } from '../utils/constants.js';
import { TERRAIN_DEFENSE_LABEL, terrainRuleLines } from '../engine/BattleInformation.js';
import { growthFallbackName } from './rosterHeroModel.js';

const signed = (n) => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`);

/**
 * The roster's "In battle" card, explained. `avoid` is the unit's Avoid on its
 * current tile (the card shows the same number).
 */
export function combatBaselineHelp(unit, { avoid, onTile = avoid != null } = {}) {
  const weapon = unit.weapon || null;
  const stats = unit.stats || {};
  const combat = getStaticCombatStats(unit, weapon);
  const armed = Boolean(weapon) && !isStaff(weapon);
  const allowance = Math.floor((stats.STR || 0) / 5);

  // Working notes only when they add up to the number shown (skills and weapon
  // bonuses can make the plain formula disagree; then the note is left off).
  const attackStat = armed && usesMagic(weapon) ? 'Mag' : 'Str';
  const attackBase = armed ? (usesMagic(weapon) ? stats.MAG : stats.STR) || 0 : 0;
  const atkNote =
    armed && attackBase + (weapon.might || 0) === combat.atk
      ? `${attackStat} ${attackBase} + Mt ${weapon.might || 0}`
      : '';
  // Anything beyond Speed − weight is a weapon Speed bonus.
  const speedBonus = armed ? combat.as - ((stats.SPD || 0) - combat.weight) : 0;
  const asNote =
    armed && combat.weight + speedBonus !== 0
      ? `Spd ${stats.SPD} − Wt ${combat.weight}${speedBonus ? ` ${signed(speedBonus)}` : ''}`
      : '';
  const wtNote = armed && weapon.weight ? `Wt ${weapon.weight} − ${allowance}` : '';

  const tiles = [
    { label: 'Attack', value: combat.atk, note: atkNote },
    { label: 'Atk Spd', value: combat.as, note: asNote },
    { label: 'Hit', value: combat.hit },
    { label: 'Avoid', value: avoid ?? stats.SPD * 2 + stats.LCK },
    { label: 'Crit', value: combat.crit },
    { label: 'Weight', value: combat.weight, note: wtNote },
  ];
  return [
    {
      lead: armed
        ? `${unit.name} with the ${weapon.name}, before any enemy, terrain or skill.`
        : `${unit.name} has no attack weapon equipped${weapon ? ` (${weapon.name} is a staff)` : ''}.`,
    },
    { stats: tiles },
    {
      title: 'What they mean',
      points: [
        { term: 'Attack', text: 'Damage before the foe’s Defense (Resistance vs magic).' },
        {
          term: 'Atk Spd',
          text: `Beat the foe’s by ${DOUBLE_ATTACK_SPD_THRESHOLD} to strike twice.`,
        },
        { term: 'Hit · Crit', text: 'Ratings, not odds. The forecast shows the real chance.' },
        {
          term: 'Avoid',
          text: onTile
            ? 'Taken off enemy Hit. Includes this tile’s bonus.'
            : 'Taken off enemy Hit. Cover adds more.',
        },
        {
          term: 'Weight',
          text: 'Slows Atk Spd. Every 5 Str cancels 1 point; staves weigh nothing.',
        },
      ],
    },
    { tip: 'Skills, mastery and terrain shift these. Check the forecast before attacking.' },
  ];
}

/** What each attribute does (roster stat grid). */
export function attributesHelp(growths = null) {
  return [
    {
      points: Object.entries(STAT_DESCRIPTIONS).map(([stat, description]) => {
        const [name, ...rest] = description.split('. ');
        return { term: stat === 'HP' ? 'HP' : name, text: rest.join('. ') || description };
      }),
    },
    {
      tip: growths
        ? `The bar and its percentage are the chance to rise on a level-up. If nothing rises, ${growthFallbackName(growths)} still gains 1.`
        : 'Growths set each attribute’s chance to rise on a level-up.',
    },
  ];
}

/** The battle panel's Danger button (its colours: DangerZoneOverlay). */
export const DANGER_HELP = [
  { lead: 'Danger marks every tile the enemies you can see could strike next turn.' },
  {
    title: 'The button',
    points: [
      { term: 'Tap', text: 'to show it, again for just its outline, a third time to hide it.' },
      { term: 'Hold', text: 'to pin it. A pinned Danger stays up until the battle ends.' },
    ],
  },
  {
    title: 'The colours',
    points: [
      { term: 'Darker red', text: 'more enemies can reach.' },
      { term: 'Purple outline', text: 'a status staff can reach.' },
      {
        term: 'Dashed band',
        text: 'the Entity can’t strike there, but it counters a blow from it.',
      },
    ],
  },
];

export const CONDITIONS_HELP = [
  'A condition’s count goes down each time this unit’s side starts its turn.',
];

export const TEMPERAMENT_HELP = [
  'How this unit talks: what they say when they grow, promote or fall. No effect in battle.',
];

export const ABILITIES_HELP = [
  { lead: 'Abilities are actions a unit takes in battle, like Shove, Dance, Steal or Blink.' },
  { points: ['They have three slots of their own, apart from the five skill slots.'] },
];

export const BENCH_HELP = [
  { lead: 'A skill learned with its slots full waits here. It is never lost.' },
  {
    points: [
      'Between battles, bench a skill to make room for another.',
      'Personal, lord and class skills always stay equipped.',
    ],
  },
];

export const WEAPON_ARTS_HELP = [
  { lead: 'An art powers up one attack and costs HP.' },
  {
    title: 'Cost',
    points: [
      'Picking an art is free. The HP (and a use) are spent when the attack lands.',
      'You need more HP than the cost shown. It already counts your accessory and run effects.',
    ],
  },
  {
    title: 'Limits',
    points: [
      { term: 'Per battle', text: 'uses reset on the next map.' },
      { term: 'Per turn', text: 'uses reset each turn.' },
      'Proficiency, rank, the weapon and Silence can lock an art.',
    ],
  },
  {
    title: 'In combat',
    points: [
      'An art follows up only with 10 more Attack Speed than the foe, as a plain strike.',
      'Area and long-reach arts never follow up. An art of many strikes can, after its last one.',
      { term: 'On hit', text: 'happens after combat, if any strike landed.' },
      'The foe still counters before you step, push or swap.',
      'Moves need an adjacent target and a free tile; Root stops them.',
    ],
  },
  {
    title: 'Area',
    points: [
      "An area blow strikes each enemy it reaches against that enemy's own DEF or RES.",
      'It always lands and never crits; strike skills do not trigger on it.',
      'Weapon effectiveness reaches 3× at most in an area.',
      'Each foe it hits gives XP too: a share for a hit, more for a kill.',
      'Override drives each foe its line hit back a tile, farthest first, from next to the target.',
      'Bosses, the Entity, Anchored and rooted foes hold, and block the foes before them.',
    ],
  },
  { tip: 'Outside battle this sheet shows eligibility and cost only.' },
];

export const DEEDS_HELP = [
  { lead: 'Deeds come from what a unit does in battle. Each one is a title.' },
  {
    title: 'Title',
    points: [
      'A unit goes by one title: its greatest deed, unless you pick another.',
      'Between battles, pick any earned title here, or none.',
    ],
  },
  {
    title: 'Oath',
    points: [
      'Some deeds carry an Oath: a skill the class never teaches.',
      'A unit swears one Oath, ever, when it promotes. You choose which.',
      'The Oath has a slot of its own: it never takes one of the five skill slots.',
    ],
  },
  { tip: 'The Compendium lists every deed you have earned.' },
];

export const SCROLLS_HELP = [
  { lead: 'Scrolls wait in Team scrolls until you use them.' },
  {
    title: 'Two kinds',
    points: [
      { term: 'Skill scroll', text: 'teaches a skill to one unit (Roster → Skills → Teach).' },
      {
        term: 'Weapon art scroll',
        text: 'binds a weapon art to one weapon (Roster → Skills → Bind to weapon).',
      },
    ],
  },
  {
    title: 'Rules',
    points: [
      'A scroll is used up only once it is taught or bound.',
      'Five skills go into battle; a skill taught with all five slots full waits on the bench.',
      'A bound art stays on that weapon for this run.',
      'Some skills are commands, like Blink: they add an action, not an attack.',
    ],
  },
];

export function convoyHelp({ weapons, consumables }) {
  return [
    { lead: 'Storage shared by the whole army, managed between battles.' },
    {
      points: [
        {
          term: 'Carry',
          text: `Units fight only with what they hold: ${weapons} weapons or staves and ${consumables} consumables each.`,
        },
        { term: 'Store', text: 'moves a carried item into the convoy.' },
        { term: 'Withdraw', text: 'gives an item to the unit shown (tap it to pick another).' },
        { term: 'Use', text: 'heals, boosters and seals work on that unit straight from here.' },
        {
          term: 'Trade',
          text: 'swaps a convoy item for a carried one when the unit’s bag is full.',
        },
        {
          term: 'Discard',
          text: 'throws a carried or stored item away for good, after you confirm. It frees room.',
        },
        {
          term: 'Overflow',
          text: 'Rewards, purchases and a fallen ally’s gear land here when no one has room.',
        },
      ],
    },
  ];
}

const OBJECTIVE_GOALS = {
  rout: 'Defeat every enemy on the map.',
  seize: 'Defeat the boss, then move a Lord onto the throne and choose Seize.',
  // The kind alone; a battle that names its targets passes the sentence (BattleObjectives.statusView).
  defeat: 'Defeat the targets. The rest need not fall.',
};

/**
 * The rail's objective button. `text` is the scene's multi-line objective label;
 * `objective` is the battle's objective id (rout / seize / escape / defeat); `goal` is the
 * goal sentence the battle itself words ("Defeat the Voices. The rest need not fall."), which
 * takes the kind's stock one's place.
 */
export function objectiveHelp(text, bossLine = '', objective = '', goal = '') {
  const lines = String(text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const goalLine = goal || OBJECTIVE_GOALS[objective];
  const points = [...(goalLine ? [goalLine] : []), ...lines.slice(1)];
  return [
    lines[0] ? { lead: lines[0] } : null,
    points.length ? { points } : null,
    bossLine ? { title: 'Boss', points: [bossLine] } : null,
    { tip: 'If your commander falls, the run ends. Others can fall and the run goes on.' },
  ].filter(Boolean);
}

/** A terrain's special rule plus its numbers for the unit type asking. */
export function terrainHelp(terrain, moveType = 'Infantry') {
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  const def = num(terrain?.defBonus);
  const avo = num(terrain?.avoidBonus);
  const cost = num(terrain?.moveCost?.[moveType]);
  const rules = terrainRuleLines(terrain);
  return [
    rules.length ? { lead: rules.join(' ') } : null,
    {
      stats: [
        { label: TERRAIN_DEFENSE_LABEL, value: def == null ? '—' : signed(def) },
        { label: 'Avoid', value: avo == null ? '—' : signed(avo) },
        { label: 'Move cost', value: cost == null ? '✕' : cost, note: moveType },
      ],
    },
  ].filter(Boolean);
}
