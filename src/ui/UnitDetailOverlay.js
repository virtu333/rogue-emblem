import { terrainAsSeen } from '../art/placeLooks.js';
import { staffRunOptions } from '../engine/StaffBlessings.js';
import { accessoryStatEffects } from '../engine/GeminiRing.js';
import { geminiSetText } from '../utils/accessoryText.js';
import { affixSummaryText } from '../engine/AffixForecast.js';
import {
  REVIVAL_STONE_DESCRIPTION,
  healthBarsBadge,
  revivalStonesLine,
} from '../engine/RevivalStones.js';
import { skipsClassProgression } from '../engine/SpecialCharacterPolicy.js';
import {
  canInspectUnit,
  carriedItemInfo,
  statusStaffInfo,
  wardInfo,
} from '../engine/BattleInformation.js';
import { entityReachInfo } from '../engine/EntityReach.js';
import { guardianCardLines } from '../engine/IronGuardian.js';
import { formatPerkMods } from './rosterDisplay.js';
import {
  UI_PALETTE,
  UI_HEX,
  applyTextResolution,
  STAT_COLORS,
  UI_COLORS,
  getHPBarColor,
} from '../utils/uiStyles.js';
import { unitPortraitKey } from './RebuiltPortraits.js';
import { weaponArtHpSuffix } from './weaponArtDisplay.js';
import { MobileRosterSheet, canShowMobileRoster } from './MobileRosterSheet.js';
// UnitDetailOverlay.js — Center-screen full unit detail overlay (opened via V key or R key)
// Tabbed display: Stats tab (stats, proficiencies, growths, terrain) | Gear tab (inventory, consumables, accessory, skills)
// Optional roster cycling via UP/DOWN arrows when opened with roster context

import { XP_STAT_NAMES } from '../utils/constants.js';
import { equippedGroups } from '../engine/SkillSlots.js';
import {
  getStaticCombatStats,
  calculateAvoid,
  getStaffRemainingUses,
  getStaffMaxUses,
  getEffectiveStaffRange,
  parseRange,
} from '../engine/Combat.js';
import { perBattleUsesText } from '../engine/ItemKeywords.js';
import {
  canUseWeaponArt,
  getWeaponArtIds,
  isWeaponArtCompatibleWithWeapon,
  weaponArtRunOptions,
} from '../engine/WeaponArtSystem.js';
import { canEquip, getDisplayLevel, inventoryDisplayOrder } from '../engine/UnitManager.js';
import {
  getMasteryProgress,
  getMasteryThreshold,
  isMastered,
  getMasteryPerk,
} from '../engine/MasterySystem.js';
import { traitLines, markLine } from './traitContent.js';
import { isStatusStaff } from '../engine/StatusConditionSystem.js';
import { getImbueDisplayInfo, isImbued } from '../engine/ImbueSystem.js';
import {
  TOOLTIP_HOVER_DELAY_MS,
  TOOLTIP_LONG_PRESS_MS,
  TOOLTIP_LONG_PRESS_MOVE_THRESHOLD,
} from '../utils/tooltipTiming.js';
import { STAT_DESCRIPTIONS } from '../data/helpContent.js';
import { portraitCanvasFrame } from './portraitArt.js';
import { epithetText, unitDisplayName } from '../engine/DeedTitles.js';
import { fitCanvasText } from './deedDisplay.js';
import { drawCanvasXpRow } from './xpBar.js';
import { isWorn, wearCount, wearLine, wearStatDelta } from '../engine/WeaponWear.js';
import { itemDisplayName, stripItemNameSuffix, weaponCatalogNames } from '../utils/itemNames.js';
import { lentSkillLine } from '../engine/AccessorySkillNames.js';

const OVERLAY_W = 400;
const OVERLAY_H = 370;
const CX = 320; // center x (640/2)
const CY = 240; // center y (480/2)
const DEPTH_BG = 750;
const DEPTH_PANEL = 751;
const DEPTH_TEXT = 752;
const DEPTH_TOOLTIP = 760;
const HIDDEN_WEAPON_ART_REASONS = new Set([
  'legendary_weapon_required',
  'owner_scope_mismatch',
  'faction_mismatch',
  'wrong_weapon_type',
  'invalid_owner_scope_config',
  'invalid_faction_config',
  'invalid_legendary_weapon_ids_config',
  'invalid_unlock_act_config',
  'invalid_input',
]);

export class UnitDetailOverlay {
  constructor(scene, gameData) {
    this.scene = scene;
    this.gameData = gameData;
    this.objects = []; // frame objects (blocker, panel) — persist across unit cycling
    this._unitObjects = []; // per-unit objects (header, portrait, HP, tabs, nav, footer)
    this._tabObjects = []; // tab-specific objects (cleared on tab switch)
    this.visible = false;
    this._skillTooltip = null;
    this._weaponTooltip = null;
    this._tooltipHoverTimer = null;
    this._tooltipPressTimer = null;
    this._tooltipPressStart = null;
    this._sceneCleanupBound = false;
    this._activeTab = 'stats';
    this._unit = null;
    this._terrain = null;
    this._panel = null;
    this._keyHandlerLeft = null;
    this._keyHandlerRight = null;
    this._keyHandlerUp = null;
    this._keyHandlerDown = null;
    this._rosterUnits = null;
    this._rosterIndex = 0;
    this._mobileContextPushed = false;
    this._mobilePrevUnit = null;
    this._mobileNextUnit = null;
  }

  show(unit, terrain, gameData, rosterOptions) {
    if (this.visible) this.hide();
    if (!canInspectUnit(this.scene?.grid, unit)) return;
    this.visible = true;
    this._bindSceneCleanup();
    if (gameData) this.gameData = gameData;
    this._activeTab = 'stats';

    // Store roster context (clamp index to valid range)
    this._rosterUnits =
      rosterOptions?.rosterUnits?.filter((u) => canInspectUnit(this.scene?.grid, u)) || null;
    const len = this._rosterUnits?.length || 0;
    this._rosterIndex =
      len > 0 ? Math.max(0, Math.min(rosterOptions?.rosterIndex ?? 0, len - 1)) : 0;

    if (this._rosterUnits?.includes(unit)) this._rosterIndex = this._rosterUnits.indexOf(unit);

    if (canShowMobileRoster(this.scene)) {
      this._unit = unit;
      this._terrain = terrain;
      this._mobileSheet = new MobileRosterSheet({
        scene: this.scene,
        units: this._rosterUnits || [unit],
        index: this._rosterIndex,
        gameData: this.gameData,
        portraitKey: (unit) => this._getPortraitKey(unit),
        onClose: () => this.hide(),
        terrainForUnit: (chosen) => {
          const index = this.scene.grid?.mapLayout?.[chosen.row]?.[chosen.col];
          return index != null ? this.gameData.terrain[index] : chosen === unit ? terrain : null;
        },
      });
      return;
    }

    const left = CX - OVERLAY_W / 2;
    const top = CY - OVERLAY_H / 2;

    // Dim background (visual only, not interactive)
    const blocker = this.scene.add.rectangle(CX, CY, 640, 480, 0x000000, 0.7).setDepth(DEPTH_BG);
    this.objects.push(blocker);

    // Panel background
    this._panel = this.scene.add
      .rectangle(CX, CY, OVERLAY_W, OVERLAY_H, UI_HEX.panel, 1)
      .setDepth(DEPTH_PANEL)
      .setStrokeStyle(2, UI_HEX.line);
    this.objects.push(this._panel);

    // Scene-level click: close if outside panel bounds
    this._clickHandler = (pointer) => {
      if (!this.visible) return;
      const px = pointer.x,
        py = pointer.y;
      const panelLeft = this._panel.x - this._panel.width / 2;
      const panelRight = this._panel.x + this._panel.width / 2;
      const panelTop = this._panel.y - this._panel.height / 2;
      const panelBottom = this._panel.y + this._panel.height / 2;
      if (px < panelLeft || px > panelRight || py < panelTop || py > panelBottom) {
        this.hide();
      }
    };
    this.scene.input.on('pointerdown', this._clickHandler);

    // --- Keyboard listeners ---
    this._keyHandlerLeft = () => {
      this._activeTab = this._activeTab === 'stats' ? 'gear' : 'stats';
      this._refreshTabs();
    };
    this._keyHandlerRight = this._keyHandlerLeft;
    this.scene.input.keyboard.on('keydown-LEFT', this._keyHandlerLeft);
    this.scene.input.keyboard.on('keydown-RIGHT', this._keyHandlerRight);

    // UP/DOWN roster cycling (only when roster has 2+ units)
    if (this._rosterUnits && this._rosterUnits.length > 1) {
      this._keyHandlerUp = () => this._cycleUnit(-1);
      this._keyHandlerDown = () => this._cycleUnit(1);
      this.scene.input.keyboard.on('keydown-UP', this._keyHandlerUp);
      this.scene.input.keyboard.on('keydown-DOWN', this._keyHandlerDown);
    }

    // Mobile overlay tab navigation (+ unit cycling buttons when roster context is present)
    const game = this.scene?.game;
    if (game?.events) {
      if (!this._mobileContextPushed) {
        const canCycleUnits = Boolean(this._rosterUnits && this._rosterUnits.length > 1);
        this._mobileContextToken = Symbol('mobile-context');
        game.events.emit('mobile:pushContext', {
          context: canCycleUnits ? 'overlay_unit_detail' : 'overlay_tabs',
          token: this._mobileContextToken,
        });
        this._mobileContextPushed = true;
      }
      this._mobilePrev = () => this._keyHandlerLeft();
      this._mobileNext = () => this._keyHandlerRight();
      game.events.on('mobile:prevTab', this._mobilePrev);
      game.events.on('mobile:nextTab', this._mobileNext);
      this._mobilePrevUnit = () => this._cycleUnit(-1);
      this._mobileNextUnit = () => this._cycleUnit(1);
      game.events.on('mobile:prevUnit', this._mobilePrevUnit);
      game.events.on('mobile:nextUnit', this._mobileNextUnit);
    }

    // Render unit-specific content
    this._renderUnitContent(unit, terrain);
  }

  _renderUnitContent(unit, terrain) {
    // Destroy previous unit content (and tab content within it)
    this._hideSkillTooltip();
    this._hideWeaponTooltip();
    for (const obj of this._tabObjects) obj.destroy();
    this._tabObjects = [];
    for (const obj of this._unitObjects) obj.destroy();
    this._unitObjects = [];

    this._unit = unit;
    this._terrain = terrain;

    const left = CX - OVERLAY_W / 2;
    const top = CY - OVERLAY_H / 2;
    let y = top + 10;
    const lx = left + 12;

    // --- Header ---
    const factionLabel =
      unit.faction === 'player' ? '' : unit.faction === 'npc' ? ' [NPC]' : ' [Enemy]';
    const nameText = this._unitText(
      lx,
      y,
      `${unitDisplayName(unit)}${factionLabel}`,
      UI_COLORS.gold,
      '12px',
    );
    // Canvas fallback: the epithet follows the name, clear of the nav/portrait.
    const epithet = unit.faction === 'player' ? epithetText(unit) : '';
    if (epithet && nameText) {
      const x = nameText.x + nameText.width + 6;
      const line = this._unitText(x, y + 2, epithet, UI_PALETTE.accent, '10px');
      fitCanvasText(line, left + OVERLAY_W - 92 - x);
    }

    // Portrait (top-right)
    const face = portraitCanvasFrame(this.scene, this._getPortraitKey(unit), 48);
    if (face) {
      const portrait = this.scene.add
        .image(left + OVERLAY_W - 36, y + 24, face.key, face.frame)
        .setDisplaySize(48, 48)
        .setDepth(DEPTH_TEXT);
      this._unitObjects.push(portrait);
    }

    // Navigation UI (arrows + counter) to the left of portrait
    if (this._rosterUnits && this._rosterUnits.length > 1) {
      const navX = left + OVERLAY_W - 72;
      const upArrow = applyTextResolution(
        this.scene.add.text(navX, y + 6, '\u25b2', {
          fontFamily: 'Arial',
          fontSize: '14px',
          color: UI_PALETTE.accent,
        }),
      )
        .setOrigin(0.5)
        .setDepth(DEPTH_TEXT)
        .setInteractive({ useHandCursor: true });
      upArrow.on('pointerdown', () => this._cycleUnit(-1));
      upArrow.on('pointerover', () => upArrow.setColor(UI_PALETTE.text));
      upArrow.on('pointerout', () => upArrow.setColor(UI_PALETTE.accent));
      this._expandTouchHitArea(upArrow, 40, 34);
      this._unitObjects.push(upArrow);

      const counter = applyTextResolution(
        this.scene.add.text(navX, y + 24, `${this._rosterIndex + 1}/${this._rosterUnits.length}`, {
          fontFamily: 'Arial',
          fontSize: '9px',
          color: UI_PALETTE.muted,
        }),
      )
        .setOrigin(0.5)
        .setDepth(DEPTH_TEXT);
      this._unitObjects.push(counter);

      const downArrow = applyTextResolution(
        this.scene.add.text(navX, y + 42, '\u25bc', {
          fontFamily: 'Arial',
          fontSize: '14px',
          color: UI_PALETTE.accent,
        }),
      )
        .setOrigin(0.5)
        .setDepth(DEPTH_TEXT)
        .setInteractive({ useHandCursor: true });
      downArrow.on('pointerdown', () => this._cycleUnit(1));
      downArrow.on('pointerover', () => downArrow.setColor(UI_PALETTE.text));
      downArrow.on('pointerout', () => downArrow.setColor(UI_PALETTE.accent));
      this._expandTouchHitArea(downArrow, 40, 34);
      this._unitObjects.push(downArrow);
    }

    const bio = this.gameData?.specialChars?.find((entry) => entry.id === unit.specialCharId)?.bio;
    if (bio) {
      y += 16;
      const text = this._unitText(lx, y, bio, UI_PALETTE.muted, '8px');
      text.setWordWrapWidth(OVERLAY_W - 112);
      y += text.height;
    }
    y += 16;
    const tierStr = unit.tier === 'promoted' ? 'Promoted' : 'Base';
    this._unitText(
      lx,
      y,
      `Lv ${getDisplayLevel(unit)}  ${unit.className || ''}  (${tierStr})`,
      UI_COLORS.white,
      '10px',
    );

    y += 14;
    if (unit.moveType) {
      this._unitText(lx, y, `Move: ${unit.moveType}`, UI_COLORS.gray, '10px');
      y += 14;
    }

    // --- HP Bar ---
    const hpRatio = unit.currentHP / unit.stats.HP;
    const barW = 180;
    const barH = 8;
    const barBg = this.scene.add
      .rectangle(lx, y + 1, barW, barH, UI_HEX.raised)
      .setOrigin(0, 0)
      .setDepth(DEPTH_TEXT);
    const barFill = this.scene.add
      .rectangle(lx, y + 1, barW * hpRatio, barH, getHPBarColor(hpRatio))
      .setOrigin(0, 0)
      .setDepth(DEPTH_TEXT);
    this._unitObjects.push(barBg, barFill);
    const hpText = this._unitText(
      lx + barW + 6,
      y,
      `${unit.currentHP}/${unit.stats.HP}`,
      STAT_COLORS.HP,
      '10px',
    );
    // A boss with Revival Stones: how many health bars it has left, beside its HP.
    const barsBadge = healthBarsBadge(unit);
    if (barsBadge)
      this._unitText(hpText.x + hpText.width + 4, y, barsBadge, UI_PALETTE.info, '10px');
    y += 18;
    // EXP under the HP bar, as the DOM profile draws it (player units only).
    if (unit.faction === 'player' && unit.xp !== undefined) {
      this._unitObjects.push(
        ...drawCanvasXpRow(this.scene, lx, y, unit, {
          text: (x, ty, str, color, size) => this._unitText(x, ty, str, color, size),
          depth: DEPTH_TEXT,
          extendedLevelingEnabled:
            this.scene?.runManager?.getDifficultyModifier?.('extendedLevelingEnabled', false) ===
            true,
        }),
      );
      y += 18;
    }

    for (const id of unit.affixes || []) {
      const affix = this.gameData?.affixes?.affixes?.find((a) => a.id === id);
      const text = this._unitText(
        lx,
        y,
        `${affix?.name || id} · ${affixSummaryText(affix || {}) || affix?.description || ''}`,
        UI_PALETTE.warn,
        '9px',
      );
      fitCanvasText(text, OVERLAY_W - 24);
      if (affix?.description)
        this._wireTooltipTarget(text, () =>
          this._showSkillTooltip(text, `${affix.name}: ${affix.description}`),
        );
      y += 14;
    }
    // The Entity's two reaches (its weapons say 1-4; its blows stop at 2).
    const reachInfo = entityReachInfo(unit);
    if (reachInfo) {
      const text = this._unitText(lx, y, reachInfo.text, UI_PALETTE.info, '9px');
      fitCanvasText(text, OVERLAY_W - 24);
      y += 14;
    }
    // The Iron Guardian's plates and its next hammer blow.
    for (const line of guardianCardLines(unit, this.scene?._hammerfallState)) {
      fitCanvasText(this._unitText(lx, y, line, UI_PALETTE.info, '9px'), OVERLAY_W - 24);
      y += 14;
    }
    // A Vigil Voice's ward (engine/Vigil.js): what holds it and how to break it.
    const ward = wardInfo(unit);
    if (ward) {
      const text = this._unitText(lx, y, ward.text, UI_PALETTE.info, '9px');
      fitCanvasText(text, OVERLAY_W - 24);
      y += 14;
    }
    const stonesLine = revivalStonesLine(unit);
    if (stonesLine) {
      const text = this._unitText(lx, y, stonesLine, UI_PALETTE.info, '9px');
      fitCanvasText(text, OVERLAY_W - 24);
      this._wireTooltipTarget(text, () =>
        this._showSkillTooltip(text, `Health bars: ${REVIVAL_STONE_DESCRIPTION}`),
      );
      y += 14;
    }

    // --- Tab Buttons ---
    this._drawTabButtons(lx, y);
    y += 24;

    // Store content start y for tab drawing
    this._contentStartY = y;
    this._left = left;

    // --- Footer ---
    const footerY = top + OVERLAY_H - 18;
    const isMobile = Boolean(this.scene?.isMobileInput);
    const hasRoster = this._rosterUnits && this._rosterUnits.length > 1;
    const footerStr = hasRoster
      ? isMobile
        ? 'Cancel: close  |  Prev/Next: tabs  |  Unit: browse'
        : '[ESC] Close    [\u25c4/\u25ba] Tab    [\u25b2/\u25bc] Unit'
      : isMobile
        ? 'Cancel: close  |  Prev/Next: switch tabs'
        : '[ESC] Close    [LEFT/RIGHT] Switch Tab';
    this._unitText(lx, footerY, footerStr, UI_COLORS.gray, '9px');

    // --- Draw initial tab content ---
    this._drawTabContent();
  }

  // Touch screens need bigger targets than a 14px glyph; expand the local hit
  // rectangle without changing the rendered size (mobile only).
  _expandTouchHitArea(obj, width, height) {
    if (!this.scene?.isMobileInput) return;
    const hit = obj?.input?.hitArea;
    if (!hit || typeof hit.setTo !== 'function') return;
    const ow = Number(obj.width) || 0;
    const oh = Number(obj.height) || 0;
    const w = Math.max(width, ow);
    const h = Math.max(height, oh);
    hit.setTo(-(w - ow) / 2, -(h - oh) / 2, w, h);
  }

  _cycleUnit(direction) {
    if (!this._rosterUnits || this._rosterUnits.length <= 1) return;
    const len = this._rosterUnits.length;
    this._rosterIndex = (this._rosterIndex + direction + len) % len;
    const newUnit = this._rosterUnits[this._rosterIndex];

    // Look up terrain at new unit's grid position
    let terrain = null;
    const grid = this.scene.grid;
    if (grid?.mapLayout && newUnit.row != null && newUnit.col != null) {
      const terrainIndex = grid.mapLayout[newUnit.row]?.[newUnit.col];
      if (terrainIndex != null && this.gameData?.terrain) {
        terrain = this.gameData.terrain[terrainIndex];
      }
    }

    this._renderUnitContent(newUnit, terrain);
  }

  hide() {
    this._mobileSheet?.destroy();
    this._mobileSheet = null;
    if (!this.visible && !this._mobileContextPushed && !this._mobilePrev && !this._mobileNext) {
      return;
    }
    const game = this.scene?.game;
    if (game?.events) {
      if (this._mobilePrev) game.events.off('mobile:prevTab', this._mobilePrev);
      if (this._mobileNext) game.events.off('mobile:nextTab', this._mobileNext);
      if (this._mobilePrevUnit) game.events.off('mobile:prevUnit', this._mobilePrevUnit);
      if (this._mobileNextUnit) game.events.off('mobile:nextUnit', this._mobileNextUnit);
      this._mobilePrev = null;
      this._mobileNext = null;
      this._mobilePrevUnit = null;
      this._mobileNextUnit = null;
      if (this._mobileContextPushed) {
        this._mobileContextPushed = false;
        game.events.emit('mobile:popContext', { token: this._mobileContextToken });
        this._mobileContextToken = null;
      }
    }
    this._clearTooltipTimers();
    this._hideSkillTooltip();
    this._hideWeaponTooltip();
    if (this._keyHandlerLeft) {
      this.scene.input.keyboard.off('keydown-LEFT', this._keyHandlerLeft);
      this.scene.input.keyboard.off('keydown-RIGHT', this._keyHandlerRight);
      this._keyHandlerLeft = null;
      this._keyHandlerRight = null;
    }
    if (this._keyHandlerUp) {
      this.scene.input.keyboard.off('keydown-UP', this._keyHandlerUp);
      this.scene.input.keyboard.off('keydown-DOWN', this._keyHandlerDown);
      this._keyHandlerUp = null;
      this._keyHandlerDown = null;
    }
    if (this._clickHandler) {
      this.scene.input.off('pointerdown', this._clickHandler);
      this._clickHandler = null;
    }
    for (const obj of this._tabObjects) obj.destroy();
    this._tabObjects = [];
    for (const obj of this._unitObjects) obj.destroy();
    this._unitObjects = [];
    for (const obj of this.objects) obj.destroy();
    this.objects = [];
    this.visible = false;
    this._unit = null;
    this._terrain = null;
    this._panel = null;
    this._rosterUnits = null;
    this._rosterIndex = 0;
  }

  // --- Tab System ---

  _drawTabButtons(x, y) {
    const tabW = 80;
    const tabH = 18;
    const gap = 8;

    // Stats tab button
    this._tabBtnStats = this.scene.add
      .rectangle(x + tabW / 2, y + tabH / 2, tabW, tabH, UI_HEX.selected)
      .setDepth(DEPTH_TEXT)
      .setStrokeStyle(1, UI_HEX.accent)
      .setInteractive({ useHandCursor: true });
    this._tabLabelStats = applyTextResolution(
      this.scene.add.text(x + tabW / 2, y + tabH / 2, 'Stats', {
        fontFamily: 'Arial',
        fontSize: '10px',
        color: UI_PALETTE.text,
      }),
    )
      .setOrigin(0.5)
      .setDepth(DEPTH_TEXT + 1);
    this._tabBtnStats.on('pointerdown', () => {
      this._activeTab = 'stats';
      this._refreshTabs();
    });
    this._unitObjects.push(this._tabBtnStats, this._tabLabelStats);

    // Gear tab button
    const gx = x + tabW + gap;
    this._tabBtnGear = this.scene.add
      .rectangle(gx + tabW / 2, y + tabH / 2, tabW, tabH, UI_HEX.panel)
      .setDepth(DEPTH_TEXT)
      .setStrokeStyle(1, UI_HEX.line)
      .setInteractive({ useHandCursor: true });
    this._tabLabelGear = applyTextResolution(
      this.scene.add.text(gx + tabW / 2, y + tabH / 2, 'Gear', {
        fontFamily: 'Arial',
        fontSize: '10px',
        color: UI_PALETTE.muted,
      }),
    )
      .setOrigin(0.5)
      .setDepth(DEPTH_TEXT + 1);
    this._tabBtnGear.on('pointerdown', () => {
      this._activeTab = 'gear';
      this._refreshTabs();
    });
    this._unitObjects.push(this._tabBtnGear, this._tabLabelGear);

    // Arrow hint
    this._unitText(gx + tabW + gap + 4, y + 3, '\u25c4 \u25ba', UI_COLORS.gray, '10px');
  }

  _refreshTabs() {
    // Update tab button styles
    if (this._activeTab === 'stats') {
      this._tabBtnStats.setFillStyle(UI_HEX.selected).setStrokeStyle(1, UI_HEX.accent);
      this._tabLabelStats.setColor(UI_PALETTE.text);
      this._tabBtnGear.setFillStyle(UI_HEX.panel).setStrokeStyle(1, UI_HEX.line);
      this._tabLabelGear.setColor(UI_PALETTE.muted);
    } else {
      this._tabBtnStats.setFillStyle(UI_HEX.panel).setStrokeStyle(1, UI_HEX.line);
      this._tabLabelStats.setColor(UI_PALETTE.muted);
      this._tabBtnGear.setFillStyle(UI_HEX.selected).setStrokeStyle(1, UI_HEX.accent);
      this._tabLabelGear.setColor(UI_PALETTE.text);
    }
    this._drawTabContent();
  }

  _drawTabContent() {
    this._hideSkillTooltip();
    this._hideWeaponTooltip();
    for (const obj of this._tabObjects) obj.destroy();
    this._tabObjects = [];

    const left = this._left;
    const lx = left + 12;
    const rx = left + OVERLAY_W / 2 + 8;
    const top = CY - OVERLAY_H / 2;
    let y = this._contentStartY;

    if (this._activeTab === 'stats') {
      y = this._drawStatsTab(lx, rx, y);
    } else {
      y = this._drawGearTab(lx, y);
    }

    // Resize panel if needed
    const contentH = Math.max(OVERLAY_H, y - top + 20);
    if (this._panel) {
      this._panel.setSize(OVERLAY_W, contentH);
      this._panel.setPosition(CX, top + contentH / 2);
    }
  }

  _drawStatsTab(lx, rx, y) {
    const unit = this._unit;

    // Stats (2 columns)
    this._tabSep(lx, y);
    y += 12;
    const leftStats = ['STR', 'MAG', 'SKL', 'SPD'];
    const rightStats = ['DEF', 'RES', 'LCK', 'MOV'];
    for (let i = 0; i < leftStats.length; i++) {
      const ls = leftStats[i];
      const rs = rightStats[i];
      const lv = ls === 'MOV' ? (unit.mov ?? unit.stats.MOV) : unit.stats[ls];
      const rv = rs === 'MOV' ? (unit.mov ?? unit.stats.MOV) : unit.stats[rs];
      const lt = this._tabText(
        lx,
        y,
        `${ls.padEnd(4)}${String(lv).padStart(3)}`,
        STAT_COLORS[ls],
        '10px',
      );
      const rt = this._tabText(
        rx,
        y,
        `${rs.padEnd(4)}${String(rv).padStart(3)}`,
        STAT_COLORS[rs],
        '10px',
      );
      if (STAT_DESCRIPTIONS[ls])
        this._wireTooltipTarget(lt, () => this._showSkillTooltip(lt, STAT_DESCRIPTIONS[ls]));
      if (STAT_DESCRIPTIONS[rs])
        this._wireTooltipTarget(rt, () => this._showSkillTooltip(rt, STAT_DESCRIPTIONS[rs]));
      y += 13;
    }

    // Effective Stats (Atk, AS)
    const combat = getStaticCombatStats(unit, unit.weapon);
    let asColor = STAT_COLORS.SPD;
    if (combat.as < unit.stats.SPD) asColor = UI_PALETTE.bad;
    else if (combat.as > unit.stats.SPD) asColor = UI_PALETTE.good;

    this._tabText(lx, y, `Atk ${String(combat.atk).padStart(3)}`, UI_PALETTE.text, '10px');
    this._tabText(rx, y, `AS  ${String(combat.as).padStart(3)}`, asColor, '10px');
    y += 13;
    this._tabText(lx, y, `Hit ${String(combat.hit).padStart(3)}`, UI_PALETTE.text, '10px');
    const avo = this._terrain
      ? calculateAvoid(unit, this._terrain)
      : unit.stats.SPD * 2 + unit.stats.LCK;
    this._tabText(rx, y, `Avo ${String(avo).padStart(3)}`, UI_PALETTE.text, '10px');
    y += 13;
    this._tabText(lx, y, `Crt ${String(combat.crit).padStart(3)}`, UI_PALETTE.text, '10px');
    this._tabText(rx, y, `Wt  ${String(combat.weight).padStart(3)}`, UI_PALETTE.text, '10px');
    y += 15;

    // Proficiencies
    if (unit.proficiencies && unit.proficiencies.length > 0) {
      const profStr = unit.proficiencies.map((p) => `${p.type}(${p.rank[0]})`).join('  ');
      this._tabText(lx, y, `Prof: ${profStr}`, UI_PALETTE.muted, '10px');
      y += 13;
    }

    // Class mastery (player/NPC recruits + lords — not generic enemies)
    if (unit.faction !== 'enemy' && !skipsClassProgression(unit)) {
      const classesData = this.gameData?.classes || null;
      const traitsData = this.gameData?.traits || null;
      if (classesData) {
        if (isMastered(unit, classesData, traitsData)) {
          const perk = getMasteryPerk(unit, classesData, traitsData);
          const modStr = perk ? formatPerkMods(perk.mods) : '';
          const label = perk ? `Mastered ★ ${perk.name}` : 'Mastered ★';
          const masteryText = this._tabText(
            lx,
            y,
            modStr ? `${label} (${modStr})` : label,
            UI_PALETTE.accentText,
            '9px',
          );
          if (perk) {
            masteryText.setInteractive({ useHandCursor: true });
            masteryText.on('pointerover', () =>
              this._showSkillTooltip(
                masteryText,
                `${perk.name}: permanent combat bonus for mastering this class family.`,
              ),
            );
            masteryText.on('pointerout', () => this._hideSkillTooltip());
          }
          y += 13;
        } else {
          const prog = getMasteryProgress(unit, classesData);
          const thresh = getMasteryThreshold(unit, traitsData);
          this._tabText(lx, y, `Mastery: ${prog}/${thresh}`, '#aaccaa', '9px');
          y += 13;
        }
      }
    }
    if (unit.faction !== 'enemy') {
      // Traits (recruits roll 0-2; lords roll one)
      const unitTraits = traitLines(unit, this.gameData);
      if (unitTraits.length > 0) {
        const names = unitTraits.map((t) => t.name).join(', ');
        const traitText = this._tabText(
          lx,
          y,
          `Traits: ${names}`,
          unitTraits.some((t) => t.special) ? UI_PALETTE.accentText : UI_PALETTE.rarityEpic,
          '9px',
        );
        const descriptions = unitTraits.map((t) => `${t.name}: ${t.text}`).join('\n');
        traitText.setInteractive({ useHandCursor: true });
        traitText.on('pointerover', () => this._showSkillTooltip(traitText, descriptions));
        traitText.on('pointerout', () => this._hideSkillTooltip());
        y += 13;
      }
      // One Mark line under the traits (recruits only; docs/specs/phase3.md 3C)
      const mark = markLine(unit, this.gameData);
      if (mark) {
        const markText = this._tabText(lx, y, `Mark: ${mark.name}`, UI_PALETTE.mark, '9px');
        markText.setInteractive({ useHandCursor: true });
        markText.on('pointerover', () => this._showSkillTooltip(markText, mark.text));
        markText.on('pointerout', () => this._hideSkillTooltip());
        y += 13;
      }
    }

    // Growths (player/NPC only)
    if (unit.faction !== 'enemy' && unit.growths) {
      this._tabSep(lx, y);
      y += 12;
      const gStrs = XP_STAT_NAMES.map((s) => `${s}:${unit.growths[s] || 0}`);
      this._tabText(lx, y, 'Growths: ' + gStrs.slice(0, 4).join(' '), UI_COLORS.gray, '9px');
      y += 12;
      this._tabText(lx, y, '         ' + gStrs.slice(4).join(' '), UI_COLORS.gray, '9px');
      y += 14;
    } else {
      y += 2;
    }

    // Terrain
    if (this._terrain) {
      this._tabSep(lx, y);
      y += 12;
      let tStr = `Terrain: ${terrainAsSeen(this.scene, this._terrain).name}`;
      if (unit.moveType === 'Flying') {
        const hasBonus = parseInt(this._terrain.avoidBonus) || parseInt(this._terrain.defBonus);
        if (hasBonus) tStr += '  (Flying \u2014 no bonus)';
      } else {
        if (parseInt(this._terrain.avoidBonus)) tStr += `  Avo+${this._terrain.avoidBonus}`;
        if (parseInt(this._terrain.defBonus)) tStr += `  Def+${this._terrain.defBonus}`;
      }
      this._tabText(lx, y, tStr, '#aabb88', '9px');
      y += 14;
    }

    return y;
  }

  _drawGearTab(lx, y) {
    const unit = this._unit;

    // Inventory
    this._tabSep(lx, y);
    y += 12;
    if (unit.inventory && unit.inventory.length > 0) {
      for (const item of inventoryDisplayOrder(unit)) {
        const marker = item === unit.weapon ? 'E' : ' ';
        const usableNow = canEquip(unit, item);
        const rowColor = usableNow ? UI_COLORS.white : UI_PALETTE.lineStrong;
        const baseNameColor = usableNow ? this._getWeaponNameColor(item, rowColor) : rowColor;
        const forgeSuffixSegments = usableNow
          ? this._getWeaponForgeSuffixSegments(item)
          : this._getWeaponForgeSuffixSegments(item).map((segment) => ({
              ...segment,
              color: rowColor,
            }));
        const nameLine = this._tabTextSegments(
          lx,
          y,
          [
            { text: marker, color: rowColor },
            { text: this._getWeaponBaseName(item), color: baseNameColor },
            ...forgeSuffixSegments,
          ],
          '9px',
        );
        let contentX = lx + nameLine.width;
        const tooltipAnchor = nameLine.texts[1] || nameLine.anchor;
        if (tooltipAnchor)
          this._wireTooltipTarget(tooltipAnchor, () =>
            this._showWeaponTooltip(item, tooltipAnchor),
          );
        if (item.type === 'Staff') {
          const staffOptions = staffRunOptions(this.scene?.runManager, unit);
          const rem = getStaffRemainingUses(item, unit, staffOptions);
          const max = getStaffMaxUses(item, unit, staffOptions);
          const rng = getEffectiveStaffRange(item, unit, staffOptions);
          const rngStr = rng.min === rng.max ? `Rng${rng.max}` : `Rng${rng.min}-${rng.max}`;
          this._tabTextSegments(
            contentX,
            y,
            [{ text: ` (${rem}/${max}) ${rngStr}`, color: rowColor }],
            '9px',
          );
        } else if (item.might !== undefined) {
          const rng = parseRange(item.range);
          const rngStr = rng.min === rng.max ? `Rng${rng.max}` : `Rng${rng.min}-${rng.max}`;
          this._tabTextSegments(
            contentX,
            y,
            [
              { text: ' ', color: rowColor },
              {
                text: `Mt${item.might}`,
                color: usableNow ? this._getForgeStatColor(item, 'might', rowColor) : rowColor,
              },
              { text: ' ', color: rowColor },
              {
                text: `Ht${item.hit}`,
                color: usableNow ? this._getForgeStatColor(item, 'hit', rowColor) : rowColor,
              },
              { text: ' ', color: rowColor },
              {
                text: `Cr${item.crit}`,
                color: usableNow ? this._getForgeStatColor(item, 'crit', rowColor) : rowColor,
              },
              { text: ' ', color: rowColor },
              {
                text: `Wt${item.weight}`,
                color: usableNow ? this._getForgeStatColor(item, 'weight', rowColor) : rowColor,
              },
              { text: ` ${rngStr}`, color: rowColor },
            ],
            '9px',
          );
        } else {
          // Name already rendered in the segmented prefix above.
        }
        y += 12;
      }
    } else {
      this._tabText(lx, y, '(no weapons)', UI_COLORS.gray, '9px');
      y += 12;
    }

    // Consumables
    if (unit.consumables && unit.consumables.length > 0) {
      for (const item of unit.consumables) {
        this._tabText(lx, y, ` ${item.name} (${item.uses})`, UI_PALETTE.good, '9px');
        y += 12;
      }
    }

    // Status staff (enemy-only): it rides beside the weapon, outside the inventory, so it
    // is listed here as an item (statusStaffInfo, the one reading every surface shares).
    const staffInfo = isStatusStaff(unit.statusStaff) ? statusStaffInfo(unit) : null;
    if (staffInfo) {
      const rngStr = `Rng${staffInfo.min}-${staffInfo.max}`;
      const usesStr = staffInfo.uses > 0 ? `${staffInfo.uses}/${staffInfo.staff.uses}` : 'spent';
      this._tabText(
        lx,
        y,
        ` ${staffInfo.staff.name} (${usesStr}) ${rngStr}`,
        staffInfo.uses > 0 ? UI_PALETTE.bad : UI_PALETTE.lineStrong,
        '9px',
      );
      y += 12;
    }

    // Carried item (enemy-only): what a Thief's Steal would take.
    const carrying = carriedItemInfo(unit);
    if (carrying) {
      this._tabText(lx, y, ` ${carrying.text}`, UI_PALETTE.good, '9px');
      y += 12;
    }

    // Accessory
    if (unit.accessory) {
      this._tabSep(lx, y);
      y += 12;
      const fx = Object.entries(accessoryStatEffects(unit.accessory))
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}+${v}`)
        .join(' ');
      this._tabText(
        lx,
        y,
        `Acc: ${itemDisplayName(unit.accessory, this.gameData?.skills)}`,
        UI_PALETTE.rarityEpic,
        '9px',
      );
      if (fx) {
        this._tabText(lx + 180, y, fx, UI_PALETTE.rarityEpic, '9px');
      }
      y += 12;
      const ce = unit.accessory.combatEffects;
      if (ce) {
        const parts = [];
        if (ce.critBonus) parts.push(`Crit+${ce.critBonus}`);
        if (ce.atkBonus) parts.push(`Atk+${ce.atkBonus}`);
        if (ce.defBonus) parts.push(`Def+${ce.defBonus}`);
        if (ce.resBonus) parts.push(`Res+${ce.resBonus}`);
        if (ce.avoidBonus) parts.push(`Avo+${ce.avoidBonus}`);
        if (ce.hitBonus) parts.push(`Hit+${ce.hitBonus}`);
        if (ce.preventEnemyDouble) parts.push('No enemy double');
        if (ce.doubleThresholdReduction) parts.push(`Double-${ce.doubleThresholdReduction}`);
        if (ce.negateEffectiveness) parts.push('Negate effectiveness');
        if (ce.condition) parts.push(`(${ce.condition.replace('_', ' ')})`);
        if (parts.length) {
          this._tabText(lx + 8, y, parts.join('  '), UI_PALETTE.rarityEpic, '9px');
          y += 12;
        }
      }
      // A worn Gemini Ring's set as the field stands (in battle only).
      const field = this.scene?.playerUnits;
      const set = Array.isArray(field) && field.includes(unit) ? geminiSetText(unit, field) : '';
      // Six partners' stats run past the panel: wrap at a comma (36 characters a line).
      const setLines = [];
      for (const part of set ? set.split(', ') : []) {
        const last = setLines.length - 1;
        if (last >= 0 && setLines[last].length + part.length + 2 <= 36)
          setLines[last] += `, ${part}`;
        else setLines.push(part);
      }
      for (const line of setLines) {
        this._tabText(lx + 8, y, line, UI_PALETTE.rarityEpic, '9px');
        y += 12;
      }
    }

    // Skills
    // Skills and abilities fill separate slots (SkillSlots.js): one heading each.
    for (const group of equippedGroups(unit, this.gameData?.skills)) {
      this._tabSep(lx, y);
      y += 12;
      this._tabText(
        lx,
        y,
        `${group.title} (${group.ids.length}/${group.cap}):`,
        UI_PALETTE.info,
        '9px',
      );
      y += 13;
      for (const sid of group.ids) {
        const skillData = this.gameData?.skills?.find((s) => s.id === sid);
        const name = skillData ? skillData.name : sid.replace(/_/g, ' ');
        const skillText = this._tabText(lx + 8, y, name, UI_PALETTE.info, '9px');
        if (skillData?.description) {
          skillText.setInteractive({ useHandCursor: true });
          skillText.on('pointerover', () =>
            this._showSkillTooltip(skillText, skillData.description),
          );
          skillText.on('pointerout', () => this._hideSkillTooltip());
        }
        y += 12;
      }
    }

    // A skill lent by the accessory: its own line, never counted in the equipped list above.
    const lent = lentSkillLine(unit, this.gameData?.skills);
    if (lent) {
      if (!(unit.skills && unit.skills.length > 0)) {
        this._tabSep(lx, y);
        y += 12;
      }
      const lentText = this._tabText(
        lx,
        y,
        lent.known ? `${lent.name}: ${lent.label}` : `${lent.label}: ${lent.name}`,
        UI_PALETTE.rarityEpic,
        '9px',
      );
      if (lent.text) {
        lentText.setInteractive({ useHandCursor: true });
        lentText.on('pointerover', () => this._showSkillTooltip(lentText, lent.text));
        lentText.on('pointerout', () => this._hideSkillTooltip());
      }
      y += 12;
    }

    this._tabSep(lx, y);
    y += 12;
    this._tabText(lx, y, 'Weapon Arts:', UI_PALETTE.info, '9px');
    y += 13;
    const weaponArtChoices = this._getInspectableWeaponArtChoicesForInventory(unit);
    if (weaponArtChoices.length <= 0) {
      this._tabText(lx + 8, y, '(none)', UI_COLORS.gray, '9px');
      y += 12;
    } else {
      for (const { weapon, art, canUse, reason } of weaponArtChoices) {
        const status = canUse ? 'Ready' : this._weaponArtReasonLabel(reason);
        const color = canUse ? UI_PALETTE.info : UI_COLORS.gray;
        const suffix = weaponArtHpSuffix(unit, art, weaponArtRunOptions(this.scene?.runManager));
        const weaponName = this._getWeaponBaseName(weapon);
        const row = this._tabText(
          lx + 8,
          y,
          `${art.name} (${weaponName})${suffix}  ${status}`,
          color,
          '9px',
        );
        const effect = art?.description || 'No description';
        this._wireTooltipTarget(row, () =>
          this._showSkillTooltip(row, `${art.name} [${weaponName}]: ${effect}`),
        );
        y += 12;
      }
    }

    return y;
  }

  // --- Helpers ---

  _unitText(x, y, str, color, fontSize) {
    const t = applyTextResolution(
      this.scene.add.text(x, y, str, {
        fontFamily: 'Arial',
        fontSize: fontSize || '10px',
        color: color || UI_COLORS.white,
      }),
    ).setDepth(DEPTH_TEXT);
    this._unitObjects.push(t);
    return t;
  }

  _tabText(x, y, str, color, fontSize) {
    const t = applyTextResolution(
      this.scene.add.text(x, y, str, {
        fontFamily: /^(HP|STR|MAG|SKL|SPD|DEF|RES|LCK|MOV|Atk|AS|Hit|Avo|Crt|Wt)\s/.test(str)
          ? 'monospace'
          : 'Arial',
        fontSize: fontSize || '10px',
        color: color || UI_COLORS.white,
      }),
    ).setDepth(DEPTH_TEXT);
    this._tabObjects.push(t);
    return t;
  }

  _tabSep(x, y) {
    this._tabText(
      x,
      y,
      '\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500',
      UI_COLORS.gray,
      '9px',
    );
  }

  _tabTextSegments(x, y, segments, fontSize = '9px') {
    let cursor = x;
    let anchor = null;
    const texts = [];
    for (const segment of segments) {
      const text = String(segment?.text ?? '');
      if (!text) continue;
      const t = this._tabText(cursor, y, text, segment?.color || UI_COLORS.white, fontSize);
      if (!anchor) anchor = t;
      texts.push(t);
      cursor += t.width;
    }
    return { anchor, texts, width: Math.max(0, cursor - x) };
  }

  _getWeaponBaseName(weapon) {
    if (!weapon) return '';
    const explicit = typeof weapon._baseName === 'string' ? weapon._baseName.trim() : '';
    if (explicit) return explicit;
    const name = typeof weapon.name === 'string' ? weapon.name : '';
    return stripItemNameSuffix(name);
  }

  _getWeaponForgeLevel(weapon) {
    const explicit = Number(weapon?._forgeLevel);
    if (Number.isFinite(explicit) && explicit > 0) return explicit;
    const name = typeof weapon?.name === 'string' ? weapon.name : '';
    const m = name.match(/\s\+(\d+)$/);
    if (!m) return 0;
    const parsed = Number(m[1]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  _getWeaponForgeSuffixSegments(weapon) {
    const level = this._getWeaponForgeLevel(weapon);
    if (level > 0) return [{ text: ` +${level}`, color: UI_PALETTE.good }];
    // A worn weapon reads "-N" in the warning colour (it is never forged too).
    const wear = wearCount(weapon);
    return wear > 0 ? [{ text: ` -${wear}`, color: UI_PALETTE.bad }] : [];
  }

  _getForgeStatColor(weapon, statKey, fallbackColor) {
    const bonuses = weapon?._forgeBonuses || {};
    const delta = Number(bonuses?.[statKey]) || 0;
    if (delta !== 0) return UI_PALETTE.good;
    return wearStatDelta(weapon, statKey) !== 0 ? UI_PALETTE.bad : fallbackColor;
  }

  _getWeaponNameColor(weapon, fallbackColor) {
    if (weapon?.tier === 'Legend') return UI_COLORS.gold;
    if (isImbued(weapon)) return UI_PALETTE.rarityEpic;
    return fallbackColor;
  }

  _collectWeaponBoundArts(weapon) {
    if (!weapon) return [];
    const allArts = this.gameData?.weaponArts?.arts || [];
    if (allArts.length <= 0) return [];
    const byId = new Map();
    for (const boundId of getWeaponArtIds(weapon)) {
      const boundArt = allArts.find((art) => art?.id === boundId);
      if (boundArt?.id) byId.set(boundArt.id, boundArt);
    }
    // A forged, worn or imbued legendary still answers to its catalog name.
    const weaponTokens = weaponCatalogNames(weapon);
    if (weaponTokens.length > 0) {
      for (const art of allArts) {
        if (!art?.id) continue;
        if (
          Array.isArray(art?.legendaryWeaponIds) &&
          art.legendaryWeaponIds.some((legendaryId) => weaponTokens.includes(legendaryId))
        ) {
          byId.set(art.id, art);
        }
      }
    }
    return [...byId.values()];
  }

  _getInspectableWeaponArtChoices(unit, weapon) {
    if (!unit || !weapon) return [];
    const choices = [];
    for (const art of this._collectWeaponBoundArts(weapon)) {
      if (!art || !isWeaponArtCompatibleWithWeapon(art, weapon)) continue;
      const check = canUseWeaponArt(unit, weapon, art, {
        turnNumber: this.scene?.turnManager?.turnNumber,
        isInitiating: true,
        actorFaction: unit.faction,
        ...weaponArtRunOptions(this.scene?.runManager),
      });
      if (!check.ok && HIDDEN_WEAPON_ART_REASONS.has(check.reason)) continue;
      choices.push({ art, canUse: check.ok, reason: check.reason });
    }
    choices.sort((a, b) => a.art.name.localeCompare(b.art.name));
    return choices;
  }

  _getInspectableWeaponArtChoicesForInventory(unit) {
    if (!unit) return [];
    const inventory = Array.isArray(unit.inventory) ? unit.inventory : [];
    const rows = [];
    for (const weapon of inventory) {
      if (!weapon || !weapon.type) continue;
      for (const entry of this._getInspectableWeaponArtChoices(unit, weapon)) {
        rows.push({ weapon, ...entry });
      }
    }
    return rows;
  }

  _weaponArtReasonLabel(reason) {
    switch (reason) {
      case 'insufficient_rank':
        return 'Rank too low';
      case 'insufficient_hp':
        return 'Not enough HP';
      case 'no_shots':
        return 'Out of shots';
      case 'per_turn_limit':
        return 'Turn limit';
      case 'per_map_limit':
        return 'Map limit';
      case 'no_proficiency':
        return 'No proficiency';
      case 'initiation_only':
        return 'Player phase only';
      case 'silenced':
        return 'Silenced';
      default:
        return 'Unavailable';
    }
  }

  _getPortraitKey(unit) {
    // One resolver for every portrait surface (variant faces included).
    return unitPortraitKey(this.scene, unit, this.gameData || {});
  }

  _bindSceneCleanup() {
    if (this._sceneCleanupBound) return;
    if (!this.scene?.events?.on) return;
    this._sceneCleanupBound = true;
    this.scene.events.on('shutdown', () => {
      this._clearTooltipTimers();
      this._hideSkillTooltip();
      this._hideWeaponTooltip();
      // Mobile cleanup — prevent stale tab listeners surviving scene transition
      const game = this.scene?.game;
      if (game?.events) {
        if (this._mobilePrev) game.events.off('mobile:prevTab', this._mobilePrev);
        if (this._mobileNext) game.events.off('mobile:nextTab', this._mobileNext);
        if (this._mobilePrevUnit) game.events.off('mobile:prevUnit', this._mobilePrevUnit);
        if (this._mobileNextUnit) game.events.off('mobile:nextUnit', this._mobileNextUnit);
        this._mobilePrev = null;
        this._mobileNext = null;
        this._mobilePrevUnit = null;
        this._mobileNextUnit = null;
        if (this._mobileContextPushed) {
          this._mobileContextPushed = false;
          game.events.emit('mobile:popContext', { token: this._mobileContextToken });
          this._mobileContextToken = null;
        }
      }
    });
  }

  _clearTooltipTimers() {
    if (this._tooltipHoverTimer) {
      this._tooltipHoverTimer.remove(false);
      this._tooltipHoverTimer = null;
    }
    if (this._tooltipPressTimer) {
      this._tooltipPressTimer.remove(false);
      this._tooltipPressTimer = null;
    }
    this._tooltipPressStart = null;
  }

  _wireTooltipTarget(target, showFn) {
    if (!target || !showFn) return;
    target.setInteractive({ useHandCursor: true });
    target.on('pointerover', () => {
      this._clearTooltipTimers();
      this._tooltipHoverTimer = this.scene.time.delayedCall(TOOLTIP_HOVER_DELAY_MS, () => {
        this._tooltipHoverTimer = null;
        showFn();
      });
    });
    target.on('pointerout', () => {
      this._clearTooltipTimers();
      this._hideSkillTooltip();
      this._hideWeaponTooltip();
    });
    target.on('pointerdown', (pointer) => {
      this._clearTooltipTimers();
      this._tooltipPressStart = { id: pointer.id, x: pointer.x, y: pointer.y };
      this._tooltipPressTimer = this.scene.time.delayedCall(TOOLTIP_LONG_PRESS_MS, () => {
        this._tooltipPressTimer = null;
        showFn();
      });
    });
    target.on('pointerup', () => {
      if (this._tooltipPressTimer) {
        this._tooltipPressTimer.remove(false);
        this._tooltipPressTimer = null;
      }
    });
    target.on('pointermove', (pointer) => {
      if (
        !this._tooltipPressStart ||
        pointer.id !== this._tooltipPressStart.id ||
        !this._tooltipPressTimer
      )
        return;
      const dx = pointer.x - this._tooltipPressStart.x;
      const dy = pointer.y - this._tooltipPressStart.y;
      if (Math.hypot(dx, dy) > TOOLTIP_LONG_PRESS_MOVE_THRESHOLD) {
        this._tooltipPressTimer.remove(false);
        this._tooltipPressTimer = null;
      }
    });
  }

  _showWeaponTooltip(weapon, anchor) {
    this._hideWeaponTooltip();
    if (!weapon || !anchor) return;
    const lines = [];
    if (weapon.special) lines.push(`Special: ${weapon.special}`);
    if (isWorn(weapon)) lines.push(wearLine(weapon));
    const usesLine = perBattleUsesText(weapon, this._unit);
    if (usesLine) lines.push(`${usesLine} (refills after battle)`);
    const imbueInfo = getImbueDisplayInfo(weapon, this.gameData?.imbues);
    if (imbueInfo) {
      const detail = imbueInfo.description ? ` - ${imbueInfo.description}` : '';
      lines.push(`Imbue: ${imbueInfo.name}${detail}`);
    }
    const boundArts = this._collectWeaponBoundArts(weapon);
    if (boundArts.length > 0) {
      for (const art of boundArts) {
        if (!art?.name) continue;
        const detail = art.description ? ` - ${art.description}` : '';
        lines.push(`Weapon Art: ${art.name}${detail}`);
      }
    }
    // Lore-only weapons now get a tooltip too — the flavor line is the point.
    if (weapon.lore) lines.push(`"${weapon.lore}"`);
    if (lines.length <= 0) return;

    const tipX = Math.min(anchor.x + anchor.width + 8, 430);
    const tipY = Math.min(anchor.y, 430);
    const tipBg = this.scene.add
      .rectangle(tipX, tipY, 200, 10, UI_HEX.sunken, 0.95)
      .setOrigin(0, 0)
      .setDepth(DEPTH_TOOLTIP)
      .setStrokeStyle(1, UI_HEX.line);
    const tipText = applyTextResolution(
      this.scene.add.text(tipX + 4, tipY + 3, lines.join('\n'), {
        fontFamily: 'Arial',
        fontSize: '9px',
        color: UI_PALETTE.muted,
        wordWrap: { width: 192 },
      }),
    ).setDepth(DEPTH_TOOLTIP + 1);
    tipBg.setSize(200, tipText.height + 8);
    if (tipBg.y + tipBg.height > 480) tipBg.y = 480 - tipBg.height;
    tipText.y = tipBg.y + 3;
    this._weaponTooltip = [tipBg, tipText];
  }

  _hideWeaponTooltip() {
    if (this._weaponTooltip) {
      for (const obj of this._weaponTooltip) obj.destroy();
      this._weaponTooltip = null;
    }
  }

  _showSkillTooltip(anchor, description) {
    this._hideSkillTooltip();
    this._hideWeaponTooltip();
    const tipX = Math.min(anchor.x + anchor.width + 8, 430);
    const tipY = Math.min(anchor.y, 440);
    const tipBg = this.scene.add
      .rectangle(tipX, tipY, 200, 10, UI_HEX.sunken, 0.95)
      .setOrigin(0, 0)
      .setDepth(DEPTH_TOOLTIP)
      .setStrokeStyle(1, UI_HEX.line);
    const tipText = applyTextResolution(
      this.scene.add.text(tipX + 4, tipY + 3, description, {
        fontFamily: 'Arial',
        fontSize: '9px',
        color: UI_PALETTE.muted,
        wordWrap: { width: 192 },
      }),
    ).setDepth(DEPTH_TOOLTIP + 1);
    tipBg.setSize(200, tipText.height + 8);
    if (tipBg.y + tipBg.height > 480) tipBg.y = 480 - tipBg.height;
    tipText.y = tipBg.y + 3;
    this._skillTooltip = [tipBg, tipText];
  }

  _hideSkillTooltip() {
    if (this._skillTooltip) {
      for (const obj of this._skillTooltip) obj.destroy();
      this._skillTooltip = null;
    }
  }
}
