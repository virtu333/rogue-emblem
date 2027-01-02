// devRoutes.js — whether a dev route (`?devScene=`, `?qaStep=`) is asked for, and which.
// Light on purpose: the boot path reads it on every start, and the route builder
// (devStartup.js, its fixtures and the run engine) is imported only when one is.

import { NODE_TYPES } from './constants.js';

const DEV_SCENE_ALIASES = {
  title: 'Title',
  homebase: 'HomeBase',
  difficulty: 'DifficultySelect',
  blessing: 'BlessingSelect',
  nodemap: 'NodeMap',
  battle: 'Battle',
  shopui: 'NodeMap',
  accessoryui: 'NodeMap',
  equipui: 'Battle',
  attackui: 'Battle',
  lootui: 'Battle',
  // Review route: the run-complete screen for a won run (`&route=` picks the ending).
  victory: 'RunComplete',
  // Darkest Before Dawn, the survivors mode: every lord open, `&seed=` pins the night,
  // `&lord=Name` skips the picker, `&autoplay=1` lets the balance bot play it.
  survivors: 'Survivors',
};
const DEV_PRESETS = new Set([
  'fresh',
  'weapon_arts',
  'late_act',
  'battle_smoke',
  'combat_actions',
  'soulreaver_mast',
  'eclipse',
  // Phone review setups (playtest 2026-09-28): see docs/playtest-triage-2026-09-28.md.
  'fog_ambush',
  'roster_checks',
  // The Roster overview review (PR #385): a full, varied army on the route map.
  'roster_review',
  // Playtest 2026-09-29 #11: Zombie remains, the countdown and Smash (devScenarios.js).
  'zombie_remains',
  // The critical hits of each class and lord, one after another (devCritShow.js).
  'crits',
  'ladder',
  // The event review route (docs/specs/event-nodes.md §17): see applyEventPreset.
  'event',
  // NG+ review (docs/specs/ng-plus.md): a Black Sun win's survivors at Home Base.
  'ngplus',
  // The Wardrobe review (docs/specs/lord-outfits.md): every lord met, Kira's outfit owned.
  'wardrobe',
  // The Compendium's pages with blanks (docs/specs/profiles.md): see devProfileReview.js.
  'profile',
]);
// Presets built on the combat_actions loadout (Edric, Sera and three utility units).
export const COMBAT_LOADOUT_PRESETS = new Set(['combat_actions', 'fog_ambush', 'zombie_remains']);
const DEV_QA_SEQUENCE = [
  {
    step: 1,
    sceneKey: 'HomeBase',
    preset: 'weapon_arts',
    description: 'Meta upgrade descriptions and purchase visibility',
  },
  {
    step: 2,
    sceneKey: 'DifficultySelect',
    preset: 'weapon_arts',
    description: 'Difficulty card copy, lock states, and navigation',
  },
  {
    step: 3,
    sceneKey: 'BlessingSelect',
    preset: 'weapon_arts',
    description: 'Blessing options, skip flow, and confirm flow',
  },
  {
    step: 4,
    sceneKey: 'NodeMap',
    preset: 'weapon_arts',
    description: 'Shop/roster/convoy/scroll interactions',
  },
  {
    step: 5,
    sceneKey: 'Battle',
    preset: 'battle_smoke',
    description: 'Weapon art battle flow, forecast, and loot exit',
  },
  {
    step: 6,
    sceneKey: 'NodeMap',
    preset: 'late_act',
    description: 'Late-act economy and progression transitions',
  },
  {
    step: 7,
    sceneKey: 'Battle',
    preset: 'late_act',
    description: 'Late-act combat pacing and defeat/exit handling',
  },
  {
    step: 8,
    sceneKey: 'NodeMap',
    preset: 'weapon_arts',
    description: 'Shop buy-list hover details (including unaffordable rows)',
  },
  {
    step: 9,
    sceneKey: 'NodeMap',
    preset: 'weapon_arts',
    description: 'Accessory equip/swap picker UX and item detail checks',
  },
  {
    step: 10,
    sceneKey: 'Battle',
    preset: 'battle_smoke',
    description: 'Battle equip menu weapon stat lines and equipped marker',
  },
  {
    step: 11,
    sceneKey: 'Battle',
    preset: 'battle_smoke',
    description: 'Attack picker includes weight and compact weapon detail rows',
  },
  {
    step: 12,
    sceneKey: 'Battle',
    preset: 'late_act',
    description: 'Post-battle loot/reward card UI pass (icons, categories, details)',
  },
];

function parseBool(value) {
  if (typeof value !== 'string') return false;
  const raw = value.trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

function parseSeed(value) {
  if (typeof value !== 'string' || value.trim().length <= 0) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function parsePositiveInt(value) {
  if (typeof value !== 'string' || value.trim().length <= 0) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  const i = Math.trunc(n);
  return i > 0 ? i : null;
}

function normalizePreset(value) {
  const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return DEV_PRESETS.has(raw) ? raw : 'fresh';
}

/**
 * Dev routes (`?devScene=`, `?qaStep=`) run in the dev server and in Netlify deploy
 * previews (netlify.toml sets VITE_DEV_ROUTES there, so a PR can be tried straight
 * from its preview link). The production site never sets it.
 */
export function devRoutesEnabled(env = import.meta.env) {
  return Boolean(env?.DEV) || env?.VITE_DEV_ROUTES === 'true';
}

export function parseDevStartupConfig(search, options = {}) {
  const devMode = options.devMode ?? devRoutesEnabled();
  if (!devMode) return null;
  const params = new URLSearchParams(search || '');
  const qaStep = parsePositiveInt(params.get('qaStep'));
  const qaConfig = Number.isInteger(qaStep)
    ? DEV_QA_SEQUENCE.find((entry) => entry.step === qaStep)
    : null;

  const rawScene = params.get('devScene');
  const sceneKey = rawScene
    ? DEV_SCENE_ALIASES[String(rawScene).trim().toLowerCase()] || null
    : qaConfig?.sceneKey || null;
  if (!sceneKey) return null;

  return {
    enabled: true,
    sceneKey,
    preset: normalizePreset(params.get('preset') || qaConfig?.preset || 'fresh'),
    seed: parseSeed(params.get('seed')),
    difficultyId: params.get('difficulty') || 'normal',
    devTools: parseBool(params.get('devTools')),
    ...(params.get('route') ? { route: params.get('route') } : {}),
    ...(Number(params.get('best')) > 0 ? { best: Number(params.get('best')) } : {}),
    ...(params.get('event') ? { event: params.get('event') } : {}),
    ...(params.get('lord') ? { lord: params.get('lord') } : {}),
    ...(parseBool(params.get('autoplay')) ? { autoplay: true } : {}),
    // Event review extras (applyEventPreset): the node's kind, the burdens and contract the run
    // carries, a Dark Omen, and roster additions.
    ...(parsePositiveInt(params.get('act'))
      ? { eventAct: parsePositiveInt(params.get('act')) }
      : {}),
    // The profile review: `&story=open` (default), `ready` or `named`.
    ...(params.get('story') ? { story: params.get('story') } : {}),
    ...(params.get('as') ? { eventNodeAs: params.get('as') } : {}),
    ...(params.get('burdens') ? { burdens: params.get('burdens') } : {}),
    ...(params.get('contract') ? { contract: params.get('contract') } : {}),
    // A battle whose turn par is this many turns (devScenarios.js `short_par`): the contract's
    // "Under par" can be broken in a few real turns.
    ...(parsePositiveInt(params.get('par')) ? { devPar: parsePositiveInt(params.get('par')) } : {}),
    ...(parseBool(params.get('omen')) ? { omen: true } : {}),
    ...(params.get('units') ? { units: params.get('units') } : {}),
    // `&setPiece=<id>` on the battle route: that event set piece (docs/specs/event-set-pieces.md).
    ...(params.get('setPiece') ? { setPiece: params.get('setPiece') } : {}),
    // `&template=<id>` on the battle route: that map template, switched off or not
    // (docs/specs/map-variety.md), with `&act=N` for its act.
    ...(params.get('template') ? { template: params.get('template') } : {}),
    // `&chest=1`: the template review's map holds a treasure chest, and a Thief joins the army.
    ...(parseBool(params.get('chest')) ? { chest: true } : {}),
    // `&shop=1`: its map holds a hidden shop, and the purse is full enough to buy.
    ...(parseBool(params.get('shop')) ? { hiddenShop: true } : {}),
    // `&village=smith` (scholar, healer, hunter, plain): its map holds that village.
    ...(params.get('village') ? { village: params.get('village') } : {}),
    // `&army=N` on the template review: the army it fields (0 keeps the starter roster; default
    // the act's full deploy, utils/devReviewArmy.js).
    ...(params.has('army') && Number.isInteger(Number(params.get('army')))
      ? { army: Number(params.get('army')) }
      : {}),
    // Act V review (devDescentFixtures.js): `&descent=1` switches the Descent on for this page and
    // enters Act V; `&rite=N` sets the Rite's words, `&descentRow=N` walks the route to row N.
    ...(parseBool(params.get('descent')) ? { descent: true } : {}),
    ...(parseSeed(params.get('rite')) != null ? { riteWords: parseSeed(params.get('rite')) } : {}),
    ...(parseSeed(params.get('descentRow')) != null
      ? { descentRow: parseSeed(params.get('descentRow')) }
      : {}),
    qaStep: qaConfig?.step || null,
    qaDescription: qaConfig?.description || null,
    nodeType:
      params.get('devNode') === 'boss'
        ? NODE_TYPES.BOSS
        : params.get('devNode') === 'recruit'
          ? NODE_TYPES.RECRUIT
          : params.get('devNode') === 'gate'
            ? 'gate' // the Descent's Lieutenant at his door (with `&descent=1`)
            : null,
    // Eclipse review route overrides (only present when given).
    ...(parseSeed(params.get('shadow')) != null ? { shadow: parseSeed(params.get('shadow')) } : {}),
    ...(parseSeed(params.get('actShadow')) != null
      ? { actShadow: parseSeed(params.get('actShadow')) }
      : {}),
  };
}
