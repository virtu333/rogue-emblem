// nameTags.js — a small plate under each unit while the last battle has the army's names
// (ui/lastThread/LastThreadBattle.js): the class in grey for the army, the person's name in red
// for a copy (its class once that person has the name again), and gold for a name that has come back. Drawing only: it reads the units each
// frame and keeps nothing a save would want.

import { TILE_SIZE } from '../../utils/constants.js';
import { UI_FONT_FAMILIES } from '../../utils/uiStyles.js';
import { isEcho } from '../../engine/LastBattle.js';

const DEPTH = 12; // over units (10) and their bars, under menus
const SIZE = 7;
const LOOKS = Object.freeze({
  nameless: { color: '#c9ccd6', edge: '#1b1d26' },
  echo: { color: '#ff9c8c', edge: '#3a0b0b' },
  named: { color: '#ffd977', edge: '#3a2405' },
});

/** What a unit's plate says and how, or null for none. `back`: units whose name was
 * just said; `wearing`: copies still wearing one, with the name. */
export function tagFor(unit, { phase, calling = false, back = null, wearing = null }) {
  if (!unit || !(unit.currentHP > 0)) return null;
  if (isEcho(unit)) return { text: wearing?.get(unit) || unit.name, look: 'echo' };
  if (unit.faction !== 'player') return null;
  if (calling) {
    const said = unit._lastAlly || back?.has(unit);
    return said
      ? { text: unit.name, look: 'named' }
      : { text: unit.className || 'Soldier', look: 'nameless' };
  }
  if (phase === 'nameless' || phase === 'taken') return { text: unit.name, look: 'nameless' };
  return null;
}

export class NameTags {
  constructor(scene) {
    this.scene = scene;
    this._tags = new Map(); // unit -> { text object, key }
  }

  sync(units, view) {
    const { scene } = this;
    if (!scene?.add?.text) return;
    const kept = new Set();
    for (const unit of units) {
      const tag = unit.graphic?.visible === false ? null : tagFor(unit, view);
      if (!tag || !unit.graphic) continue;
      kept.add(unit);
      const key = `${tag.look}:${tag.text}`;
      let entry = this._tags.get(unit);
      if (!entry || entry.key !== key) {
        entry?.text.destroy();
        const { color, edge } = LOOKS[tag.look];
        const text = scene.add
          .text(0, 0, tag.text, {
            fontFamily: UI_FONT_FAMILIES.body,
            fontSize: `${SIZE}px`,
            fontStyle: '700',
            color,
            stroke: edge,
            strokeThickness: 2,
          })
          .setOrigin(0.5, 0)
          .setDepth(DEPTH)
          .setResolution(Math.min(6, 2 * (scene.cameras?.main?.zoom || 1) + 1));
        entry = { text, key };
        this._tags.set(unit, entry);
        scene._cameraFilterDirty = true;
      }
      entry.text.x = unit.graphic.x;
      entry.text.y = unit.graphic.y + TILE_SIZE / 2 - 1;
    }
    for (const [unit, { text }] of this._tags)
      if (!kept.has(unit)) {
        text.destroy();
        this._tags.delete(unit);
      }
  }

  destroy() {
    for (const { text } of this._tags.values()) text.destroy();
    this._tags.clear();
    this.scene = null;
  }
}
