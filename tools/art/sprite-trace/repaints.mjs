// Hand repaints by roster source id (lib/repaint.mjs): `at` and `rows` are in the finished
// sprite's pixels (128 x 128, feet at row 88), after the figure's scale and head size are
// settled, so a change to either moves these too. Pure data.

const VOSS = {
  K: 'ink #100d16',
  j: 'hair #2a1d20',
  h: 'hair #3e2d2b',
  H: 'hair #584034',
  i: 'hair #7e5c40',
  A: 'skin #e8a67a',
  B: 'skin #d68f68',
  C: 'skin #c07c5a',
  D: 'skin #96604a',
  E: 'skin #5a3630',
  s: 'skin #b37c62', // stubble
  t: 'skin #8f6450',
  W: 'eye #f8f6f2',
  e: 'eye #2a1c22',
  w: 'hair #a29c94', // his grey streak
  v: 'hair #77706c',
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
  // about thirty-five in his portrait: brown hair swept back, stubble rather than a beard
  voss_g: {
    colors: VOSS,
    patches: [
      {
        at: [55, 18],
        rows: [
          '_____KKKKKKK____',
          '___KKhHiHHhhK___',
          '__KhHiHHiHhHhK__',
          '_KhHiHHhHHihHhK_',
          'KjHhHhHHhjHhhjK.',
          'KhhHhhHjjAAjhhK.',
          'KjhhjHjAjAAAjhK.',
          'KhjhjhjAAAAACjK.',
          'KjhjCjEEEAEEEjK.',
          'KjhDCjDWeAAeDK..',
          'KjhjDhACAAABDK..',
          'KhjjjtACACBBsK..',
          'KhhKjtsBsttssK..',
          'KjhKKttsEEEsK...',
          '.KjKKDttssttK...',
          '..K..KDtttKK....',
          '......KDDDK.....',
        ],
      },
    ],
  },
  // the same man with his grey streak
  voss_promoted_g: {
    colors: VOSS,
    patches: [
      {
        at: [57, 17],
        rows: [
          '_____KKKKKKK____',
          '___KKhHiHHhhK___',
          '__KhHiHHiHhHhK__',
          '_KhHiHvwHHihHhK_',
          'KjHhwvwHhjHhhjK_',
          'KhhvwhHjjAAjhhK_',
          'KjvwjHjAjAAAjhK_',
          'KhjhjhjAAAAACjK_',
          'KjhjCjEEEAEEEjK.',
          'KjhDCjDWeAAeDK..',
          'KjhjDhACAAABDK..',
          'KhjjjtACACBBsK..',
          'KhhKjtsBsttssK..',
          'KjhKKttsEEEsK...',
          '.KjKKDttssttK...',
          '..K..KDtttKK....',
          '......KDDDK.....',
        ],
      },
    ],
  },
  // in his outfits too
  voss__winter_ranger: {
    colors: VOSS,
    patches: [
      {
        at: [58, 21],
        rows: [
          '_____KKKKKKK____',
          '___KKhHiHHhhK___',
          '__KhHiHHiHhHhK__',
          '_KhHiHHhHHihHhK_',
          'KjHhHhHHhjHhhjK_',
          'KhhHhhHjjAAjhhK_',
          'KjhhjHjAjAAAjhK_',
          'KhjhjhjAAAAACjK_',
          'KjhjCjEEEAEEEjK.',
          'KjhDCjDWeAAeDK..',
          'KjhjDhACAAABDK..',
          'KhjjjtACACBBsK..',
          'KhhKjtsBsttssK..',
          'KjhKKttsEEEsK...',
          '.KjKKDttssttK...',
          '..K..KDtttKK....',
          '......KDDDK.....',
        ],
      },
    ],
  },
  // under the hood, his face alone
  voss_promoted__winter_ranger: {
    colors: VOSS,
    patches: [
      {
        at: [62, 26],
        rows: [
          'jhjAAAAAjj',
          'jhjAAAAACj',
          'jjAAAAAACj',
          'jCEEEAEEEj',
          'jCDWeAAeDj',
          'jCAAAAAACj',
          'jDACAABBsj',
          'jDtsBsttsK',
          'KjtsEEEEtK',
          '.KDtssstK.',
          '..KDtttK..',
          '...KDDK...',
        ],
      },
    ],
  },
  // the cloak's back edge, whole from shoulder to hem, so it trails in one piece
  edric__ashen_crown: {
    colors: { c: 'sub #393939' },
    patches: [
      { at: [50, 53], rows: ['c'] },
      { at: [49, 56], rows: ['c'] },
      { at: [48, 59], rows: ['c'] },
      { at: [49, 60], rows: ['c'] },
      { at: [47, 67], rows: ['c'] },
    ],
  },
};
