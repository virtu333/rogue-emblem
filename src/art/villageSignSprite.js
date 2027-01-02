// The sign a village of some kind hangs out on a battle map, painted in code: a gold-rimmed board
// with an anvil, a scroll, a cross or a bow on it. One texel is one world pixel; (0, 0) is the
// sprite's corner. Drawing only: ui/VillageController.js places it.

export const VILLAGE_SIGN_SPRITE = Object.freeze({ width: 15, height: 15 });

const INK = '#1a1220';
const RIM = '#dcae4b';
const LIGHT = '#fbe49a';
const BOARD = '#3b2a3a';

// 9 x 9: '#' the sign's main tone, '+' its light, '-' its shade.
const SIGNS = Object.freeze({
  smith: {
    tones: ['#9fb0c4', '#e6eef6', '#5f6f84'],
    rows: [
      '.........',
      '#++++++++',
      '-######++',
      '..#####--',
      '...###...',
      '...###...',
      '..#####..',
      '.-------.',
      '.........',
    ],
  },
  scholar: {
    tones: ['#dcc89a', '#f8ecc8', '#9c7a4c'],
    rows: [
      '.++++++++',
      '-#++++#--',
      '.#----#..',
      '.#++++#..',
      '.#---+#..',
      '.#++++#..',
      '.#----#..',
      '++++++##-',
      '--------.',
    ],
  },
  healer: {
    tones: ['#63c89a', '#c4f6d8', '#2f7f63'],
    rows: [
      '...+++...',
      '...+#-...',
      '...+#-...',
      '++++#####',
      '+#######-',
      '-----#---',
      '...+#-...',
      '...+#-...',
      '...---...',
    ],
  },
  hunter: {
    tones: ['#b07a4a', '#eaddb6', '#7a4a2a'],
    rows: [
      '.##......',
      '.+.##....',
      '.+..##...',
      '.+...##..',
      '-++++++++',
      '.+...##..',
      '.+..##...',
      '.+.##....',
      '.##......',
    ],
  },
});

/** Paint the sign of `kind` (engine/VillageKinds.js) at the corner of `ctx`. */
export function paintVillageSign(ctx, kind) {
  const sign = SIGNS[kind];
  if (!sign) return;
  const box = (color, x, y, w, h) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  box(INK, 1, 0, 13, 15);
  box(INK, 0, 1, 15, 13);
  box(RIM, 1, 1, 13, 13);
  box(LIGHT, 1, 1, 12, 1);
  box(BOARD, 2, 2, 11, 11);
  const tone = { '#': sign.tones[0], '+': sign.tones[1], '-': sign.tones[2] };
  sign.rows.forEach((row, y) =>
    [...row].forEach((mark, x) => tone[mark] && box(tone[mark], x + 3, y + 3, 1, 1)),
  );
}
