// uiDepths.js — Canonical UI depth registry (reference)
// Phaser depth determines z-order. Higher = renders on top.
// This file documents all UI layer depths. Individual files still
// define their own constants — migrate imports in a future PR.

export const UI_DEPTHS = {
  // Battle scene layers
  GRID_BASE: 0,
  OBJECTIVE_TILE: 7, // Above movement/path overlays; below unit sprites (EXIT, the Vigil's marks).
  OBJECTIVE_LABEL: 15, // Readable even when a unit occupies an exit.
  TERRAIN_HIGHLIGHTS: 10,
  AREA_PREVIEW: 12, // An area art's footprint and victim rings (AreaPreviewController).
  UNITS: 50,
  // Weather particles (WeatherController): world space over unit sprites (10..10.9) and
  // labels (11), under combat effects (11.8+), HP bars and pips (12..14) and the cursor.
  WEATHER: 11.5,
  // A Vigil Voice's ward and its shards (VigilController): over the sprite and its label, under
  // the weather, combat effects and the HP bars.
  WARD: 11.2,
  AREA_PREVIEW_CHIP: 79, // Area preview numbers, just under floating damage numbers.
  DAMAGE_NUMBERS: 80,
  FOG_OVERLAY: 90,
  DROP_MARK: 94, // Where a dragged unit would land (UnitDragController), over the board.
  CARRIED_UNIT: 95, // The unit under a dragging finger: over the whole board, under the HUD.
  FOG_LABEL: 100,
  // Screen UI floor for the battle scene: objects at or above this depth are HUD,
  // menus, banners and overlays; below it is the world (terrain, fog, light, ranges,
  // rings, units). The desktop atmosphere grade applies to the world only.
  SCREEN_UI: 100,
  UNIT_INSPECTION: 150,
  FORECAST_PANEL: 200,

  NODE_EVENT: 422, // Node-map ambush notification

  // Overlays (ascending priority)
  MASTERY_NOTICE: 799, // Post-battle mastery toast (== showLootStatus)
  DIALOGUE: 960, // DialogueOverlay
};

// DOM surfaces have their own stacking context above the Phaser canvas.
export const DOM_UI_DEPTHS = {
  LAB: 30,
  BOSSBAR: 40, // Boss bar docked on the map; under every menu and ceremony.
  FORMATION: 45, // Desktop formation dock (placement before turn 1); under menus.
  TITLE: 390, // Title key art, lockup and menu (below every menu and dialogue)
  ROUTE: 400,
  ROUTE_NOTE: 410, // A note lying over the route map's loom (the Descent's Rite chip); inside the route's own layer.
  LAUNCH: 920,
  UPGRADE: 950,
  XP_GAUGE: 960, // Battle EXP gauge over the map; under the level-up card it hands off to.
  RALLY: 970, // The Entity rally's speaker card (click-through but for Skip); under every ceremony.
  CEREMONY: 980, // Bands, cards and cut-ins; dialogue, forecasts and menus sit above.
  FORECAST: 1000,
  PAUSE: 1100,
  DIALOGUE: 1200,
  MENU: 1250,
  RITE: 1300, // Promotion rite: plays over the church / roster menu that confirmed it.
  FILM: 1340, // A film (FilmPlayer): over every menu, under the scene-change veil.
  VEIL: 1350, // The scene-change veil: over every menu, click-through, under the toast.
  TOAST: 1400, // The achievement card: a small corner notice over everything, click-through.
  STOPPED: 1500, // This run moved on in another tab: over everything, the only way is a reload.
};
