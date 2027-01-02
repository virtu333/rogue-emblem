import { appendDetailScrollControls } from './DetailScrollControls.js';
import { InputAction } from '../utils/InputActions.js';
import { MenuSurface, element, button } from './MenuSurface.js';
import { itemKeywordRow, itemKeywordText } from './itemKeywordChips.js';
import { itemBaseLineFor, isCombatWeapon } from '../engine/ItemKeywords.js';
import { itemHero, itemIcon } from './itemIcons.js';
import { portraitListLayout, watchPortraitListLayout } from './portraitListLayout.js';
import { trackScrollEdges } from './scrollEdgeCue.js';
import { appendReferenceDetail } from './referenceDetail.js';
import { detailLines } from './referenceDetailModel.js';
import { resolveWeaponArtIds } from './WeaponArtVisibility.js';
import { appendHelpBlocks } from './helpBlocks.js';
import { LOCKED_NAME, lockedSummary } from './compendiumLocked.js';

// A shared readable list/detail browser. Providers retain filtering/unlock rules.
//
// Upright phones (portrait mode, portraitListLayout()) show it as master -> detail:
// the list fills the screen, tapping an entry opens its text full-width with a Back
// button, and Back / Escape / cancel return to the list where it was. Categories and
// filters are one-row strips that scroll sideways (their hidden edge fades), so the
// list keeps most of the screen; a menu with one category shows no strip, and a
// category holding a single entry opens that entry in place. Elsewhere the list and
// detail sit side by side as before; `view` is then always 'list'.
//
// Options: `searchAllTabs` searches every category at once; `search: false` leaves the
// search field out (a short guide). An entry with `prose: true` holds whole paragraphs, so
// upright reading never rejoins its lines, and may give each a bold lead (`leads`).
export class ReferenceMenu {
  constructor(
    scene,
    title,
    tabs,
    provider,
    onClose,
    { searchAllTabs = false, search: searchable = true } = {},
  ) {
    Object.assign(this, { scene, tabs, provider, searchAllTabs });
    this.tab = 0;
    this.filter = 0;
    this.selected = 0;
    this.query = '';
    this.view = 'list';
    this.listScrollMemo = 0;
    this.surface = new MenuSurface(scene, title, onClose);
    this.surface.root.classList.add('re-reference');
    this.edgeTrackers = [];
    const unwatch = watchPortraitListLayout(() => {
      if (this.surface.destroyed) return;
      const detail = this.view === 'detail';
      this.view = 'list';
      this.render();
      if (detail) this.focusSelectedEntry();
    });
    const destroySurface = this.surface.destroy.bind(this.surface);
    this.surface.destroy = () => {
      unwatch();
      for (const tracker of this.edgeTrackers.splice(0)) tracker.destroy();
      destroySurface();
    };
    this.input = null;
    if (searchable) {
      const search = element('label', null, 're-search');
      this.input = element('input');
      this.input.type = 'search';
      this.input.placeholder = searchAllTabs ? 'Search all help' : 'Search this category';
      this.input.setAttribute('aria-label', `Search ${title.toLowerCase()}`);
      this.input.addEventListener('input', () => {
        this.setQuery(this.input.value);
      });
      search.append(this.input);
      this.surface.header.insertBefore(search, this.surface.header.lastChild);
    }
    this.surface.onKey = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return false;
      if (event.key === 'Escape' && this.view === 'detail') {
        this.showList();
        return true;
      }
      if (event.key === '/' && this.input && event.target !== this.input) {
        this.input.focus();
        return true;
      }
      return false;
    };
    this.surface.onAction = (action) => {
      if ([InputAction.CANCEL, InputAction.PAUSE].includes(action) && this.view === 'detail') {
        this.showList();
        return true;
      }
      if ([InputAction.PREV_UNIT, InputAction.NEXT_UNIT].includes(action)) {
        this.changeTab(action === InputAction.PREV_UNIT ? -1 : 1);
        return true;
      }
      return false;
    };
    this.render();
    this.surface.focusContent();
  }
  setQuery(query) {
    const searching = !!query.trim();
    if (searching && !this.query.trim())
      this.searchContext = {
        tab: this.tab,
        filter: this.filter,
        selected: this.selected,
        listScroll: this.list?.scrollTop || 0,
        detailScroll: this.detail?.scrollTop || 0,
      };
    this.query = query;
    if (this.input) this.input.value = query;
    this.selected = 0;
    // Results are a list: a search typed over an open entry shows them.
    this.view = 'list';
    const restore = !searching && this.searchContext;
    if (restore) {
      Object.assign(this, { tab: restore.tab, filter: restore.filter, selected: restore.selected });
      this.searchContext = null;
    }
    this.render();
    if (restore) {
      this.list.scrollTop = restore.listScroll;
      this.detail.scrollTop = restore.detailScroll;
    }
  }
  selectTab(index) {
    this.query = '';
    if (this.input) this.input.value = '';
    this.searchContext = null;
    this.tab = index;
    this.filter = 0;
    this.selected = 0;
    this.view = 'list';
    this.render();
    this.surface.body.querySelector(`[data-focus="tab-${this.tab}"]`)?.focus();
  }
  /** Portrait: open entry `i` full-width, remembering where the list was. */
  openEntry(i) {
    this.listScrollMemo = this.list?.scrollTop || 0;
    this.selected = i;
    this.view = 'detail';
    this.render();
    this.surface.body.querySelector('[data-focus="detail-back"]')?.focus({ preventScroll: true });
  }
  /** Portrait: back from an entry to the list, at the entry that was open. */
  showList() {
    this.view = 'list';
    this.render();
    this.list.scrollTop = this.listScrollMemo;
    this.focusSelectedEntry();
  }
  focusSelectedEntry() {
    const entry = this.list?.querySelector(`[data-focus="entry-${this.selected}"]`);
    entry?.focus({ preventScroll: true });
    entry?.scrollIntoView?.({ block: 'nearest' });
  }
  changeTab(delta) {
    if (this.tabs.length > 1) this.turnPage();
    this.selectTab((this.tab + delta + this.tabs.length) % this.tabs.length);
  }
  /** A page turned by the reader (a category or an entry opened): the page's flick. */
  turnPage() {
    this.scene?.registry?.get?.('audio')?.playSFX?.('sfx_page');
  }
  highlight(el) {
    const query = this.query.trim();
    if (!query) return;
    const text = el.textContent,
      lower = text.toLowerCase();
    el.replaceChildren();
    let start = 0,
      pos;
    while ((pos = lower.indexOf(query.toLowerCase(), start)) !== -1) {
      el.append(
        document.createTextNode(text.slice(start, pos)),
        element('mark', text.slice(pos, pos + query.length)),
      );
      start = pos + query.length;
    }
    el.append(document.createTextNode(text.slice(start)));
  }
  render() {
    const oldFocus = this.surface.body.contains(document.activeElement)
      ? document.activeElement.dataset.focus
      : null;
    const previousScroll = this.list?.scrollTop || 0;
    const body = this.surface.body;
    for (const tracker of this.edgeTrackers.splice(0)) tracker.destroy();
    body.replaceChildren();
    const portrait = portraitListLayout();
    if (!portrait) this.view = 'list';
    if (portrait) this.surface.root.dataset.refView = this.view;
    else delete this.surface.root.dataset.refView;
    // Upright, the list and an open entry each get the whole screen; controls for the
    // other view are left out rather than hidden, so focus never lands on them.
    const showList = !portrait || this.view === 'list';
    const showDetail = !portrait || this.view === 'detail';
    const tabs = element('nav', null, 're-tabs');
    tabs.setAttribute('aria-label', 'Categories');
    this.tabs.forEach((tab, i) => {
      const b = button(tab.label, () => {
        if (i !== this.tab) this.turnPage();
        this.selectTab(i);
      });
      b.dataset.focus = `tab-${i}`;
      b.setAttribute('aria-pressed', String(i === this.tab));
      tabs.append(b);
    });
    // A menu with a single category (How to play) needs no category strip.
    if (showList && this.tabs.length > 1) body.append(tabs);
    const filters = this.tabs[this.tab].filters || [];
    let filterRow = null;
    if (filters.length && showList) {
      const row = element('nav', null, 're-tabs re-filter-tabs');
      filterRow = row;
      row.setAttribute('aria-label', 'Filters');
      filters.forEach((label, i) => {
        const b = button(label, () => {
          this.filter = i;
          this.selected = 0;
          this.render();
        });
        b.dataset.focus = `filter-${i}`;
        b.setAttribute('aria-pressed', String(i === this.filter));
        row.append(b);
      });
      body.append(row);
    }
    const query = this.query.trim().toLowerCase();
    const candidates =
      query && this.searchAllTabs
        ? this.tabs.flatMap((tab, index) =>
            this.provider(index, 0).map((entry) => ({
              ...entry,
              summary: [tab.label, entry.summary].filter(Boolean).join(' · '),
            })),
          )
        : this.provider(this.tab, this.filter);
    const entries = candidates.filter(
      (entry) =>
        !query ||
        `${entry.name} ${entry.summary || ''} ${entry.lines.join(' ')} ${(entry.tags || []).join(' ')}`
          .toLowerCase()
          .includes(query),
    );
    this.selected = Math.min(this.selected, Math.max(0, entries.length - 1));
    // Upright, a category with one entry (several Help pages) opens it in place: a
    // one-row list would only cost a tap. Search results always stay a list.
    const direct = portrait && showList && !query && entries.length === 1;
    const split = element('div', null, 're-split');
    this.list = element('div', null, 're-scroll re-menu');
    this.list.setAttribute('aria-label', 'Entries');
    const detail = element('article', null, 're-scroll re-card re-reference-detail');
    this.detail = detail;
    entries.forEach((entry, i) => {
      const b = button(
        null,
        () => {
          if (portraitListLayout()) {
            this.turnPage();
            this.openEntry(i);
            return;
          }
          if (i !== this.selected) this.turnPage();
          this.selected = i;
          this.render();
        },
        `${entry.art ? 're-btn re-row re-row--item' : 're-btn re-row'}${entry.locked ? ' is-locked' : ''}`,
      );
      b.dataset.focus = `entry-${i}`;
      b.setAttribute('aria-pressed', String(i === this.selected));
      if (entry.art) b.append(itemIcon(entry.art.subject, { size: 32, kind: entry.art.kind }));
      b.append(element('strong', entry.name));
      if (entry.summary) b.append(element('small', entry.summary));
      this.list.append(b);
    });
    const selected = entries[this.selected];
    if (selected) {
      if (selected.locked) detail.classList.add('is-locked');
      // Items and blessings lead with their picture, as in the shop; the text wraps beside it.
      const hero = selected.art
        ? itemHero(selected.art.subject, {
            size: 96,
            kind: selected.art.kind,
            className: 're-reference-art',
          })
        : null;
      const keys = selected.item ? itemKeywordRow(selected.item) : null;
      if (selected.detail)
        appendReferenceDetail(detail, { name: selected.name, detail: selected.detail, hero, keys });
      else {
        if (hero) detail.append(hero);
        detail.append(element('h3', selected.name));
        if (keys) detail.append(keys);
        // Upright, the full-width detail reads as paragraphs, not the canvas-era
        // 40-character line breaks (landscape keeps the lines as authored). Prose is
        // already whole paragraphs.
        // Help pages arrive as blocks; their `lines` are only what search reads.
        if (selected.blocks) appendHelpBlocks(detail, selected.blocks);
        const lines = selected.blocks
          ? []
          : portrait && !selected.prose
            ? reflowLines(selected.lines)
            : selected.lines;
        lines.forEach((line, i) => {
          // A prose paragraph may open on a short bold lead, so a page can be skimmed.
          const lead = selected.prose ? selected.leads?.[i] : null;
          const p = element('p', lead ? null : line);
          if (lead) p.append(element('strong', lead, 're-lead'), ` ${line}`);
          detail.append(p);
        });
      }
    } else
      detail.append(
        element(
          'p',
          query
            ? this.searchAllTabs
              ? 'No matching help entries.'
              : 'No matching entries in this category.'
            : 'Nothing unlocked here yet.',
          're-empty',
        ),
      );
    // An entry drawn in parts marks each piece of text on its own, never a row whole.
    const texts = selected?.detail
      ? [...detail.querySelectorAll('h3,h4,p,dt,dd,span,strong')].filter(
          (el) => !el.children.length,
        )
      : [...detail.querySelectorAll('h3,h4,p,li,dt,dd,th,td')];
    for (const el of [...this.list.querySelectorAll('strong,small'), ...texts]) this.highlight(el);
    if (portrait && showDetail) {
      // Upright: the open entry leads with Back to the list.
      const back = button('‹ Back', () => this.showList(), 're-btn re-reference-back');
      back.dataset.focus = 'detail-back';
      back.setAttribute('aria-label', 'Back to list');
      split.append(back);
    }
    if (showList && !direct) split.append(this.list);
    if (showDetail || direct) split.append(detail);
    if (direct) this.surface.root.dataset.refView = 'entry';
    body.append(split);
    if (showDetail || direct) {
      const footer = element('footer', null, 're-footer');
      body.append(footer);
      this.edgeTrackers.push(appendDetailScrollControls(footer, detail));
    }
    this.list.scrollTop = previousScroll;
    if (showList) {
      for (const strip of [tabs, filterRow]) revealInStrip(strip);
    }
    if (portrait)
      for (const box of [tabs, filterRow, this.list, detail])
        if (box?.isConnected) this.edgeTrackers.push(trackScrollEdges(box));
    if (oldFocus) body.querySelector(`[data-focus="${oldFocus}"]`)?.focus({ preventScroll: true });
  }
  destroy() {
    this.surface.destroy();
  }
}

/**
 * Scroll a sideways strip so its chosen tab sits wholly inside it, clear of the strip's
 * scroll padding (the faded edge). Rounds outwards: a fractional shortfall would leave
 * the tab clipped by part of a pixel.
 */
function revealInStrip(strip) {
  const chosen = strip?.querySelector('[aria-pressed="true"]');
  if (!chosen) return;
  const box = strip.getBoundingClientRect();
  const tab = chosen.getBoundingClientRect();
  const pad = parseFloat(getComputedStyle(strip).scrollPaddingInlineStart) || 0;
  if (tab.left < box.left + pad) strip.scrollLeft -= Math.ceil(box.left + pad - tab.left);
  else if (tab.right > box.right - pad) strip.scrollLeft += Math.ceil(tab.right - box.right + pad);
}

/**
 * Rejoin text that was hard-wrapped for the old canvas panel: a line continues the one
 * before it when that one does not end a sentence or introduce a list (. ! ? :) and
 * this one starts mid-sentence (lowercase or an opening parenthesis) without the
 * indent that marks a list item. Blank lines, indented rows and new sentences stay
 * their own lines.
 */
export function reflowLines(lines) {
  const out = [];
  for (const raw of lines) {
    const line = String(raw ?? '');
    const prev = out.length ? out[out.length - 1] : '';
    if (prev.trim() && /^[a-z(]/.test(line) && !/[.!?:]\s*$/.test(prev))
      out[out.length - 1] = `${prev.replace(/\s+$/, '')} ${line}`;
    else out.push(line);
  }
  return out;
}

// Tabs whose entries are things the game draws as items (their icon and picture).
const ART_TABS = { weapons: 'item', items: 'item', blessings: 'blessing' };

/** Each art a catalog weapon carries of its own, by art id: its weapons (memoized). */
function artCarriers(controller, arts) {
  if (controller._artCarriers) return controller._artCarriers;
  const byArt = new Map();
  for (const weapon of controller.gameData?.weapons || [])
    for (const id of resolveWeaponArtIds(weapon, arts)) {
      if (!byArt.has(id)) byArt.set(id, []);
      byArt.get(id).push(weapon);
    }
  controller._artCarriers = byArt;
  return byArt;
}

/** "Starfall, Hermit's Bow": who carries a legendary's art; unmet weapons stay unnamed. */
function artCarrierText(controller, view, art, arts) {
  const carriers = artCarriers(controller, arts).get(art.id) || [];
  if (!carriers.length) return '';
  const met = carriers.filter((weapon) => !view._isLocked?.('weapons', weapon));
  const unmet = carriers.length - met.length;
  const names = met.map((weapon) => weapon.name);
  if (unmet) names.push(unmet === 1 ? 'a weapon not found yet' : `${unmet} weapons not found yet`);
  return names.join(', ');
}

/** A tier as a row says it: a blessing's or an affix's number, a class's "Promoted". */
const tierName = (tier) =>
  typeof tier === 'number' ? `Tier ${tier}` : tier && tier[0].toUpperCase() + tier.slice(1);

/**
 * One Compendium tab's entries for the menu. The view inherits the controller's data and
 * rules, and holds only which tab and filter is being read.
 */
export function compendiumEntries(controller, tab, filter, tabKey = null) {
  const artKind = ART_TABS[tabKey] || null;
  const view = Object.create(controller);
  view.activeTabIndex = tab;
  view.activeFilterIndex = filter;
  const key = tabKey ?? controller._tabKeyFor?.(tab) ?? null;
  const arts = controller.gameData?.weaponArts?.arts || [];
  let foundLine = null;
  return view._getFilteredItems().map((item) => {
    // Not met yet: a "???" row in its place, so the collection's size shows.
    if (key && view._isLocked?.(key, item)) {
      foundLine ??= view._foundCountLine(tab);
      const detail = view._mysteryDetail(key, item, foundLine);
      return {
        name: LOCKED_NAME,
        summary: lockedSummary(key, item),
        detail,
        lines: detailLines(detail),
        // Its kind's generic icon (a bow, a ring), never the thing itself.
        art: artKind ? { subject: { name: '', type: item.type }, kind: artKind } : null,
        locked: true,
      };
    }
    const art = artKind ? { subject: item, kind: artKind } : null;
    // A deed nobody has done yet comes with its page made (deedReference.js).
    if (item.mystery)
      return {
        name: item.name,
        summary: item.type,
        detail: item.mystery,
        lines: detailLines(item.mystery),
        art,
        locked: true,
      };
    if (item.referenceLines)
      return { name: item.name, summary: item.type, lines: item.referenceLines, art };
    const detail = view._entryDetail(key, item, {
      // A legendary's art names the weapons that carry it, once they have been met.
      carriedBy: key === 'weaponArts' ? artCarrierText(controller, view, item, arts) : '',
    });
    // Weapons list as what they are and their rules ("Silver Sword · Crit 30").
    const summary = isCombatWeapon(item)
      ? [itemBaseLineFor(item), itemKeywordText(item)].filter(Boolean).join(' · ')
      : item.earned === true
        ? 'Earned'
        : [item.type, tierName(item.tier), item.className].filter(Boolean).join(' · ');
    return {
      name: item.name || 'Unknown',
      item,
      summary,
      detail,
      lines: detail ? detailLines(detail) : view._entryLines(key, item).filter(Boolean),
      art,
    };
  });
}
