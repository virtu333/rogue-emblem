// "Who stands here?" — the unit list for one formation tile. One tap places the
// unit (swapping with whoever was there); the tile can also be emptied. Opened
// for a placed unit (`subject`), the same list is that unit's menu: swap it with
// anyone, send it back to wait, or open its details.
import { TERRAIN_DEFENSE_LABEL } from '../engine/BattleInformation.js';
import { terrainAsSeen } from '../art/placeLooks.js';
import { MenuSurface, element, button } from './MenuSurface.js';
import { unitPortrait } from './unitPortrait.js';
import { unitOnTile } from '../engine/FormationPlacement.js';
import { getDisplayLevel, isUnarmed } from '../engine/UnitManager.js';

/** "Lv 5 Fighter · Iron Axe"; a fighter with nothing it can wield reads "· Unarmed". */
export function formationUnitLine(unit) {
  const weapon = isUnarmed(unit) ? ' · Unarmed' : unit.weapon?.name ? ` · ${unit.weapon.name}` : '';
  return `Lv ${getDisplayLevel(unit)} ${unit.className || ''}${weapon}`.trim();
}

export class FormationPicker {
  constructor(
    scene,
    formation,
    tileIndex,
    { subject = null, onPick, onClear, onDetails, onRoster = null, onClose },
  ) {
    Object.assign(this, { scene, formation, tileIndex, onPick, onClear, onClose });
    const tile = formation.tiles[tileIndex];
    const terrain = terrainAsSeen(scene, scene.grid?.getTerrainAt?.(tile.col, tile.row));
    const held = subject === null ? null : formation.units[subject];
    const title = held ? held.name : 'Who stands here?';
    this.surface = new MenuSurface(scene, title, () => this.close(), { modal: true });
    this.surface.root.classList.add('re-choice-picker', 'fm-picker');
    const body = this.surface.body;
    body.classList.add('re-scroll');
    if (held) body.append(element('p', formationUnitLine(held), 'fm-picker-unit'));
    if (terrain) {
      const bonus = (v) => {
        const n = parseInt(v, 10) || 0;
        return n >= 0 ? `+${n}` : `−${Math.abs(n)}`;
      };
      body.append(
        element(
          'p',
          `${terrain.name} · ${TERRAIN_DEFENSE_LABEL} ${bonus(terrain.defBonus)} · Avoid ${bonus(terrain.avoidBonus)}`,
          'fm-picker-tile',
        ),
      );
    }
    const occupant = unitOnTile(formation.formation, tileIndex);
    // A placed unit's own actions: read its details, or manage its gear, items and
    // skills (the Roster, opened on this unit).
    const actions = element('div', null, 'fm-tools fm-unit-actions');
    if (held && onDetails)
      actions.append(
        button(
          'Details',
          () => {
            this.close();
            onDetails();
          },
          're-btn fm-details',
        ),
      );
    if (held && onRoster)
      actions.append(
        button(
          'Gear & skills',
          () => {
            this.close();
            onRoster();
          },
          're-btn fm-roster-unit',
        ),
      );
    if (actions.childElementCount) body.append(actions);
    if (held) body.append(element('p', `Swap ${held.name} with`, 'fm-picker-head'));
    const list = element('div', null, 're-choice-list fm-picker-list');
    // Waiting units first, then those already on the field (a pick swaps them).
    const order = [...formation.units.keys()].sort(
      (a, b) =>
        Number(formation.formation.at[a] !== null) - Number(formation.formation.at[b] !== null) ||
        a - b,
    );
    for (const u of order) {
      if (u === occupant) continue;
      const unit = formation.units[u];
      const reason = formation.issue(u, tileIndex);
      const onField = formation.formation.at[u] !== null;
      const row = button(null, () => this.pick(u), 're-btn re-row re-party-row fm-pick');
      const face = unitPortrait(scene, scene.gameData, unit, 'mr-unit-face');
      if (face) row.append(face);
      const name = element('strong', unit.name);
      if (held && !onField) {
        name.append(element('span', ` · ${held.name} waits`, 'fm-tag'));
      } else if (onField) {
        const tag =
          occupant === -1
            ? ' · move here'
            : formation.displaces(u, tileIndex)
              ? ` · swap (${formation.units[occupant].name} waits)`
              : ' · swap';
        name.append(element('span', tag, 'fm-tag'));
      }
      row.append(name, element('small', reason || formationUnitLine(unit)));
      if (reason) {
        row.disabled = true;
        row.setAttribute('aria-disabled', 'true');
      }
      list.append(row);
    }
    body.append(list);
    if (occupant !== -1) {
      const clear = button(
        held
          ? `Send ${held.name} back to wait`
          : `Empty this tile (${formation.units[occupant].name} waits)`,
        () => {
          this.onClear();
          this.close();
        },
        're-btn fm-clear',
      );
      body.append(clear);
    }
    (list.querySelector('button:not(:disabled)') || this.surface.root).focus?.({
      preventScroll: true,
    });
  }

  pick(u) {
    if (this.closed) return;
    this.onPick(u);
    this.close();
  }

  close() {
    if (this.closed) return;
    this.destroy();
    this.onClose?.();
  }

  destroy() {
    if (this.closed) return;
    this.closed = true;
    this.surface.destroy();
  }
}
