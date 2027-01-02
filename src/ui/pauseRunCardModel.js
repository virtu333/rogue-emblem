// The Pause menu's run card (pure): where the run stands, read at a glance before the menu's
// actions. The act and its place, the rung and the row (on the route map) or the turn and par
// (in a battle), the Eclipse, gold and Vision, and the army's faces with their health.
// MobilePauseMenu draws it; `pauseRunCardSource` reads it off a scene.
import { loomHeader } from './loomModel.js';
import { regionName } from './placeDisplay.js';
import { ACT_CONFIG } from '../utils/constants.js';
import { isPrologueRun } from '../engine/ScriptedBattle.js';
import { withCommas } from '../utils/numberText.js';

/** Faces the card shows before it counts the rest ("+3"). */
export const PAUSE_ARMY_FACES = 12;

/** The final act's name while its map is the Descent's route (LoomPanels' DESCENT_ACT_NAME). */
const DESCENT_ACT_NAME = 'The Descent';

const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A unit's health on the card: full, hurt (half or more) or low (below half). */
export function healthTone(hp, max) {
  if (!(max > 0) || hp >= max) return 'full';
  return hp * 2 < max ? 'low' : 'hurt';
}

/** "8 units · all at full HP", "8 units · 3 hurt", "8 units · 3 hurt, 1 below half". */
export function armySummary(units) {
  const hurt = units.filter((u) => u.tone !== 'full').length;
  const low = units.filter((u) => u.tone === 'low').length;
  const status = !hurt
    ? 'all at full HP'
    : low
      ? `${hurt} hurt, ${low} below half`
      : `${hurt} hurt`;
  return `${count(units.length, 'unit')} · ${status}`;
}

function armyOf(list, label) {
  const units = (Array.isArray(list) ? list : [])
    .filter((u) => u && typeof u === 'object' && u.stats)
    .map((unit) => {
      const max = Math.max(0, Math.trunc(Number(unit.stats.HP) || 0));
      const hp = Math.max(0, Math.min(max, Math.trunc(Number(unit.currentHP) || 0)));
      return {
        unit,
        name: String(unit.name || unit.className || 'Unit'),
        hp,
        max,
        frac: max ? hp / max : 0,
        tone: healthTone(hp, max),
      };
    });
  if (!units.length) return null;
  return {
    label,
    units: units.slice(0, PAUSE_ARMY_FACES),
    more: Math.max(0, units.length - PAUSE_ARMY_FACES),
    summary: armySummary(units),
  };
}

/** The route's rows and the row the party chooses next (the loom header's own reading). */
function routeRows(run) {
  const nodes = Array.isArray(run?.nodeMap?.nodes) ? run.nodeMap.nodes : [];
  if (!nodes.length) return { rows: 0, frontierRow: -1 };
  const rows = Math.max(...nodes.map((n) => Number(n.row) || 0)) + 1;
  const current = nodes.find((n) => n.id === run.currentNodeId);
  return { rows, frontierRow: current ? Number(current.row) || 0 : -1 };
}

/**
 * The card's model, or null without a run.
 * @param {object} args
 * @param {object} args.run the RunManager (or its plain shape)
 * @param {{ turn?: number, par?: number|null, units?: object[], vision?: number }|null} [args.battle]
 *   a battle's live state: its turn and par, the units on the field, the Vision left
 * @param {string|null} [args.prologueTitle] the prologue chapter's title, when one is paused
 * @param {object|null} [args.eclipse] the run's Eclipse view (RunManager.getEclipseView)
 */
export function pauseRunCardModel({ run, battle = null, prologueTitle = null, eclipse = null }) {
  if (!run || typeof run !== 'object') return null;
  const prologue = isPrologueRun(run) || Boolean(prologueTitle);
  const { rows, frontierRow } = routeRows(run);
  const actId = run.currentAct || run.nodeMap?.actId || null;
  const header = prologue
    ? {
        act: 'Prologue',
        title: prologueTitle || run.nodeMap?.prologue?.title || 'The first thread',
      }
    : loomHeader({
        actIndex: Number(run.actIndex) || 0,
        actName: run.nodeMap?.descent ? DESCENT_ACT_NAME : ACT_CONFIG[actId]?.name || '',
        region: regionName(actId),
        rows,
        frontierRow,
      });

  const kicker = ['Paused'];
  if (!prologue) {
    const rung = run.difficultyModifiers?.label;
    if (rung) kicker.push(`${rung}${run.noMetaMode ? ' · No upgrades' : ''}`);
  }
  if (battle) {
    const turn = Math.max(1, Math.trunc(Number(battle.turn) || 1));
    kicker.push(`Turn ${turn}`);
    if (Number.isFinite(battle.par)) kicker.push(`Par ${battle.par}`);
  } else if (rows) {
    kicker.push(`Row ${Math.min(rows, Math.max(1, frontierRow + 2))} of ${rows}`);
  }

  const stats = [];
  if (eclipse?.phase) {
    stats.push({
      kind: 'eclipse',
      text: eclipse.phase.name,
      detail: `${eclipse.shadow} shadow`,
      label: `The Eclipse: ${eclipse.phase.name}, ${eclipse.shadow} shadow`,
      phaseId: eclipse.phase.id,
      phaseIndex: eclipse.phase.index,
      shadow: eclipse.shadow,
      cap: eclipse.cap,
    });
  }
  const gold = Math.max(0, Math.trunc(Number(run.gold) || 0));
  stats.push({ kind: 'gold', text: `${withCommas(gold)} G`, label: `${withCommas(gold)} gold` });
  const vision = Math.max(0, Math.trunc(Number(battle?.vision ?? run.visionChargesRemaining) || 0));
  // The prologue grants Vision on the road: before then it has none to speak of.
  if (vision || !prologue)
    stats.push({ kind: 'vision', text: `Vision ${vision}`, label: `Vision: ${vision} left` });

  const army = battle
    ? armyOf(
        (battle.units || []).filter((u) => Number(u?.currentHP) > 0),
        'On the field',
      )
    : armyOf(run.roster, 'Army');

  return { kicker, act: header.act, title: header.title, stats, army };
}

/** The run's Eclipse view, or null when it is off (or cannot be read). */
function eclipseViewOf(run) {
  try {
    return run.getEclipseView?.() || null;
  } catch {
    return null;
  }
}

/**
 * Read the card's inputs off a scene: the route map's run, or a battle's live turn, par, units
 * and Vision. Null where the scene has no run (a dev battle without one).
 */
export function pauseRunCardSource(scene, { prologueTitle = null } = {}) {
  const run = scene?.runManager;
  if (!run) return null;
  const inBattle = Boolean(scene.turnManager) && Array.isArray(scene.playerUnits);
  const eclipse = eclipseViewOf(run);
  return pauseRunCardModel({
    run,
    eclipse,
    prologueTitle,
    battle: inBattle
      ? {
          turn: scene.turnManager.turnNumber,
          par: Number.isFinite(scene.turnPar) ? scene.turnPar : null,
          units: scene.playerUnits,
          vision: scene.getVisionChargesRemaining?.() ?? run.visionChargesRemaining,
        }
      : null,
  });
}
