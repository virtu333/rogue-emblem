import { validateBlessingsConfig } from './BlessingEngine.js';
import { validateDifficultyConfig } from './DifficultyEngine.js';
import {
  maxReinforcementDelayFrom,
  reinforcementTurnOffsetsFrom,
  validateMapTemplatesConfig,
} from './MapTemplateEngine.js';

// DataLoader — fetches and parses game data JSON files

export class DataLoader {
  constructor() {
    this.terrain = null;
    this.lords = null;
    this.specialChars = null;
    this.classes = null;
    this.weapons = null;
    this.skills = null;
    this.mapSizes = null;
    this.mapTemplates = null;
    this.enemies = null;
    this.consumables = null;
    this.lootTables = null;
    this.recruits = null;
    this.metaUpgrades = null;
    this.accessories = null;
    this.whetstones = null;
    this.turnBonus = null;
    this.blessings = null;
    this.difficulty = null;
    this.affixes = null;
    this.dialogue = null;
    this.weaponArts = null;
    this.colosseum = null;
    this.traits = null;
    this.imbues = null;
    this.deeds = null;
    this.eclipse = null;
    this.prologue = null;
    this.events = null;
    this.setPieces = null;
    this.descent = null;
  }

  async loadAll() {
    const [
      terrain,
      lords,
      specialChars,
      classes,
      weapons,
      skills,
      mapSizes,
      mapTemplates,
      enemies,
      consumables,
      lootTables,
      recruits,
      metaUpgrades,
      accessories,
      whetstones,
      turnBonus,
      blessings,
      difficulty,
      affixes,
      dialogue,
      weaponArts,
      colosseum,
      traits,
      imbues,
      deeds,
      eclipse,
      prologue,
      events,
      marks,
      setPieces,
      descent,
      lastThread,
    ] = await Promise.all([
      this.loadJSON('data/terrain.json'),
      this.loadJSON('data/lords.json'),
      this.loadJSON('data/specialChars.json'),
      this.loadJSON('data/classes.json'),
      this.loadJSON('data/weapons.json'),
      this.loadJSON('data/skills.json'),
      this.loadJSON('data/mapSizes.json'),
      this.loadJSON('data/mapTemplates.json'),
      this.loadJSON('data/enemies.json'),
      this.loadJSON('data/consumables.json'),
      this.loadJSON('data/lootTables.json'),
      this.loadJSON('data/recruits.json'),
      this.loadJSON('data/metaUpgrades.json'),
      this.loadJSON('data/accessories.json'),
      this.loadJSON('data/whetstones.json'),
      this.loadJSON('data/turnBonus.json'),
      this.loadOptionalJSON('data/blessings.json'),
      this.loadJSON('data/difficulty.json'),
      this.loadOptionalJSON('data/affixes.json'),
      this.loadOptionalJSON('data/dialogue.json'),
      this.loadOptionalJSON('data/weaponArts.json'),
      this.loadOptionalJSON('data/colosseum.json'),
      this.loadOptionalJSON('data/traits.json'),
      this.loadOptionalJSON('data/imbues.json'),
      this.loadOptionalJSON('data/deeds.json'),
      this.loadJSON('data/eclipse.json'),
      // The prologue's authored chapters (docs/specs/prologue-chapter.md). Optional: a
      // build without it offers no prologue. Validated by `npm run validate:data`
      // (engine/Prologue.validatePrologueConfig), not at boot.
      this.loadOptionalJSON('data/prologue.json'),
      // The story Events on the route map (docs/specs/event-nodes.md). Optional: a build
      // without it offers none (arriveAtEvent returns null). Validated by `npm run validate:data`.
      this.loadOptionalJSON('data/events.json'),
      // Recruit Marks (docs/specs/phase3.md 3C). Optional: a build without it rolls none.
      this.loadOptionalJSON('data/marks.json'),
      // Event set pieces (docs/specs/event-set-pieces.md). Optional: without it an event's
      // fight is an ordinary rout. Validated by `npm run validate:data`.
      this.loadOptionalJSON('data/setPieces.json'),
      // Act V's authored route (docs/specs/act-v-descent.md §9.1). Optional: without it (or
      // while it is switched off) the final act is today's two nodes. Validated by
      // `npm run validate:data` (engine/Descent.validateDescentConfig).
      this.loadOptionalJSON('data/descent.json'),
      // What a Black Sun run keeps toward its last battle (docs/specs/last-thread.md). Optional:
      // without it, or while it is switched off, that rung plays and ends as it always has.
      this.loadOptionalJSON('data/lastThread.json'),
    ]);
    this.terrain = terrain;
    this.lords = lords;
    this.specialChars = specialChars;
    this.classes = classes;
    this.weapons = weapons;
    this.skills = skills;
    this.mapSizes = mapSizes;
    this.mapTemplates = mapTemplates;
    this.enemies = enemies;
    this.consumables = consumables;
    this.lootTables = lootTables;
    this.recruits = recruits;
    this.metaUpgrades = metaUpgrades;
    this.accessories = accessories;
    this.whetstones = whetstones;
    this.turnBonus = turnBonus;
    this.blessings = blessings;
    this.difficulty = difficulty;
    this.affixes = affixes;
    this.dialogue = dialogue;
    this.weaponArts = weaponArts;
    this.colosseum = colosseum;
    this.traits = traits;
    this.imbues = imbues;
    this.deeds = deeds;
    this.eclipse = eclipse;
    this.prologue = prologue;
    this.events = events;
    this.marks = marks;
    this.setPieces = setPieces;
    this.descent = descent;
    this.lastThread = lastThread;
    if (this.blessings) {
      const validation = validateBlessingsConfig(this.blessings);
      if (!validation.valid) {
        throw new Error(`Invalid blessings data: ${validation.errors.join('; ')}`);
      }
    }
    const mapTemplateValidation = validateMapTemplatesConfig(this.mapTemplates, {
      reinforcementTurnOffsets: reinforcementTurnOffsetsFrom(this.difficulty),
      // Hollow Hourglass: a wave can come a turn later than its rung schedules it.
      maxReinforcementDelay: maxReinforcementDelayFrom(this.blessings),
    });
    if (!mapTemplateValidation.valid) {
      throw new Error(`Invalid map templates data: ${mapTemplateValidation.errors.join('; ')}`);
    }
    const diffValidation = validateDifficultyConfig(this.difficulty);
    if (!diffValidation.valid) {
      throw new Error(`Invalid difficulty data: ${diffValidation.errors.join('; ')}`);
    }
    return {
      terrain,
      lords,
      specialChars,
      classes,
      weapons,
      skills,
      mapSizes,
      mapTemplates,
      enemies,
      consumables,
      lootTables,
      recruits,
      metaUpgrades,
      accessories,
      whetstones,
      turnBonus,
      blessings,
      difficulty,
      affixes,
      dialogue,
      weaponArts,
      colosseum,
      traits,
      imbues,
      deeds,
      eclipse,
      prologue,
      events,
      marks,
      setPieces,
      descent,
      lastThread,
    };
  }

  async loadJSON(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(`Failed to load ${path}: ${response.status}`);
    return response.json();
  }

  async loadOptionalJSON(path) {
    const response = await fetch(path);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Failed to load ${path}: ${response.status}`);
    return response.json();
  }
}
