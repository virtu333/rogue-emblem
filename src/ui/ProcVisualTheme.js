import { UI_PALETTE, UI_HEX } from '../utils/uiStyles.js';
import { isMarkActivation } from '../engine/MarkSystem.js';
/**
 * ProcVisualTheme -- pure classification + theming for combat proc visuals.
 *
 * Maps skill / weapon-art / affix activations ({ id, name }) to a visual
 * category, decides which combatant a proc belongs to, and provides the
 * category color theme. No Phaser dependencies -- fully unit-testable.
 *
 * Categories:
 *   art     -- weapon arts (deliberate technique)        -> amber
 *   offense -- on-attack and on-kill procs (Umbra, Reclaim, Reaper's Due...) -> red
 *   defense -- on-defend procs + defensive enemy affixes -> blue
 *   mark    -- a recruit's Mark (Hunt, Veil; docs/specs/phase3.md 3C)  -> violet
 *   neutral -- everything else (combat-start stances...) -> cyan
 */

export const PROC_CATEGORY = {
  ART: 'art',
  OFFENSE: 'offense',
  DEFENSE: 'defense',
  MARK: 'mark',
  NEUTRAL: 'neutral',
};

export const PROC_THEME = {
  art: { color: UI_PALETTE.warn, accent: UI_HEX.warn },
  offense: { color: '#ff6b6b', accent: 0xff6b6b },
  defense: { color: '#77bbff', accent: 0x77bbff },
  mark: { color: UI_PALETTE.mark, accent: UI_HEX.mark },
  neutral: { color: '#88ffee', accent: 0x88ffee },
};

// Enemy affix activations are not in skills.json; the current trio
// (Shielded, Teleporter, Thorns) are all defensive reactions. So is the Warden's Buckler's
// ward (engine/AccessoryWard.js), an accessory's, not a skill's.
const DEFENSIVE_AFFIX_IDS = new Set([
  'shielded',
  'teleporter',
  'thorns',
  'warden_buckler',
  'briar_cloak',
]);

// Higher wins when a strike carries procs from multiple categories.
const CATEGORY_PRIORITY = [
  PROC_CATEGORY.ART,
  PROC_CATEGORY.OFFENSE,
  PROC_CATEGORY.DEFENSE,
  PROC_CATEGORY.MARK,
  PROC_CATEGORY.NEUTRAL,
];

/** Classify one activation entry ({ id, name }) into a PROC_CATEGORY. */
export function classifyActivation(activation, skillsData) {
  if (!activation?.id) return PROC_CATEGORY.NEUTRAL;
  if (activation.id === 'weapon_art') return PROC_CATEGORY.ART;
  // A Mark is neither skill nor art: without this its id would read as an unknown neutral.
  if (isMarkActivation(activation)) return PROC_CATEGORY.MARK;
  if (DEFENSIVE_AFFIX_IDS.has(activation.id)) return PROC_CATEGORY.DEFENSE;
  const skill = (skillsData || []).find((s) => s.id === activation.id);
  if (skill?.trigger === 'on-defend') return PROC_CATEGORY.DEFENSE;
  // An on-kill skill is a reward for striking: offense, not an unknown neutral stance.
  if (skill?.trigger === 'on-attack' || skill?.trigger === 'on-kill') return PROC_CATEGORY.OFFENSE;
  return PROC_CATEGORY.NEUTRAL;
}

/**
 * Split a strike's activations into striker-side and target-side lists,
 * each entry annotated with its category. Defense procs belong to the
 * target (the unit that defended), everything else to the striker. A Mark that belongs to
 * the defender (Veil) says so with `side: 'target'`.
 */
export function splitStrikeActivations(activations, skillsData) {
  const striker = [];
  const target = [];
  for (const act of activations || []) {
    const category = classifyActivation(act, skillsData);
    const entry = { ...act, category };
    if (
      category === PROC_CATEGORY.DEFENSE ||
      (category === PROC_CATEGORY.MARK && act.side === 'target')
    )
      target.push(entry);
    else striker.push(entry);
  }
  return { striker, target };
}

/** Dominant category of an annotated entry list (art > offense > defense > mark > neutral). */
export function dominantCategory(entries) {
  for (const cat of CATEGORY_PRIORITY) {
    if (entries?.some((e) => e.category === cat)) return cat;
  }
  return PROC_CATEGORY.NEUTRAL;
}

/** Theme for a category (falls back to neutral). */
export function themeFor(category) {
  return PROC_THEME[category] || PROC_THEME.neutral;
}

/** Classify a pre-combat 'skill' event (Constellation, Forestall, Death's Door) by display name. */
export function classifySkillEventName(name, skillsData) {
  const skill = (skillsData || []).find((s) => s.name === name);
  if (!skill) return PROC_CATEGORY.NEUTRAL;
  if (skill.trigger === 'on-attack' || skill.trigger === 'on-kill') return PROC_CATEGORY.OFFENSE;
  if (skill.trigger === 'on-defend') return PROC_CATEGORY.DEFENSE;
  return PROC_CATEGORY.NEUTRAL;
}

/** Find a weapon-art catalog entry by activation display name. */
export function findArtByName(name, artCatalog) {
  return (artCatalog || []).find((a) => a.name === name) || null;
}

/**
 * A strike's activations with the weapon art it was struck with in front. Combat events
 * record what a strike rolled, never the art its attacker chose, so the scene says so for
 * the art's first strike (hit or miss). The event itself is not changed.
 */
export function withArtActivation(activations, art) {
  const list = activations || [];
  if (!art?.name || list.some((a) => a.id === 'weapon_art')) return list;
  return [{ id: 'weapon_art', name: art.name }, ...list];
}

/**
 * If the activation list contains a Legendary-tier weapon art, return its
 * catalog entry (activation entries only carry the display name).
 */
export function findLegendaryArtActivation(activations, artCatalog) {
  for (const act of activations || []) {
    if (act.id !== 'weapon_art') continue;
    const art = findArtByName(act.name, artCatalog);
    if (art?.tierAffinity === 'Legendary') return art;
  }
  return null;
}

/**
 * Effect overlay for a proc activation: which spritesheet plays and on whom
 * ('striker' or 'target', relative to the strike). Drain effects sit on the
 * striker (the healed side); reflected/debuff-the-attacker procs (Thorns,
 * Intimidate) also land on the striker. Unmapped ids fall back by category.
 */
const ACTIVATION_FX = {
  // offense
  luna: { key: 'fx_pierce', at: 'target' },
  lethality: { key: 'fx_pierce', at: 'target' },
  flare: { key: 'fx_pierce', at: 'target' },
  astra: { key: 'fx_flurry', at: 'target' },
  adept: { key: 'fx_flurry', at: 'target' },
  sol: { key: 'fx_drain', at: 'striker' },
  aether: { key: 'fx_drain', at: 'striker' },
  drain: { key: 'fx_drain', at: 'striker' },
  zombie_drain: { key: 'fx_drain', at: 'striker' },
  seraph_strike: { key: 'fx_light', at: 'target' },
  divine_charge: { key: 'fx_light', at: 'target' },
  commanders_gambit: { key: 'fx_buff', at: 'striker' },
  lifetaker: { key: 'fx_drain', at: 'striker' },
  speedtaker: { key: 'fx_buff', at: 'striker' },
  // defense (played on the defending unit == strike target)
  pavise: { key: 'fx_shield', at: 'target' },
  aegis: { key: 'fx_shield', at: 'target' },
  miracle: { key: 'fx_shield', at: 'target' },
  cancel: { key: 'fx_shield', at: 'target' },
  dragon_scale: { key: 'fx_shield', at: 'target' },
  shielded: { key: 'fx_shield', at: 'target' },
  teleporter: { key: 'fx_shield', at: 'target' },
  warden_buckler: { key: 'fx_shield', at: 'target' },
  intimidate: { key: 'fx_status', at: 'striker' },
  thorns: { key: 'fx_pierce', at: 'striker' },
  briar_cloak: { key: 'fx_pierce', at: 'striker' },
  // marks
  mark_hunt: { key: 'fx_pierce', at: 'target' },
  mark_veil: { key: 'fx_shield', at: 'target' },
};

export function fxForActivation(entry) {
  if (!entry) return null;
  const mapped = ACTIVATION_FX[entry.id];
  if (mapped) return mapped;
  if (entry.category === PROC_CATEGORY.DEFENSE) return { key: 'fx_shield', at: 'target' };
  if (entry.category === PROC_CATEGORY.OFFENSE) return { key: 'fx_pierce', at: 'target' };
  if (entry.category === PROC_CATEGORY.MARK) return { key: 'fx_buff', at: 'striker' };
  return null; // arts get the ring burst; neutral stances get no overlay
}

/** Ring bursts for a weapon-art strike, scaling with the art's tier. */
export function artBurstsForTier(tierAffinity) {
  if (tierAffinity === 'Legendary') return 3;
  if (tierAffinity === 'Silver') return 2;
  return 1;
}

/**
 * Signature 8-frame effect for a Legendary weapon-art strike, keyed by the
 * art's weapon type. Tome (and anything unmapped) uses the magic signature.
 */
const SIG_FX_BY_WEAPON_TYPE = {
  Sword: 'fx_sig_sword',
  Lance: 'fx_sig_lance',
  Axe: 'fx_sig_axe',
  Bow: 'fx_sig_bow',
};

export function sigFxForWeaponType(weaponType) {
  return SIG_FX_BY_WEAPON_TYPE[weaponType] || 'fx_sig_magic';
}
