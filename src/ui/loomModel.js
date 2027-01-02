// loomModel.js — pure model for the route map ("the Loom", docs/art-direction/board/loom).
//
// The route graph is drawn as Sera's loom: generator lanes are warp threads, the walked
// route is a gold rope, reachable choices glow, futures fade, abandoned roads fray.
// Everything here is presentation logic over the existing node-map data; it never
// changes which nodes are available (RunManager.getAvailableNodes stays the authority).
// No DOM, no Phaser: unit-tested in tests/LoomModel.test.js.

import { fallCountdownText } from './eclipseContent.js';
import { chosenLine } from '../engine/RuinsCommands.js';
import { isSanctum } from '../engine/SanctumPass.js';
import { isLieutenantMark } from '../engine/LieutenantMark.js';
import { sanitizeLieutenantSight } from '../engine/LieutenantSightConfig.js';
import { previewObjectives } from '../engine/ObjectivePreview.js';
import { villageGiftLine, villageTitle } from '../engine/VillageKinds.js';
import { isRescueBattle } from '../engine/RescueObjective.js';
import { fadedLetters, placeLine, placeNameView, placeOfNode } from '../engine/PlaceNames.js';
import { linesFor } from '../engine/RoadLines.js';
import { actBossOf } from '../engine/SeatedBoss.js';

export const LOOM_LANES = 5;

// Horizontal metrics (CSS px). Row spacing follows the medal size so threads between
// neighbouring medals stay readable (README: dx >= medal + 26, capped at 96).
export const LOOM_PAD = Object.freeze({ left: 40, right: 50, top: 42, bottom: 30 });
export const LOOM_DX_GAP = 26;
export const LOOM_DX_MAX = 96;
// Lane spacing never exceeds this multiple of the medal (tall desktop looms stay woven).
export const LOOM_DY_PER_MEDAL = 2.2;
// Looms narrower than this switch to the compact medal (README: container query).
export const LOOM_NARROW_WIDTH = 560;
export const LOOM_MEDAL = 40;
export const LOOM_MEDAL_NARROW = 36;
// Tall, wide looms (desktop) get a slightly larger medal.
export const LOOM_MEDAL_ROOMY = 44;
// Futures dissolve this many rows past the party's row.
export const LOOM_DISSOLVE_ROWS = 2.6;

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/** Roman numeral for a 1-based count (row numerals, act numbers). */
export function toRoman(n) {
  const i = Math.floor(Number(n));
  return ROMAN[i - 1] || String(i);
}

/** Medal diameter for a loom of the given visible size. */
export function loomMedalSize(width, height = 0) {
  if (width > 0 && width <= LOOM_NARROW_WIDTH) return LOOM_MEDAL_NARROW;
  if (width >= 680 && height >= 520) return LOOM_MEDAL_ROOMY;
  return LOOM_MEDAL;
}

/**
 * Classify every node and thread of an act graph.
 *
 * @param {object} opts
 * @param {Array<{id,row,col,type,edges,completed?}>} opts.nodes
 * @param {string} opts.startNodeId
 * @param {Iterable<string>} [opts.availableIds]  nodes the party may enter now
 * @param {string|null} [opts.currentId]  where the party stands (last completed node,
 *   or the node being fought in the read-only in-battle view)
 * @param {Iterable<string>} [opts.completedIds]  defaults to nodes flagged `completed`
 */
export function buildLoomModel({
  nodes = [],
  startNodeId = null,
  availableIds = [],
  currentId = null,
  completedIds = null,
} = {}) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const completed = new Set(
    completedIds ? [...completedIds] : nodes.filter((n) => n.completed).map((n) => n.id),
  );
  const available = new Set([...availableIds].filter((id) => byId.has(id)));
  const current = byId.has(currentId) ? currentId : null;
  const rows = nodes.length ? Math.max(...nodes.map((n) => n.row)) + 1 : 0;
  const startId = byId.has(startNodeId)
    ? startNodeId
    : (nodes.find((n) => n.row === 0)?.id ?? null);
  const bossId =
    nodes.find((n) => n.type === 'boss' && n.row === rows - 1)?.id ??
    nodes.find((n) => n.type === 'boss')?.id ??
    null;

  // Steps from the party: 1 = a choice within reach, 2 = the knot after it, ...
  const steps = new Map();
  let frontier = [...available];
  for (let d = 1; frontier.length; d++) {
    const next = [];
    for (const id of frontier) {
      if (steps.has(id)) continue;
      steps.set(id, d);
      for (const e of byId.get(id)?.edges || []) if (byId.has(e)) next.push(e);
    }
    frontier = next;
  }

  // The walked route: every completed knot plus the node the party stands on.
  const walked = new Set(completed);
  if (current) walked.add(current);
  const frontierRow = current ? byId.get(current).row : -1;

  function nodeState(id) {
    const n = byId.get(id);
    if (!n) return 'cut';
    if (id === current) return 'current';
    if (completed.has(id)) return 'done';
    if (available.has(id)) return 'live';
    if (steps.has(id)) return 'future';
    return 'cut';
  }

  function edgeKind(aId, bId) {
    if (walked.has(aId) && walked.has(bId)) return 'woven';
    if (aId === current && available.has(bId)) return 'live';
    if ((available.has(aId) || steps.has(aId)) && steps.has(bId)) return 'future';
    return 'cut';
  }

  const edges = [];
  for (const a of nodes)
    for (const bId of a.edges || []) {
      if (!byId.has(bId)) continue;
      edges.push({ from: a.id, to: bId, kind: edgeKind(a.id, bId) });
    }

  // The run's thread enters from the loom's left beam into the act's first knot.
  const leadKind = !startId
    ? 'cut'
    : walked.has(startId)
      ? 'woven'
      : available.has(startId)
        ? 'live'
        : 'future';

  /** Every node with a forward route to `targetId` (inclusive). */
  function canReach(targetId) {
    const reach = new Set(byId.has(targetId) ? [targetId] : []);
    let grew = reach.size > 0;
    while (grew) {
      grew = false;
      for (const n of nodes)
        if (!reach.has(n.id) && (n.edges || []).some((e) => reach.has(e))) {
          reach.add(n.id);
          grew = true;
        }
    }
    return reach;
  }

  /**
   * Sera's vision: the threads of every route from the party to a future node.
   * Returns [] for anything that is not a (reachable) future.
   */
  function visionEdges(targetId) {
    if (nodeState(targetId) !== 'future') return [];
    const reach = canReach(targetId);
    return edges.filter(
      (e) =>
        reach.has(e.to) &&
        (e.kind === 'live' ||
          (e.kind === 'future' && (available.has(e.from) || steps.has(e.from)))),
    );
  }

  /**
   * The roads out of an inspected node to the stops that directly follow it, where
   * those are still ahead. The party's own roads are already gold ('live'), a walked
   * or frayed one leads nowhere new: neither is listed.
   */
  function onwardEdges(id) {
    return edges.filter((e) => e.from === id && e.kind === 'future');
  }

  /** 1 near the party; futures fade to a floor two-and-a-bit rows out. */
  function rowFade(row) {
    const d = row - (frontierRow + LOOM_DISSOLVE_ROWS);
    return d <= 0 ? 1 : Math.max(0.28, 1 - d * 0.24);
  }

  /** Opacity for a node button. Kept at or below 0.68 so futures read as quiet. */
  function nodeOpacity(id) {
    const n = byId.get(id);
    const state = nodeState(id);
    if (!n || (state !== 'future' && state !== 'cut')) return 1;
    // The Lieutenant's stop is there to be seen from the act's first step.
    if (state === 'future' && isLieutenantMark(n)) return 0.9;
    const fade = n.type === 'boss' ? 1 : rowFade(n.row);
    return state === 'cut'
      ? Math.max(0.42, Math.min(0.6, fade * 0.6))
      : Math.max(0.5, Math.min(0.68, fade * 0.68));
  }

  return {
    byId,
    rows,
    startId,
    bossId,
    current,
    completed,
    available,
    steps,
    frontierRow,
    edges,
    leadKind,
    nodeState,
    edgeKind,
    canReach,
    visionEdges,
    onwardEdges,
    rowFade,
    nodeOpacity,
    dissolveRow: frontierRow + LOOM_DISSOLVE_ROWS,
  };
}

/**
 * Loom geometry for a visible area of `width` x `height` CSS px.
 *
 * `axis: 'horizontal'` (landscape, desktop): rows run left to right and the five
 * generator lanes are horizontal warp threads; the loom scrolls sideways.
 * `axis: 'vertical'` (upright phones, `html.portrait-ui`): the act climbs from the
 * bottom (row 0, where the party enters, like the army at the foot of the upright
 * battle board) to the boss at the top; lanes run left to right and the loom scrolls
 * up and down. Row numerals ride beside the rows on the left.
 *
 * Both axes expose the same generic geometry, which the painter and the route use:
 *   row(r) / lane(l)  coordinate of a row / lane along its own axis
 *   pos(r, l)         {x, y} of a knot
 *   rowStep, laneStep spacing along each axis
 *   innerW, innerH    full weave size (the scrolled content)
 *   scrollSpan        how far the viewport can scroll along the row axis
 * The horizontal loom keeps its original names too (x, y, dx, dy, padL, padT,
 * numeralY, tickY); its numbers are pinned in tests/LoomModel.test.js.
 */
export function layoutLoom({
  rows,
  width,
  height,
  medal = LOOM_MEDAL,
  lanes = LOOM_LANES,
  axis = 'horizontal',
}) {
  if (axis === 'vertical') return layoutVertical({ rows, width, height, medal, lanes });
  const W = Math.max(0, width || 0);
  const H = Math.max(0, height || 0);
  const span = Math.max(1, rows - 1);
  const { left, right, top, bottom } = LOOM_PAD;
  const minDx = medal + LOOM_DX_GAP;
  const dx = Math.min(LOOM_DX_MAX, Math.max(minDx, (W - left - right) / span));
  const content = left + right + dx * span;
  const innerW = Math.max(W, Math.ceil(content));
  const padL = left + (innerW > content ? (innerW - content) / 2 : 0);
  const laneGaps = Math.max(1, lanes - 1);
  const dy = Math.max(0, Math.min(medal * LOOM_DY_PER_MEDAL, (H - top - bottom) / laneGaps));
  const block = top + bottom + dy * laneGaps;
  const offY = H > block ? Math.floor((H - block) / 2) : 0;
  const padT = top + offY;
  const x = (row) => padL + row * dx;
  const y = (col) => padT + col * dy;
  return {
    axis: 'horizontal',
    rows,
    width: W,
    height: H,
    innerW,
    innerH: H,
    medal,
    dx,
    dy,
    padL,
    padT,
    // The heddle ruler (row numerals) rides just above the top lane.
    numeralY: padT - 27,
    tickY: padT - 22,
    x,
    y,
    rowStep: dx,
    laneStep: dy,
    row: x,
    lane: y,
    pos: (row, col) => ({ x: x(row), y: y(col) }),
    viewSpan: W,
    scrollSpan: innerW - W,
  };
}

// Vertical metrics (CSS px). The left pad holds the row numerals ("VIII" is four 8px
// glyphs); the bottom pad lets the run's thread enter below the first knot and the top
// pad leaves room for the Hollow Sun. Rows keep a label's height between medals.
export const LOOM_PAD_V = Object.freeze({ left: 66, right: 34, top: 38, bottom: 44 });
export const LOOM_DY_GAP_V = 20;

function layoutVertical({ rows, width, height, medal, lanes }) {
  const W = Math.max(0, width || 0);
  const H = Math.max(0, height || 0);
  const last = Math.max(0, rows - 1);
  const span = Math.max(1, last);
  const { left, right, top, bottom } = LOOM_PAD_V;
  const minStep = medal + LOOM_DY_GAP_V;
  const rowStep = Math.min(LOOM_DX_MAX, Math.max(minStep, (H - top - bottom) / span));
  const content = top + bottom + rowStep * span;
  const innerH = Math.max(H, Math.ceil(content));
  const padT = top + (innerH > content ? (innerH - content) / 2 : 0);
  const laneGaps = Math.max(1, lanes - 1);
  const laneStep = Math.max(0, Math.min(medal * LOOM_DY_PER_MEDAL, (W - left - right) / laneGaps));
  const block = left + right + laneStep * laneGaps;
  const padL = left + (W > block ? Math.floor((W - block) / 2) : 0);
  // Row 0 sits lowest; the boss row is at the top.
  const row = (r) => padT + (last - r) * rowStep;
  const lane = (l) => padL + l * laneStep;
  return {
    axis: 'vertical',
    rows,
    width: W,
    height: H,
    innerW: W,
    innerH,
    medal,
    rowStep,
    laneStep,
    padL,
    padT,
    // The heddle ruler stands beside the loom: a right-aligned numeral left of the
    // first lane and a short tick pointing at each row.
    numeralX: padL - medal / 2 - 13,
    tickX: padL - medal / 2 - 10,
    row,
    lane,
    pos: (r, l) => ({ x: lane(l), y: row(r) }),
    viewSpan: H,
    scrollSpan: innerH - H,
  };
}

const clampScroll = (layout, v) => Math.max(0, Math.min(layout.scrollSpan, Math.round(v)));

// Upright lead-in below the choices: one row, plus the party's medal, its rim and
// "you are here" ring, so the knot the party stands on is whole at the bottom edge.
export const LOOM_LEAD_V = 14;

/**
 * Scroll (along the row axis: scrollLeft horizontal, scrollTop vertical) that anchors
 * a fresh loom on the choices with a little lead-in behind them: 1.4 rows from the
 * left edge sideways; upright, the row below the choices (where the party stands)
 * whole above the bottom edge.
 */
export function loomAnchorScroll(layout, model) {
  const rows = [...model.available].map((id) => model.byId.get(id)?.row ?? 0);
  if (!rows.length) return 0;
  const at = layout.row(Math.min(...rows));
  if (layout.axis === 'vertical') {
    const lead = layout.rowStep + layout.medal / 2 + LOOM_LEAD_V;
    return clampScroll(layout, at + lead - layout.viewSpan);
  }
  return Math.max(0, Math.min(layout.innerW - layout.width, Math.round(at - layout.dx * 1.4)));
}

/** The (fractional) row at the centre of the view for a scroll offset. */
export function loomViewRow(layout, scroll) {
  const c = (Number(scroll) || 0) + layout.viewSpan / 2;
  const r = (c - layout.row(0)) / (layout.axis === 'vertical' ? -layout.rowStep : layout.rowStep);
  return Number.isFinite(r) ? r : 0;
}

/** Scroll offset that centres a (fractional) row in the view, clamped. */
export function loomScrollToRow(layout, row) {
  const at = layout.row(0) + (layout.axis === 'vertical' ? -1 : 1) * layout.rowStep * row;
  return clampScroll(layout, at - layout.viewSpan / 2);
}

/** Deterministic index for per-node flavour so copy never flickers between renders. */
export function stableIndex(key, length) {
  if (!length) return -1;
  let h = 0x811c9dc5;
  for (const c of String(key)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) % length;
}

const KIND = {
  battle: 'BATTLE',
  church: 'CHURCH',
  boss: 'BOSS',
  shop: 'SHOP',
  ruins: 'RUINS',
  recruit: 'RECRUIT',
  colosseum: 'COLOSSEUM',
  event: 'EVENT',
};
const OBJECTIVE = {
  rout: ['Rout', 'Defeat all enemies on the map.'],
  seize: ['Seize', 'Take the throne once its guard falls.'],
  escape: ['Escape', 'Get every lord to an escape square. Pursuers never stop.'],
  // A set piece's defeat map: the node names its targets when its data does (previewObjectives).
  defeat: ['Defeat', 'Defeat the targets. The rest need not fall.'],
};
// The Lieutenant's stop (engine/LieutenantMark.js): what he did there.
const MARK_TEXT =
  'The Lieutenant saw you take this road. His own soldiers hold it now, under a captain.';
const objectiveWord = (id) =>
  OBJECTIVE[id]?.[0] ?? String(id || '').replace(/^./, (letter) => letter.toUpperCase());
const BATTLE_TYPES = new Set(['battle', 'boss', 'recruit']);
// What the dark did to each kind of place (the inspect card's body line).
const ECLIPSED_TEXT = {
  battle: 'The dark fell on this field. Its foes rise stronger; its spoils are elite.',
  shop: 'The shop burned in the dark. Raiders hold the ashes; spoils are elite.',
  church: 'The chapel was desecrated. Its defilers wait; spoils are elite.',
  recruit: 'The ally you might have met was lost to the dark. Only foes remain.',
  colosseum: 'The arena fell silent. Something else fights there now; spoils are elite.',
  event: 'The dark took this road. Something else waits where the story was; spoils are elite.',
};
// A fallen event that kept its story: the same road, a darker face (price and prize both higher).
const DARK_OMEN_TEXT =
  'The dark took this road, but the story stayed. It wears a darker face now: a harsher price, a richer prize.';
// The Old Sanctum (engine/SanctumPass.js): a church whose vow offers an earned blessing, and
// what it says once that is settled (ChurchVow.sanctumStatus).
export const SANCTUM_TEXT = 'An old sanctum: its vow offers an earned blessing.';
export const SANCTUM_TAKEN_TEXT = 'An old sanctum: its vow gave you an earned blessing.';
export const SANCTUM_SPENT_TEXT = 'An old sanctum: its vow is made. The earned blessing stays.';
export const SANCTUM_EMPTY_TEXT = 'An old sanctum: no earned blessing is left on its altar.';
const SANCTUM_LINES = {
  unopened: SANCTUM_TEXT,
  open: SANCTUM_TEXT,
  taken: SANCTUM_TAKEN_TEXT,
  spent: SANCTUM_SPENT_TEXT,
  none: SANCTUM_EMPTY_TEXT,
};
/**
 * Who waits at a recruit node shows only once it is a next step (or the party stands on it):
 * a card further down the road says only that an ally may wait there, so a player cannot route
 * the whole act toward the cards that show a lord (docs/specs/lord-recruit-odds.md, "Hidden
 * recruits"). The unit itself is fixed per node either way; only the card waits.
 */
export const RECRUIT_SHOWN_STATES = Object.freeze(['live', 'current']);
export const recruitShownAt = (state) => RECRUIT_SHOWN_STATES.includes(state);
export const RECRUIT_HIDDEN_TEXT =
  'Someone waits here. You will see who when it is your next step.';

// A recruit stop where they are a prisoner (engine/RescueObjective.js).
export const RESCUE_HIDDEN_TEXT =
  'Someone is held here. Beat their Captor and free them. You will see who when it is your next step.';

const SERVICE = {
  shop: 'Buy, sell and forge equipment.',
  church: 'Heal, revive allies and promote units.',
  ruins: 'Rest (heal, revive) or scavenge the wares. Only one.',
  colosseum: 'Arena and mercenary board.',
  recruit: 'Battle with a potential ally.',
  event: 'Something waits on the road.',
};

/** The name of the boss this stop's road chose (engine/ActBoss.js), or null. */
export function loomBossName(node) {
  const name = node?.type === 'boss' && !node.bossLine ? node.battleParams?.actBoss : null;
  return typeof name === 'string' && name ? name : null;
}

/** Short pixel label shown under a reachable medal, and under the act's boss from the first stop. */
export function loomShortLabel(node) {
  const boss = loomBossName(node);
  if (boss) return boss.toUpperCase();
  // A Dark Omen is a fallen event that kept its story (EclipseSystem.eclipseNode).
  if (node?.darkOmen === true) return 'OMEN';
  if (node?.eclipse) return 'ECLIPSED';
  if (isSanctum(node)) return 'SANCTUM';
  const elite = BATTLE_TYPES.has(node?.type) && node?.battleParams?.isElite;
  return elite ? 'ELITE' : KIND[node?.type] || String(node?.type || '').toUpperCase();
}

function templateLookup(mapTemplates, id) {
  if (!id || !mapTemplates) return null;
  for (const list of Object.values(mapTemplates))
    if (Array.isArray(list)) {
      const t = list.find((entry) => entry?.id === id);
      if (t) return t;
    }
  return null;
}

/**
 * A Descent node's own flavour lines (dialogue.json `nodeFlavor.descent.<descentKey>`), or null:
 * the authored route's nodes speak for themselves (the stair, the Vigil, the gate), never in the
 * act's general voice. Read by the loom card and the route map's arrival banner alike.
 */
export function descentFlavorLines(nodeFlavor, node) {
  const key = typeof node?.descentKey === 'string' ? node.descentKey : null;
  const lines = key ? nodeFlavor?.descent?.[key] : null;
  return Array.isArray(lines) && lines.length ? lines : null;
}

function flavorPool(node, dialogue, actId) {
  const nf = dialogue?.nodeFlavor || {};
  const own = descentFlavorLines(nf, node);
  if (own) return own;
  const pick = (pool) => (pool ? pool[actId] || pool.act3 || null : null);
  if (isLieutenantMark(node)) return pick(nf.marked);
  if (node.type === 'shop') return dialogue?.shopFlavor?.[actId] || null;
  if (node.type === 'boss') return pick(nf.boss);
  if (node.type === 'recruit')
    return pick((isRescueBattle(node.battleParams) && nf.captive) || nf.recruit);
  if (node.type === 'battle') return pick(node.battleParams?.isElite ? nf.elite : nf.battle);
  // An event that turned into a fight speaks like a battle; before that, the road's own lines.
  if (node.type === 'event') return pick(node.eventBattle === true ? nf.battle : nf.event);
  // Church, ruins and colosseum have no flavour pool yet.
  return null;
}

const RECRUIT_STATS = ['HP', 'STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES'];
const STAT_LABEL = {
  HP: 'HP',
  STR: 'Str',
  MAG: 'Mag',
  SKL: 'Skl',
  SPD: 'Spd',
  DEF: 'Def',
  RES: 'Res',
  LCK: 'Lck',
};

/**
 * The recruit a node would give you, as card data (strategy-layer spec): who, what
 * level, the stats that matter for the class, where they will grow, and their traits.
 * `built` is RunManager.getRecruitNodeUnit(node); `traitLines` and `markLine` are
 * traitContent's (the Mark, if any, is one row under the traits).
 * Pure; returns null without a unit.
 */
export function describeRecruitPreview(built, { traitLines = null, markLine = null } = {}) {
  const unit = built?.unit;
  if (!unit) return null;
  const magical = (unit.stats?.MAG || 0) > (unit.stats?.STR || 0);
  const shown = RECRUIT_STATS.filter((k) => !(magical ? k === 'STR' : k === 'MAG'));
  const growths = Object.entries(unit.growths || {})
    .filter(([k]) => k !== 'HP' && k !== 'LCK' && k !== (magical ? 'STR' : 'MAG'))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 2)
    .map(([k, v]) => ({ stat: STAT_LABEL[k] || k, value: Math.round(v) }));
  const traits = typeof traitLines === 'function' ? traitLines(unit) : [];
  const mark = typeof markLine === 'function' ? markLine(unit) : null;
  return {
    name: unit.name,
    className: unit.className,
    level: unit.level,
    promoted: unit.tier === 'promoted',
    isLord: !!built.isLord,
    seasoned: !built.isLord,
    stats: shown.map((k) => ({ stat: STAT_LABEL[k], value: unit.stats?.[k] ?? 0 })),
    growths,
    traits: traits.map((t) => ({
      name: t.name,
      text: t.text,
      legendary: !!t.legendary,
      special: !!t.special,
    })),
    mark: mark ? { name: mark.name, text: mark.text } : null,
    kicker: [
      built.isLord ? 'LORD' : null,
      unit.className.toUpperCase(),
      `LV ${unit.level}`,
      built.isLord ? null : 'SEASONED',
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

/**
 * The boss a stop names: an authored node's own line (the prologue's Varro:
 * Prologue.prologueBossLine; the Descent's), else the act's boss and his class.
 */
function bossLineOf(node, enemies) {
  if (typeof node.bossLine === 'string' && node.bossLine) return node.bossLine;
  const name = loomBossName(node);
  if (!name) return null;
  return [name, actBossOf(node, enemies)?.className].filter(Boolean).join(' · ');
}

/**
 * The inspect card for one node: kind, place, tags, copy and the thread line.
 * `placeKnown` and `placeVisits` are what the save knows of the place (engine/PlaceRecord.js):
 * whether an Act II stop goes by its old name, and which of a place's own lines it says.
 * All inputs are existing data; nothing is rolled or revealed beyond what the battle
 * will actually use (fog honours the first-battle rule, levels include the difficulty
 * offset the map generator applies).
 */
export function describeLoomNode(
  node,
  {
    state,
    steps = null,
    actId = 'act1',
    mapTemplates = null,
    setPieces = null,
    dialogue = null,
    enemyLevelBonus = 0,
    firstBattle = false,
    eliteLoot = null,
    shopOpen = false,
    contractOwed = false,
    activeLabel = null,
    eclipse = null,
    recruit = null,
    recruitMods = null,
    markSight = null,
    ruinsChoice = null,
    eventChoice = null,
    sanctumStatus = null,
    mercPrices = null,
    enemies = null,
    placeKnown = false,
    placeVisits = 0,
  } = {},
) {
  if (!node) return null;
  const eclipsed = !!node.eclipse;
  // A Dark Omen is eclipsed yet still an event: it reads as one ("Dark Omen") and opens as one.
  const darkOmen = eclipsed && node.darkOmen === true;
  // Who waits at a recruit node (describeRecruitPreview), shown only once it is a next step.
  const recruitView =
    node.type === 'recruit' && !eclipsed && recruitShownAt(state) ? recruit : null;
  const recruitHidden = node.type === 'recruit' && !eclipsed && !recruitView && state !== 'done';
  // Only real encounters reveal battle details. A service node may carry hidden
  // battleParams (a shop that turns out to be an ambush) and must stay a shop.
  const params = BATTLE_TYPES.has(node.type) ? node.battleParams || null : null;
  const elite = !!params?.isElite;
  const rescue = node.type === 'recruit' && !eclipsed && isRescueBattle(params);
  const marked = isLieutenantMark(params);
  // A node that names a set piece with an objectives model plays as its first kind (defeat), not
  // as the legacy family its params carry (rout), and its card names the targets.
  const preview = params ? previewObjectives(params, setPieces, mapTemplates) : null;
  const objectiveId = preview?.kind || params?.objective || (node.type === 'boss' ? 'seize' : null);
  const objective = preview
    ? [objectiveWord(preview.kind), preview.view.primary.map((p) => p.text).join(' ')]
    : objectiveId
      ? [objectiveWord(objectiveId), OBJECTIVE[objectiveId]?.[1] || '']
      : null;
  const template = params
    ? templateLookup(mapTemplates, node.templateId || params.templateId)
    : null;
  // An authored node (the prologue's chapters) names itself; a recruit's card leads with who
  // waits there; any other goes by the place it stands on (engine/PlaceNames.js), and by its
  // map only where it has none.
  const authoredTitle = typeof node.title === 'string' && node.title.trim() ? node.title : null;
  const named =
    darkOmen || (node.type === 'recruit' && !eclipsed) || authoredTitle
      ? null
      : placeNameView(node, { known: placeKnown });
  const fellAs = eclipsed && !darkOmen ? node.eclipse.label || 'Eclipsed' : null;
  const place = darkOmen
    ? null
    : named
      ? named.name
      : eclipsed
        ? fellAs
        : node.type === 'recruit'
          ? recruitView
            ? `${recruitView.name}, ${recruitView.isLord ? 'a lord' : 'a potential ally'}`
            : rescue
              ? 'A prisoner'
              : 'A potential ally'
          : authoredTitle || template?.name || null;
  // The small line under the name: what was lost there, the goal, the kind of map, and the
  // empire's number for a place it renumbered.
  const lost = named && fellAs && node.eclipse.fromType !== 'battle' ? fellAs : null;
  const detail =
    [
      lost,
      objective && node.type !== 'recruit' ? objective[0] : null,
      named || eclipsed ? template?.name : null,
      named?.number,
    ]
      .filter(Boolean)
      .join(' · ') || null;

  const tags = [];
  // A Dark Omen's own word does not say it: every other fallen stop's kind does.
  if (darkOmen) tags.push({ text: 'Eclipsed', tone: 'bad' });
  if (Array.isArray(params?.levelRange) && params.levelRange.length === 2) {
    const bonus = Number.isFinite(enemyLevelBonus) ? enemyLevelBonus : 0;
    const [lo, hi] = params.levelRange.map((v) => Math.max(1, v + bonus));
    tags.push({ text: lo === hi ? `Foes Lv ${lo}` : `Foes Lv ${lo}–${hi}`, tone: 'plain' });
  }
  if (params && node.fogEnabled && !firstBattle) tags.push({ text: 'Fog', tone: 'info' });
  if (params?.hasVillage) {
    const village = { kind: params.villageKind };
    const gift = villageGiftLine(village);
    tags.push({
      text: villageTitle(village),
      tone: 'good',
      ...(gift
        ? { detail: `The ${params.villageKind} ${gift}, if a unit gets there before the bandits.` }
        : {}),
    });
  }
  if (params?.hasCaravan) tags.push({ text: 'Caravan', tone: 'good' });
  if (params?.hasChest) tags.push({ text: 'Chest', tone: 'good' });
  if (elite && eliteLoot?.choices && eliteLoot?.picks)
    tags.push({ text: `Loot: pick ${eliteLoot.picks} of ${eliteLoot.choices}`, tone: 'bad' });
  // What his marked stop plays beside the elite fight (LieutenantSightConfig.js).
  const sight = marked && state !== 'done' ? sanitizeLieutenantSight(markSight) : null;
  if (sight?.threads)
    tags.push({
      text: 'Red threads',
      tone: 'bad',
      detail:
        'Threads gather on five tiles, then close when your turn ends. Whoever still stands there is rooted for a turn.',
    });
  if (sight?.doubleTurn)
    tags.push({
      text: 'Double turns',
      tone: 'bad',
      detail: `Foes act twice every ${sight.doubleTurn.every} turns until their captain falls.`,
    });
  if (node.type === 'recruit' && !eclipsed) {
    const hunters = Math.max(0, Math.trunc(Number(recruitMods?.enemyCountBonus) || 0));
    const captains = Math.max(0, Math.trunc(Number(recruitMods?.affixCount) || 0));
    const foe = rescue ? 'foe' : 'hunter';
    if (hunters)
      tags.push({
        text: `${rescue ? 'Guards' : 'Hunters'} +${hunters}`,
        tone: 'bad',
        detail: rescue
          ? `${hunters === 1 ? 'One extra enemy stands' : `${hunters} extra enemies stand`} with the Captor.`
          : `${hunters === 1 ? 'One extra enemy hunts' : `${hunters} extra enemies hunt`} the recruit.`,
      });
    if (captains)
      tags.push({
        text: captains > 1 ? `${captains} captains` : 'Captain',
        tone: 'bad',
        detail: `${captains === 1 ? `One ${foe} carries` : `${captains} ${foe}s carry`} an affix — inspect ${captains === 1 ? 'it' : 'them'} in battle.`,
      });
  }
  // What a hire on the colosseum's mercenary board can cost (ColosseumEngine
  // .getMercenaryPriceRange), so the party can bring the gold before it arrives.
  if (node.type === 'colosseum' && !eclipsed && state !== 'done' && mercPrices) {
    const { min, max } = mercPrices;
    if (Number.isFinite(min) && Number.isFinite(max))
      tags.push({
        text: min === max ? `Mercenaries ${min} G` : `Mercenaries ${min}–${max} G`,
        tone: 'plain',
        detail: 'What a hire on its board can cost. Dancers and promoted classes cost the most.',
      });
  }
  // A locked encounter keeps its map: say that, not "locked" beside a usable Travel
  // (QA, Oct 2026). The prologue's authored chapters are all fixed, so they say nothing.
  // An event shows as an event even once its choice started a fight; its map is set the same way.
  const mapSet = {
    text: 'Map set',
    tone: 'plain',
    detail: 'Leaving and coming back brings the same map and foes.',
  };
  if (params && node.encounterLocked && !authoredTitle) tags.push(mapSet);
  else if (node.type === 'event' && node.eventBattle === true && node.encounterLocked && !eclipsed)
    tags.push(mapSet);

  // A walked Dark Omen keeps the line of what was chosen there, like any visited event.
  const text =
    darkOmen && eventChoice
      ? `You chose: ${eventChoice}`
      : darkOmen
        ? DARK_OMEN_TEXT
        : eclipsed
          ? ECLIPSED_TEXT[node.eclipse.fromType] || ECLIPSED_TEXT.battle
          : recruitView
            ? rescue
              ? `${recruitView.name} is a prisoner here. Beat the Captor, reach them with a lord and Talk.`
              : `Hunters are closing on ${recruitView.name}. Reach them with a lord and Talk.`
            : recruitHidden
              ? rescue
                ? RESCUE_HIDDEN_TEXT
                : RECRUIT_HIDDEN_TEXT
              : node.type === 'ruins' && ruinsChoice
                ? chosenLine(ruinsChoice)
                : node.type === 'event' && eventChoice
                  ? `You chose: ${eventChoice}`
                  : // An authored node (the prologue's) says what it holds itself.
                    (typeof node.preview === 'string' && node.preview) ||
                    (isSanctum(node) ? SANCTUM_LINES[sanctumStatus] || SANCTUM_TEXT : null) ||
                    SERVICE[node.type] ||
                    (marked && state !== 'done' ? MARK_TEXT : null) ||
                    objective?.[1] ||
                    '';
  // A visited event keeps its chosen line, not the road's flavour (the card stays short).
  const quiet = state === 'cut' || eclipsed || !!eventChoice;
  // The place's own line when it is its turn, else one of the road's that fits the stop.
  const ownLine = quiet || !named || marked ? null : placeLine(placeOfNode(node), placeVisits);
  const pool = quiet || ownLine ? [] : linesFor(flavorPool(node, dialogue, actId), node);
  const flavor = ownLine || (pool.length ? pool[stableIndex(node.id, pool.length)] : null);

  let stateLine;
  // A kept contract's reward earned here and not delivered holds the party (Contracts.contractRewardOwedAt).
  if (contractOwed)
    stateLine = { tone: 'done', text: 'The fight is won · the contract reward waits' };
  else if (shopOpen)
    stateLine = {
      tone: 'done',
      text:
        node.type === 'shop'
          ? 'Shop still open · Stock and prices retained'
          : node.type === 'event'
            ? 'The fight is won · the spoils await'
            : 'Still open · Purchases and services retained',
    };
  else if (state === 'current')
    stateLine = { tone: 'done', text: activeLabel || 'The party rests here' };
  else if (state === 'done') stateLine = { tone: 'done', text: 'Woven · already walked' };
  else if (state === 'live') stateLine = { tone: 'live', text: 'Within reach · the next stop' };
  else if (state === 'future')
    stateLine = {
      tone: 'future',
      text: steps > 1 ? `Possible future · ${steps} steps` : 'Possible future',
    };
  else stateLine = { tone: 'cut', text: 'A frayed thread · out of reach' };

  const countdown =
    !eclipsed && eclipse?.near && Number.isFinite(eclipse.remaining) && state !== 'cut'
      ? fallCountdownText(eclipse.remaining)
      : null;
  // Omen Reader: a foretold knot says where it stands in the falls to come, and a knot that falls
  // together with others (one threshold, one fall) says so.
  const omenShared = Math.max(0, Math.trunc(Number(eclipse?.omenShared) || 0));
  const omenWith =
    omenShared === 0 ? '' : omenShared === 1 ? ', with one other' : `, with ${omenShared} others`;
  const omen =
    !eclipsed && eclipse?.foretold === true && state !== 'done'
      ? eclipse.omenRank === 1
        ? `Omen: the dark takes this stop next${omenWith}.`
        : `Omen: the dark takes this stop soon after the next${omenWith}.`
      : null;
  const warning = [countdown, omen].filter(Boolean).join(' ') || null;

  return {
    kind: darkOmen
      ? 'DARK OMEN'
      : eclipsed
        ? 'ECLIPSED'
        : elite
          ? 'ELITE'
          : isSanctum(node)
            ? 'OLD SANCTUM'
            : KIND[node.type] || String(node.type || '').toUpperCase(),
    elite,
    eclipsed,
    marked,
    // At the Lieutenant's stop the line is his, and the card says so.
    flavorBy: marked && flavor ? 'The Lieutenant' : null,
    warning,
    detail,
    boss: eclipsed ? null : bossLineOf(node, enemies),
    recruit: recruitView,
    place,
    // The letters left of a name the dark took.
    faded: named?.faded ? fadedLetters(named.name, named.id) : null,
    lore: template?.lore || null,
    tags,
    text,
    flavor,
    stateLine,
  };
}

/** Who scouts a route preview, by the scout's rung (engine/BattleScout.js). */
export const SCOUT_TITLES = Object.freeze({ foes: "Seer's Eye", carriers: "Thief's Lantern" });

/** The node states whose card shows a scout: a battle still ahead (never the current, cut or done). */
export const SCOUTED_LOOM_STATES = Object.freeze(['live', 'future']);

/**
 * Seer's Eye's line for what arrives after the starting foes (BattleScout.reinforcementsOf), or
 * null for none.
 * @param {{ waves?: number, endless?: boolean }|null} reinforcements
 */
export function scoutReinforcementLine(reinforcements) {
  if (!reinforcements) return null;
  const waves = Math.max(0, Math.trunc(Number(reinforcements.waves) || 0));
  if (reinforcements.endless === true)
    return waves > 0
      ? `More arrive: ${waves} ${waves === 1 ? 'wave' : 'waves'}, and pursuers keep coming.`
      : 'More arrive: pursuers keep coming.';
  if (waves <= 0) return null;
  return `More arrive: ${waves} ${waves === 1 ? 'wave' : 'waves'} of reinforcements.`;
}

/**
 * A scouted battle (BattleScout.scoutBattle) as the inspect card's panel: a title (the earned
 * blessing that scouts it), the note that says what the list assumes ("Scouted for 4 in the
 * field", or the set map's "The foes that wait here"), and the foes, alike ones counted together:
 * the boss first (by its name: "Boss · Warchief, Fighter Lv 7"), then by class and level. Seer's
 * Eye lists every foe with its affixes and what it carries, and what arrives later (`more`);
 * Thief's Lantern only the foes that carry something. Pure; null without a scout. `affixNames`
 * maps an affix id to its name (an unknown id shows as itself).
 * @returns {{ title: string, note: string, rows: Array<{ text: string, detail: string,
 *   count: number, boss: boolean, carries: string|null }>, empty: string|null,
 *   more: string|null, label: string }|null}
 */
export function describeBattleScout(scout, { affixNames = {} } = {}) {
  if (!scout || !Array.isArray(scout.foes)) return null;
  const title = SCOUT_TITLES[scout.level] || SCOUT_TITLES.foes;
  const count = Math.max(0, Math.trunc(Number(scout.deployCount) || 0));
  const note = scout.locked
    ? 'The map is set: these foes wait here.'
    : `Scouted for ${count} in the field.`;
  const groups = new Map();
  for (const foe of scout.foes) {
    const affixes = (foe.affixes || []).map((id) => affixNames[id] || id);
    const key = [
      foe.isBoss,
      foe.name || '',
      foe.className,
      foe.level,
      affixes.join(','),
      foe.carries || '',
    ].join('|');
    const group = groups.get(key);
    if (group) group.count += 1;
    else groups.set(key, { foe, affixes, count: 1 });
  }
  const detailOf = ({ foe, affixes }) =>
    [affixes.join(', '), foe.carries ? `carries ${foe.carries}` : ''].filter(Boolean).join(' · ');
  const rows = [...groups.values()]
    .sort(
      (a, b) =>
        Number(b.foe.isBoss) - Number(a.foe.isBoss) ||
        String(a.foe.className).localeCompare(String(b.foe.className)) ||
        a.foe.level - b.foe.level ||
        detailOf(a).localeCompare(detailOf(b)),
    )
    .map((group) => {
      const { foe, count: n } = group;
      const who = foe.isBoss
        ? `Boss · ${foe.name ? `${foe.name}, ` : ''}${foe.className}`
        : foe.className;
      return {
        text: `${who} Lv ${foe.level}${n > 1 ? ` ×${n}` : ''}`,
        detail: detailOf(group),
        count: n,
        boss: foe.isBoss === true,
        carries: foe.carries || null,
      };
    });
  const empty = rows.length
    ? null
    : scout.level === 'carriers'
      ? 'No foe here carries anything.'
      : 'No foes wait here.';
  const more = scout.level === 'carriers' ? null : scoutReinforcementLine(scout.reinforcements);
  return { title, note, rows, empty, more, label: `${title} · ${note}` };
}

/**
 * Act header: Cinzel title ("Act I · Border Marches") and the pixel subline. `act`
 * and `title` replace the act's own ("Prologue · The Quarry Road").
 */
export function loomHeader({
  actIndex = 0,
  actName = '',
  region = '',
  rows = 0,
  frontierRow = -1,
  act = null,
  title = null,
}) {
  const rowNow = rows ? Math.min(rows, Math.max(1, frontierRow + 2)) : 0;
  const sub = [act ? null : actName, rows ? `Row ${rowNow} of ${rows}` : null]
    .filter(Boolean)
    .join(' · ');
  return {
    act: act || `Act ${toRoman(actIndex + 1)}`,
    title: title || region || actName || 'Campaign',
    sub: sub.toUpperCase(),
  };
}
