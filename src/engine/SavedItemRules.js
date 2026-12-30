// Saved items take the rules the catalog has now. Pure.
//
// Saves store whole item objects, so an item kept from before a change to its numbers holds
// the old ones. Each step below walks everything it is given, finds its items by name or by
// what only an old copy holds, and changes nothing the second time. A run's save is given
// whole (RunManager.fromJSON); an item kept in the Barracks lives outside every run and is
// given alone as it rides again (NgPlusRun.placeKeptItem), so a run plays the same before
// and after its first reload. A new change to saved items goes here, never in one caller.
import {
  migrateSavedAccessoryNumbers,
  migrateSavedGamblerCoins,
} from './AccessoryCatalogMigration.js';
import { migrateSavedLegendaryRelics } from './LegendaryRelicMigration.js';
import {
  migrateSavedPerBattleWeapons,
  migrateSavedStaffUseRules,
} from './WeaponCatalogMigration.js';

/** Bring every item anywhere in `saved` up to the catalog's rules, in place. */
export function migrateSavedItemRules(saved, gameData = null) {
  // Gambler's Coins saved with the legacy flag take the catalog's odds.
  migrateSavedGamblerCoins(saved, gameData);
  // Accessories whose bonuses the December 2026 balance pass changed take the new ones.
  migrateSavedAccessoryNumbers(saved);
  // Per-battle weapons (Breachbolt) take the catalog's shot counts.
  migrateSavedPerBattleWeapons(saved, gameData);
  // Staves with a use rule of their own (the Fold Staff) take the catalog's.
  migrateSavedStaffUseRules(saved, gameData);
  // Legendaries saved before the rework take its changes (Oathblade, Hermit's Bow), and the
  // weapons whose Might or Weight the December 2026 balance pass changed take the new number.
  migrateSavedLegendaryRelics(saved);
}
