// Hand repaints by roster source id (lib/repaint.mjs): `at` and `rows` are in the finished
// sprite's pixels (128 x 128, feet at row 88), after the figure's scale and head size are
// settled, so a change to either moves these too. Pure data.

const EMBERS = {
  m: 'metal #6d6f79',
  M: 'metal #a9acb6',
  w: 'metal #d4d6dc',
  e: 'trim #f0a24a',
  o: 'trim #d2692c',
  r: 'trim #8a3a22',
};

// prettier-ignore
export const REPAINTS = {
  // the portrait's shaved head: a red tail at the back, claw scars, an earring
  boss_warchief_g: {
    colors: {
      K: 'ink #100508',
      A: 'skin #f6ad80', B: 'skin #ea9771', C: 'skin #d87d60', D: 'skin #b96250', E: 'skin #87423b',
      g: 'skin #b98a78', G: 'skin #8c6660', s: 'skin #b3403b',
      R: 'hair #b3313b', r: 'hair #ee5548', q: 'hair #691b2c',
      M: 'trim #e0a860', m: 'trim #a86c3c',
      W: 'eye #f8f6f2', n: 'eye #1c0a0c',
    },
    patches: [
      { at: [58, 9], rows: Array(6).fill('_'.repeat(22)) },
      {
        at: [56, 15],
        rows: [
          '____KK_KK_____________',
          '___KRrKKRK____________',
          '__KKKRRKRrK_KKKKK_____',
          '__KRRKRRRRKKgggCCKK___',
          '_KrrRRKqRRKggBBAAACK__',
          '__KKKRRqqKGgBAAAAABCK_',
          '__KKRRqqKGgCBAsAAAsAK_',
          '_KrRRKKKKGCBAAsAAAsAK_',
          '_KRRKK_KDCCBnnnDADnnK_',
          '_KRKK_KCBDCBEWnnAnnDK_',
          '_KqRK_KBDECCBDEsADEBK_',
          '__KK__KBEDCCBAsABBAAK_',
          '_______KMKDCBAAABDBK__',
          '_______MKmDCBEnnnnDK__',
          '.......KMMKDCnBABDEK__',
          '.......KKKEDCBBEBDK...',
          '........KEKEDCBEDK....',
          '........KEDKEEDDK.....',
          '.........KDDKKKKK.....',
        ],
      },
    ],
  },
  // over his own figure's new colours (recolours.mjs): the iron circlet and the burning hem
  edric__ashen_crown: {
    colors: EMBERS,
    patches: [
      { at: [62, 26], rows: ['.........mMm..', '...mMMwMM..mm.', 'mMM...........'] },
      { at: [50, 68], rows: ['o....', 'eor.r', 'eeo..'] },
      { at: [71, 69], rows: ['ro.r', 'eeoe'] },
      { at: [84, 69], rows: ['r...r.....ro', 'eor.oero.eo_', '....r.oeoe__', '........__..', '........_...'] },
    ],
  },
  edric_promoted__ashen_crown: {
    colors: EMBERS,
    patches: [
      { at: [64, 21], rows: ['........m.M.m.', '....mMMwMMMMMm', 'mMMM..........'] },
      { at: [46, 64], rows: ['.....', 'r.o..', '.eeor.', '....eo.', '.....eo'] },
      { at: [63, 73], rows: ['.r.o.', '..eoe'] },
      { at: [71, 75], rows: ['r.or.o.r.', '.oeoeeo.', '..eeoee.'] },
      { at: [92, 71], rows: ['.r..o.', 'oeroeo.', '......o.', '......eo', '......ee', '.......e'] },
    ],
  },
  // the grey lock he has after his promotion
  voss_promoted_g: {
    colors: { G: 'hair #bdb7b4', g: 'hair #8f8785' },
    patches: [{ at: [60, 17], rows: ['..gGG', 'gGG..'] }],
  },
  // specks of the old hood's outline beside the smaller head
  voss__winter_ranger: {
    colors: {},
    patches: [{ at: [78, 23], rows: ['__', '_.'] }, { at: [74, 30], rows: ['__', '__'] }],
  },
  voss_promoted__winter_ranger: {
    colors: { G: 'hair #bdb7b4', g: 'hair #8f8785' },
    patches: [
      { at: [62, 19], rows: ['..gGG', 'gGG..'] },
      { at: [77, 23], rows: ['_'] },
      { at: [74, 29], rows: ['_', '_'] },
    ],
  },
};
