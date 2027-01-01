// LieutenantSightController — the battle side of the Lieutenant's sight, in his own battle and at
// his marked stops, where the captain holds it (rules:
// engine/LieutenantSight.js; docs/specs/lieutenant-sight.md; the headless harness drives the
// same rules without any of this drawing).
//
//   sync           each frame: the tiles his red threads will close on, and the HUD line
//   processPhase   at each enemy-phase start, after the other conjurings: the threads close on
//                  whoever stands there, then the next are laid
//   secondGo       once every foe has acted: on the doubled turn they are readied again
//   model          the HUD's line: desktop's status plate (DesktopBattleHud lays it out), the
//                  phone's counters row (MobileBattleHUD), the Details sheet (battleDetails)
//
// The state first, then the drawing, every piece inside safeBattlePresentation, so a failed
// graphic never costs the enemy phase. Nothing here draws from Math.random. The threads are
// shown wherever they lie, seen or not seen himself: a warning the player could miss is none.
// BattleScene owns one instance on a map whose config carries his sight.

import { battleSession, isCurrentBattleSession } from './BattleSession.js';
import { playCue } from './ceremonyMusic.js';
import { observeHistoryAction } from './BattleHistoryRecorder.js';
import { showContextualHint } from './HintDisplay.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';
import { standableAt } from '../engine/IronGuardian.js';
import {
  livingSightHolder,
  secondGoIsOver,
  sightPhaseStep,
  sightView,
  takeSecondGo,
} from '../engine/LieutenantSight.js';
import { lieutenantSightOf } from '../engine/LieutenantSightConfig.js';
import { armyAndNpcAllies } from '../engine/RecruitNpc.js';
import { TILE_SIZE } from '../utils/constants.js';
import { withPresentationRandom } from '../utils/presentationRandom.js';
import { UI_DEPTHS } from '../utils/uiDepths.js';
import { UI_FONT_FAMILIES, UI_HEX, UI_PALETTE, applyTextResolution } from '../utils/uiStyles.js';

const INSET = 2;
const TONE_COLORS = { far: UI_PALETTE.accentText, near: UI_PALETTE.warn, now: UI_PALETTE.bad };

/**
 * The HUD line for what `sightView` shows, or null with no count running.
 * @returns {{ text: string, title: string, tone: 'far'|'near'|'now' } | null}
 */
export function doubleTurnHud(view, { enemyPhase = false } = {}) {
  const left = view?.turnsLeft;
  if (!Number.isInteger(left)) return null;
  if (left > 0)
    return {
      text: `Double turn in ${left}`,
      title: `In ${left} ${left === 1 ? 'turn' : 'turns'}, every foe acts twice`,
      tone: left === 1 ? 'near' : 'far',
    };
  return enemyPhase
    ? { text: 'Foes act twice', title: 'Every foe acts twice this turn', tone: 'now' }
    : { text: 'Double turn next', title: 'Every foe acts twice when this turn ends', tone: 'now' };
}

export class LieutenantSightController {
  constructor(scene) {
    this.scene = scene;
    this.objects = [];
    /** The thread tiles drawn now: [{ col, row, x, y }]. */
    this.shown = [];
    this.text = null;
    this._key = null;
    this._line = null;
  }

  create() {
    const s = this.scene;
    if (this.sight?.doubleTurn && !s._mobileBattleHud && s.add?.text) {
      this.text = withPresentationRandom(() =>
        s.add
          .text(8, 96, '', {
            fontFamily: UI_FONT_FAMILIES.pixel,
            fontSize: '8px',
            color: UI_PALETTE.accentText,
          })
          .setOrigin(0, 0)
          .setDepth(UI_DEPTHS.SCREEN_UI + 1)
          .setVisible(false),
      );
      applyTextResolution(this.text);
      s._pinToScreen?.(this.text);
      s.sightHudText = this.text;
    }
    this.sync();
    return this;
  }

  destroy() {
    this._clear();
    if (this.scene?.sightHudText === this.text) this.scene.sightHudText = null;
    this.text?.destroy?.();
    this.text = null;
    this._key = null;
    this.scene = null;
  }

  get sight() {
    return lieutenantSightOf(this.scene?.battleConfig);
  }

  view() {
    const scene = this.scene;
    return sightView({
      sight: this.sight,
      state: scene?._lieutenantSightState,
      enemyUnits: scene?.enemyUnits,
      turn: scene?.turnManager?.turnNumber ?? 1,
    });
  }

  /** The double turn's HUD line right now, or null. */
  model() {
    const turns = this.scene?.turnManager;
    if (!turns?.turnNumber) return null;
    return doubleTurnHud(this.view(), { enemyPhase: turns.currentPhase === 'enemy' });
  }

  /** Per-frame reconciliation; redrawn only when something changes. Presentation only. */
  sync() {
    const scene = this.scene;
    if (!scene?.grid || !this.sight) return;
    safeBattlePresentation(
      'lieutenant sight',
      () => {
        this._syncLine();
        const { threads } = this.view();
        const key = threads.map((t) => `${t.col},${t.row}`).join(';');
        if (key === this._key) return;
        this._key = null; // set only once drawn, so a failed draw is retried
        this._clear();
        for (const tile of threads) this._drawTile(tile, threads);
        if (threads.length > 0 && scene.registry?.get)
          showContextualHint(
            scene,
            'battle_red_threads',
            'Red threads close when your turn ends. Whoever still stands there is rooted for a turn.',
          );
        this._key = key;
        scene._cameraFilterDirty = true;
      },
      { scene },
    );
  }

  _syncLine() {
    const model = this.model();
    const line = model ? `${model.tone}|${model.text}` : '';
    if (line === this._line) return;
    const first = this._line === null && model;
    const captains = this.sight.by === 'captain';
    this._line = line;
    this.text?.setText(model?.text || '');
    this.text?.setColor(TONE_COLORS[model?.tone] || UI_PALETTE.text);
    this.text?.setVisible(Boolean(model) && !this.scene._mobileBattleHud);
    if ((first || model?.tone === 'near') && this.scene.registry?.get)
      showContextualHint(
        this.scene,
        captains ? 'battle_double_turn_marked' : 'battle_double_turn',
        `Foes act twice every ${this.sight.doubleTurn.every} turns until ${captains ? 'their captain' : 'the Lieutenant'} falls.`,
      );
  }

  /** Enemy-phase start: the threads close, then the next are laid (engine/LieutenantSight.js). */
  async processPhase() {
    const scene = this.scene;
    const sight = this.sight;
    if (!scene || !sight) return;
    const session = battleSession(scene);
    const { state, caught, laid, skipped } = sightPhaseStep({
      sight,
      state: scene._lieutenantSightState,
      enemyUnits: scene.enemyUnits,
      army: armyAndNpcAllies(scene.playerUnits, scene.npcUnits),
      cols: scene.battleConfig?.cols ?? scene.grid?.cols ?? 0,
      rows: scene.battleConfig?.rows ?? scene.grid?.rows ?? 0,
      standable: (c, r) => standableAt(scene.grid, c, r),
      turn: scene.turnManager?.turnNumber ?? 1,
    });
    if (skipped) return;
    scene._lieutenantSightState = state;
    scene.dangerZoneStale = true;
    this.sync();
    if (caught.length > 0) {
      const names = nameList(caught.map((unit) => unit.name));
      observeHistoryAction(
        scene,
        'closed the red threads on',
        livingSightHolder(scene.enemyUnits, sight),
        null,
        names,
      );
      await safeBattlePresentation(
        'threads close',
        () => scene.showBriefBanner?.(`Red threads hold ${names}`, UI_PALETTE.bad),
        { scene },
      );
      if (!isCurrentBattleSession(scene, session)) return;
    }
    if (laid.length > 0)
      await safeBattlePresentation(
        'threads laid',
        () => {
          const { x, y } = scene.grid.gridToPixel(laid[0].col, laid[0].row);
          return scene.showMinorHintAt?.(
            x + TILE_SIZE / 2,
            y - 12,
            'Red threads gather',
            UI_PALETTE.bad,
          );
        },
        { scene },
      );
  }

  /** False once whoever holds his sight has fallen in a second go: the rest of it is not taken. */
  foesGoOn() {
    return !secondGoIsOver({
      sight: this.sight,
      state: this.scene?._lieutenantSightState,
      enemyUnits: this.scene?.enemyUnits,
      turn: this.scene?.turnManager?.turnNumber ?? 1,
    });
  }

  /**
   * Every foe has acted: on the doubled turn all of them are readied to act again (the caller
   * runs them). A save between the two needs nothing more: the next foe's own checkpoint holds
   * the state, and one written before it finds every foe spent and asks here again.
   * @returns {Promise<boolean>} whether they go again
   */
  async secondGo() {
    const scene = this.scene;
    const sight = this.sight;
    if (!scene || !sight) return false;
    const state = takeSecondGo({
      sight,
      state: scene._lieutenantSightState,
      enemyUnits: scene.enemyUnits,
      turn: scene.turnManager?.turnNumber ?? 1,
    });
    if (!state) return false;
    scene._lieutenantSightState = state;
    await safeBattlePresentation(
      'double turn',
      async () => {
        for (const unit of scene.enemyUnits) scene.undimUnit?.(unit);
        void playCue(scene, 'double_turn', { duck: 0.35 });
        scene._battleBeats?.onDoubleTurn?.(livingSightHolder(scene.enemyUnits, sight));
        await scene.showBriefBanner?.('Double turn! Every foe acts again.', UI_PALETTE.bad);
      },
      { scene },
    );
    return true;
  }

  /**
   * A tile the threads will close on: a dark wash, a stitched red edge on the patch's outline
   * and threads crossed over a knot. Its own shape, never hue alone.
   */
  _drawTile(tile, patch) {
    const scene = this.scene;
    if (!scene?.grid?.gridToPixel) return;
    const { x, y } = scene.grid.gridToPixel(tile.col, tile.row);
    this.shown.push({ col: tile.col, row: tile.row, x, y });
    if (!scene.add?.graphics) return;
    const g = withPresentationRandom(() => scene.add.graphics());
    this.objects.push(g);
    g.setDepth?.(UI_DEPTHS.OBJECTIVE_TILE);
    g.name = 'red-threads';
    const half = TILE_SIZE / 2;
    const arm = half - INSET;
    g.fillStyle?.(UI_HEX.bloodDeep, 0.5);
    g.fillRect?.(x - half, y - half, half * 2, half * 2);
    // Two threads corner to corner, each with its dark side, so they read on glass and on snow.
    for (const [width, color, shift] of [
      [4, UI_HEX.void, 1],
      [2, UI_HEX.bloodThread, 0],
    ]) {
      g.lineStyle?.(width, color, color === UI_HEX.void ? 0.7 : 1);
      g.lineBetween?.(x - arm, y - arm + shift, x + arm, y + arm + shift);
      g.lineBetween?.(x - arm, y + arm + shift, x + arm, y - arm + shift);
    }
    g.fillStyle?.(UI_HEX.void, 0.8);
    g.fillRect?.(x - 4, y - 4, 8, 8);
    g.fillStyle?.(UI_HEX.bloodThread, 1);
    g.fillRect?.(x - 3, y - 3, 6, 6);
    // The outline runs round the patch, not round each tile.
    const on = (dc, dr) => patch.some((t) => t.col === tile.col + dc && t.row === tile.row + dr);
    const edges = [
      [0, -1, -half, -half, half, -half],
      [0, 1, -half, half, half, half],
      [-1, 0, -half, -half, -half, half],
      [1, 0, half, -half, half, half],
    ];
    for (const [dc, dr, x1, y1, x2, y2] of edges) {
      if (on(dc, dr)) continue;
      g.lineStyle?.(4, UI_HEX.void, 0.8);
      g.lineBetween?.(x + x1, y + y1, x + x2, y + y2);
      g.lineStyle?.(2, UI_HEX.bloodThread, 1);
      g.lineBetween?.(x + x1, y + y1, x + x2, y + y2);
    }
    if (!scene._reduceMotion?.())
      scene.tweens?.add?.({
        targets: g,
        alpha: 0.65,
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
  }

  _clear() {
    for (const obj of this.objects) {
      try {
        this.scene?.tweens?.killTweensOf?.(obj);
        obj.destroy?.();
      } catch {
        /* already destroyed */
      }
    }
    this.objects = [];
    this.shown = [];
  }
}

/** "Sera", "Sera and Kira", "Sera, Kira and Voss". */
function nameList(names) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}
