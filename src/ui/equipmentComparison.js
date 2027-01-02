import { accessoryStatEffects } from '../engine/GeminiRing.js';
import { staffRunOptions } from '../engine/StaffBlessings.js';
import { getStaticCombatStats, getStaffMaxUses } from '../engine/Combat.js';
import { element } from './MenuSurface.js';

// "Crit 5 → 35" wraps as a unit (no-break spaces), so a narrow card never
// strands the arrow; only the " · " between parts breaks.
const change = (label, from, to) => `${label}\u00a0${from}\u00a0→\u00a0${to}`;

/**
 * What equipping `item` in place of `before` changes for `unit`, one row per
 * stat: `{ id, label, from, to, delta, better }`. Attack and Attack speed always
 * lead (they answer "is it stronger?"); Hit, Crit and Range follow only when
 * they differ. Number rows carry `delta` (new minus old) and `better` (true,
 * false, or null when equal); Range is a trade-off the player weighs, so its
 * `better` stays null. Weapon arts and rules are never rows: the item's own card
 * says them in full, and a list of names has no before and after to weigh.
 * Shared by the shop, the reward screen and the roster, so they never disagree
 * about an upgrade.
 */
export function weaponComparisonRows(unit, item, before = unit?.weapon) {
  if (!unit || !item) return [];
  const old = getStaticCombatStats(unit, before),
    next = getStaticCombatStats(unit, item);
  const number = (id, label, from, to) => ({
    id,
    label,
    from,
    to,
    delta: to - from,
    better: to === from ? null : to > from,
  });
  const rows = [
    number('atk', 'Attack', old.atk, next.atk),
    number('as', 'Attack speed', old.as, next.as),
  ];
  if (old.hit !== next.hit) rows.push(number('hit', 'Hit', old.hit, next.hit));
  if (old.crit !== next.crit) rows.push(number('crit', 'Crit', old.crit, next.crit));
  if (before?.range != null && item.range != null && String(before.range) !== String(item.range))
    rows.push({
      id: 'range',
      label: 'Range',
      from: String(before.range),
      to: String(item.range),
      delta: null,
      better: null,
    });
  return rows;
}

/** The same rows as short "Label old → new" parts, for one-line screens. */
export function weaponComparisonParts(unit, item, before = unit?.weapon) {
  return weaponComparisonRows(unit, item, before).map((row) => change(row.label, row.from, row.to));
}

/** A staff's uses in this unit's hands, with the run's blessing uses (Saint's Reserve). */
export function staffUsesFor(unit, item, run) {
  return getStaffMaxUses(item, unit, staffRunOptions(run, unit));
}

/**
 * The line `equipmentComparison` says, in pieces `{ text, better }` (`better` true is a gain,
 * false a loss, null neither) so a screen can colour each change. Joined, they are the string.
 */
export function equipmentComparisonSegments(unit, item, before = unit?.weapon, options = {}) {
  if (!unit || !item) return [];
  if (item.type === 'Staff')
    return [
      {
        text: `${staffUsesFor(unit, item, options.run)} uses per map for ${unit.name} · Uses refresh each battle`,
        better: null,
      },
    ];
  if (item.might == null) return [];
  const rows = weaponComparisonRows(unit, item, before);
  const segments = [{ text: 'If equipped: ', better: null }];
  rows.forEach((row, i) => {
    if (i) segments.push({ text: ' · ', better: null });
    segments.push({ text: change(row.label, row.from, row.to), better: row.better });
  });
  return segments;
}

export function equipmentComparison(unit, item, before = unit?.weapon, options = {}) {
  return equipmentComparisonSegments(unit, item, before, { ...options, run: options.run })
    .map((segment) => segment.text)
    .join('');
}

/**
 * Segments as DOM (one inline span): a gain is `cmp-up` (green), a loss `cmp-down` (red). The arrows and signs
 * stay in the text, so colour is never the only cue.
 */
export function comparisonFragment(segments) {
  const line = element('span');
  for (const { text, better } of segments) {
    if (better == null) line.append(text);
    else line.append(element('span', text, better ? 'cmp-up' : 'cmp-down'));
  }
  return line;
}

/**
 * A row's facts as stacked lines (one block span each, empty ones dropped), so a weapon row
 * reads stats / forges / a note rather than one run-on sentence. `tone: 'note'` marks a line
 * the player should not miss (choice.css `.row-line--note`); `node` puts a built line in place
 * of `text` (a coloured comparison).
 */
export function stackedLines(lines) {
  const stack = element('span', null, 'row-lines');
  for (const line of lines) {
    const entry = typeof line === 'string' ? { text: line } : line;
    const content = entry?.node || entry?.text;
    if (!content) continue;
    stack.append(
      element('span', content, entry.tone === 'note' ? 'row-line row-line--note' : 'row-line'),
    );
  }
  return stack;
}

/**
 * Before → after, one small table per subject (itemDecisionText.forgeChangeSections), side by side
 * where the panel is wide enough: label, the value now, and the value after when it changes,
 * green for a gain and red for a loss. The arrow and both numbers stay in the text, so colour is
 * never the only cue.
 */
export function changeTable(sections) {
  const table = element('div', null, 'change-table');
  for (const { title, rows } of sections || []) {
    const section = element('div', null, 'change-section');
    section.append(element('span', title, 'change-head'));
    for (const { label, before, after, better } of rows) {
      const changed = before !== after;
      const tone = !changed || better == null ? '' : better ? ' cmp-up' : ' cmp-down';
      section.append(
        element('span', label, 'change-label'),
        element('span', String(before), 'change-before'),
        element('span', changed ? `→ ${after}` : '', `change-after${tone}`),
      );
    }
    table.append(section);
  }
  return table;
}

/** The same rows on one line, "Forges 15/15 · Awake 2 → 3", each change in its colour. */
export function changeLine(rows) {
  return comparisonFragment(
    (rows || []).flatMap(({ label, before, after, better }, i) => [
      ...(i ? [{ text: ' · ', better: null }] : []),
      before === after
        ? { text: `${label} ${before}`, better: null }
        : { text: `${label} ${before} → ${after}`, better },
    ]),
  );
}

/**
 * What putting an accessory on does to a unit's numbers, the one it takes off counted:
 * "RES 3 → 5 · MOV 5 → 4". Empty when no number moves (a ring that only acts in battle).
 */
export function accessoryChangeText(unit, item) {
  const next = accessoryStatEffects(item);
  const old = accessoryStatEffects(unit?.accessory);
  return Object.keys({ ...next, ...old })
    .map((stat) => {
      const delta = (Number(next[stat]) || 0) - (Number(old[stat]) || 0);
      if (!delta) return null;
      const now = Number(unit?.stats?.[stat] ?? (stat === 'MOV' ? unit?.mov : 0)) || 0;
      return `${stat} ${now} → ${now + delta}`;
    })
    .filter(Boolean)
    .join(' · ');
}
