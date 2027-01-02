import {
  pc98PortraitElement,
  pickPortraitSize,
  portraitFaction,
  portraitIdForUnit,
} from './portraitArt.js';

// PC-98 variant per portrait class, matching its CSS box (mobileRoster.css, rosterHero.css):
// roster list faces 32px; the roster's unit page figure 96px, 64px on small screens, 48px
// compact (the tabs past Stats); the rally card's face 64px, 96px on large desktops.
export const ROSTER_DESKTOP_QUERY = '(min-width: 1000px) and (min-height: 600px)';
// Must match rosterHero.css: the unit page's figure drops to 64px.
export const ROSTER_SMALL_QUERY = '(max-width: 700px)';
// Must match mobilePause.css: a phone held sideways, where the Pause menu takes two columns.
export const PAUSE_SIDEWAYS_QUERY = '(orientation: landscape) and (max-height: 540px)';
// A phone held upright (portraitRoster.css).
export const UPRIGHT_QUERY = '(orientation: portrait) and (max-width: 700px)';
const PC98_SLOTS = Object.freeze({
  // The Roster's strip upright draws it at 60px (portraitRoster.css).
  'mr-unit-face': { size: 32 },
  'mr-strip-face': { size: 32, media: [[UPRIGHT_QUERY, 64]] },
  // The Roster overview's cards (rosterOverviewModel): 32px, 28px upright.
  'mr-ov-face': { size: 32 },
  // The Pause menu's army (pauseRunCardModel): 40px, 32px on a phone held sideways.
  'mp-face': { size: 40, media: [[PAUSE_SIDEWAYS_QUERY, 32]] },
  // A service card's face (serviceCards.js: revival, promotion): 40px, 32px held sideways.
  'svc-face': { size: 40, media: [[PAUSE_SIDEWAYS_QUERY, 32]] },
  'mr-portrait': { size: 96, media: [[ROSTER_SMALL_QUERY, 64]] },
  'mr-portrait-compact': { size: 48, media: [[UPRIGHT_QUERY, 64]] },
  // The run-end summary's people (runSummary.css): 64px, 48px on a phone held sideways; a
  // crowded army's faces 48px, 40px sideways.
  'rs-face': { size: 64, media: [[PAUSE_SIDEWAYS_QUERY, 48]] },
  'rs-face-small': { size: 48, media: [[PAUSE_SIDEWAYS_QUERY, 40]] },
  // Remembered names (names.css): a pick in a row, and the one whose page is open.
  'nm-face': { size: 48 },
  'nm-face-large': { size: 64, media: [[PAUSE_SIDEWAYS_QUERY, 48]] },
  // The deploy screen: a unit's card, and the faces in its slots (32px once there are eight).
  'dp-face': { size: 48 },
  'dp-slot-face': { size: 40 },
  'dp-slot-face-small': { size: 32 },
  // The desktop battle's side panel: the unit card, the army's faces, the two fighters.
  'dk-face': { size: 64 },
  'dk-ally-face': { size: 48 },
  'dk-duel-face': { size: 64 },
  // The Entity rally's speaker card (rallyCard.css): 64px, 96px on a large desktop.
  'rc-face': { size: 64, media: [[ROSTER_DESKTOP_QUERY, 96]] },
});

function removeOnError(node) {
  const img = node.tagName === 'PICTURE' ? node.querySelector('img') : node;
  img?.addEventListener('error', () => node.remove(), { once: true });
  return node;
}

/**
 * A 32 px face chip on a text row (service menus, records): prepended to the
 * row, whose text - and so its accessible name - stays as it was.
 */
export function withUnitFace(row, scene, gameData, unit) {
  if (!row || !unit || typeof unit !== 'object') return row;
  if (typeof globalThis.document?.createElement !== 'function') return row;
  try {
    const face = unitPortrait(scene, gameData, unit, 'mr-unit-face');
    if (face) {
      row.prepend(face);
      row.classList?.add('has-face');
    }
  } catch {
    /* a face is decoration: the row works without it */
  }
  return row;
}

export function unitPortrait(scene, gameData, unit, className) {
  const id = portraitIdForUnit(unit, gameData);
  if (!id) return null;
  const slot = PC98_SLOTS[className] || { size: pickPortraitSize(48) };
  return removeOnError(
    pc98PortraitElement({ id, faction: portraitFaction(unit, id), className, ...slot }),
  );
}
