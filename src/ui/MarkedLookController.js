// MarkedLookController — plays the look of a fight at a stop the Lieutenant marked
// (art/markedLook.js: the drained map, the threads in its scenery, the red light and his shadow
// before a double turn).
//
// AtmosphereController owns one on a marked map: it lays the mood over the hour, and this decides
// which mood and when, by reading the battle once a frame (who holds his sight, and whether the
// coming enemy phase is the doubled one). Nothing tells it of a rewind, a resume or the captain's
// death, so none of them can leave it behind. It follows the Atmosphere setting; under Reduce
// motion each change is at once. Presentation only: no state, no Math.random. A failure removes
// the look and leaves the battle's own hour.

import { markedMoodFor, planStrands, shadowFigure } from '../art/markedLook.js';
import { battleGenerationSeed } from '../engine/BattleScout.js';
import { livingSightHolder } from '../engine/LieutenantSight.js';
import { TILE_SIZE } from '../utils/constants.js';
import { withPresentationRandom } from '../utils/presentationRandom.js';
import { UI_HEX } from '../utils/uiStyles.js';

// Over the light (3.5), so a thread keeps its red in the dark; under Danger (4), ranges and units.
export const STRAND_DEPTH = 3.7;
// On a map with fog they hang under it (3), as the scenery they are tied to does.
const STRAND_DEPTH_FOG = 2.95;
const CHANGE_MS = 700;
const CHANGE_STEPS = 10; // the light map is redrawn at each
const FALL_MS = 900;
const FALL_PX = 26;
const SEGMENTS = 8; // a sag of a few pixels needs no more, and each is redrawn every frame
const SHADOW_RES = 0.5; // the light map's own
const CAPTAIN = Object.freeze({ by: 'captain' });

let seq = 0;

export class MarkedLookController {
  /**
   * @param {Phaser.Scene} scene BattleScene
   * @param {object} atmosphere the AtmosphereController that lays the mood
   */
  constructor(scene, atmosphere) {
    this.scene = scene;
    this.atmosphere = atmosphere;
    this.castKey = `marked-shadow-${++seq}`;
    this.mood = undefined; // none laid yet
    this.strands = null; // the Graphics
    this.plan = null;
    this.change = null; // { at: ms, step }
    this.fall = null; // ms into the threads' fall
    this._onUpdate = (_time, delta) => this.update(delta);
  }

  create() {
    this.scene.events?.on?.('update', this._onUpdate);
    this.update(0);
    return this;
  }

  destroy() {
    this.scene?.events?.off?.('update', this._onUpdate);
    this._dropStrands();
    if (this.scene?.textures?.exists?.(this.castKey)) this.scene.textures.remove(this.castKey);
    this.scene = null;
    this.atmosphere = null;
  }

  /** The mood the battle calls for now. */
  wanted() {
    const { scene } = this;
    return markedMoodFor({
      held: Boolean(livingSightHolder(scene.enemyUnits, CAPTAIN)),
      goesTwice: scene._sightCtrl?.view?.().goesTwice === true,
    });
  }

  update(delta = 0) {
    const { scene, atmosphere } = this;
    // Until a battle is built its foes are not there yet; later, none left is none to hold it.
    if (!scene?.grid || (this.mood === undefined && !scene.enemyUnits?.length)) return;
    try {
      const mood = this.wanted();
      const shown = atmosphere.state.mode !== 'off';
      if (mood !== this.mood) this._turnTo(mood);
      else this._step(delta);
      this._syncStrands(shown, delta);
    } catch (error) {
      console.warn('[MarkedLook] disabled:', error?.message || error);
      this._giveUp();
    }
  }

  _turnTo(mood) {
    const first = this.mood === undefined;
    const back = this.mood === null; // a rewind to before the captain fell
    this.mood = mood;
    this._rev = null; // threads caught half fallen are hung again
    if (mood === 'red') this._ensureShadow();
    const instant = first || back || this._still();
    this.atmosphere.setMood(mood, { castKey: this.castKey, instant });
    this.change = instant ? null : { at: 0, step: 0 };
    this.fall = mood === null && !first && !this._still() ? 0 : null;
  }

  _step(delta) {
    const { change } = this;
    if (!change) return;
    change.at += Math.max(0, Number(delta) || 0);
    const step = Math.min(CHANGE_STEPS, Math.floor((change.at / CHANGE_MS) * CHANGE_STEPS));
    if (step === change.step) return;
    change.step = step;
    this.atmosphere.stepMood(step / CHANGE_STEPS);
    if (step >= CHANGE_STEPS) this.change = null;
  }

  _still() {
    return this.scene?.registry?.get?.('settings')?.getReduceMotion?.() === true;
  }

  _giveUp() {
    const { scene, atmosphere } = this;
    scene?.events?.off?.('update', this._onUpdate);
    this._dropStrands();
    try {
      atmosphere?.setMood(null, { instant: true });
    } catch {
      /* the hour itself could not be drawn: nothing left to take back */
    }
  }

  // --- The threads ---------------------------------------------------------------------------

  _syncStrands(shown, delta) {
    const { grid } = this.scene;
    const falling = this.mood === null && this.fall !== null;
    if (!shown || (this.mood === null && !falling)) {
      this._dropStrands();
      return;
    }
    const rev = grid.terrainRevision ?? 0;
    if (this.strands && this._grid === grid && this._rev === rev && !falling) return;
    if (!this.plan || this._grid !== grid) this.plan = this._plan(grid);
    this._grid = grid;
    this._rev = rev;
    if (!this.strands) {
      this.strands = withPresentationRandom(() => this.scene.add.graphics());
      this.strands.setDepth(grid.fogEnabled ? STRAND_DEPTH_FOG : STRAND_DEPTH);
      this.strands.name = 'marked-strands';
      this.scene._cameraFilterDirty = true;
    }
    if (falling) {
      this.fall += Math.max(0, Number(delta) || 0);
      if (this.fall >= FALL_MS) {
        this.fall = null;
        this._dropStrands();
        return;
      }
    }
    this._drawStrands(falling ? this.fall / FALL_MS : 0);
  }

  _nameAt(grid, col, row) {
    const cell = grid.board?.fromDisplay ? grid.board.fromDisplay(col, row) : { col, row };
    return grid.getTerrainAt?.(cell.col, cell.row)?.name;
  }

  _plan(grid) {
    const { scene } = this;
    const drawn = (t) => grid.displayCellOf?.(t.col, t.row) || t;
    return planStrands(
      {
        cols: grid.board?.displayCols ?? grid.cols,
        rows: grid.board?.displayRows ?? grid.rows,
        nameAt: (col, row) => this._nameAt(grid, col, row),
      },
      {
        seed: battleGenerationSeed(scene.battleParams || {}, {
          runSeed: scene.runManager?.runSeed,
          nodeId: scene.nodeId,
        }),
        party: (scene.battleConfig?.playerSpawns || []).map(drawn),
      },
    );
  }

  /** `t` 0: as they hang. Towards 1 they go slack, drop and fade. */
  _drawStrands(t) {
    const { grid } = this.scene;
    const g = this.strands;
    g.clear();
    g.setAlpha(1 - t);
    const x = (v) => grid.offsetX + v * TILE_SIZE;
    const y = (v) => grid.offsetY + v * TILE_SIZE;
    // A post that has gone (a wall broken through) lets its threads go.
    const stands = (end) => !end.name || this._nameAt(grid, end.col, end.row) === end.name;
    const drop = FALL_PX * t * t;
    for (const { from, to, sag } of this.plan.strands) {
      if (!stands(from) || !stands(to)) continue;
      const a = { x: x(from.x), y: y(from.y) - from.lift + drop };
      const b = { x: x(to.x), y: y(to.y) - to.lift + drop };
      const slack = sag + drop;
      g.lineStyle(2, UI_HEX.void, 0.22);
      this._curve(g, a, b, slack, 15 - drop);
      g.lineStyle(2, UI_HEX.void, 0.55);
      this._curve(g, a, b, slack, 1);
      g.lineStyle(1, UI_HEX.bloodThread, 0.85);
      this._curve(g, a, b, slack, 0);
    }
    for (const post of this.plan.wound) {
      if (!stands(post)) continue;
      const at = { x: x(post.x), y: y(post.y) - post.lift + drop };
      for (const down of [-1, 4]) {
        const a = { x: at.x - post.half, y: at.y + down };
        const b = { x: at.x + post.half, y: at.y + down - 3 };
        g.lineStyle(1, UI_HEX.void, 0.6);
        this._curve(g, a, b, 3, 1);
        g.lineStyle(1, UI_HEX.bloodThread, 0.85);
        this._curve(g, a, b, 3, 0);
      }
    }
  }

  _curve(g, a, b, sag, down) {
    g.beginPath();
    for (let i = 0; i <= SEGMENTS; i += 1) {
      const t = i / SEGMENTS;
      const px = a.x + (b.x - a.x) * t;
      const py = a.y + (b.y - a.y) * t + sag * 4 * t * (1 - t) + down;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.strokePath();
  }

  _dropStrands() {
    this.strands?.destroy();
    this.strands = null;
  }

  // --- His shadow ----------------------------------------------------------------------------

  /** Painted once a battle, in white: the light map tints and weighs it. */
  _ensureShadow() {
    const { scene, castKey } = this;
    const { grid } = scene;
    if (scene.textures?.exists?.(castKey) || !scene.textures?.createCanvas) return;
    const w = Math.ceil((grid.mapPixelWidth ?? grid.cols * TILE_SIZE) * SHADOW_RES);
    const h = Math.ceil((grid.mapPixelHeight ?? grid.rows * TILE_SIZE) * SHADOW_RES);
    const tex = scene.textures.createCanvas(castKey, w, h);
    const ctx = tex.getContext();
    const { polygons, head } = shadowFigure(w, h);
    ctx.fillStyle = '#ffffff';
    for (const polygon of polygons) {
      ctx.beginPath();
      polygon.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(head.x, head.y, head.rx, head.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    // Darkest at his feet, thinning as it gets further from him.
    const fade = ctx.createLinearGradient(0, h, 0, 0);
    fade.addColorStop(0, 'rgba(0,0,0,0.85)');
    fade.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, w, h);
    tex.refresh();
    tex.setFilter?.(0); // LINEAR
  }
}
