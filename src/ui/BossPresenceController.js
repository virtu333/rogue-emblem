// BossPresenceController — the boss's own health bar, on the map.
//
// A compact reliquary bar rides the boss unit in place of its ordinary HP bar
// (feet, where every unit's bar sits, so it never covers the unit on the tile
// above): wider, gilt-framed, crimson fill, a gold chunk that shows the damage
// just dealt and then drains, a crest diamond, and the enrage state (ember
// frame plus a flame pip) from the existing turn-pressure enrage. It follows
// the boss through move tweens, fog and multi-tile Entity footprints.
//
// The full reading (name, HP, enrage timing) lives off-map in summaryLine():
// the phone rail's Battle details and the desktop objective plate show it.
//
// A boss that carries Revival Stones shows a gem for each one it still holds at the bar's
// right end (spent stones are hollow), the next bar shows through the part of this one it
// has lost, and a broken stone refills the bar over REFILL_MS (`playRefill`: the strike's
// own beat; the state is already settled).
//
// It only ever *reads* battle state. Damage/heal arrive through
// BattleScene.updateHPBar → onUnitHp(); resume and rewind call
// sync({ silent: true }) so a restored battle shows the bar without any
// animation or "just lost" chunk. Removed on boss death, battle end and
// scene shutdown. Presentation only: no RNG, no saves.

import { TILE_SIZE } from '../utils/constants.js';
import { UI_HEX } from '../utils/uiStyles.js';
import { getBossEnrageTurn } from '../engine/TurnBonusCalculator.js';
import { footprintSize, isLargeUnit } from '../engine/EntitySystem.js';
import { revivalStoneCount } from '../engine/RevivalStones.js';
import { canInspectUnit } from '../engine/BattleInformation.js';
import {
  bossBarView,
  bossPressureStatus,
  createBossBarState,
  isWordlessBoss,
  reduceBossBar,
} from './ceremonyContent.js';

const DRAIN_DELAY_MS = 450;
const DRAIN_MS = 650;
const FELLED_FADE_MS = 900;
export const BOSS_BAR_REFILL_MS = 400;
// Above unit HP bars (12/13) and affix pips (14); below labels/HUD.
export const BOSS_BAR_DEPTH = 14.5;
const BEHIND_NEXT_ROW = 0.0085; // over its own sprite's depth, under the next row's
const BAR_H = 4; // fill height (ordinary bars are 3)
const NEXT_BAR_ALPHA = 0.55; // the bar beneath, shown through the drained part

export class BossPresenceController {
  constructor(scene) {
    this.scene = scene;
    this.state = createBossBarState();
    this.bar = null;
    this.glow = null;
    this._timers = new Set();
    this._lostShown = 0;
    this._refillShown = null; // 0..1 while a broken stone's refill plays, else null
    this._refill = null;
    this.destroyed = false;
  }

  create() {
    if (this.destroyed || this.bar) return this;
    const add = this.scene?.add;
    if (!add?.graphics) return this;
    this.bar = add.graphics().setDepth(BOSS_BAR_DEPTH).setVisible(false);
    this.glow = add
      .graphics()
      .setDepth(BOSS_BAR_DEPTH - 0.05)
      .setVisible(false);
    this._onPostUpdate = () => this._follow();
    this.scene.events?.on?.('postupdate', this._onPostUpdate);
    this._onShutdown = () => this.destroy();
    this.scene.events?.once?.('shutdown', this._onShutdown);
    return this;
  }

  _reducedMotion() {
    return Boolean(this.scene?.registry?.get?.('settings')?.getReduceMotion?.());
  }

  _bossUnit() {
    return (this.scene?.enemyUnits || []).find((u) => u?.isBoss && u.currentHP > 0) || null;
  }

  _snapshot(boss) {
    if (!boss) return null;
    const stones = revivalStoneCount(boss);
    return {
      key: boss.battleEntityId || boss.name,
      name: boss.name,
      hp: boss.currentHP,
      max: boss.stats?.HP,
      wordless: isWordlessBoss(boss, this.scene.gameData?.enemies),
      stones: stones.remaining,
      stonesMax: stones.max,
    };
  }

  /** Current view model (tests, the rail and the desktop plate read it). */
  view() {
    return bossBarView(this.state);
  }

  /**
   * One line for off-map readers: "Warchief · 26/26 HP · Enrages on turn 12".
   * Empty when no boss is on the field.
   */
  summaryLine() {
    const v = this.view();
    if (!v.visible || v.felled) return '';
    return [v.name, v.hpText ? `${v.hpText.replace(' / ', '/')} HP` : '', v.stonesText, v.status]
      .filter(Boolean)
      .join(' · ');
  }

  /** Re-read the boss from battle state. `silent`: no chunk, no motion. */
  sync({ silent = false } = {}) {
    if (this.destroyed) return;
    const scene = this.scene;
    const boss = this._bossUnit();
    this.boss = boss;
    const grid = scene.grid;
    // The fog's one rule (canInspectUnit): Seer's Eye never conceals the boss.
    const concealed = Boolean(boss && !canInspectUnit(grid, boss));
    const enraged = Boolean(boss && scene.antiTurtleState?.turnEnrageActive);
    const threshold = getBossEnrageTurn(scene.turnPar, scene.turnBonusConfig);
    const status = boss
      ? bossPressureStatus({
          turn: scene.getCurrentTurnNumber?.() ?? scene.turnManager?.turnNumber,
          threshold,
          enraged,
        })
      : '';
    if (silent) this._clearTimers();
    this._dispatch(
      { type: 'sync', boss: this._snapshot(boss), enraged, status, silent, concealed },
      { silent },
    );
    this._follow();
  }

  /** updateHPBar hook: only the tracked boss matters. */
  onUnitHp(unit) {
    if (!unit?.isBoss || unit.faction !== 'enemy') return;
    this.sync();
  }

  /**
   * A Revival Stone broke: the bar, already full in state, fills back from empty over
   * REFILL_MS. Presentation only; motion-reduced play shows the full bar at once.
   */
  playRefill() {
    if (this.destroyed || !this.bar) return;
    this._refill?.stop?.();
    this._refill = null;
    const tweens = this.scene?.tweens;
    if (this._reducedMotion() || !tweens?.addCounter) {
      this._refillShown = null;
      this._draw();
      return;
    }
    this._refillShown = 0;
    this._draw();
    this._refill = tweens.addCounter({
      from: 0,
      to: 1,
      duration: BOSS_BAR_REFILL_MS,
      ease: 'Cubic.easeOut',
      onUpdate: (tween) => {
        this._refillShown = tween.getValue();
        this._draw();
      },
      onComplete: () => {
        this._refillShown = null;
        this._refill = null;
        this._draw();
      },
    });
  }

  /** Show the fill at a share of what it is, as a scene plays it; null gives it back to the state. */
  fillTo(share) {
    if (this.destroyed || !this.bar) return;
    this._refill?.stop?.();
    this._refill = null;
    this._refillShown = share;
    this._draw();
  }

  /** The boss died: drain to empty and fade the bar out. */
  onBossDefeated() {
    if (this.destroyed) return;
    this._dispatch({ type: 'defeated' });
    this._later(DRAIN_DELAY_MS, () => this._dispatch({ type: 'drain' }));
    this._later(DRAIN_DELAY_MS + DRAIN_MS, () => {
      this._fadeOut(this._reducedMotion() ? 0 : FELLED_FADE_MS);
      this._later(this._reducedMotion() ? 0 : FELLED_FADE_MS, () =>
        this._dispatch({ type: 'hide' }),
      );
    });
  }

  /** Battle over: take the bar down. */
  hide() {
    this._clearTimers();
    this._dispatch({ type: 'hide' });
  }

  _dispatch(event, { silent = false } = {}) {
    const next = reduceBossBar(this.state, event);
    if (next === this.state) return;
    this.state = next;
    const view = this.view();
    // The gold chunk drains smoothly unless motion is reduced or the sync is silent.
    const animate = event.type === 'drain' && !silent && !this._reducedMotion();
    if (animate && this.scene?.tweens?.addCounter) {
      const from = this._lostShown;
      this.scene.tweens.addCounter({
        from,
        to: view.lostPct,
        duration: DRAIN_MS,
        ease: 'Cubic.easeOut',
        onUpdate: (tween) => {
          this._lostShown = tween.getValue();
          this._draw();
        },
      });
    } else this._lostShown = view.lostPct;
    if (next.visible && !event.type.startsWith('hide')) this.bar?.setAlpha?.(1);
    this._draw();
    this._follow();
    if (next.visible && !next.felled && next.lostFrom > next.hp) {
      this._clearTimers();
      this._later(DRAIN_DELAY_MS, () => this._dispatch({ type: 'drain' }));
    }
  }

  /** Bar width (world px): wider than a unit's, spanning a big body (the Entity, a Guardian). */
  _width() {
    const boss = this.boss;
    if (boss && isLargeUnit(boss)) {
      // The last battle's first bar is short, and its second one grows out of it.
      const share = this.scene?._lastThread?.barShare ?? 1;
      return Math.round((TILE_SIZE * footprintSize(boss).width - 6) * share);
    }
    return TILE_SIZE + 4;
  }

  _draw() {
    const g = this.bar;
    if (!g) return;
    const v = this.view();
    g.clear();
    this.glow?.clear?.();
    if (!v.visible) return;
    const w = this._width();
    const half = w / 2;
    const top = -BAR_H / 2;
    const frame =
      v.tone === 'ember'
        ? UI_HEX.emberPale
        : v.tone === 'unlight'
          ? UI_HEX.rarityEpic
          : UI_HEX.accent;
    // HP stays crimson when enraged (gold is the damage chunk); the frame and halo say "enraged".
    const fill = v.tone === 'unlight' ? UI_HEX.rarityEpic : UI_HEX.hpLow;
    // Ink bed with a one-pixel gilt frame (chamfered ends).
    g.fillStyle(UI_HEX.void, 0.92);
    g.fillRect(-half - 2, top - 2, w + 4, BAR_H + 4);
    g.lineStyle(1, frame, 1);
    g.beginPath();
    g.moveTo(-half, top - 1.5);
    g.lineTo(half, top - 1.5);
    g.lineTo(half + 1.5, top);
    g.lineTo(half + 1.5, top + BAR_H);
    g.lineTo(half, top + BAR_H + 1.5);
    g.lineTo(-half, top + BAR_H + 1.5);
    g.lineTo(-half - 1.5, top + BAR_H);
    g.lineTo(-half - 1.5, top);
    g.closePath();
    g.strokePath();
    // A broken stone's refill shows the fill climbing from empty (and no gold chunk behind it).
    const refilling = this._refillShown !== null;
    const fillPct = refilling ? v.fillPct * this._refillShown : v.fillPct;
    // The next health bar shows through what this one has lost while a stone is left, so a
    // boss with more than one bar reads as one even before its gems are noticed.
    if (v.stones > 0) {
      g.fillStyle(UI_HEX.info, NEXT_BAR_ALPHA);
      g.fillRect(-half, top, w, BAR_H);
    }
    // Gold "just lost" chunk under the crimson fill.
    const lost = refilling ? fillPct : Math.max(fillPct, this._lostShown);
    if (lost > fillPct) {
      g.fillStyle(UI_HEX.accentText, 1);
      g.fillRect(-half, top, (w * lost) / 100, BAR_H);
    }
    g.fillStyle(fill, 1);
    g.fillRect(-half, top, (w * fillPct) / 100, BAR_H);
    // Highlight line for a jewel-like read at small sizes.
    g.fillStyle(UI_HEX.parchment, 0.22);
    g.fillRect(-half, top, (w * fillPct) / 100, 1);
    // Revival Stones: a gem each at the right end, hollow once spent.
    for (let i = 0; i < v.stonesMax; i++) {
      const cx = half - 3 - i * 8;
      const cy = top - 6;
      const gem = [
        { x: cx - 3, y: cy },
        { x: cx, y: cy - 3 },
        { x: cx + 3, y: cy },
        { x: cx, y: cy + 3 },
      ];
      if (i < v.stones) {
        g.fillStyle(UI_HEX.info, 1);
        g.fillPoints(gem, true);
      }
      g.lineStyle(1, i < v.stones ? UI_HEX.parchment : UI_HEX.lineDim, 1);
      g.strokePoints(gem, true);
    }
    // Crest diamond at the left end marks the bar as the boss's.
    g.fillStyle(frame, 1);
    g.fillPoints(
      [
        { x: -half - 4, y: 0 },
        { x: -half, y: -4 },
        { x: -half + 4, y: 0 },
        { x: -half, y: 4 },
      ],
      true,
    );
    g.fillStyle(UI_HEX.void, 1);
    g.fillRect(-half - 1, -1, 2, 2);
    if (v.tone === 'ember' && this.glow) {
      // Enraged: ember halo around the bar and a flame pip at the right end.
      this.glow.fillStyle(UI_HEX.accent, 0.35);
      this.glow.fillRect(-half - 4, top - 4, w + 8, BAR_H + 8);
      g.fillStyle(UI_HEX.emberPale, 1);
      g.fillPoints(
        [
          { x: half + 2, y: 3 },
          { x: half + 5, y: -5 },
          { x: half + 8, y: 3 },
        ],
        true,
      );
    }
    this._ensurePulse(v.tone === 'ember');
  }

  _ensurePulse(on) {
    const tweens = this.scene?.tweens;
    if (!this.glow || !tweens) return;
    if (on && !this._pulse && !this._reducedMotion()) {
      this._pulse = tweens.add({
        targets: this.glow,
        alpha: { from: 0.35, to: 1 },
        duration: 700,
        yoyo: true,
        repeat: -1,
      });
    } else if ((!on || this._reducedMotion()) && this._pulse) {
      this._pulse.stop?.();
      this._pulse = null;
      this.glow.setAlpha?.(1);
    }
  }

  // Follow the boss's own HP bar: it is tweened with the sprite on every move,
  // hidden by fog with it, and already knows an Entity's footprint centre.
  _follow() {
    const g = this.bar;
    if (!g) return;
    const v = this.view();
    if (!v.visible) {
      if (g.visible) g.setVisible(false);
      this.glow?.setVisible?.(false);
      return;
    }
    const boss = this.boss;
    const anchor = boss?.hpBar?.bg;
    let shown;
    if (anchor && anchor.active !== false) {
      // The ordinary bar steps aside (alpha only: fog owns its visibility).
      if (anchor.alpha !== 0) anchor.setAlpha?.(0);
      if (boss.hpBar.fill && boss.hpBar.fill.alpha !== 0) boss.hpBar.fill.setAlpha?.(0);
      g.setPosition(anchor.x, anchor.y + 1);
      this.glow?.setPosition?.(anchor.x, anchor.y + 1);
      // A head right below goes in front of it, as of every bar (HpBarDressing.js).
      const { depth = null } = boss.hpBar;
      const over = depth === null ? BOSS_BAR_DEPTH : depth + BEHIND_NEXT_ROW;
      if (g.depth !== over) {
        g.setDepth?.(over);
        this.glow?.setDepth?.(depth === null ? over - 0.05 : over - 0.001);
      }
      shown = boss.graphic?.visible !== false && anchor.visible !== false;
    } else shown = v.felled; // the fallen boss's bar drains where it stood
    if (g.visible !== shown) g.setVisible(shown);
    this.glow?.setVisible?.(shown && v.tone === 'ember');
  }

  _fadeOut(ms) {
    const g = this.bar;
    if (!g) return;
    if (!ms || !this.scene?.tweens?.add) {
      g.setAlpha?.(0);
      return;
    }
    this.scene.tweens.add({ targets: [g, this.glow].filter(Boolean), alpha: 0, duration: ms });
  }

  _later(ms, fn) {
    const timer = setTimeout(() => {
      this._timers.delete(timer);
      if (!this.destroyed) fn();
    }, ms);
    this._timers.add(timer);
  }

  _clearTimers() {
    for (const timer of this._timers) clearTimeout(timer);
    this._timers.clear();
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this._clearTimers();
    this._pulse?.stop?.();
    this._pulse = null;
    this._refill?.stop?.();
    this._refill = null;
    this.scene?.events?.off?.('postupdate', this._onPostUpdate);
    this.scene?.events?.off?.('shutdown', this._onShutdown);
    const anchor = this.boss?.hpBar;
    anchor?.bg?.setAlpha?.(1);
    anchor?.fill?.setAlpha?.(1);
    this.bar?.destroy?.();
    this.glow?.destroy?.();
    this.bar = null;
    this.glow = null;
    this.scene = null;
  }
}
