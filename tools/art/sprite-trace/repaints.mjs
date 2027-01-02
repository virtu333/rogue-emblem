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
const EDRIC_EYES = { W: 'armor #fefdfd', n: 'eye #020004', b: 'eye #472e23', F: 'skin #f8daa4' };
export const REPAINTS = {
  // the portrait's shaved head: a red tail at the back, claw scars, an earring
  boss_warchief_g: {
    colors: {
      K: 'ink #100508',
      A: 'skin #f6ad80',
      B: 'skin #ea9771',
      C: 'skin #d87d60',
      D: 'skin #b96250',
      E: 'skin #87423b',
      g: 'skin #b98a78',
      G: 'skin #8c6660',
      s: 'skin #b3403b',
      R: 'hair #b3313b',
      r: 'hair #ee5548',
      q: 'hair #691b2c',
      M: 'trim #e0a860',
      m: 'trim #a86c3c',
      W: 'eye #f8f6f2',
      n: 'eye #1c0a0c',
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
  // the portrait's visored helmet and weathered face, turned the way he rides
  boss_iron_captain_g: {
    colors: {
      K: 'ink #100508',
      W: 'armor #dfe0e6',
      w: 'armor #b4b6c2',
      b: 'armor #8b8d9c',
      s: 'armor #646676',
      d: 'armor #3f4050',
      G: 'trim #e0b860',
      g: 'trim #a07030',
      F: 'skin #f0a880',
      T: 'skin #dd8c68',
      S: 'skin #b0604a',
      D: 'skin #8a4438',
      m: 'skin #5a2826',
      n: 'eye #1c0a0c',
    },
    patches: [
      {
        at: [60, 12],
        rows: [
          '.....KKKK....',
          '...KKbwwbKK..',
          '..KsbWWwbsdK.',
          '..KsbwwbbssK.',
          '.KdsbbbwwWWbK',
          '.KGgsbKKKKKK.',
          '.KdGsdSDSSDK.',
          '.KddsbSnFnTK.',
          '..KdsbTFTFFK.',
          '....KsSTmmK..',
          '....KKKSTSK..',
        ],
      },
    ],
  },
  // the portrait's swept-back grey hair, straight brows and long stern face
  boss_knight_commander_g: {
    colors: {
      K: 'ink #100508',
      H: 'hair #aeb0c0',
      h: 'hair #7c7e92',
      d: 'hair #4a4c62',
      F: 'skin #f8cca4',
      T: 'skin #e4aa84',
      S: 'skin #c08466',
      D: 'skin #8e5a4a',
      m: 'skin #7c443c',
      b: 'hair #3c3c50',
      n: 'eye #1c0a0c',
      c: 'sub #35322f',
      y: 'trim #e8a83c',
      Y: 'trim #ffe07a',
    },
    patches: [
      {
        at: [60, 12],
        rows: [
          '.....KKKK...',
          '...KKHHhHKK.',
          '..KhHhHHhHhK',
          '..KdHhhHhdHK',
          '.KdhhdhhFdFK',
          '.KdhdTFFFFFK',
          '.KdhdTbbFbbK',
          '..KdSTFnFnTK',
          '..KKDTFFFTK.',
          '....KSTmmTK.',
          '....KDSTTSK.',
        ],
      },
      // the gold cross on his tabard
      { at: [64, 28], rows: ['ccccccc', 'cccyccc', 'cyyYyyc', 'cccYccc', 'cccyccc', 'ccccccc'] },
      // the gap between pennant and shaft, so a swing takes them away together
      { at: [49, 24], rows: ['c', 'c'] },
    ],
  },
  // the portrait's pale scarred face between two long locks, the rest tied back
  boss_blade_lord_g: {
    colors: {
      K: 'ink #120c18',
      H: 'hair #72708a',
      h: 'hair #4c4a5c',
      d: 'hair #2e2a38',
      F: 'skin #f6d4b0',
      T: 'skin #dcae88',
      S: 'skin #b08064',
      m: 'skin #a8705c',
      W: 'eye #f4f0ec',
      n: 'eye #1c0a0c',
    },
    patches: [
      {
        at: [57, 14],
        rows: [
          '....KKKKKK....',
          '...KhHHHHhKK..',
          '..KhHHHHHhhdK.',
          '..KHHhhHhhhdK.',
          '..KHhhdhHFFhK.',
          'KKKhhdhHFFFTdK',
          'KHKhdThTnnFndK',
          'KhKddThFWnFndK',
          'KhdKdShFFFTFdK',
          '.KhKKShTFFFSdK',
          '.K...KhSFmmTK.',
          '......hKTFTKK.',
        ],
      },
    ],
  },
  // the portrait's white streak, red eye and cracked cheek, turned the way he faces
  boss_the_lieutenant_g: {
    colors: {
      K: 'ink #120c18',
      H: 'hair #72727f',
      h: 'hair #3e3b4a',
      d: 'hair #221e2b',
      W: 'hair #fdf4ef',
      F: 'skin #f0c6a8',
      T: 'skin #d9a488',
      S: 'skin #a8725e',
      m: 'skin #9c5c4e',
      r: 'skin #c0393f',
      R: 'eye #e8202f',
      n: 'eye #1c0a0c',
    },
    patches: [
      {
        at: [61, 14],
        rows: [
          '.....KK.KKK......',
          '..KKKhdKhWWKKK...',
          '.KhhdHhdWWhWhdK..',
          '..KhHhdWWhWWWhK..',
          '.KhHhdhWWhdhWWdK.',
          'KhdhhdhWhdhhdWhK.',
          '.KhhdhdSTFFhhWdK.',
          '.KhdhdSrFFFFhWdKK',
          'KhhdTSTrnnFnhhdK.',
          'KdKdhTSrFRnFnKhK.',
          '.KhdhKTrFFTFKdK..',
          '.KhhdKSrTFFTKKK..',
          'KhdKhdKSTFmmK....',
          'KKKhdK.K.KKK.....',
          '..KKK............',
        ],
      },
    ],
  },
  // the drawing's own eyes, which a small change of size blurs (size-fits.mjs, 2027-01-02)
  sera: {
    colors: {
      r: 'main #87222a',
      F: 'skin #fcd8a9',
      f: 'skin #f9bb8c',
      T: 'skin #d77d59',
      W: 'skin #fff3cb',
      S: 'skin #6a1623',
      e: 'eye #4e1b28',
      n: 'eye #080004',
      b: 'eye #664430',
      K: 'ink #080004',
    },
    patches: [
      {
        at: [62, 37],
        rows: ['.eTFT..', 'eTFFnK.', 'ennFFnK', 'TWnFFbK', 'FFFFFfK', 'FFFFFK.'],
      },
    ],
  },
  edric_promoted_s: {
    colors: EDRIC_EYES,
    patches: [{ at: [69, 30], rows: ['WnbFFnW', 'WbFFFFW'] }],
  },
  hero_a: {
    colors: {
      F: 'skin #f3d1b2',
      T: 'skin #e6b088',
      S: 'skin #cd8b68',
      D: 'skin #a7644e',
      W: 'armor #fffff8',
      k: 'armor #1f0e0f',
      n: 'eye #010007',
      h: 'hair #86592f',
      g: 'leather #59565f',
    },
    patches: [{ at: [63, 30], rows: ['...nDTn', 'nkWnhFT', 'SDSFgSF', 'STFFFFF'] }],
  },
  // over his own figure's new colours (recolours.mjs): the iron circlet and the burning hem
  edric__ashen_crown: {
    colors: EMBERS,
    patches: [
      { at: [62, 26], rows: ['.........mMm..', '...mMMwMM..mm.', 'mMM...........'] },
      { at: [50, 68], rows: ['o....', 'eor.r', 'eeo..'] },
      { at: [71, 69], rows: ['ro.r', 'eeoe'] },
      {
        at: [84, 69],
        rows: ['r...r.....ro', 'eor.oero.eo_', '....r.oeoe__', '........__..', '........_...'],
      },
    ],
  },
  edric_promoted__ashen_crown: {
    colors: { ...EMBERS, ...EDRIC_EYES },
    patches: [
      { at: [69, 30], rows: ['WnbFFnW', 'WbFFFFW'] },
      { at: [64, 26], rows: ['.......m.M.m.', '...mMMwMMMMm.', 'mMMM.........'] },
      { at: [47, 65], rows: ['.....', 'r.o..', '.eeor.', '....eo.', '.....eo'] },
      { at: [63, 74], rows: ['.r.o.', '..eoe'] },
      { at: [71, 76], rows: ['r.or.o.r.', '.oeoeeo.', '..eeoee.'] },
      { at: [90, 72], rows: ['.r..o.', 'oeroeo.', '......o.', '......eo', '......ee', '.......e'] },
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
    patches: [
      { at: [78, 23], rows: ['__', '_.'] },
      { at: [74, 30], rows: ['__', '__'] },
    ],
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
