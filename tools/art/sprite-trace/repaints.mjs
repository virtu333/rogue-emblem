// Hand repaints by roster source id (lib/repaint.mjs): `at` and `rows` are in the finished
// sprite's pixels (128 x 128, feet at row 88), after the figure's scale and head size are
// settled, so a change to either moves these too. Pure data.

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
};
