// prologueContent — every line the prologue's coach, tips and nudges say
// (docs/specs/prologue-chapter.md §2 "One voice"). Pure: no DOM, no Phaser.
//
// How much to write: one goal of a few words and at most one short sentence under it
// (tests/PrologueContent.test.js holds the lengths). Say what is unusual about this game
// and leave out what the screen already shows (the rail's terrain and reach lines, the
// forecast's own labels, the objective) or a tap makes plain.
//
// Beats in data/prologue.json name copy by id (`coach: <id>`, `tip: <id>`); spoken
// lines (`dialogue: <key>`) live in data/dialogue.json under `prologue`. Each entry is a
// function of a plain context so touch and desktop read differently ("Tap" / "Click"):
//   ctx.touch        phrase for taps instead of clicks
//   ctx.lord         the commander's name (Edric)

import { isWeaponUsesEnabled } from '../engine/WeaponUses.js';

const tap = (ctx) => (ctx?.touch ? 'Tap' : 'Click');
const lordOf = (ctx) => ctx?.lord || 'Edric';
// The gate's tile: the coach docks on the side away from it, never over the throne.
const throneAnchor = (ctx) => (ctx?.throneTile ? { kind: 'tile', ...ctx.throneTile } : null);

/**
 * Coach goals: the objective line over the map while a guided step is live.
 * @returns {{ goal: string, detail: string, anchor: object|null }}
 */
export const PROLOGUE_COACH = Object.freeze({
  p1_select_edric: (ctx) => ({
    goal: `${tap(ctx)} ${lordOf(ctx)}`,
    detail: '',
    anchor: { kind: 'unit', name: lordOf(ctx) },
  }),
  p1_move_to_fort: (ctx) => ({
    goal: 'Move onto the Fort',
    detail: 'Cover: less damage, harder to hit.',
    anchor: { kind: 'tile', ...(ctx?.gateTile || {}) },
  }),
  // P3, The Seer on the Road (§6 P3): goals name an aim, never a tile.
  p3_reach_sera: (ctx) => ({
    goal: `Reach ${ctx?.npc || 'Sera'} and Talk`,
    // By name: her robe reads blue, so "the green unit" misled (QA, Oct 2026).
    detail: `Stop ${lordOf(ctx)} next to ${ctx?.npc || 'Sera'}. Only a lord can Talk.`,
    anchor: { kind: 'unit', name: lordOf(ctx) },
  }),
  p3_sera_acts: (ctx) => ({
    goal: `${ctx?.npc || 'Sera'} can act right away`,
    detail: '',
    anchor: { kind: 'unit', name: ctx?.npc || 'Sera' },
  }),
  // P4, The Quarry Gate (§6 P4): prompts fade, so the coach names only the objective.
  p4_objective: (ctx) => ({
    goal: `Defeat ${ctx?.boss || 'Varro'}, then Seize the gate`,
    detail: Number.isFinite(ctx?.par) ? `Bonus gold if you win by turn ${ctx.par}.` : '',
    anchor: throneAnchor(ctx),
  }),
  p4_seize: (ctx) => ({
    goal: 'Seize the gate',
    detail: `Move ${lordOf(ctx)} or another lord onto it, then Seize.`,
    anchor: throneAnchor(ctx),
  }),
});

/**
 * Tip copy by id (a beat's `tip`): one line in the coach's strip, in the open
 * forecast's notes, or as a tooltip beside the victory band (a `victory` beat's).
 */
export const PROLOGUE_NOTES = Object.freeze({
  // A tooltip at P1's victory: what a genre player would get wrong is that uses come back
  // (data/weaponUses.json). Nothing to say with durability off.
  p1_weapon_uses: () => (isWeaponUsesEnabled() ? 'Weapon uses refill after every battle.' : ''),
  // P1's first forecast: a sword against an axe, the advantage on show.
  battle_triangle: () => 'Swords beat axes, axes beat lances, lances beat swords.',
  // P2, Old Hands (docs/specs/prologue-chapter.md §6 P2).
  p2_veteran_kills: (ctx) => {
    const name = ctx?.veteran || 'Gaspar';
    return `${name} barely grows. Let him weaken foes and ${lordOf(ctx)} finish them.`;
  },
  p2_lances_beat_swords: (ctx) =>
    `Lances beat swords: let ${ctx?.veteran || 'Gaspar'} open, then ${lordOf(ctx)} finish.`,
  // The sword taken after P1, in the first forecast it is used in: the number it changes.
  p2_steel_sword: (ctx) =>
    `Heavy steel slows ${lordOf(ctx)}. He needs 5 more Attack speed than the foe to strike twice.`,
  p2_rapier: (ctx) =>
    `Light, so ${lordOf(ctx)} is quick. With 5 more Attack speed than the foe he strikes twice.`,
  p2_jian: () => "Crit is each strike's chance of triple damage. The Jian is made for it.",
  battle_danger_zone: (ctx) =>
    `${ctx?.touch ? 'Danger' : 'Danger [D]'} shows every tile the enemy can strike next.`,
  // P3, The Seer on the Road (§6 P3).
  p3_heal: (ctx) =>
    `Her Staff heals ${ctx?.ally || 'an ally'} from the next tile. It refills every battle.`,
  p3_plan_cancel: (ctx) =>
    `No foe in reach from here. ${ctx?.touch ? 'Back' : 'Esc or right-click'} undoes the move.`,
  p3_range: () => "From 2 tiles away, a lance or an axe can't hit back.",
  p3_fragile: (ctx) => {
    const n = Number(ctx?.count) || 0;
    return `${ctx?.unit || 'Sera'} is fragile, and ${n} ${n === 1 ? 'enemy' : 'enemies'} can reach this tile.`;
  },
  // Only where what reaches the tile could fell her: anywhere else in reach is a fair risk.
  p3_could_fall: (ctx) => {
    const n = Number(ctx?.count) || 0;
    return `${ctx?.unit || 'Sera'} could fall here: ${n} ${n === 1 ? 'enemy' : 'enemies'} can reach this tile.`;
  },
  p3_aura: (ctx) => `Allies next to ${ctx?.npc || 'Sera'} heal 3 HP each turn.`,
  p3_rewind: (ctx) =>
    `${ctx?.ally || 'An ally'} got hurt. Sera's Vision can rewind to an earlier move, once.`,
  // What was learned after P2, where it first matters.
  p3_guard: (ctx) => `Guard is on: ${lordOf(ctx)} has +2 Defense while he stands by an ally.`,
  p3_onslaught: (ctx) =>
    `Onslaught: +6 damage when ${lordOf(ctx)} attacks first, none when he strikes back.`,
  p3_grim_stroke: () => 'Choose Weapon Art to use Grim Stroke: one heavier blow for 3 HP.',
  // P4, The Quarry Gate (§6 P4): the first forecast that sets Gaspar's lance against an axe.
  p4_lance: () => 'Axes beat lances. A sword would have the edge here.',
  // A forecast tip (the first forecast against Varro on the throne).
  p4_throne: (ctx) => `The throne guards ${ctx?.boss || 'Varro'} and heals him.`,
});

/** The extra button a tip offers (PrologueController.openTip). */
export const PROLOGUE_NOTE_ACTIONS = Object.freeze({
  p3_rewind: [{ label: 'Rewind', value: 'rewind' }],
});

/**
 * Which in-run field notes a prologue tip stands in for (HintManager ids). Only a read
 * one marks them (dismissed or on screen long enough, a forecast tip confirmed or
 * cancelled), so a new slot skips only the first-use explanations the player actually
 * saw (prologueLessons.applyCompletedTutorialHints).
 */
export const NOTE_HINT_IDS = Object.freeze({
  battle_triangle: ['battle_triangle'],
  p2_veteran_kills: ['guide_veteran_kills'],
  battle_danger_zone: ['battle_danger_zone'],
  p3_heal: ['guide_healer_heals'],
  p3_plan_cancel: ['guide_no_attack'],
  p3_range: ['battle_no_counter'],
  p3_fragile: ['guide_fragile_in_reach'],
  p3_could_fall: ['guide_fragile_in_reach'],
});

/**
 * Which in-run field notes a practised lesson stands in for: the player did it (a beat's
 * `markLesson` of kind `practised`), so Act 1 need not explain it, whether or not the
 * prologue said a word about it. What the prologue neither says nor has the player do
 * (a Poultice's uses are gone for good) stays unmarked, and Act 1 teaches it at its
 * point of use.
 */
export const PRACTISED_HINT_IDS = Object.freeze({
  forecast: ['battle_forecast'],
  recruit: ['guide_recruit_on_map'],
  heal: ['guide_healer_heals'],
  range_two: ['battle_no_counter'],
  seize: ['battle_seize', 'battle_par', 'guide_objective_changed'],
});

// --- Row 2: Harrow's Crossing (§6 "Route map, row 2") ----------------------------

/** The route map's note at the prologue's first fork (once per slot). Short: a longer line
    (HintDisplay.hintReadingPolicy, over 12 words) would stop play until dismissed. */
export const PROLOGUE_FORK_NOTE = 'Tap a node to see what it holds. Travel is one-way.';
/** The same note for a mouse. */
export const PROLOGUE_FORK_NOTE_CLICK = 'Click a node to see what it holds. Travel is one-way.';

/** P4's formation lesson: the line the placement panel adds (FormationController). */
export const PROLOGUE_FORMATION_LINE = 'Whoever stands in front takes the first blow.';

/** A service node's opening line in the prologue (the shop / church / ruins status). */
export const PROLOGUE_SERVICE_LINES = Object.freeze({
  shop: "This market won't restock. Gold also pays for revivals and promotions.",
  church: 'Heal all is free. Reviving the fallen costs gold.',
  ruins: 'Rest heals everyone. Scavenge opens the old stores. Only one.',
  ruinsWares: 'Old stores, marked up: ruins charge more than a market does.',
});

/** The chapel's vow lines in the prologue, where nobody is near a promotion (ChurchVow). */
export const PROLOGUE_BLESSING_LINES = Object.freeze({
  offer: 'Take one blessing. It lasts until the prologue ends.',
  taken: 'Your blessing is chosen. It lasts until the prologue ends.',
  confirm: 'It lasts until the prologue ends.',
});

/**
 * Travelling on from the fork with Tamsin unarmed, or the scroll unused (engine/PrologueDeparture): a
 * choice, never a gate (ui/PrologueDepartureWarning).
 */
export const PROLOGUE_UNARMED_DEPARTURE = Object.freeze({
  body: (name = 'Tamsin', scroll = null) =>
    scroll
      ? `The ${scroll} is still unused.\n${name} can learn it from the Roster, in Skills.`
      : `${name} has no usable weapon.\nShe can't attack in the next battle until she carries one.`,
  roster: 'Open Roster',
  go: 'Continue anyway',
});

/** An unarmed unit's roster line when the convoy holds a weapon it can use. */
export function unarmedConvoyLine(weaponType) {
  const kind = String(weaponType || 'weapon').toLowerCase();
  return `No weapon. A ${kind} is in the convoy.`;
}

/**
 * The roster lesson's steps (engine/PrologueRosterLesson.js), one goal each. ctx:
 * { subject, unit, giver, item, touch, available, reason }.
 */
export const PROLOGUE_ROSTER_LESSON = Object.freeze({
  withdraw: (ctx) => ({
    title: 'Withdraw',
    goal: `Give ${ctx?.subject || 'Tamsin'} the ${ctx?.item || 'bow'} from the convoy`,
    text: `The convoy is shared storage. Pick ${ctx?.subject || 'Tamsin'}, open Convoy, then Withdraw.`,
  }),
  // An art goes on a weapon, a skill to a unit: the two scroll buttons of the Skills tab.
  learn: (ctx) => {
    const who = ctx?.unit || 'Edric';
    return ctx?.weapon
      ? {
          title: 'Scrolls',
          goal: `Put the ${ctx.item} on ${who}'s ${ctx.weapon}`,
          text: 'Open Skills. Under Team scrolls, choose Bind to weapon. The art stays with that weapon.',
        }
      : {
          title: 'Scrolls',
          goal: `Teach ${who} the ${ctx?.item || 'scroll'}`,
          text: `Open Skills. Under Team scrolls, choose Teach, then ${who}. A scroll works once.`,
        };
  },
  equip: (ctx) => ({
    title: 'Equip',
    goal: ctx?.unit ? `Equip ${ctx.unit}'s ${ctx.item}` : 'Equip a weapon',
    text: 'The equipped weapon is the one they fight with. Anyone can carry up to 5.',
  }),
  trade: (ctx) => ({
    title: 'Trade',
    goal: ctx?.giver
      ? `Give ${ctx.subject || 'Tamsin'} ${ctx.giver}'s ${ctx.item}`
      : `Trade an item to ${ctx?.subject || 'Tamsin'}`,
    text: 'Trade works in battle too, with an adjacent ally.',
  }),
  store: (ctx) => ({
    title: 'Store',
    goal: ctx?.unit ? `Store ${ctx.unit}'s ${ctx.item}` : 'Store a carried item',
    text: 'Withdraw hands it back.',
  }),
});

/**
 * The roster lesson's optional part (after the bow and the scroll): Equip, Trade and
 * Store, offered as more, never as steps the lesson waits on. `steps` are those still open.
 */
export const PROLOGUE_ROSTER_LESSON_MORE = Object.freeze({
  coreDone: 'done',
  kicker: 'More',
  goal: (steps = ['equip', 'trade', 'store']) => {
    const names = steps.map((s) => s[0].toUpperCase() + s.slice(1));
    return `More, if you like: ${[names.slice(0, -1).join(', '), names.at(-1)].filter(Boolean).join(' and ')}`;
  },
  text: (steps = ['equip', 'trade', 'store']) =>
    [
      steps.includes('equip') ? 'Equip changes the weapon in hand.' : '',
      steps.includes('trade') ? 'Trade swaps carried items between units.' : '',
      steps.includes('store') ? 'Store puts an item in the convoy.' : '',
    ]
      .filter(Boolean)
      .join(' '),
  accept: 'Show me',
  decline: 'Done',
  stop: 'Done',
  declined: 'Roster lesson complete.',
});

/** Why a step was skipped on its own (the army can't do it now). */
export const PROLOGUE_ROSTER_LESSON_SKIPS = Object.freeze({
  no_weapon_in_convoy: (ctx) =>
    `No weapon ${ctx?.subject || 'she'} can use is in the convoy. A shop sells one.`,
  bag_full: (ctx) => `${ctx?.subject ? `${ctx.subject}'s` : 'Her'} bag is full.`,
  no_spare_weapon: () => 'Nobody carries a second weapon to equip.',
  no_spare_consumable: () =>
    'Nobody carries a spare item to trade. You can trade in battle with an adjacent ally, too.',
  nothing_to_store: () => 'Nothing to store right now.',
});

export function rosterLessonCopy(step, ctx) {
  const build = PROLOGUE_ROSTER_LESSON[step];
  return build ? build(ctx) : null;
}

export function rosterLessonSkipText(reason, ctx) {
  const build = PROLOGUE_ROSTER_LESSON_SKIPS[reason];
  return build ? build(ctx) : '';
}

/**
 * The ending's break (CeremonyController.showRunEnd's card over its last scene). Not a
 * run's defeat: the player held the gate, and the world broke for its own reasons (the
 * ritual in the east). So never the game-over words: THE THREAD BREAKS, the gate held,
 * and (after the last chapter's win) the prologue complete. After a skip it says only
 * that the world broke.
 */
export function prologueThreadCard({ won = false } = {}) {
  return {
    tone: 'cut',
    word: 'THE THREAD BREAKS',
    sub: won ? 'The gate held. The world did not.' : 'The world did not hold',
    meta: won ? 'Prologue complete · Sera weaves again' : 'Prologue · Sera weaves again',
  };
}

/** PROLOGUE COMPLETE: the win, said before the world breaks (the ending's `card`). */
export function prologueCompleteCard({ chapters = 0 } = {}) {
  const n = Math.max(0, Math.trunc(Number(chapters) || 0));
  return {
    tone: 'holds',
    word: 'PROLOGUE COMPLETE',
    sub: 'The Quarry Gate is held',
    meta: n ? `${n} ${n === 1 ? 'chapter' : 'chapters'} won` : '',
  };
}

/**
 * The handoff (ui/PrologueHandoff): the one screen between the ending and Home Base,
 * where the tutorial's protection ends. Plain words, one rule a row: what ends a run,
 * what a fall costs, what starts over, what stays, how long Vision lasts. `lead` is
 * the ending's title card (data/prologue.json `ending.titleCard`).
 */
export function prologueHandoffContent({ lead = '', won = false, commander = 'Edric' } = {}) {
  const lord = commander || 'Edric';
  return {
    title: 'From here, it counts',
    kicker: won ? 'Prologue complete' : 'The prologue ends',
    lead: typeof lead === 'string' ? lead.trim() : '',
    rows: [
      {
        term: 'Losing your commander',
        text: `ends the run. ${lord} leads your first run.`,
      },
      {
        term: 'Fallen allies',
        text: 'stay down until a Church revives them for gold.',
      },
      {
        term: 'Starts over',
        text: 'each run: a fresh army, with levels, items, gold and blessings reset.',
      },
      {
        term: 'Stays',
        text: 'Valor and Supply you earn, and the Home Base upgrades they buy.',
      },
      {
        term: 'Vision',
        text: 'charges last the whole run. Spend them on the turn that went wrong.',
      },
    ],
    action: 'To Home Base',
  };
}

export function prologueEndingCard(prologue) {
  const text = prologue?.ending?.titleCard;
  return typeof text === 'string' && text.trim() ? text.trim() : '';
}

/**
 * Begin Run on a slot whose prologue run save could not be read (state left
 * 'in_progress', PrologueRouting.routeForBeginRun → offer): restart it from P1 or skip
 * to the first run. Back (the Escape default) leaves Home Base as it was.
 */
export const PROLOGUE_LOST = Object.freeze({
  body: "The prologue's save could not be read. Play it again from the first chapter, or skip to your first run. The Home Base gift comes only with the prologue's end.",
  back: 'Back',
  restart: 'Restart the Prologue',
  skip: 'Skip to the first run',
});

/**
 * The offer a fresh slot gets on New Game (§4): play the prologue (the highlighted
 * default on a device that has not finished it) or skip to the first run. The minutes
 * are an estimate for a first-time player from the harness's turn and action counts
 * (docs/specs/prologue-chapter.md §9 "How long it takes"): a playtest hypothesis, not a
 * measurement.
 */
export const PROLOGUE_OFFER = Object.freeze({
  title: 'Begin the first thread?',
  body: "The prologue teaches the field in four short chapters, from Edric's first fight to the quarry gate. Skip it and your first run begins at once.",
  play: 'Play the Prologue',
  playSub: 'about 30 minutes',
  skip: 'Skip to the first run',
});

/**
 * The title's Prologue item once the device has saves: the prologue as a new save (or
 * the unfinished one), with replaying a single chapter as the lesser choice.
 */
export const PROLOGUE_TITLE_MENU = Object.freeze({
  title: 'Prologue',
  body: "Four short chapters, from Edric's first fight to the quarry gate. It plays as a new save: when it ends, that save's first run begins at Home Base. Your other saves stay as they are.",
  continue: 'Continue the prologue',
  play: 'Play the Prologue',
  replay: 'Replay a chapter',
  full: 'All 3 save slots are full. Delete one in Save Slots to play the prologue as a new save.',
});

/** Home Base, first visit after the prologue: its one note. The handoff screen, just read,
    has said what stays between runs and what ends one. */
export const PROLOGUE_HOME_BASE_NOTE =
  'Spend your first Valor and Supply in Upgrades, then Begin Run.';

/** Short corrections while a guided step is live (coach nudges). */
export const PROLOGUE_NUDGES = Object.freeze({
  gate_select: (ctx) => `Select ${lordOf(ctx)} first.`,
  gate_move: (ctx) => `Move ${lordOf(ctx)} to the gold-framed Fort.`,
  gate_step: () => 'Finish the guided step first.',
});

/** The victory handoff after a replayed chapter's last line (back to the title). */
export function prologueHandoff({ title = 'the prologue' } = {}) {
  return `Victory! ${title} is yours.\nYour saves are waiting on the title screen.`;
}

export function prologueCoachGoal(id, ctx) {
  const build = PROLOGUE_COACH[id];
  return build ? { id, ...build(ctx) } : null;
}

export function prologueNoteText(id, ctx) {
  const build = PROLOGUE_NOTES[id];
  return build ? build(ctx) : '';
}

export function prologueNudgeText(id, ctx) {
  const build = PROLOGUE_NUDGES[id];
  return build ? build(ctx) : '';
}
