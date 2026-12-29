// Draws a Help page's blocks (data/helpContent.js) into its detail card: paragraphs the screen
// wraps, subheadings, bullets, term lists whose descriptions start in one column, and tables.
import './helpBlocks.css';
import { element } from './MenuSurface.js';

/** The block as the player's input reads it (`mobileTerm` / `mobileText` for touch). */
export function helpBlockFor(block, mobile) {
  if (!mobile) return block;
  return {
    ...block,
    text: block.mobileText ?? block.text,
    term: block.mobileTerm ?? block.term,
  };
}

/** A block as one line of plain text, for search. */
export function helpBlockText(block) {
  return [block.term, block.text, ...(block.cells || [])].filter(Boolean).join(' ');
}

/** Append `blocks` to `parent`; neighbouring terms, rows and bullets share one list or table. */
export function appendHelpBlocks(parent, blocks) {
  let group = null;
  let kind = null;
  const open = (name, tag, className) => {
    if (kind !== name) {
      kind = name;
      group = element(tag, null, className);
      parent.append(group);
    }
    return group;
  };
  const tableRow = (cells, tag) => {
    const tr = element('tr');
    for (const cell of cells) tr.append(element(tag, cell));
    return tr;
  };
  for (const block of blocks) {
    if (block.kind === 'term') {
      const list = open('term', 'dl', 're-help-terms');
      list.append(element('dt', block.term), element('dd', block.text));
    } else if (block.kind === 'columns' || block.kind === 'row') {
      const table = open('table', 'table', 're-help-table');
      table.append(tableRow(block.cells, block.kind === 'columns' ? 'th' : 'td'));
    } else if (block.kind === 'item') {
      open('item', 'ul', 're-help-items').append(element('li', block.text));
    } else {
      kind = null;
      parent.append(element(block.kind === 'head' ? 'h4' : 'p', block.text));
    }
  }
}
