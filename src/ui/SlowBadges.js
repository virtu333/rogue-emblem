/**
 * SlowBadges - the snowflake over a unit whose Move is cut (the ice tomes and Holder of the
 * Breach, engine/MoveSlow.js).
 *
 * A slow is written into the unit's own Move, with no event as it comes or goes, so each frame
 * this asks who is slowed: a hit, the phase it ends on, a resume, a Vision rewind and a fall are
 * all followed without a hook in any of them. The badge is one of the scene's condition icons,
 * so it shares their row, their walk and their clean-up, and adding or removing one refreshes
 * the danger area if it is shown. Presentation only.
 */
import { canInspectUnit } from '../engine/BattleInformation.js';
import { moveLostToSlow } from '../engine/MoveSlow.js';

const ID = 'slow';

class SlowBadges {
  constructor(scene) {
    this.scene = scene;
    this._tick = () => this._safely();
    scene.events.on('postupdate', this._tick);
    scene.events.once('shutdown', () => this.destroy());
  }

  update() {
    const { scene } = this;
    for (const side of [scene.enemyUnits, scene.playerUnits, scene.npcUnits])
      for (const unit of side || []) {
        const badge = unit._conditionIcons?.[ID];
        const slowed = moveLostToSlow(unit) > 0;
        // No sprite, no badge: asking the scene for one anyway would ask again every frame.
        if (slowed && !badge && unit.graphic) scene._addConditionIcon(unit, ID);
        else if (!slowed && badge) scene._removeConditionIcon(unit, ID);
        // A slowed foe that walks into the fog takes its badge with it.
        const drawn = unit._conditionIcons?.[ID];
        const shown = unit.faction === 'player' || canInspectUnit(scene.grid, unit);
        if (drawn && drawn.visible !== shown) drawn.setVisible?.(shown);
      }
  }

  _safely() {
    try {
      this.update();
    } catch (error) {
      console.warn('[SlowBadges]', error?.message || error);
      this.destroy();
    }
  }

  destroy() {
    this.scene?.events?.off?.('postupdate', this._tick);
    if (this.scene?._slowBadges === this) this.scene._slowBadges = null;
    this.scene = null;
  }
}

/** The battle's slow badges, attached with the board's dressing. */
export function attachSlowBadges(scene) {
  if (typeof scene?.events?.on !== 'function') return null;
  return (scene._slowBadges ||= new SlowBadges(scene));
}
