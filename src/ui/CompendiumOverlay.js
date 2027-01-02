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
  metaSavesInSlots,
} from '../engine/SlotManager.js';
import { metLords } from '../engine/LordsMet.js';
import { mergePlacesWalked } from '../engine/PlaceRecord.js';
import {
  factsOfMetaSave,
  guessesLeft,
  leanRunToProfiles,
  profileProgress,
  profileView,
} from '../engine/Profiles.js';
import { lordRemarkText } from './lordBio.js';
import {
  discoveriesInRun,
  discoveryView,
  mergeDiscoveries,
} from '../engine/CompendiumDiscovery.js';
import { deedReferenceEntries } from './deedReference.js';
import { isOutOfPrint, mysteryDetail } from './compendiumHintModel.js';
import { detailLines, referenceDetail } from './referenceDetailModel.js';
import { bookAnswers, bossReferenceEntry, placeAnswers, skillChoices } from './profilePageModel.js';
import { openLetter, openQuestion } from './profilePage.js';
import { placeReferenceEntries } from './placeReference.js';
import { getImbueStoneItems } from '../engine/ImbueSystem.js';
import { isDescentEnabled, isDescentOnly } from '../engine/DescentSwitch.js';
import { isClassClosed, isSkillClosed } from '../engine/ClosedContent.js';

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
  { label: 'Places', key: 'places', filters: ['All', 'Act I', 'Act II', 'Act III', 'Act IV'] },
];

// Tabs whose entries fill in as the save meets them (engine/CompendiumDiscovery.js).
const DISCOVERY_TABS = new Set(['weapons', 'items', 'skills']);

const SKILLS_TAB = TAB_DEFS.findIndex(({ key }) => key === 'skills');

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
    this._placesItems = null;
    // What was answered wrongly on each blank of a page while the Compendium is open.
    this._wrongAnswers = new Map();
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
    this._placesItems = null;
    this._wrongAnswers = new Map();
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

  /** The page of an entry not met yet: a riddle and where to look. */
  _mysteryDetail(key, item, foundLine) {
    const met = new Set(this._metLords().map((lord) => lord.name));
    return mysteryDetail(key, item, this.gameData, {
      metLord: (name) => met.has(name),
      foundLine,
    });
  }

  /** Lords met in some slot (Edric and Sera always); memoized per show(). */
  _metLords() {
    return (this._lordsItems ||= metLords(this.gameData?.lords, metLordNamesAcrossSlots()));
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
        // One nothing gives any more (kept for old saves) only once a save has met it.
        return (gd.weapons || []).filter(
          (w) =>
            this._descentEntryShown('weapons', w) &&
            (!isOutOfPrint(w) || this._discoveryView().isItemSeen(w)),
        );
      case 'skills':
        // A skill only a closed class learns (ClosedContent.js) or a retired one (skills.json
        // `retired`), unless this save has met it.
        return (gd.skills || []).filter(
          (s) =>
            (!isSkillClosed(s.id) && s.retired !== true) || this._discoveryView().isSkillSeen(s),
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
        return this._metLords();
      case 'blessings':
        // A retired card (weight 0: Ember Lantern, Captain's Whistle, the old Chronicle and the
        // others a rework or a starting gift replaced, kept only so old saves load) is never shown.
        return (gd.blessings?.blessings || []).filter((b) => b?.weight !== 0);
      case 'terrain':
        return gd.terrain || [];
      case 'affixes':
        return gd.affixes?.affixes || [];
      case 'foes':
        return this._getFoesItems();
      case 'deeds':
        // Earned in any slot; memoized per show() like the bestiary.
        return (this._deedsItems ||= deedReferenceEntries(gd, earnedDeedIdsAcrossSlots()));
      case 'places':
        return (this._placesItems ||= placeReferenceEntries(this._placesWalked()));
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
      ['act1', 'Act I', 'reachedAct1'],
      ['act2', 'Act II', 'reachedAct2'],
      ['act3', 'Act III', 'reachedAct3'],
      ['act4', 'Act IV', 'reachedAct4'],
      ['finalBoss', 'Final', 'reachedFinalBoss'],
    ];
    const bosses = [];
    for (const [actKey, actLabel, milestone] of bossActs) {
      if (!hasAnySlotMilestone(milestone) && !this._openMeta()?.hasMilestone?.(milestone)) continue;
      for (const boss of gd?.enemies?.bosses?.[actKey] || []) {
        bosses.push(
          bossReferenceEntry({ ...boss, _kind: 'boss', _actLabel: actLabel }, this._profileFacts()),
        );
      }
    }
    const classes = this._shownClasses().map((c) => ({ ...c, _kind: 'class' }));
    this._foesItems = [...bosses, ...classes];
    return this._foesItems;
  }

  /** The open save's meta, or null on the Title (where a page can be read, not answered). */
  _openMeta() {
    return this.scene?.registry?.get?.('meta') || null;
  }

  /** What fills the bosses' pages: the open save, or on the Title the slot that knows the most. */
  _profileFacts() {
    // An open page counts before its first blank is filled.
    const known = (facts) =>
      Object.values(profileProgress(facts)).reduce((sum, filled) => sum + 1 + filled.length, 0);
    return (
      this._openMeta() ||
      metaSavesInSlots()
        .map(factsOfMetaSave)
        .reduce((best, facts) => (known(facts) > known(best) ? facts : best), factsOfMetaSave(null))
    );
  }

  /** Places walked on any save of this device, the open one as it stands. */
  _placesWalked() {
    return [...metaSavesInSlots(), this._openMeta()].reduce(
      (walked, meta) => mergePlacesWalked(walked, meta?.placesWalked),
      {},
    );
  }

  /** What a page's question may be answered with: what this save has found or walked. */
  _answersOf(kind) {
    if (kind === 'place') return placeAnswers(this._openMeta());
    const found = this._discoveryView();
    if (kind === 'item') return bookAnswers(this.gameData, (book) => found.isItemSeen(book));
    return skillChoices(this._getItemsForTab(SKILLS_TAB), (skill) => found.isSkillSeen(skill));
  }

  /** A page's question (docs/specs/profiles.md). */
  _ask(profile, blank) {
    const meta = this._openMeta();
    const key = `${profile.id}:${blank.id}`;
    if (!this._wrongAnswers.has(key)) this._wrongAnswers.set(key, new Set());
    openQuestion(this.scene, {
      kind: blank.asks,
      title: blank.label,
      hint: blank.text,
      choices: this._answersOf(blank.asks),
      guesses: () => guessesLeft(meta, profile.boss),
      wrong: this._wrongAnswers.get(key),
      answer: (id) => meta.answerProfile(profile.boss, blank.id, { [blank.asks]: id }),
      onRight: () => {
        this.scene.registry.get('audio')?.playSFX?.('sfx_chime');
        leanRunToProfiles(meta, this.scene.runManager);
        this._foesItems = null;
        this.domMenu?.render();
      },
    });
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
      case 'places':
        return items.filter((i) => i.act === filterLabel);
      default:
        return items;
    }
  }

  /**
   * What an entry of the tab `key` says, in parts (referenceDetailModel.js), or null for a tab
   * whose entries are plain lines. `extra` is passed on to the detail (an art's `carriedBy`).
   */
  _entryDetail(key, item, extra = {}) {
    const gd = this.gameData;
    const context = { gameData: gd, ...extra };
    if (key === 'lords') {
      context.remark = lordRemarkText(item, gd?.lords, (name) => this._isLordListed(name));
      context.legendaryTraits = (gd?.traits || []).filter(
        (trait) => trait.lordName === item.name && trait.rarity === 'legendary',
      );
      context.profile = profileView(this._profileFacts(), item.name);
    }
    if (key === 'places') return item.detail;
    if (key === 'foes') {
      context.modeName = (id) => gd?.difficulty?.modes?.[id]?.label || id;
      context.profile = item.profile;
    }
    if (context.profile) {
      context.read = (letter) => openLetter(this.scene, letter);
      if (this._openMeta()) context.ask = (blank) => this._ask(context.profile, blank);
    }
    return referenceDetail(key, item, context);
  }

  /** What an entry says line by line: the parts' text, or a plain tab's own lines. */
  _entryLines(key, item) {
    if (key === 'terrain') return this._terrainLines(item);
    const detail = this._entryDetail(key, item);
    return detail ? detailLines(detail) : [];
  }

  /** Has any save on the device met this lord? (The Lords tab lists only those.) */
  _isLordListed(name) {
    return (this._lordsItems || []).some((lord) => lord.name === name);
  }

  _terrainLines(item) {
    const signed = (n) => (Number(n) > 0 ? `+${n}` : String(Number(n) || 0).replace('-', '\u2212'));
    const costs = ['Infantry', 'Armored', 'Cavalry', 'Flying'].map((type) => {
      const cost = Number(item.moveCost?.[type]);
      return `${type}: ${cost > 0 ? `${cost} Move` : 'cannot enter'}`;
    });
    return [
      `Avoid ${signed(item.avoidBonus)} · Defense ${signed(item.defBonus)}`,
      ...costs,
      item.special,
    ].filter(Boolean);
  }

  hide() {
    this.domMenu?.destroy();
    this.domMenu = null;
    const wasVisible = this.visible;
    this.visible = false;
    if (wasVisible && this.onClose) this.onClose();
  }
}
