import { runReferenceEntries } from './runReference.js';
import { statReferenceEntries } from './statReference.js';
import { ReferenceMenu, compendiumEntries } from './ReferenceMenu.js';
// CompendiumOverlay — Encyclopedia data browser for game content: the tabs, what each lists
// (and hides until a save has met it) and what an entry says. ReferenceMenu draws it.

import {
  discoveriesAcrossSlots,
  earnedDeedIdsAcrossSlots,
  hasAnySlotMilestone,
  metLordNamesAcrossSlots,
} from '../engine/SlotManager.js';
import { metLords } from '../engine/LordsMet.js';
import { lordRemarkText } from './lordBio.js';
import {
  discoveriesInRun,
  discoveryView,
  mergeDiscoveries,
} from '../engine/CompendiumDiscovery.js';
import { deedReferenceEntries } from './deedReference.js';
import { formatUses, getConsumableDescription } from '../utils/consumableText.js';
import { getImbueStoneItems } from '../engine/ImbueSystem.js';
import { isDescentEnabled, isDescentOnly } from '../engine/DescentSwitch.js';
import { isClassClosed, isSkillClosed } from '../engine/ClosedContent.js';
import { playerBattleUses } from '../engine/WeaponUses.js';
import { formatAccessoryDetail } from '../utils/accessoryText.js';

// Exported for tests.
export const TAB_DEFS = [
  {
    label: 'Arms',
    key: 'weapons',
    filters: ['All', 'Sword', 'Lance', 'Axe', 'Bow', 'Tome', 'Light', 'Staff', 'Scroll', 'Breath'],
  },
  {
    label: 'Skills',
    key: 'skills',
    filters: ['All', 'Passive', 'Aura', 'Combat', 'Attack', 'Defend', 'Kill', 'Turn', 'Action'],
  },
  { label: 'Arts', key: 'weaponArts', filters: ['All', 'Sword', 'Lance', 'Axe', 'Bow', 'Tome'] },
  { label: 'Class', key: 'classes', filters: ['All', 'base', 'promoted'] },
  { label: 'Items', key: 'items', filters: ['All', 'Consumable', 'Accessory', 'Whetstone'] },
  { label: 'Lords', key: 'lords', filters: null },
  { label: 'Bless', key: 'blessings', filters: ['All', 'T1', 'T2', 'T3', 'T4', 'Earned'] },
  { label: 'Terrain', key: 'terrain', filters: null },
  { label: 'Affixes', key: 'affixes', filters: ['All', 'T1', 'T2'] },
  // Appended last so existing tab indices (and index-based tests) stay stable.
  { label: 'Foes', key: 'foes', filters: ['All', 'Bosses', 'Classes'] },
  { label: 'Stats', key: 'stats', filters: ['All', 'Core', 'Derived', 'Growth'] },
  { label: 'Run', key: 'run', filters: ['All', 'Resources', 'Route', 'Rewards'] },
  { label: 'Deeds', key: 'deeds', filters: null },
];

// Tabs whose entries fill in as the save meets them (engine/CompendiumDiscovery.js).
const DISCOVERY_TABS = new Set(['weapons', 'items', 'skills']);

const SKILL_FILTER_MAP = {
  Passive: 'passive',
  Aura: 'passive-aura',
  Combat: 'on-combat-start',
  Attack: 'on-attack',
  Defend: 'on-defend',
  Kill: 'on-kill',
  Turn: 'on-turn-start',
  Action: 'action',
};

export class CompendiumOverlay {
  constructor(scene, gameData, onClose) {
    this.scene = scene;
    this.gameData = gameData;
    this.onClose = onClose;
    this.visible = false;
    this.domMenu = null;
    // The category and filter _getFilteredItems reads (compendiumEntries sets them per view).
    this.activeTabIndex = 0;
    this.activeFilterIndex = 0;
    // Memoized bestiary list (bosses gated by act-reached milestones + all
    // classes). Reset on each show() so milestone unlocks appear in real time.
    this._foesItems = null;
    this._deedsItems = null;
    this._lordsItems = null;
    // What this save has met (items and skills), read once per show().
    this._discovery = null;
  }

  show() {
    this.hide();
    this.visible = true;
    // Re-read act-reached milestones and discoveries every open, so what was just reached or
    // met appears (incl. mid-run pause → Compendium).
    this._foesItems = null;
    this._deedsItems = null;
    this._lordsItems = null;
    this._discovery = null;
    this.domMenu = new ReferenceMenu(
      this.scene,
      'Compendium',
      TAB_DEFS,
      (tab, filter) => compendiumEntries(this, tab, filter, TAB_DEFS[tab]?.key),
      () => this.hide(),
    );
  }

  /**
   * What this save has met: every slot's lists and runs, the open save's lists and the
   * run in play (so what was met a moment ago shows at once). Memoized per show().
   */
  _discoveryView() {
    if (this._discovery) return this._discovery;
    const meta = this.scene?.registry?.get?.('meta');
    const found = mergeDiscoveries(
      discoveriesAcrossSlots(),
      { items: meta?.itemsSeen, skills: meta?.skillsSeen },
      discoveriesInRun(this.scene?.runManager),
    );
    this._discovery = discoveryView(found);
    return this._discovery;
  }

  _tabKeyFor(tabIndex) {
    return TAB_DEFS[tabIndex]?.key ?? null;
  }

  /** Is this entry of the tab `key` still "???" (not yet met on any save)? */
  _isLocked(key, item) {
    if (!DISCOVERY_TABS.has(key) || !item) return false;
    const view = this._discoveryView();
    return key === 'skills' ? !view.isSkillSeen(item) : !view.isItemSeen(item);
  }

  /** "12 of 40 found": the tab's entries met so far. */
  _foundCountLine(tabIndex) {
    const key = TAB_DEFS[tabIndex]?.key;
    const items = this._getItemsForTab(tabIndex);
    const found = items.filter((item) => !this._isLocked(key, item)).length;
    return `${found} of ${items.length} found.`;
  }

  _getItemsForTab(tabIndex) {
    const def = TAB_DEFS[tabIndex];
    if (!def) return [];
    const gd = this.gameData;
    if (!gd) return [];
    switch (def.key) {
      case 'run':
        return runReferenceEntries();
      case 'stats':
        return statReferenceEntries(gd);
      case 'weapons':
        return (gd.weapons || []).filter((w) => this._descentEntryShown('weapons', w));
      case 'skills':
        // A skill only a closed class learns (ClosedContent.js), unless this save has met it.
        return (gd.skills || []).filter(
          (s) => !isSkillClosed(s.id) || this._discoveryView().isSkillSeen(s),
        );
      case 'weaponArts':
        return gd.weaponArts?.arts || [];
      case 'classes':
        return this._shownClasses();
      case 'items':
        return [
          ...(gd.consumables || []),
          // A retired accessory (the Longarm Bracer) only once this save has found one.
          ...(gd.accessories || []).filter(
            (a) => a?.retired !== true || this._discoveryView().isItemSeen(a),
          ),
          ...(gd.whetstones || []),
          ...getImbueStoneItems(gd.imbues),
        ];
      case 'lords':
        // Only lords met in some slot (Edric and Sera always); memoized per show().
        return (this._lordsItems ||= metLords(gd.lords, metLordNamesAcrossSlots()));
      case 'blessings':
        // A retired earned card (weight 0: Ember Lantern, Captain's Whistle, the old Chronicle,
        // Kingmaker's Oath and Hollow Sun's Favor, kept only so old saves load) is never shown:
        // the reworked cards that took its name are.
        return (gd.blessings?.blessings || []).filter(
          (b) => !(b?.earned === true && b.weight === 0),
        );
      case 'terrain':
        return gd.terrain || [];
      case 'affixes':
        return gd.affixes?.affixes || [];
      case 'foes':
        return this._getFoesItems();
      case 'deeds':
        // Earned in any slot; memoized per show() like the bestiary.
        return (this._deedsItems ||= deedReferenceEntries(gd, earnedDeedIdsAcrossSlots()));
      default:
        return [];
    }
  }

  /**
   * Is a Descent-only entry (engine/DescentSwitch.js) listed? Not while the Descent is dark,
   * unless this save has already met it: a weapon, once its name is in the discovery view;
   * a class, once its own `enemyWeapon` (the Circle Adept's Greycord) is. A class with no
   * weapon of its own has no record of being met and stays out.
   */
  _descentEntryShown(key, item) {
    if (!isDescentOnly(item) || isDescentEnabled(this.gameData)) return true;
    const view = this._discoveryView();
    if (key === 'weapons') return view.isItemSeen(item);
    const weapon = (this.gameData?.weapons || []).find((w) => w.name === item.enemyWeapon);
    return Boolean(weapon) && view.isItemSeen(weapon);
  }

  /** The Class tab's (and the bestiary's class half) entries. */
  _shownClasses() {
    return (this.gameData?.classes || []).filter(
      (c) => !isClassClosed(c.name) && this._descentEntryShown('classes', c),
    );
  }

  // Bestiary entries: all named bosses (act-labelled) followed by every class.
  // Memoized so item identities stay stable across redraws.
  _getFoesItems() {
    if (this._foesItems) return this._foesItems;
    const gd = this.gameData;
    // Each act's bosses stay hidden until any run (any slot) has reached that
    // act. Read cross-slot so Title-screen access (no registry meta) matches
    // in-run access. Classes below are always visible.
    const bossActs = [
      ['act1', 'Act 1', 'reachedAct1'],
      ['act2', 'Act 2', 'reachedAct2'],
      ['act3', 'Act 3', 'reachedAct3'],
      ['act4', 'Act 4', 'reachedAct4'],
      ['finalBoss', 'Final', 'reachedFinalBoss'],
    ];
    const bosses = [];
    for (const [actKey, actLabel, milestone] of bossActs) {
      if (!hasAnySlotMilestone(milestone)) continue;
      for (const boss of gd?.enemies?.bosses?.[actKey] || []) {
        bosses.push({ ...boss, _kind: 'boss', _actLabel: actLabel });
      }
    }
    const classes = this._shownClasses().map((c) => ({ ...c, _kind: 'class' }));
    this._foesItems = [...bosses, ...classes];
    return this._foesItems;
  }

  _getFilteredItems() {
    const items = this._getItemsForTab(this.activeTabIndex);
    const def = TAB_DEFS[this.activeTabIndex];
    if (!def.filters || this.activeFilterIndex === 0) return items;
    const filterLabel = def.filters[this.activeFilterIndex];
    switch (def.key) {
      case 'run':
      case 'stats':
        return items.filter((i) => i.type === filterLabel);
      case 'weapons':
        return items.filter((i) => i.type === filterLabel);
      case 'skills': {
        const trigger = SKILL_FILTER_MAP[filterLabel];
        return trigger ? items.filter((i) => i.trigger === trigger) : items;
      }
      case 'weaponArts':
        return items.filter((i) => i.weaponType === filterLabel);
      case 'classes':
        return items.filter((i) => i.tier === filterLabel);
      case 'items':
        return items.filter((i) => i.type === filterLabel);
      case 'blessings': {
        // Earned blessings have no tier: they list under their own heading.
        if (filterLabel === 'Earned') return items.filter((i) => i.earned === true);
        const tier = parseInt(filterLabel.replace('T', ''), 10);
        return items.filter((i) => i.tier === tier);
      }
      case 'affixes': {
        const tier = parseInt(filterLabel.replace('T', ''), 10);
        return items.filter((i) => i.tier === tier);
      }
      case 'foes':
        return items.filter((i) =>
          filterLabel === 'Bosses' ? i._kind === 'boss' : i._kind === 'class',
        );
      default:
        return items;
    }
  }

  /**
   * What an entry of the tab `key` says, line by line, its lore last. A blank line means the
   * entry has nothing to say there (compendiumEntries drops it).
   */
  _entryLines(key, item) {
    switch (key) {
      case 'weapons':
        return this._weaponLines(item);
      case 'skills':
        return [
          `${item.trigger || ''}${item.activation ? `  ${item.activation}%` : ''}`,
          item.description,
        ];
      case 'weaponArts':
        return [
          `${item.weaponType || ''}  ${item.requiredRank || ''}  HP:${item.hpCost ?? '?'}  Act:${item.unlockAct || '?'}`,
          item.description,
        ];
      case 'classes':
        return this._classLines(item);
      case 'items':
        return this._itemLines(item);
      case 'lords':
        return this._lordLines(item);
      case 'blessings':
        return [
          item.earned === true ? 'Earned' : `Tier ${item.tier || '?'}`,
          item.description,
          item.lore,
        ];
      case 'terrain':
        return this._terrainLines(item);
      case 'affixes':
        return [`Tier ${item.tier || '?'}  ${item.trigger || ''}`, item.description];
      case 'foes':
        return this._foeLines(item);
      default:
        return [];
    }
  }

  _weaponLines(item) {
    const kind = `${item.type}  ${item.tier || ''}  ${item.rankRequired || ''}`;
    if (item.type === 'Scroll') {
      const taught = item.skillId || item.teachesWeaponArtId || '?';
      return [kind, `Teaches: ${taught}  ${item.price || 0}g`, item.lore];
    }
    const uses = playerBattleUses(item);
    const usesText = uses ? `  Uses:${uses}` : '';
    return [
      kind,
      `Mt:${item.might ?? '-'}  Ht:${item.hit ?? '-'}  Cr:${item.crit ?? '-'}  Wt:${item.weight ?? '-'}  Rng:${item.range ?? '-'}${usesText}`,
      `${item.price || 0}g`,
      item.lore,
    ];
  }

  _classLines(item) {
    const profs = Array.isArray(item.weaponProficiencies)
      ? item.weaponProficiencies.join('/')
      : typeof item.weaponProficiencies === 'string'
        ? item.weaponProficiencies
        : '';
    const promotesTo = [item.promotesTo || []]
      .flat()
      .filter((name) => !isClassClosed(name))
      .join(' / ');
    const link = promotesTo
      ? `\u2192 ${promotesTo}`
      : item.promotesFrom
        ? `\u2190 ${item.promotesFrom}`
        : '';
    return [
      `${item.tier || ''}  ${item.moveType || ''}  ${profs}`,
      statLine(item, ['HP', 'STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES', 'MOV']),
      link,
      item.lore,
    ];
  }

  _itemLines(item) {
    let desc = '';
    // Accessories read as they do in the shop and roster ("+2 Def · +10 Avoid when on a
    // forest tile"), not as effect codes.
    if (item.type === 'Accessory') {
      desc = formatAccessoryDetail(item);
    } else if (item.effect) {
      const effectText = getConsumableDescription(item);
      const usesText = formatUses(item);
      if (effectText) desc = usesText ? `${effectText} (${usesText})` : effectText;
      else desc = item.effect || '';
    } else if (item.forgeStat) {
      desc = `Forge: ${item.forgeStat}`;
    } else if (item.imbueId) {
      desc = `Imbue: ${item.description || 'weapon blessing'}`;
    }
    return [`${item.type || ''}  ${item.price || 0}g`, desc, item.lore];
  }

  /** Has any save on the device met this lord? (The Lords tab lists only those.) */
  _isLordListed(name) {
    return (this._lordsItems || []).some((lord) => lord.name === name);
  }

  _lordLines(item) {
    const weapon = item.weapon || item.promotionWeapons || '';
    return [
      `${item.class || ''} \u2192 ${item.promotedClass || ''}`,
      statLine(item, ['HP', 'STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES', 'LCK', 'MOV']),
      `Skill: ${item.personalSkill || '-'}  Weapon: ${weapon}`,
      'One random trait per run. See Roster for the current trait.',
      item.bio,
      lordRemarkText(item, this.gameData?.lords, (name) => this._isLordListed(name)),
    ];
  }

  _terrainLines(item) {
    const mc = item.moveCost || {};
    const special = item.special ? `  ${item.special}` : '';
    return [
      `Avo:${item.avoidBonus ?? 0}  Def:${item.defBonus ?? 0}`,
      `Move \u2014 Inf:${mc.Infantry ?? '-'} Arm:${mc.Armored ?? '-'} Cav:${mc.Cavalry ?? '-'} Fly:${mc.Flying ?? '-'}${special}`,
    ];
  }

  _foeLines(item) {
    if (item._kind !== 'boss')
      return [`Class  ${item.tier || ''}  ${item.moveType || ''}`, item.lore];
    // finalBoss entries are difficulty-gated variants — tag which mode meets them.
    const modeName = (id) => this.gameData?.difficulty?.modes?.[id]?.label || id;
    const modeTag = Array.isArray(item.difficultyFilter)
      ? `  [${item.difficultyFilter.map(modeName).join('/')}]`
      : '';
    return [
      `${item._actLabel || ''}  ${item.className || ''}  Lv${item.level ?? '?'}${modeTag}`,
      item.lore,
    ];
  }

  hide() {
    this.domMenu?.destroy();
    this.domMenu = null;
    const wasVisible = this.visible;
    this.visible = false;
    if (wasVisible && this.onClose) this.onClose();
  }
}

/** "HP:20 STR:6 ...": an entry's base stats, a dash where it lists none. */
function statLine(item, stats) {
  const bs = item.baseStats || {};
  return stats.map((stat) => `${stat}:${bs[stat] ?? '-'}`).join(' ');
}
