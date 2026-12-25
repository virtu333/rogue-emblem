// choiceCards — the draft: every "choose one" moment of a run as cards laid
// side by side (docs/art-direction/choice-screens/README.md).
//
// Structure is built with MenuSurface's element()/button() so the scripted
// service journeys (tests/harness) can render the same menus with their
// presentation substitutes; art (PC-98 portraits, crests, idling map
// sprites, item art, weapon seals) is added only when a real document
// exists and is dropped cleanly when an asset is missing. Presentation
// only: cards call back into their screen's existing commands and never
// touch the run, the RNG or saves.
import { element, button } from './MenuSurface.js';
import { crestElement } from './crestArt.js';
import { weaponGlyph, skillGlyph } from './growthGlyphs.js';
import { ceremonyPortrait } from './ceremonyDom.js';
import { pc98PortraitElement, portraitFaction, portraitIdForUnit, usePc98 } from './portraitArt.js';
import { battleUnitSpriteKey } from './BattleUnitVisuals.js';
import { unitSpriteImage } from './growthSprites.js';
import { ROSTER_DESKTOP_QUERY } from './unitPortrait.js';
import { itemIcon, itemHero, itemIconId } from './itemIcons.js';
import { blessingCardArt, costSeal } from './itemMoments.js';
import { bindHold } from './infoAffordance.js';

export const CHOICE_SMALL_QUERY = '(max-width: 700px)';

const hasDocument = () => typeof document !== 'undefined' && !!document.createElement;

function setVar(node, name, value) {
  node?.style?.setProperty?.(name, String(value));
}

function span(text, className) {
  return element('span', text, className);
}

// ── Art ──────────────────────────────────────────────────────────────────

/** Settings' Reduce Motion (the OS preference is honoured by CSS as well). */
export function choiceReducedMotion(scene) {
  try {
    const settings = scene?.registry?.get?.('settings');
    if (typeof settings?.getReduceMotion === 'function') return Boolean(settings.getReduceMotion());
  } catch {
    /* settings are optional */
  }
  return Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

/**
 * The unit's portrait at an integer scale of its PC-98 variant: 96 px on
 * phones in landscape, 64 px on small phones, 192 px on desktop (one
 * <picture>, so rotation and resize never resample the dither). Classic
 * art falls back to the ceremony portrait. Null when there is none.
 */
export function choicePortrait(scene, gameData, unit) {
  if (!hasDocument() || !unit) return null;
  try {
    if (usePc98()) {
      const id = portraitIdForUnit(unit, gameData || scene?.gameData || {});
      if (!id) return null;
      const node = pc98PortraitElement({
        id,
        size: 96,
        faction: portraitFaction(unit, id),
        className: 'ch-portrait',
        media: [
          [ROSTER_DESKTOP_QUERY, 192],
          [CHOICE_SMALL_QUERY, 64],
        ],
      });
      const img = node.tagName === 'PICTURE' ? node.querySelector('img') : node;
      img?.addEventListener('error', () => node.remove(), { once: true });
      return node;
    }
    const portrait = ceremonyPortrait(scene, unit);
    if (!portrait?.src) return null;
    const img = document.createElement('img');
    img.className = 'ch-portrait is-classic';
    img.src = portrait.src;
    img.alt = '';
    img.decoding = 'async';
    img.draggable = false;
    img.addEventListener('error', () => img.remove(), { once: true });
    return img;
  } catch {
    return null;
  }
}

const stripCache = new Map();

/**
 * The unit's map sprite, idling: traced strips (idle0..idle3) become a
 * four-frame CSS strip stepped at the battlefield's own cadence (260 ms);
 * other sprites show their first frame. Reduced motion holds frame 0.
 */
export function choiceSprite(scene, unit) {
  if (!hasDocument() || !scene?.textures || !unit?.className) return null;
  let strip = null;
  try {
    const key = battleUnitSpriteKey(scene, unit);
    const texture = key && scene.textures.exists?.(key) ? scene.textures.get(key) : null;
    const frames = ['idle0', 'idle1', 'idle2', 'idle3'];
    if (texture && frames.every((f) => texture.has?.(f))) {
      if (stripCache.has(key)) strip = stripCache.get(key);
      else {
        const first = texture.get('idle0');
        const w = first.cutWidth;
        const h = first.cutHeight;
        const canvas = document.createElement('canvas');
        canvas.width = w * frames.length;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        frames.forEach((name, i) => {
          const f = texture.get(name);
          const src = f.source?.image || texture.getSourceImage?.();
          ctx.drawImage(src, f.cutX, f.cutY, w, h, i * w, 0, w, h);
        });
        strip = { src: canvas.toDataURL('image/png'), frames: frames.length, key };
        if (stripCache.size > 48) stripCache.delete(stripCache.keys().next().value);
        stripCache.set(key, strip);
      }
    }
  } catch {
    strip = null;
  }
  const node = document.createElement('span');
  node.className = 'ch-sprite';
  node.setAttribute('aria-hidden', 'true');
  if (strip) {
    node.classList.add('is-idle');
    node.style.setProperty('--ch-sprite', `url("${strip.src}")`);
    node.style.setProperty('--ch-frames', String(strip.frames));
    node.dataset.spriteKey = strip.key;
    return node;
  }
  const still = unitSpriteImage(scene, unit);
  if (!still?.src) return null;
  node.style.setProperty('--ch-sprite', `url("${still.src}")`);
  node.style.setProperty('--ch-frames', '1');
  node.dataset.spriteKey = still.key;
  return node;
}

// Item art (docs/art-direction/items/README.md): every reward has its socketed pixel
// icon; on desktop the slot shows the item's painted hero (96 px) on its plate instead.
// The hook attributes stay for tools and tests.

/**
 * The art slot of a reward card. `count` = cards in the draft (five narrow cards draw
 * the 32 px icon).
 */
export function itemArtSlot(choice, category, { count = 0 } = {}) {
  const slot = span(null, 'ch-item-art');
  slot.dataset.itemArtHook = 'item-icon';
  slot.dataset.itemCategory = category || '';
  if (choice?.item?.id != null) slot.dataset.itemId = String(choice.item.id);
  if (choice?.item?.name) slot.dataset.itemName = String(choice.item.name);
  if (!hasDocument()) return slot;
  slot.setAttribute('aria-hidden', 'true');
  slot.dataset.itemIcon = itemIconId(choice);
  slot.append(
    itemIcon(choice, { size: count >= 5 ? 32 : 48, className: 'ch-item-compact' }),
    itemHero(choice, { size: 96, className: 'ch-item-hero' }),
  );
  return slot;
}

/**
 * Soft fade edges on a scroll region: top/bottom masks appear only while
 * there is more to read that way (never hard-sliced text). With `rows`, the
 * region's children are watched too: a list's rows can grow or shrink (a card
 * opens, art loads) without the list itself changing size.
 */
export function fadeScroll(node, { rows = false } = {}) {
  // A page without frames (a test's bare DOM) keeps the node as it is: the fades are looks.
  if (!hasDocument() || !node?.addEventListener || typeof requestAnimationFrame !== 'function')
    return node;
  const update = () => {
    const more = node.scrollHeight - node.clientHeight > 1;
    node.classList.toggle('has-more', more);
    node.classList.toggle('at-start', node.scrollTop <= 1);
    node.classList.toggle('at-end', node.scrollTop + node.clientHeight >= node.scrollHeight - 1);
  };
  node.addEventListener('scroll', update, { passive: true });
  requestAnimationFrame(update);
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(update);
    observer.observe(node);
    // The rows are appended after the list is made: watch them from the next frame.
    if (rows)
      requestAnimationFrame(() => {
        for (const row of node.children) observer.observe(row);
      });
  }
  return node;
}

/**
 * A list of cards or rows that scrolls upright (choice.css `.ch-soft`): its edges
 * fade where there is more, as a card's own reading does. Elsewhere it never
 * scrolls, and the classes it gets draw nothing.
 */
export function softList(node) {
  node?.classList?.add('ch-soft');
  return fadeScroll(node, { rows: true });
}

/**
 * The upright mercenary contract (card and terms) scrolls as one; its menu
 * (ArenaMenu) builds it and calls fitDraft once it is in the document, which
 * softens its edges here.
 */
function softenContracts(root) {
  const regions = [...root.querySelectorAll('.ch-contract:not(.ch-soft)')];
  if (root.matches?.('.ch-contract:not(.ch-soft)')) regions.push(root);
  for (const region of regions) softList(region);
}

// ── Pieces ───────────────────────────────────────────────────────────────

/**
 * A card button. Its accessible name is `label` (aria-label); the rich face
 * is appended by the caller. Without a document (the scripted journeys'
 * presentation nodes) the label is also the node's own text, which is what
 * those drivers read and press.
 */
export function choiceButton(label, action, className) {
  const card = button(hasDocument() ? null : label, action, className);
  card.type = 'button';
  if (label) card.setAttribute('aria-label', label);
  return card;
}

function statCell(row) {
  const cell = span(null, `ch-stat${row.best ? ' is-best' : ''}${row.grows ? ' is-grows' : ''}`);
  const bar = span(null, 'ch-bar');
  const fill = span(null, 'ch-bar-fill');
  setVar(fill, '--ch-fill', row.ratio.toFixed(3));
  bar.append(fill);
  cell.append(span(row.stat, 'ch-stat-k'), element('b', String(row.value)), bar);
  cell.setAttribute?.(
    'title',
    `${row.stat} ${row.value}${row.best ? ' · best of the draft' : ''}${row.grows ? ' · grows fast' : ''}`,
  );
  return cell;
}

/** Weapon ranks as glyph marks (the recruit card's row; the roster's hero card too). */
export function weaponRow(marks) {
  const row = span(null, 'ch-weapons');
  for (const mark of marks) {
    const w = span(null, `ch-weapon is-${mark.rank === 'M' ? 'master' : 'prof'}`);
    if (hasDocument()) w.append(weaponGlyph(mark.type, 'ch-weapon-glyph'));
    w.append(span(mark.rank, 'ch-weapon-rank'));
    w.setAttribute('title', mark.label);
    row.append(w);
  }
  return row;
}

function lineNode(line) {
  const node = span(null, `ch-line is-${line.kind}`);
  if (hasDocument() && line.kind === 'skill') node.append(skillGlyph(line.id, 'ch-line-glyph'));
  node.append(element('b', line.name));
  if (line.text) node.append(span(` ${line.text}`, 'ch-line-text'));
  return node;
}

/** A thin cue strip ("Your army lacks a healer"): verdigris, never a command. */
export function cueStrip(text, tone = 'good') {
  const cue = span(null, `ch-cue is-${tone}`);
  cue.append(span(null, 'ch-cue-mark'), span(text, 'ch-cue-text'));
  return cue;
}

/**
 * One candidate card. `content` comes from choiceContent.candidateCards.
 * `label` is the card's accessible name (and its text in the scripted
 * journeys); `seal` adds a price seal, `stamp` a state stamp (Hired).
 */
export function unitChoiceCard({
  scene,
  gameData,
  unit,
  content,
  selected = false,
  onSelect,
  label,
  kicker = '',
  seal = null,
  stamp = '',
  disabled = false,
  interactive = true,
  harnessLabel = '',
}) {
  let card;
  if (interactive) {
    card = choiceButton(harnessLabel || label, onSelect, 'ch-card ch-unit');
    card.setAttribute('aria-pressed', String(Boolean(selected)));
  } else {
    // A card on display (the contract screen): chosen, not a control.
    card = element('div', null, `ch-card ch-unit is-static${selected ? ' is-chosen' : ''}`);
    card.setAttribute('role', 'group');
  }
  card.setAttribute('aria-label', label);
  // Without a document (the scripted journeys' presentation nodes) a card
  // is its labelled button, exactly as those drivers read and press it.
  if (interactive && !hasDocument()) return card;
  card.dataset.choiceCard = content.name;
  if (content.isLord) card.dataset.lord = 'true';
  if (disabled) card.setAttribute('aria-disabled', 'true');
  const plate = span(null, 'ch-plate');

  const head = span(null, 'ch-head');
  const figure = span(null, 'ch-figure');
  const portrait = choicePortrait(scene, gameData, unit);
  if (portrait) figure.append(portrait);
  else figure.classList.add('is-empty');
  const crest = hasDocument() ? crestElement(unit?.className, { className: 'ch-crest' }) : null;
  if (crest) figure.append(crest);
  const sprite = choiceSprite(scene, unit);
  if (sprite) figure.append(sprite);
  head.append(figure);

  const id = span(null, 'ch-id');
  // Kicker: lord, how it moves (infantry is the default, left unsaid) and,
  // for recruits, the per-run temperament. Wraps only between its parts.
  const parts = kicker
    ? [kicker]
    : [
        content.isLord ? 'Lord' : null,
        content.moveType && content.moveType !== 'Infantry' ? content.moveType : null,
        content.temperament,
      ].filter(Boolean);
  if (parts.length) {
    const node = span(null, 'ch-kicker');
    parts.forEach((part, i) => node.append(span(i ? `· ${part}` : part, 'ch-kicker-part')));
    if (content.temperament) node.setAttribute('title', `Temperament · ${content.temperament}`);
    id.append(node);
  }
  id.append(element('strong', content.name, 'ch-name'));
  const epithet = span(content.epithet || '', 'ch-epithet');
  epithet.dataset.epithetHook = 'deeds';
  if (!content.epithet) epithet.hidden = true;
  id.append(epithet);
  id.append(span(content.className, 'ch-class'));
  const hp = span(null, `ch-hp${content.board.hp.best ? ' is-best' : ''}`);
  const hpBar = span(null, 'ch-hp-bar');
  const hpFill = span(null, 'ch-bar-fill');
  setVar(hpFill, '--ch-fill', Math.max(0, Math.min(1, content.board.hp.fill)).toFixed(3));
  hpBar.append(hpFill);
  hp.append(
    span(`Lv ${content.level ?? '?'}`, 'ch-level'),
    span('HP', 'ch-stat-k'),
    element('b', `${content.board.hp.current}/${content.board.hp.max}`),
    hpBar,
  );
  id.append(hp);
  const meta = span(null, 'ch-meta');
  meta.append(weaponRow(content.weapons), span(`MOV ${content.board.mov}`, 'ch-mov'));
  id.append(meta);
  head.append(id);
  plate.append(head);

  const stats = span(null, 'ch-stats');
  for (const row of content.board.stats) stats.append(statCell(row));
  plate.append(stats);

  const lines = fadeScroll(span(null, 'ch-lines'));
  if (content.role) lines.append(span(content.role, 'ch-role'));
  for (const line of content.lines) lines.append(lineNode(line));
  plate.append(lines);
  if (content.cue) plate.append(cueStrip(content.cue.text));
  card.append(plate);
  if (seal) card.append(priceSeal(seal));
  if (stamp) card.append(span(stamp, 'ch-stamp'));
  return card;
}

/**
 * The spoken summary of a candidate card: name, class, level, HP, the
 * stats it leads the draft in, and the roster cue.
 */
export function unitCardLabel(content, suffix = '') {
  const best = [content.board.hp, ...content.board.stats].filter((r) => r.best).map((r) => r.stat);
  return [
    content.name,
    `${content.className} · Lv ${content.level ?? '?'}`,
    `HP ${content.board.hp.current}/${content.board.hp.max}`,
    best.length ? `Best ${best.join(', ')}` : '',
    content.cue?.text || '',
    suffix,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Fit each ceremonial name to its card: shrink (down to `min` px) until no
 * word overflows its box; a single-line name that still does not fit may
 * then wrap. Runs after the display face has loaded and whenever the row
 * resizes. Returns a stop function.
 */
export function fitDraft(root, selector = '.ch-name', { min = 12 } = {}) {
  if (!hasDocument() || !root?.querySelectorAll) return () => {};
  softenContracts(root);
  let frame = 0;
  const fit = () => {
    frame = 0;
    if (!root.isConnected) return;
    for (const node of root.querySelectorAll(selector)) {
      node.style.fontSize = '';
      node.style.whiteSpace = '';
      const start = parseFloat(getComputedStyle(node).fontSize) || 16;
      let size = start;
      let guard = 24;
      while (node.scrollWidth > node.clientWidth + 1 && size > min && guard-- > 0) {
        size -= 1;
        node.style.fontSize = `${size}px`;
      }
      if (node.scrollWidth > node.clientWidth + 1) node.style.whiteSpace = 'normal';
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(fit);
  };
  schedule();
  document.fonts?.ready?.then(schedule).catch(() => {});
  let observer = null;
  if (typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(schedule);
    observer.observe(root);
  }
  return () => {
    observer?.disconnect();
    if (frame) cancelAnimationFrame(frame);
  };
}

/**
 * Show `node` (the chosen blessing's boon, said again in the footer) while the card's `lines`
 * are clipped (`scrollHeight > clientHeight`), re-checked as the card settles (fonts, fitDraft,
 * a turn of the phone), so a boon is never unread. Returns the stop.
 * @param {HTMLElement|null} lines - the card's `.ch-lines`
 * @param {HTMLElement} node
 * @returns {() => void}
 */
export function watchClippedBoon(lines, node) {
  if (!lines) return () => {};
  let stopped = false;
  const sync = () => {
    if (!stopped) node.hidden = !(lines.scrollHeight > lines.clientHeight + 1);
  };
  sync();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(sync);
  let observer = null;
  if (typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(sync);
    observer.observe(lines);
    for (const child of lines.children) observer.observe(child);
  }
  return () => {
    stopped = true;
    observer?.disconnect();
  };
}

/**
 * A blessing as a tarot card (choiceContent.blessingCardContent): the tier numeral burning in
 * the Hollow Sun (a star for an earned blessing), the name, the boon and the cost. The shrine
 * (RunSetupMenu) and the earned pick (EarnedBlessingPick) draw the same card.
 * `terms` (BlessingTerms) explain the price's words: on hover, in the card's spoken label, and
 * on a press-and-hold (`onHold`, while `holdEnabled()`). The caller sets `data-focus`.
 * @param {object} content - blessingCardContent(...)
 * @param {{ selected?: boolean, onSelect?: Function, terms?: Array<{term: string, text: string}>,
 *   onHold?: Function|null, holdEnabled?: Function }} [options]
 */
export function blessingTarotCard(
  content,
  { selected = false, onSelect, terms = [], onHold = null, holdEnabled = () => true } = {},
) {
  const card = choiceButton(content.name, onSelect, 'ch-card ch-tarot');
  card.dataset.tier = content.earned ? 'earned' : String(content.tier);
  card.setAttribute('aria-pressed', String(Boolean(selected)));
  card.setAttribute(
    'aria-label',
    [
      content.name,
      content.tierLabel,
      content.boon,
      content.cost ? `${content.costLabel}: ${content.cost}` : 'No cost',
      ...terms.map((t) => `${t.term}: ${t.text}`),
    ]
      .filter(Boolean)
      .join(' · '),
  );
  const plate = element('span', null, 'ch-plate');
  // The tier numeral burns inside the Hollow Sun; an earned blessing's sun holds a star
  // (a clipped shape, not a glyph: the sun's face, Cinzel, has none).
  const sun = element('span', null, 'ch-sun');
  sun.setAttribute('aria-hidden', 'true');
  const numeral = element('span', content.numeral, 'ch-numeral');
  if (content.mark === 'star') numeral.append(element('span', null, 'ch-star'));
  // A start gift's sun holds its icon (an atlas cell it borrows: a gift has none of its own).
  if (content.mark === 'icon' && content.icon)
    numeral.append(itemIcon(null, { iconId: content.icon, size: 32, socket: false }));
  sun.append(numeral);
  // The boon reads (and scrolls) above; the cost is always in view below.
  const lines = fadeScroll(element('span', null, 'ch-lines'));
  const boon = element('span', null, 'ch-boon');
  boon.append(element('span', 'Boon', 'ch-boon-k'), element('span', content.boon));
  lines.append(boon);
  const cost = element('span', null, `ch-cost${content.cost ? '' : ' is-none'}`);
  // An earned blessing was won, not bought: its foot says so in place of a cost.
  if (content.earned && !content.cost)
    cost.append(
      element('span', 'Earned', 'ch-boon-k'),
      element('span', 'No cost: won, never bought'),
    );
  else
    cost.append(
      element('span', content.costLabel, 'ch-boon-k'),
      element('span', content.cost || 'None: a clean gift'),
    );
  // The shrine's painting behind the numeral and the name (items art: blessing cards);
  // the cost wears a wax seal: crimson with a price, verdigris when the gift is clean.
  const art = content.id ? blessingCardArt(content.id) : null;
  if (art) {
    card.classList.add('has-art');
    plate.append(art);
  }
  cost.prepend(costSeal(!content.cost));
  // Hover reads what the price's words mean; the chosen card spells them out below.
  if (terms.length) cost.title = terms.map((t) => `${t.term}: ${t.text}`).join('\n');
  plate.append(sun, element('strong', content.name, 'ch-tarot-name'), lines, cost);
  card.append(plate);
  if (terms.length && onHold) bindHold(card, onHold, { enabled: holdEnabled });
  return card;
}

/** A gold wax seal with a price: { amount, after, short } */
export function priceSeal({ amount, after = null, short = false }) {
  const seal = span(null, `ch-seal${short ? ' is-short' : ''}`);
  seal.append(element('b', `${amount} G`));
  if (after != null) seal.append(span(`${after} G after`, 'ch-seal-after'));
  return seal;
}

/** How far a scrolling draft under `root` is scrolled (0 when there is none). */
export function draftScrollTop(root) {
  return root?.querySelector?.('.ch-draft')?.scrollTop || 0;
}

/** How far a scrolling draft's edges fade (choice.css, upright phones). */
export const DRAFT_FADE_PX = 28;

/**
 * A draft that scrolls (the upright phone's list, choice.css) is rebuilt on
 * every selection: keep it where the reader left it and bring the chosen card
 * fully into view, clear of the faded edges (a chosen card opens, the one set
 * aside folds). A card taller than the list keeps its top in view. A row that
 * does not scroll (landscape, desktop) is left untouched.
 */
export function keepDraftScroll(row, scrollTop = 0) {
  if (!hasDocument() || !row?.isConnected) return;
  if (row.scrollHeight <= row.clientHeight + 1) return;
  row.scrollTop = scrollTop;
  const chosen = row.querySelector('.ch-card:is([aria-pressed="true"], .is-chosen)');
  if (!chosen) return;
  const view = row.getBoundingClientRect();
  const card = chosen.getBoundingClientRect();
  const fade = DRAFT_FADE_PX;
  if (card.top < view.top + fade) row.scrollTop -= view.top + fade - card.top;
  else if (card.bottom > view.bottom - fade)
    row.scrollTop += Math.min(card.bottom - view.bottom + fade, card.top - view.top - fade);
}

/**
 * The row cards sit in (`count` sizes the columns). Upright it is a list that
 * scrolls; its edges fade while there are more cards that way (choice.css).
 */
export function draftRow(count, className = '') {
  const row = element('div', null, `ch-draft ${className}`.trim());
  row.dataset.count = String(count);
  setVar(row, '--ch-n', count);
  return softList(row);
}

/** Footer: a quiet legend/status on the left, actions on the right. */
export function draftFooter(...actions) {
  const footer = element('div', null, 'ch-footer');
  const lead = element('p', null, 'ch-footer-lead');
  footer.append(lead, ...actions);
  return { footer, lead };
}

/** The legend line: gold marks the draft's best, the chevron the fastest growth. */
export function statLegend() {
  const legend = span(null, 'ch-legend');
  legend.append(
    span(null, 'ch-legend-best'),
    span('Best in draft', 'ch-legend-text'),
    span(null, 'ch-legend-grows'),
    span('Grows fastest', 'ch-legend-text'),
  );
  return legend;
}

/**
 * The confirm beat: the chosen card seals (a short ember flare) before the
 * screen hands off to the join ceremony. Instant under reduced motion.
 */
export function sealChoice(root, card, reduced, done) {
  if (!card || reduced || !hasDocument()) {
    done();
    return;
  }
  root?.classList?.add('is-sealing');
  card.classList.add('is-sworn');
  setTimeout(done, 260);
}
