// The Entity fills 3x3 tiles and the Iron Guardian 2x2, but `unit.col/row` is only the top-left
// one. A rule that measures "how far is this foe" from there is right for every other unit and
// wrong for these two, so it passes every ordinary test: ranges, auras, adjacency, area arts and
// pushes have each shipped that way and been fixed one at a time (#321, #347, #349, #357).
// tests/EntityFootprintRules.test.js holds the rules that exist. This holds the next one: a
// measurement between units goes through EntitySystem.combatDistance (or entityDistanceTo),
// and each file that measures raw columns and rows is listed here with why no big body can be
// on either end of it.
//
// If this fails on a line you added: use combatDistance. If your line measures tiles, or units
// that can never be the Entity or the Guardian, raise the file's count and say so.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const TILES = 'measures tiles while a map is laid out, before any unit stands on it';
const ARMY = 'both ends are the army or its allies, who are never big';
const PROLOGUE = 'the prologue has no big foe';
const ORDER = 'only orders tiles or faces for the player to step through';

const RAW_DISTANCES = {
  // The rule's own home.
  'src/engine/CombatGeometry.js': [1, 'defines gridDistance'],
  'src/engine/EntitySystem.js': [3, 'defines combatDistance and the body measurements'],
  // The enemy AI. Big bodies take _decideEntityAction and _decideBodyAction, which measure with
  // canEntityStrike and combatDistance, and _scoreAttackTarget, which they share with the rest,
  // measures with combatDistance too.
  'src/engine/AIController.js': [23, 'walks and strikes of one-tile foes'],
  'src/engine/EnemyIntent.js': [1, 'one-tile foes: big ones are answered above it'],
  'src/engine/HoldActivation.js': [2, 'garrison packs, chosen among one-tile spawns'],
  'src/engine/ThreatForecast.js': [1, 'one-tile foes: a big body returns before it'],
  'src/engine/EngagementScan.js': [1, TILES],
  'src/engine/EnemyFormations.js': [1, TILES],
  'src/engine/FormationPlacement.js': [1, TILES],
  'src/engine/HuntedWave.js': [1, TILES],
  'src/engine/MapGenerator.js': [8, TILES],
  'src/engine/RescueObjective.js': [2, TILES],
  'src/engine/ChestSystem.js': [
    3,
    'the map’s tiles and spawns, and a unit of the army to the chest',
  ],
  'src/engine/RiteBattleMods.js': [4, TILES],
  'src/engine/SuggestedFormation.js': [1, TILES],
  'src/engine/CaravanSystem.js': [3, TILES],
  'src/engine/VillageSystem.js': [2, TILES],
  'src/engine/NodeMapGenerator.js': [2, 'nodes of the route map'],
  'src/engine/RouteEdit.js': [2, 'nodes of the route map'],
  // Shapes: the caller hands in the body tile struck (AreaShapes.areaImpactTile).
  'src/engine/AreaShapes.js': [3, 'tiles of a shape, from the body tile struck'],
  'src/engine/AreaPreview.js': [1, 'the length of the user’s own dash'],
  'src/engine/AreaPush.js': [1, 'walks the whole footprint'],
  'src/engine/Grid.js': [2, 'the landing tile of a step'],
  'src/engine/AffixSystem.js': [1, 'a warp’s tiles to the unit of the army that struck'],
  'src/engine/BattleBanter.js': [1, ARMY],
  'src/engine/BlessingCombatMods.js': [1, ARMY],
  'src/engine/DeedSystem.js': [1, ARMY],
  'src/engine/StaffRelocation.js': [1, ARMY],
  'src/engine/TurnPressure.js': [2, 'a lord to a throne or an exit'],
  'src/engine/XpShare.js': [1, ARMY],
  'src/engine/ZombieRemains.js': [1, 'a unit of the army to remains'],
  'src/scenes/BattleScene.js': [5, 'army to army, and a forecast that asks isLargeUnit first'],
  'src/ui/AbilityTargetingController.js': [1, ORDER],
  'src/ui/AreaTargetingController.js': [1, ORDER],
  'src/ui/BattleBeatsController.js': [1, ARMY],
  'src/ui/BattlePresentationCheckpoint.js': [1, ARMY],
  'src/ui/CombatChoreography.js': [1, 'how long a drawn shot flies'],
  'src/ui/CombatFxController.js': [1, 'how long a drawn ballista bolt flies'],
  'src/ui/HealController.js': [1, ARMY],
  'src/ui/PrologueController.js': [3, PROLOGUE],
  'src/ui/prologueCoachModel.js': [1, PROLOGUE],
  'src/utils/devScenarios.js': [1, 'a review page’s set-up'],
};
// Darkest Before Dawn moves in free space, not on tiles.
const SKIP = ['src/engine/survivors', 'src/ui/survivors', 'src/scenes/SurvivorsScene.js'];
const RAW = /\bgridDistance\(|Math\.abs\([^)]*\.(?:col|row)\b/;

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name).replace(/\\/g, '/');
    if (SKIP.includes(path)) return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.js') ? [path] : [];
  });
}

const isRaw = (line) => RAW.test(line.replace(/^\s*\*.*$|\/\/.*$/, ''));

describe('how far a foe is, is measured from its body', () => {
  it('no new line measures between units from their top-left tile', () => {
    const changed = [];
    const seen = new Set();
    for (const file of sourceFiles('src')) {
      const lines = readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((text, i) => (isRaw(text) ? [`${i + 1}: ${text.trim()}`] : []));
      if (!lines.length) continue;
      seen.add(file);
      const allowed = RAW_DISTANCES[file]?.[0] ?? 0;
      if (lines.length !== allowed)
        changed.push(
          `${file}: ${lines.length} raw distances, ${allowed} listed\n${lines.join('\n')}`,
        );
    }
    expect(changed).toEqual([]);
    expect(Object.keys(RAW_DISTANCES).filter((file) => !seen.has(file))).toEqual([]);
  });

  it('the pattern catches the ways it has been written', () => {
    expect(isRaw('const d = gridDistance(a.col, a.row, b.col, b.row);')).toBe(true);
    expect(isRaw('Math.abs(ally.col - unit.col) + Math.abs(ally.row - unit.row) <= 2')).toBe(true);
    expect(isRaw('const d = combatDistance(a, b);')).toBe(false);
    expect(isRaw('// gridDistance(a.col, a.row, b.col, b.row) would be wrong here')).toBe(false);
  });
});
