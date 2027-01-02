// helpContent.js — All text content for Help and How to Play overlays
// Each Help page has { title, lines: [block] } (the block shapes are below); pages scroll.

import { GENERATED_HELP_TABS } from './generated/mechanicsHelp.js';
import { GAME_TITLE } from '../utils/gameIdentity.js';
import { isDescentEnabled, isDescentOnly } from '../engine/DescentSwitch.js';
import { CHURCH_PROMOTE_COST_LORD, CHURCH_PROMOTE_COST_RECRUIT } from '../utils/constants.js';
import { isSkillClosed } from '../engine/ClosedContent.js';
import { isWeaponUsesEnabled, weaponUsesConfig } from '../engine/WeaponUses.js';
import { withCommas } from '../utils/numberText.js';

// A page is a list of blocks, drawn by ui/helpBlocks.js. Every `text` is a whole sentence or
// phrase: the screen wraps it, so never break one by hand or line columns up with spaces.
const p = (text) => ({ text });
const head = (text) => ({ kind: 'head', text });
const item = (text) => ({ kind: 'item', text });
const term = (name, text, extra = {}) => ({ kind: 'term', term: name, text, ...extra });
const row = (...cells) => ({ kind: 'row', cells });
const columns = (...cells) => ({ kind: 'columns', cells });

export const STAT_DESCRIPTIONS = {
  HP: 'Hit Points. Unit dies at 0.',
  STR: 'Strength. Physical attack power.',
  MAG: 'Magic. Magical attack power.',
  SKL: 'Skill. Affects hit rate and crit.',
  SPD: 'Speed. Affects avoid and doubling.',
  DEF: 'Defense. Reduces physical damage.',
  RES: 'Resistance. Reduces magic damage.',
  LCK: 'Luck. Affects hit, avoid, and crit.',
  MOV: 'Movement. Tiles moved per turn.',
};

/** Arms › Weapon Uses (engine/WeaponUses.js), its numbers read from data; none while off. */
function weaponUsesPages() {
  const config = weaponUsesConfig();
  if (!isWeaponUsesEnabled(config)) return [];
  const uses = (tier) => config.byTier?.[tier];
  return [
    {
      title: 'Weapon Uses',
      lines: [
        p('Your weapons have uses each battle.'),
        ...['Iron', 'Steel', 'Silver', 'Legend', 'Epic'].map((tier) => term(tier, `${uses(tier)}`)),
        head('One use per fight it strikes in'),
        p('Attacking or countering, hit or miss. A double attack is still one use.'),
        p('All uses refill after each battle.'),
        p('Equip and the forecast show uses left.'),
        p(
          'A spent weapon cannot attack or counter. The unit switches to its next usable weapon, so carry a spare.',
        ),
        p('Enemy weapons never run out.'),
      ],
    },
  ];
}

const STATIC_HELP_TABS = [
  {
    label: 'Stats',
    pages: [
      {
        title: 'Unit Stats',
        lines: [
          ...Object.entries(STAT_DESCRIPTIONS).map(([stat, text]) => term(stat, text)),
          p('Growth rates determine how likely each stat is to increase on level-up.'),
        ],
      },
    ],
  },
  {
    label: 'Combat',
    pages: [
      {
        title: 'Damage Formulas',
        lines: [
          head('Physical Damage'),
          p('(STR + Weapon Might) - enemy DEF'),
          head('Magical Damage'),
          p('(MAG + Weapon Might) - enemy RES'),
          p('Critical Hit = 3x normal damage'),
          p('Minimum damage is always 0.'),
          p('Attacker strikes first, then defender counters if they can reach.'),
        ],
      },
      {
        title: 'Hit, Avoid, Crit',
        lines: [
          head('Hit Rate'),
          p('Weapon Hit + (SKL x 2) + LCK'),
          p('Attacks average two rolls, for both sides.'),
          p('75 Hit: ~87.5%; 25 Hit: ~12.5% actual.'),
          p('The forecast shows that real chance.'),
          head('Avoid'),
          p('(SPD x 2) + LCK + Terrain Bonus'),
          head('Critical Rate'),
          p('SKL/2 + Weapon Crit - enemy LCK'),
        ],
      },
      {
        title: 'Attack Speed & Doubling',
        lines: [
          head('Attack Speed (AS)'),
          p('SPD - MAX(0, Wpn Weight - STR/5)'),
          head('Doubling'),
          p('If your AS >= foe AS + 5, you attack twice in one combat.'),
        ],
      },
      {
        title: 'Weapon Triangle',
        lines: [
          item('Swords beat Axes (+10 Hit, +1 Dmg)'),
          item('Axes beat Lances (+10 Hit, +1 Dmg)'),
          item('Lances beat Swords (+10 Hit, +1 Dmg)'),
          p('Mastery rank weapons get a bigger bonus: +15 Hit, +2 Damage.'),
          p('Disadvantage: -10 Hit, -1 Damage.'),
          p('Bows, Tomes, Light, Breath, and Staves are outside the triangle.'),
        ],
      },
      {
        title: "The Entity's Reach",
        lines: [
          p('Its blows reach 3 tiles from its body. Its weapons answer from 4.'),
          p('Strike it from 4 away and it still counters.'),
          p(
            'Nightfall and up: a limb rises where you struck it from, and it strikes anyone beside a limb. Cut one down and the Entity bleeds.',
          ),
          p('Black Sun: a counter that lands drags you a tile in and roots you.'),
          p(
            'Danger draws its blows as the red zone and its counter as a fainter, dashed band just beyond it.',
          ),
        ],
      },
      {
        title: 'Who Will Attack',
        lines: [
          p('While you move a unit, an eye marks each foe that could strike its tile.'),
          term('Bright line', 'That foe would attack this unit there.'),
          term('Faint line', 'It would go for the unit the line points to instead.'),
          term('Dim eye', 'No line: it would hold.'),
          p(
            'It reads the foes you can see before any blow lands: a miss, a kill or a hidden foe can still change it.',
          ),
        ],
      },
      {
        title: 'Status Conditions',
        lines: [
          head('Sleep (Nightfall/Black Sun only)'),
          p('Unit cannot act. Wakes on damage or 50% chance each turn (3 turns max).'),
          head('Silence (Dusk and harder)'),
          p('Blocks magic, staves, weapon arts, and all skills. Physical attacks OK.'),
          head('Wounded (Grievous enemies)'),
          p('No HP recovery for 2 turns except from a staff: no drain, items, forts.'),
        ],
      },
      {
        title: 'Status Countermeasures',
        lines: [
          p('Enemy Mages/Sages/Bishops may carry status staves on higher difficulties.'),
          p('Danger shows their staff reach as a purple outline: Sleep or Silence.'),
          head('Countermeasures'),
          term('Herb', 'Cures all conditions (2 uses).'),
          term('Remedy', 'Cures and heals 10 HP (1 use).'),
          p('Use either on yourself or an adjacent ally.'),
          term('Unbinding staff', 'Cures an ally at 1-2 range (staff users only).'),
          term('Warding Charm', 'Accessory granting full status immunity.'),
        ],
      },
    ],
  },
  {
    label: 'Terrain',
    pages: [
      {
        title: 'Terrain Effects',
        lines: [
          columns('Name', 'Avo', 'Def', 'Notes'),
          row('Plain', '0', '0', 'Open ground'),
          row('Forest', '+20', '+1', 'Slows cavalry'),
          row('Mountain', '+30', '+2', 'Foot and fliers only'),
          row('Fort', '+20', '+2', 'Heals 10% HP/turn'),
          row('Throne', '+15', '+3', 'Heals 10% HP/turn'),
          row('Water', '+10', '0', 'Fliers only'),
          row('Wall', '--', '--', 'Impassable'),
          row('Village', '+10', '+1', 'Gold and supplies'),
          p('Healing shrinks each turn a unit rests.'),
          p("Village: end any unit's action on it (Wait works) before bandits raze it."),
          p('Some villages hang out a sign: see Village Signs.'),
          p('Move types: Foot, Armor, Cavalry, Flying. Flying ignores terrain cost.'),
        ],
      },
      {
        title: 'Fog of War',
        lines: [
          head('Your units see around them'),
          term('Foot, Armor', '3 tiles'),
          term('Cavalry', '4 tiles'),
          term('Flying', '5 tiles'),
          p('+2 on a Mountain. +1 for Thieves, Archers and all their promotions.'),
          p('Enemies beyond are hidden.'),
          p(
            'The fog lifts when an action ends: Wait, attack, staff, item, End Turn. A move alone reveals nothing, so Back can undo it freely.',
          ),
          p(
            'Ambush: a move that runs into a hidden enemy stops just before it. The enemy shows, the move is kept, and the unit can still act.',
          ),
        ],
      },
    ],
  },
  {
    label: 'Arms',
    pages: [
      {
        title: 'Weapon Types',
        lines: [
          head('9 weapon types'),
          term('Sword, Lance, Axe', 'Melee (range 1)'),
          term('Bow', 'Ranged only (range 2)'),
          term('Tome, Light', 'Magic (range 1-2)'),
          term('Breath', 'Dragon magic (range 1-2, enemy only)'),
          term('Staff', 'Healing, limited uses (see Staves)'),
          term('Scroll', 'Teaches a skill (consumable)'),
          head('Weapon Ranks'),
          p('Prof (base) and Mast (promoted). Higher rank = access to stronger arms.'),
          p('Tiers: Iron < Steel < Silver < Legend'),
        ],
      },
      ...weaponUsesPages(),
      {
        title: 'Weapon Arts',
        lines: [
          p('Weapon Arts are special combat techniques. They modify combat (Mt/Hit/Crit/etc).'),
          head('How to use'),
          p('Attack -> Weapon Arts -> choose an art.'),
          p('Cost is paid only on confirmed combat.'),
          head('Limits'),
          p('Status text shows why an art is unavailable.'),
          term('Req Prof', 'Base proficiency for that weapon.'),
          term('Req Mast', 'Mastery proficiency for that weapon.'),
          head('Availability sources'),
          item('Act unlocks apply during the current run.'),
          item('Meta unlocks are active from run start.'),
        ],
      },
      {
        title: 'Staves',
        lines: [
          p('Staves heal allies, recruits and caravans.'),
          head('Limited uses per battle'),
          term('Heal', '3'),
          term('Solace', '2'),
          term('Farcall', '1'),
          term('Remembrance', '1'),
          term('Canticle', '1 (heals an area)'),
          p('Uses reset at the start of each battle.'),
          head('MAG bonus uses'),
          term('MAG 8+', '+1 use'),
          term('MAG 14+', '+2 uses'),
          term('MAG 20+', '+3 uses'),
          term('Fold Staff', 'MAG 16/22 instead, max 3'),
          p('Heal amount = MAG + staff heal base.'),
          p('When uses run out, unit auto-switches to a combat weapon.'),
        ],
      },
      {
        // The tags item cards show under a weapon's name (engine/ItemKeywords.js).
        title: 'Weapon Tags',
        tags: [
          'keyword',
          'crit',
          'brave',
          'reaver',
          'effective',
          'poison',
          'drain',
          'slow',
          'thrown',
          'relic',
          'unique',
          'one per run',
        ],
        lines: [
          p("Tags under a weapon's name state its rule."),
          term('Crit N', 'Built for critical hits (3x dmg).'),
          term('Strikes twice', 'Every attack hits twice.'),
          term(
            'Beats Axes (etc.)',
            'Reverses the triangle; it loses to what its type usually beats.',
          ),
          term('x3 vs Armored (etc.)', 'Triple might against that kind of enemy.'),
          term(
            'x3 vs Dark',
            'Dark Knights, Warlocks, Necromancers, Circle Adepts, Zombies, Revenants, dragons and the Entity.',
          ),
          term('Every bow', 'Triple might against fliers.'),
          term('Every Light tome', 'Triple might against Zombies and Revenants.'),
          term('Poison N', 'Target loses N HP after combat if the weapon hit.'),
          term('Drains HP', 'Heals for damage dealt.'),
          term('−1 Move on hit', 'Slows its target for a turn; hits do not add up.'),
          term('Halves DEF', 'Halves the target DEF.'),
          term('Thrown, Wind gust, Range', 'Its reach.'),
          term('Uses MAG', 'A magic sword (MAG vs RES).'),
          term('+5 DEF (etc.)', 'Bonus while equipped.'),
          p('The line above says what it is: Silver Lance, Legend Sword.'),
          p(
            'Legend and Epic weapons are one of a kind: once you hold one, no copy turns up again that run.',
          ),
        ],
      },
      {
        // docs/specs/epic-weapons.md
        title: 'Epic Weapons',
        tags: ['epic', 'trophy', 'unique'],
        lines: [
          p(
            'Epic weapons are one of a kind: Steel or Silver strength with a rule of their own, often with a catch. Their tags name it.',
          ),
          term('Finds', 'A weapon reward sometimes turns up an Epic weapon from Act I on.'),
          term(
            'Trophies',
            'Once you have beaten a boss on this save, its own weapon can turn up in the loot from its act on.',
          ),
          p('Never sold in shops. One of each a run.'),
        ],
      },
      {
        title: 'Legendary Weapons',
        lines: [
          term('Ragnarok', 'Sword, range 1-2, +5 DEF'),
          term('Namethief', 'Sword, drains HP dealt'),
          term('Twinsworn', 'Sword, attacks twice'),
          term('Doomblade', 'Lance, range 1-2'),
          term('Starfall', 'Bow, range 2-3'),
          term('Tidebreaker', 'Axe, +5 DEF/RES'),
          term('Ruin', 'Axe, ignores triangle penalty'),
          term('Daybreak', 'Sword, x3 vs dragons, undead'),
          term('Breachbolt', 'Tome, range 3-10 (limited shots, refilled each battle)'),
        ],
      },
    ],
  },
  {
    label: 'Skills',
    pages: [
      {
        title: 'Skill Types',
        lines: [
          term('Passive', 'Always active (Cold Eye, etc.)'),
          term('Aura', 'Buffs nearby allies (Charisma)'),
          head('On-Attack: proc on hit'),
          p('Reclaim, Umbra, Constellation, Flurry, Fell Stroke'),
          term('Corona', 'Reclaim, then x1.5'),
          term('Immolation', 'Negate RES'),
          head('On-Defend: proc when attacked'),
          term('Shieldwall / Spellward', 'Halve physical / magical damage'),
          term('Reprieve', 'Survive lethal at 1 HP (once)'),
          term('Stifle', 'SPD% to negate the enemy follow-up'),
          head('Combat Start'),
          p("Forestall, Seethe, Guard, Death's Door, Riposte, Onslaught, Quickstep"),
        ],
      },
      {
        title: 'Kill & Opening Skills',
        lines: [
          head('On-Kill: proc when you fell a foe'),
          term("Reaper's Due", 'Heal 25% of max HP.'),
          term('Quickening', '+1 SPD for the battle, up to +5 (gone when the battle ends).'),
          p('A counter-kill counts. Once per fight, however many foes fall.'),
          p('Deathburst, terrain and poison do not.'),
          head('Combat Start (you attack)'),
          term('Uncanny Blow', '+30 Hit.'),
          term('Warded Advance', '+6 RES.'),
          head('Combat Start (low HP)'),
          term('Defiant', '+4 DEF and RES at 25% HP or less.'),
        ],
      },
      {
        title: 'Action & Movement Skills',
        lines: [
          head('Shove'),
          p('Push an adjacent ally 1 tile away. Onto Ice, the ally slides on.'),
          p('Learned from Scroll or recruit pool.'),
          head('Pull'),
          p('Pull adjacent ally toward you while stepping back. Both units move.'),
          head('Canto: move again after acting'),
          p('Parting Step: half of what is left.'),
          {
            text: 'W/own tile skips; after, Wait or Back.',
            mobileText: 'Menu skips; after a move, Wait or Back.',
          },
          head('Personal'),
          p('Lords learn a unique skill at level 20, or promoted level 10.'),
        ],
      },
      {
        title: 'Ability Skills',
        lines: [
          p('In the Ability menu of a unit:'),
          head('Smite'),
          p('Push an adjacent enemy 2 tiles away. One blocked tile: it moves just 1.'),
          p('Onto Ice, the foe slides on.'),
          p('Bosses, the Entity, Anchored and rooted foes cannot be pushed.'),
          head('Transfuse'),
          p('Give up to 10 HP to an adjacent ally. You keep at least 1 HP. No EXP.'),
          p('Each ends the action. No use limit.'),
        ],
      },
      {
        title: 'Once Per Battle',
        lines: [
          head('Great Sacrifice'),
          p('Pay up to 10 HP (never your last). Allies within 2 tiles heal as much.'),
          ...(isSkillClosed('goddess_dance')
            ? []
            : [
                head('Dawn Dance (Bard, Lv 5)'),
                p('Refresh every adjacent ally who has acted. Dancers are not refreshed.'),
                p('No scroll teaches it.'),
              ]),
          head('Blink Strike'),
          p(
            'Warp to a free tile within 4, beside a foe you see, and attack it: one action. Equipped weapon, no art, no Canto.',
          ),
          p('Back out before Confirm and nothing has moved.'),
        ],
      },
      {
        title: 'Pass',
        lines: [
          head('Pass (Trickster, or a Scroll)'),
          p('Move through enemy units, but never stop on one.'),
          p('Ice still ends a slide at any unit.'),
          p(
            'In fog, a hidden foe on your way does not stop you; one on the tile you chose does, and you stop short.',
          ),
        ],
      },
      {
        title: 'Steal & Carriers',
        lines: [
          p('Some foes carry an item (a sack pip marks them; inspect one to see it).'),
          head('Steal (Thief)'),
          p('Take an adjacent carrier’s item.'),
          p('Your attack speed must be at least theirs, or the row reads Too slow.'),
          p('It goes to your bag, then the convoy; with neither free, Steal is refused.'),
          p('Ends the action. One item per carrier.'),
          p('A carrier that falls first loses it.'),
          term('Gold Pouch', 'Use it or sell it for gold.'),
        ],
      },
      {
        title: 'Treasure Chests',
        lines: [
          p('Some maps hold a chest. Nothing can walk over it while it is closed.'),
          head('Break it'),
          p('Any unit with a weapon in reach can. That is its action.'),
          p('The first of your units to end an action on the tile takes the item.'),
          head('Steal from it (Thief, Assassin, Trickster)'),
          p('Step onto the closed chest and choose Steal. That is one action in all.'),
          p('Foes leave the item alone. If the battle ends first, it is lost.'),
        ],
      },
      {
        title: 'Village Signs',
        lines: [
          p('A village with a sign gives something else than gold. The route map names it.'),
          term('Smith', 'Forges the weapon of the unit that visits: +1 Might, free.'),
          term('Scholar', 'A skill or weapon art scroll your army can use.'),
          term(
            'Healer',
            'Your whole army back to full HP, and supplies. A win also mends a lingering injury.',
          ),
          term('Hunter', 'An accessory you do not have yet.'),
          p('Nothing to forge or give? The village pays gold.'),
        ],
      },
      {
        title: 'Hidden Shops',
        lines: [
          p('Some maps hold a trader’s stall. The route map never says which.'),
          p('Move a unit onto it and choose Shop. Looking is free.'),
          p(
            'You may buy one of its three rare items, below the usual price. That is the unit’s action, and the stall closes.',
          ),
          p(
            'Only gold you carried into the battle counts. A foe standing on the stall keeps you out.',
          ),
        ],
      },
      {
        title: 'Learning Skills',
        lines: [
          p('Three ways to learn skills:'),
          head('1. Class Level-Up'),
          p('Many classes learn a skill at level 10 (e.g. Myrmidon learns Forestall).'),
          p('Promoted units pick up any missed base-class skill at promoted Lv 10.'),
          head('2. Scroll Items'),
          p('Use a Scroll to teach its skill. Found as rare loot drops.'),
          head('3. Class Innate'),
          p('Promoted classes gain a free skill (e.g. Swordmaster gets Cold Eye).'),
        ],
      },
      {
        title: 'Skill Loadout',
        lines: [
          p('5 skills and 3 abilities go into battle.'),
          p(
            'Abilities are skills used as an action (Shove, Dance, Steal, Blink): they have their own slots.',
          ),
          p(
            'One learned with its slots full waits on the bench: swap them between battles in Roster > Skills.',
          ),
          p('Personal and class skills stay equipped.'),
        ],
      },
      {
        title: 'Class Mastery & Traits',
        lines: [
          head('Class Mastery'),
          p(
            'Fight ~8 battles in one class to master it. A mastered unit gains a permanent, class-flavored combat perk (e.g. Duelist’s Edge: +Crit).',
          ),
          p('A ★ marks mastered units.'),
          p('Promoting keeps your progress; reclassing starts a new family.'),
          head('Traits'),
          p(
            'Recruits are born with 0-2 traits, lords with one: body, temper, situational combat edges, mastery or XP.',
          ),
          p('Traits fit the class they roll on and never replace a perk.'),
        ],
      },
      {
        title: 'Marks',
        lines: [
          head('A rare gift of the Hollow Sun'),
          p(
            'About 1 recruit in 10 bears one (Home Base: Marked Blood). Lords, the veteran and foes never do.',
          ),
          p('It shows under the traits, and procs in battle, never on demand.'),
          head('The five Marks'),
          term('Forge 20%', 'An art costs no HP.'),
          term('Hunt 15%', 'A strike hits for +5.'),
          term('Ember 20%', 'A kill heals 5 HP.'),
          term('Veil 15%', 'A magic hit is halved (never twice with Spellward).'),
          term('Road 25%', '+1 MOV for the turn.'),
          p('Silence does not stop a Mark.'),
        ],
      },
      {
        title: 'Deeds & Epithets',
        lines: [
          head('Titles come from what units do'),
          p(
            'Hold a bridge through the enemy phase, fell a boss, survive on one HP: the march remembers.',
          ),
          p('A deed earns a title, like "Who Held the Bridge".'),
          p('The greatest shows; pick another (or none) in the roster.'),
          head('Oaths'),
          p('Some deeds carry an Oath: a skill its class never teaches.'),
          p('A unit swears one, at promotion; choose which in the roster or chooser.'),
          p('Deeds are found by playing. The Compendium lists those you earned.'),
        ],
      },
    ],
  },
  {
    label: 'Promo',
    pages: [
      {
        title: 'Promotion',
        lines: [
          p('Requires: Level 10+ and Sovereign Seal'),
          head('Benefits'),
          item('Stat bonuses (varies by class)'),
          item('New weapon proficiencies'),
          item('Class innate skill (free)'),
          item('Access to Mastery-rank weapons'),
          p('After promotion, level resets to 1. Growth rates continue from new class.'),
          p(
            'Most base classes choose between two promoted classes. Each lord has one of their own.',
          ),
        ],
      },
    ],
  },
  {
    label: 'Goals',
    pages: [
      {
        title: 'Battle Objectives',
        lines: [
          head('Rout'),
          p('Defeat all enemies on the map.'),
          head('Seize'),
          p('Move your lord onto the Throne tile after defeating the boss guarding it.'),
          head('Defeat'),
          p('Fell the named targets. The rest of the foes need not fall.'),
          head('Prisoner'),
          p(
            'Beat the Captor and Talk to the prisoner with a lord, in either order. Foes leave the prisoner alone.',
          ),
          head('Escape'),
          p('Get every Lord to an escape square. Pursuers arrive endlessly — outrun them!'),
          p('Other units may exit early for gold.'),
        ],
      },
      {
        title: 'Battle Stakes & Rewards',
        tags: ['loot', 'rewards', 'reroll', 'branching threads', 'level up'],
        lines: [
          p(
            'If your commander falls, the run ends immediately. Other units can fall but the run continues.',
          ),
          p('Par: target turns for better clear rewards. See Par & Turn Ratings.'),
          head('Branching Threads (Home Base, Supply)'),
          p(
            'Rerolls per run, one pool for both: a battle’s loot choices before your first pick, or a level-up’s gains once revealed. The new roll stands.',
          ),
        ],
      },
      {
        title: 'Par & Turn Ratings',
        tags: ['par', 'rating', 'turns', 'exp', 'gold', 'patient dawn'],
        lines: [
          p("Par is the battle's target turn count."),
          p(
            'More foes, a bigger map and rough ground raise it. Seize, Escape and Defeat start higher; harder rungs set it tighter.',
          ),
          p(
            "Castles, Mire Crossing, Three Roads, its Keep, the Long Road, the Warband, Two Camps, a prisoner stop, the Toll-House, Toll Crossing, the Guardian's hall and the Vigil add 1-3.",
          ),
          head('Rating (turns taken vs par)'),
          columns('Rank', 'Turns', 'EXP'),
          row('S', '3+ turns under par', 'x1.25'),
          row('A', 'par or under', 'x1.10'),
          row('B', '1-3 turns over', 'x1.00'),
          row('C', '4+ turns over', 'x0.90'),
          p('EXP is rated on the turn it is earned: fast early kills keep the S boost.'),
        ],
      },
      {
        title: 'Par Rewards',
        tags: ['par', 'gold', 'bonus', 'rating', 'late', 'enrage', 'dawn tithe'],
        lines: [
          head('Par gold at victory, by act'),
          columns('Rank', 'I', 'II', 'III', 'IV', 'Final'),
          row('S', '375', '750', '1250', '1750', '2250'),
          row('A', '225', '450', '750', '1050', '1350'),
          row('B', '93', '187', '312', '437', '562'),
          row('C', '0', '0', '0', '0', '0'),
          head('Running long (3+ turns over par)'),
          p(
            'EXP and all gold shrink: kills, the victory bonus and par gold. Every 2 more turns cut deeper, to x0.1.',
          ),
          p('A boss enrages at par +2, or turn 12 if sooner, but never before par +1.'),
          p('The Eclipse, Patient Dawn and Dawn Tithe read par too.'),
        ],
      },
      {
        title: 'Undead Remains',
        tags: ['zombie', 'revenant', 'undead', 'bones', 'remains', 'smash', 'revive'],
        lines: [
          p('Zombies and Revenants rise again: a fallen one leaves bones on its tile.'),
          p('The number on the bones counts the enemy phases until it rises at half HP.'),
          p('At 1 (red) it rises next enemy phase.'),
          head('Smash'),
          p('With bones in weapon reach, choose Smash and pick the pile (all of it).'),
          p("Always works: no roll, counter or EXP, and ends the unit's action."),
          p('Rout waits until every pile is gone.'),
          p('Light magic and Daybreak leave no bones.'),
          p('A risen foe stays down when it falls again.'),
        ],
      },
      {
        title: 'Necromancers',
        tags: ['necromancer', 'skeleton', 'raise', 'undead', 'bones', 'crumble'],
        lines: [
          p(
            'A Necromancer raises Skeletons: each enemy phase it has fewer than two, one rises beside it and acts.',
          ),
          p('A Skeleton pays no gold, a quarter of the EXP and counts for no kill deed.'),
          p('Fell the Necromancer and its own Skeletons crumble (no gold, no EXP).'),
          p('It holds near its post: dive for it.'),
        ],
      },
      {
        title: 'The Court Circle',
        descentOnly: true,
        tags: ['circle adept', 'hollowed', 'court circle', 'rite', 'voice', 'act v'],
        lines: [
          p('Circle Adepts speak the rite: warded against magic, soft to steel.'),
          p('They strike from a post and hold it.'),
          p('The Hollowed are soldiers it emptied: slow and dull, with no skills at all.'),
          p('Neither ever carries an item.'),
        ],
      },
      {
        title: 'The Vigil',
        descentOnly: true,
        tags: ['vigil', 'voice', 'ward', 'circle', 'waking', 'abyss', 'act v'],
        lines: [
          p('Four Voices speak the rite on four stones. Fell them all to win.'),
          p(
            'Each Voice is warded: no blow hurts it while its circle stands. Stand on the circle and Unweave: it breaks at once and calls no more.',
          ),
          p('A Voice and its circles share pips.'),
          p('The Waking cannot fall while any other Voice still speaks.'),
          p('The drop between the stones is the Abyss: only fliers cross it.'),
        ],
      },
      {
        title: "The Lieutenant's Sight",
        descentOnly: true,
        tags: ['lieutenant', 'double turn', 'red threads', 'root', 'glass', 'act v'],
        lines: [
          p(
            'Red threads gather on five tiles, then close when your turn ends. Whoever still stands there is rooted for a turn. Unbinding cures it.',
          ),
          p(
            'On Nightfall he also counts down to a double turn: every 4 turns, every foe acts twice. On Black Sun, every 3.',
          ),
          p('Danger shows how far foes reach with both moves. It ends when he falls.'),
        ],
      },
      {
        title: 'The Eclipse',
        lines: [
          p('Battle time darkens the Hollow Sun.'),
          item('Win 3+ turns under par: the sun holds.'),
          item('Each turn past that: +1 shadow.'),
          item('Shadow lands only when you win.'),
          p(
            'The dark takes the map ahead: outer lanes first, then inward. Taken places become harder battles with elite spoils (pick 2 of 4).',
          ),
          p('Pale · Waning · Umbral · Totality · Hollow'),
          p(
            'Deeper phases raise enemy levels and affixes. Act bosses and church Kindle lift shadow.',
          ),
        ],
      },
      {
        title: 'Node Types',
        lines: [
          term('Battle', 'Standard combat encounter.'),
          term(
            'Red ring',
            'The Lieutenant’s mark (Nightfall and Black Sun): an elite fight against his own soldiers. Red threads root whoever stands on them, and on Black Sun foes act twice every 3 turns. Both end when the captain falls. A road always goes round it.',
          ),
          term(
            'Recruit',
            'Battle with an NPC to recruit. Talk to them with your lord! Some are prisoners: beat their Captor too.',
          ),
          term(
            'Shop',
            'Buy, sell, and forge weapons. Forging costs more on better weapons: Iron ×0.6, Steel ×1, Silver and Epic ×1.5, Legend ×2.',
          ),
          term(
            'Ruins',
            'Pre-boss camp: rest (heal, revive) or scavenge marked-up wares. One only.',
          ),
        ],
      },
      {
        title: 'Services & Bosses',
        lines: [
          head('Church'),
          p('Heal and revive allies. Then one vow: promote units, or take a blessing.'),
          p(
            `Promotion: ${withCommas(CHURCH_PROMOTE_COST_RECRUIT)} G, lords ${withCommas(CHURCH_PROMOTE_COST_LORD)} G.`,
          ),
          head('Colosseum'),
          p('Wager on fights or hire mercenaries.'),
          head('Boss'),
          p('Powerful boss at end of each act. Defeat to advance to the next act.'),
        ],
      },
    ],
  },
  {
    label: 'Meta',
    pages: [
      {
        title: 'Meta-Progression',
        lines: [
          p('Two currencies earned each run:'),
          term('Valor', 'Hero upgrades: Lords, Equipment, Skills'),
          term('Supply', 'Army upgrades: Recruits, Economy, Battalion'),
          p('Both earn the same amount per run.'),
          p('Later acts pay more per battle; a finished run pays the most.'),
          p('Spend at the Home Base. Upgrades persist across all runs.'),
        ],
      },
      {
        title: 'Gaspar the Veteran',
        tags: ['gaspar', 'veteran', 'traits', 'measured step', 'no-meta'],
        lines: [
          p('Gaspar joins every new run.'),
          p('His traits explain his fixed kit. Inspect them in Roster > Stats.'),
          p('He earns little XP and barely grows. Let him weaken foes; others take kills.'),
          p('Measured Step uses remaining movement after a noncombat action, never a fight.'),
          p('His personal skills cannot be benched.'),
          p('Win with meta disabled to earn the no-meta victory badge.'),
        ],
      },
      {
        // the libraries' licences ask for this credit (docs/music-credits.md)
        title: 'Music Credits',
        tags: ['credits', 'music', 'soundtrack', 'licence', 'license', 'about'],
        lines: [
          p('An original score, composed in code and played by free sample libraries:'),
          head('Sonatina Symphonic Orchestra'),
          p('Mattias Westlund & contributors'),
          p('CC Sampling Plus 1.0'),
          head('Virtual Playing Orchestra 3'),
          p(
            'Paul Battersby, with samples by Jeff Glatt (No Budget Orchestra) and Mattias Westlund, CC BY-SA',
          ),
          p('SFZ edition via an unofficial mirror'),
          head('More libraries'),
          p('VSCO 2 CE, VCSL: Versilian Studios'),
          p('GeneralUser GS: S. Christian Collins'),
          p('Virtuosity Drums, Growlybass, Emilyguitar, Splendid Grand Piano'),
          p('The soundtrack is CC BY-SA 4.0.'),
        ],
      },
    ],
  },
  {
    label: 'Input',
    tags: ['controls', 'gamepad', 'controller', 'keyboard', 'mouse', 'buttons', 'hotkeys'],
    pages: [
      {
        title: 'Gamepad Controls',
        lines: [
          term('D-Pad/Stick', 'Move cursor & menu focus'),
          term('A', 'Confirm / select'),
          term('B', 'Cancel / back'),
          term('X', 'Cycle danger zones'),
          term('Y', 'Roster'),
          term('LB / RB', 'Cycle units (battle), cycle tabs (menus)'),
          term('LT', 'Inspect unit / tile'),
          term('Start', 'Pause menu'),
          p('Xbox-style names shown. Nintendo pads swap the A/B button positions.'),
        ],
      },
      {
        title: 'Keyboard & Mouse',
        mobileTitle: 'Touch Controls',
        lines: [
          term('Left click', 'Select / move / menus', { mobileTerm: 'Tap / drag' }),
          term(
            'Click a foe',
            'Inspect it: its reach, then Details (V). Right click inspects anyone',
            {
              mobileTerm: 'Inspect',
              mobileText: 'Tap a unit for details',
            },
          ),
          term('ESC', 'Cancel / pause', {
            mobileTerm: 'Cancel/Menu',
            mobileText: 'Go back / pause',
          }),
          term('E', 'End turn', {
            mobileTerm: 'End turn',
            mobileText: 'Confirm to end your turn',
          }),
          term('D', 'Cycle danger zones', {
            mobileTerm: 'Danger',
            mobileText: 'Cycle enemy ranges',
          }),
          term('O', 'Roster', { mobileTerm: 'Roster', mobileText: 'View your units' }),
          term('V', 'Unit details (inspected)', {
            mobileTerm: 'Unit details',
            mobileText: 'Tap the inspection panel',
          }),
          term('W', 'Wait (end move early)', {
            mobileTerm: 'Wait',
            mobileText: 'Finish the unit action',
          }),
          term('R', 'Rewind (restore: 1 Vision)', {
            mobileTerm: 'Rewind',
            mobileText: 'Restore costs 1 Vision',
          }),
          term('Left/Right', 'Swap weapon in forecast', {
            mobileTerm: 'Weapon ‹/›',
            mobileText: 'Compare attack forecasts',
          }),
          {
            text: 'Press / in this overlay to search.',
            mobileText: 'Tap tabs and arrows to browse help.',
          },
        ],
      },
    ],
  },
];

export const HELP_TABS = [...STATIC_HELP_TABS, ...GENERATED_HELP_TABS];

/**
 * The tabs a player is shown: a page marked `descentOnly` (the Court Circle) appears only
 * once the Descent is switched on in `gameData` (engine/DescentSwitch.js). `HELP_TABS`
 * stays the whole catalog.
 */
export function helpTabsFor(gameData) {
  if (isDescentEnabled(gameData)) return HELP_TABS;
  return HELP_TABS.map((tab) => ({
    ...tab,
    pages: (tab.pages || []).filter((page) => !isDescentOnly(page)),
  }));
}

// Four short pages for a new player: whole paragraphs, each with a short bold lead
// (`lead`) so a phone reader can skim, and `mobileText` where a touch player presses
// something else. The Help pages (HELP_TABS) hold the detail.
export const HOW_TO_PLAY_PAGES = [
  {
    title: 'The Run',
    summary: 'The road, the acts, your commander',
    paragraphs: [
      {
        text: `${GAME_TITLE} is a tactical RPG played as a roguelike: every run is a new road, a new army and new rewards.`,
      },
      {
        lead: 'The road.',
        text: 'A run is a road of acts, each ending at a boss. On the route map you choose your way through battles, shops, churches, events and recruits. Harder difficulties add an act and a deadlier last foe.',
      },
      {
        lead: 'What carries on.',
        text: 'Wounds, gold and items carry from one stop to the next. Churches heal the army, and can bring back an ally who fell.',
      },
      {
        lead: 'Your commander.',
        text: 'If your commander falls, the run ends. Anyone else who falls is gone for the rest of the run unless a church raises them.',
      },
      {
        lead: 'The Eclipse.',
        text: "It is the run's clock. The longer your battles run against their par (the turn count each one shows), the darker the Hollow Sun grows, and the dark swallows places on the road ahead, turning them into harder fights with richer spoils.",
      },
    ],
  },
  {
    title: 'Combat Basics',
    summary: 'Turns, the forecast, Danger',
    paragraphs: [
      {
        lead: 'Turns.',
        text: 'Battles are fought on a grid. On your phase each unit moves, then attacks, uses an item or waits; then every enemy takes its move.',
      },
      {
        lead: 'The forecast.',
        text: "Before a blow lands, it shows both sides' damage and their chances to hit and to crit. Nothing happens until you confirm.",
      },
      {
        lead: 'The weapon triangle.',
        text: 'Swords beat axes, axes beat lances and lances beat swords: the winner gains +10 Hit and +1 damage. Bows and magic stand outside it.',
      },
      {
        lead: 'Attack Speed.',
        text: "SPD, less any weapon weight a unit's strength can't carry. With 5 more than your foe, you attack twice.",
      },
      {
        lead: 'Terrain.',
        text: 'Forests and forts add Avoid and Defense, and a fort or throne mends the unit standing on it, less each turn it rests there.',
      },
      {
        lead: 'Danger.',
        text: "Press D to see every tile an enemy can strike next. Press again for an outline, again to hide it. A purple edge marks a status staff's reach.",
        mobileText:
          "Tap Danger to see every tile an enemy can strike next. Tap again for an outline, again to hide it. A purple edge marks a status staff's reach.",
      },
      {
        lead: 'Goals and par.',
        text: 'Every map names its goal: rout the enemy, seize a throne, escape, or defeat a named foe. Win in fewer turns than par for bonus gold and XP.',
      },
      {
        lead: 'Vision.',
        text: 'Press R to take back a turn that went wrong. Each rewind spends a Vision charge, and charges last the whole run.',
        mobileText:
          'Tap Rewind to take back a turn that went wrong. Each rewind spends a Vision charge, and charges last the whole run.',
      },
    ],
  },
  {
    title: 'Getting Stronger',
    summary: 'Levels, promotion, skills, loot',
    paragraphs: [
      {
        lead: 'Levels.',
        text: "Units earn XP in battle. Every 100 XP is a level, and each stat may rise by the unit's growth rates.",
      },
      {
        lead: 'Promotion.',
        text: 'From level 10 a Sovereign Seal, or a church for gold, promotes a unit: higher stats, new weapon types and a class skill.',
      },
      {
        lead: 'Skills.',
        text: 'A unit carries up to 5 skills and 3 abilities. Scrolls teach more; a skill learned with no room waits on the bench, in the Roster.',
      },
      {
        lead: 'Weapon arts.',
        text: 'Special strikes paid for in HP. An art scroll binds its art to one weapon, from the Roster, and the strongest arts ask for Mastery rank.',
      },
      {
        lead: 'Rewards.',
        text: 'After each battle, take one of three reward cards: a weapon, an item, gold, a scroll or a whetstone. Shops sell and forge; blessings, from the shrine and from bosses, bend the rules of a run.',
      },
    ],
  },
  {
    title: 'Between Runs',
    summary: 'Valor, Supply, Home Base',
    paragraphs: [
      {
        lead: 'Valor and Supply.',
        text: 'Every run pays both when it ends: a share for each battle won and each act reached, and the most for a victory.',
      },
      {
        lead: 'What they buy.',
        text: 'Valor buys upgrades for your lords, their starting equipment and their skills. Supply buys stronger recruits, a better economy and a larger army.',
      },
      {
        lead: 'Home Base.',
        text: 'Spend them there before a run. Upgrades last for every run after.',
      },
      {
        lead: 'Difficulty.',
        text: 'Win on First Light to unlock Dusk, then Nightfall and Black Sun. Each is harder, goes deeper and pays more.',
      },
      {
        lead: 'More to read.',
        text: 'More Info explains every rule in detail, and the Compendium keeps everything you have found.',
      },
    ],
  },
];

/** A guide paragraph as one line of text (its lead first), for the input in use. */
export function howToPlayParagraphText(paragraph, mobile = false) {
  const text = mobile ? (paragraph.mobileText ?? paragraph.text) : paragraph.text;
  return paragraph.lead ? `${paragraph.lead} ${text}` : text;
}
