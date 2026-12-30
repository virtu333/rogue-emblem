import regions from '../../data/regions.json';
import { findSetPiece, setPieceIdOfConfig } from '../engine/SetPieces.js';
import { placeLine, placeNameHere, placeOfNode } from '../engine/PlaceNames.js';
import { visitsBefore } from '../engine/PlaceRecord.js';

export function regionName(act) {
  return regions[act] || '';
}

/**
 * Where a battle is fought: "Border Marches — Gaffer's Wood", and a line about it. `node` is its
 * stop on the route (engine/PlaceNames.js); a battle with no named stop goes by its map.
 */
export function battlePlace(gameData, config, act, { node = null, visits = 0 } = {}) {
  const region = regionName(act);
  // An event's set piece names its own place (docs/specs/event-set-pieces.md).
  const setPiece = findSetPiece(gameData?.setPieces, setPieceIdOfConfig(config));
  if (setPiece) {
    return {
      title: [region, setPiece.title].filter(Boolean).join(' — '),
      lore: setPiece.lore || '',
    };
  }
  const templates = Object.values(gameData?.mapTemplates || {})
    .filter(Array.isArray)
    .flat();
  const template = templates.find((entry) => entry.id === config?.templateId);
  return {
    title: [region, placeNameHere(node) || template?.name].filter(Boolean).join(' — '),
    lore: (!node?.eclipse && placeLine(placeOfNode(node), visits)) || template?.lore || '',
  };
}

/** The stop on the route a battle is fought at, or null. */
export function battleNode(scene) {
  return scene.runManager?.nodeMap?.nodes?.find((node) => node.id === scene.nodeId) || null;
}

/** `battlePlace` of a battle on screen. */
export function sceneBattlePlace(scene) {
  const node = battleNode(scene);
  const meta = scene.registry?.get?.('meta');
  return battlePlace(scene.gameData, scene.battleConfig, scene.battleParams?.act, {
    node,
    visits: visitsBefore(meta, scene.runManager, node?.place),
  });
}
