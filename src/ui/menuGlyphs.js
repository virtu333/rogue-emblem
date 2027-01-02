// Menu glyphs: small pixel pictures beside a menu action's name ("Forged in code", as the
// item icons are). Each is a 12x12 map drawn in three tones of bronze, lit from the upper
// left: `l` light, `g` the body, `s` shade, `.` nothing. Bronze, never bright gold: a glyph
// is decoration, and gold means the player's own choices (reliquary.css).
//
// menuGlyph(name) returns an aria-hidden inline SVG (one <rect> per run of a tone on a row,
// crisp edges, 24px by default in CSS: `.mg-glyph`). The action's own text names it.

const GLYPHS = Object.freeze({
  // Settings: a gear.
  gear: [
    '....llgg....',
    '..l.lggg.g..',
    '.lllggggggs.',
    '..lgg..ggs..',
    'llgg....ggss',
    'lgg......gss',
    'lgg......gss',
    'lggg....ggss',
    '..ggg..ggs..',
    '.ggggggggss.',
    '..g.gsss.s..',
    '....ssss....',
  ],
  // More Info: a question in a ring.
  help: [
    '...llllgg...',
    '..lgg..ggs..',
    '.lg..lll.gs.',
    'lg..l..sl.gs',
    'lg.....sl.gs',
    'lg....ss..gs',
    'lg...ls...gs',
    'lg...ls...gs',
    'lg........gs',
    '.lg..ls..gs.',
    '..gg....ss..',
    '...ggssss...',
  ],
  // Compendium: an open book.
  book: [
    '............',
    '.lll....lll.',
    'lgggl..lgggs',
    'lgllgllgllgs',
    'lggggllgggs.',
    'lgllgllgllgs',
    'lggggllggggs',
    'lgllgllgllgs',
    'lggggllggggs',
    'lggggllggggs',
    '.sssgllgsss.',
    '....ssss....',
  ],
  // View Campaign Map: a compass star.
  compass: [
    '.....ls.....',
    '.....ls.....',
    '....llss....',
    '....llss....',
    '...lllsss...',
    'llllllgggggg',
    'ssssssssssss',
    '...lllsss...',
    '....llss....',
    '....llss....',
    '.....ls.....',
    '.....ls.....',
  ],
  // Save & Return to Title: a door and the way out.
  door: [
    '.llllgg.....',
    '.lgggggs....',
    '.lg...gs....',
    '.lg...gs....',
    '.lg...gs..l.',
    '.lg.l.gslllg',
    '.lg...gs..g.',
    '.lg...gs....',
    '.lg...gs....',
    '.lg...gs....',
    '.lgggggs....',
    '.ssssss.....',
  ],
  // Achievements: a two-handled cup.
  cup: [
    '............',
    '..llllllll..',
    'll.lgggggs.s',
    'l..lgggggs.s',
    'l..lgggggs.s',
    '.l.lgggggss.',
    '..llgggggs..',
    '....lggs....',
    '.....gs.....',
    '.....gs.....',
    '...lllgss...',
    '..lggggggs..',
  ],
  // An arena tier: two blades crossed.
  blades: [
    'ls........ls',
    'lgs......lgs',
    '.lgs....lgs.',
    '..lgs..lgs..',
    '...lgslgs...',
    '....lggs....',
    '....lggs....',
    '.s.lgslgs.s.',
    '.sggs..lggs.',
    '..ss....ss..',
    '.gs.s..s.gs.',
    'gs........gs',
  ],
  // Back to Map: an arrow home.
  back: [
    '............',
    '....l.......',
    '...lg.......',
    '..lgg.......',
    '.lggggggggs.',
    'lgggggggggs.',
    '.sggssssss..',
    '..sgs.......',
    '...ss.......',
    '....s.......',
    '............',
    '............',
  ],
  // Skip or leave the prologue: on past it.
  skip: [
    '............',
    '.l....l.....',
    '.lg...lg..ls',
    '.lgg..lgg.ls',
    '.lggg.lgggls',
    '.lgggglggggs',
    '.lggggslgggs',
    '.lgggsslggss',
    '.lggs.lggs.s',
    '.lgs..lgs..s',
    '.ls...ls....',
    '............',
  ],
  // Vision: an open eye.
  eye: [
    '............',
    '............',
    '............',
    '...lllggg...',
    '.llg....ggs.',
    'lg...ll...gs',
    'lg..lgss..gs',
    '.gg..ss..gs.',
    '...ggssss...',
    '............',
    '............',
    '............',
  ],
  // No Vision left: the same eye, closed.
  eyeShut: [
    '............',
    '............',
    '............',
    '............',
    '............',
    'l..........s',
    '.gg......gs.',
    '..gggggggs..',
    '.g..g..g..s.',
    '....s..s....',
    '............',
    '............',
  ],
  // Redraw road: a quill over a dotted road.
  quill: [
    '.........lll',
    '........lggs',
    '.......lggs.',
    '......lggs..',
    '.....lggs...',
    '....lggs....',
    '...lgss.....',
    '...gs.......',
    '..s.........',
    '............',
    'l.ll.ll.ll.l',
    '............',
  ],
  // The battle's objective: a banner on its pole.
  banner: [
    '............',
    '..lgggg.....',
    '..lggggggg..',
    '..lgssgggg..',
    '..lgssssgg..',
    '..lsssssss..',
    '..l...ssss..',
    '..l.........',
    '..l.........',
    '..g.........',
    '..g.........',
    '..s.........',
  ],
  // The commander: a crown.
  crown: [
    '............',
    '.....l......',
    '.....g......',
    'l...lgg...l.',
    'lg..lgg..lg.',
    'lgg.lggs.lgs',
    'lgggllggsggs',
    'lgglgggsgggs',
    'lggggggggggs',
    '.sssssssss..',
    '.lgggggggs..',
    '.sssssssss..',
  ],
  // Valor: a gilt medal under a crimson ribbon.
  valor: [
    '..rRr..rRr..',
    '..rRr..rRr..',
    '...rRrrRd...',
    '...dRrrRd...',
    '....dRRd....',
    '....yooo....',
    '...yooooo...',
    '..yoo.yoob..',
    '..yooyyoob..',
    '..oooyooob..',
    '...oooobb...',
    '....obbb....',
  ],
  // The run's gold: coins in a stack, one more behind.
  coins: [
    '............',
    '......yyyy..',
    '.....yoooob.',
    '.....byoobb.',
    '.yyyyobbbbb.',
    'yyooooboooo.',
    'byyooobbbbb.',
    'obbbbbboooo.',
    'yyoooobbbbb.',
    'obbbbbboooo.',
    'yyoooobbbbb.',
    '.bbbbbb.....',
  ],
  // Supply: a crate bound in verdigris.
  supply: [
    '............',
    '.tttttttttv.',
    '.tvvvvvvvvV.',
    '.VVVVVVVVVk.',
    '.tV.vvvv.Vk.',
    '.tvV.vv.VVk.',
    '.tvvV..VvVk.',
    '.tvvV..VvVk.',
    '.tvV.vv.VVk.',
    '.tV.vvvv.Vk.',
    '.VVVVVVVVVk.',
    '.kkkkkkkkkk.',
  ],
});

export const MENU_GLYPH_NAMES = Object.freeze(Object.keys(GLYPHS));

// The bronze three, and money's own colours (purse.css): money is a thing, so it
// keeps its colours where a menu action's picture stays bronze.
const TONES = Object.freeze(
  Object.fromEntries([...'lgsrRdyobtvVk'].map((tone) => [tone, `mg-${tone}`])),
);

/**
 * One glyph's runs: [{ x, y, w, tone }], a rect per run of one tone on a row. Pure, so a
 * test can read a glyph without a DOM. Null for an unknown name.
 */
export function menuGlyphRuns(name) {
  const rows = GLYPHS[name];
  if (!rows) return null;
  const runs = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const tone = row[x];
      let w = 1;
      while (x + w < row.length && row[x + w] === tone) w += 1;
      if (TONES[tone]) runs.push({ x, y, w, tone });
      x += w;
    }
  });
  return runs;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** An aria-hidden SVG of the named glyph (class `mg-glyph mg-<name>`), or null. */
export function menuGlyph(name, className = '') {
  const runs = menuGlyphRuns(name);
  if (!runs || typeof globalThis.document?.createElementNS !== 'function') return null;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 12 12');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('class', ['mg-glyph', `mg-${name}`, className].filter(Boolean).join(' '));
  for (const run of runs) {
    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', String(run.x));
    rect.setAttribute('y', String(run.y));
    rect.setAttribute('width', String(run.w));
    rect.setAttribute('height', '1');
    rect.setAttribute('class', TONES[run.tone]);
    svg.append(rect);
  }
  return svg;
}
