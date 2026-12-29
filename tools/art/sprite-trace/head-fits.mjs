// Heads drawn smaller than their source (lib/headSize.mjs), by roster source id. Points are in
// the recovered drawing's pixels (the source picture / 6). `by`: the head's size against the
// drawing's; `figure`: the whole figure's, so it keeps its height under a shorter head.
// Promoted figures whose heads are already a fifth of their height are left alone. Pure data.
const box = (x0, y0, x1, y1) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
// prettier-ignore
export const HEAD_FITS = {
  kira_g: {
    by: 0.84, figure: 1.05, chin: [31, 25], behind: box(16, 22, 40, 34),
    dabs: [[61, 31, 'white'], [62, 31, 'ink'], [66, 31, 'ink']],
    outline: [[8, -1], [42, -1], [42, 21], [38.5, 23], [38.5, 32], [35, 32], [35, 24.5], [33, 25.5], [28, 24.5], [27.5, 31], [24.5, 31], [24, 23], [20, 21], [20, 29], [19, 33], [16, 33], [15, 28.5], [8, 28.5]],
  },
  kira_promoted_g: {
    by: 0.88, figure: 1.03, chin: [32, 22], behind: box(20, 19, 40, 30),
    dabs: [[62, 31, 'white'], [63, 31, 'ink']],
    outline: [[13, -1], [42, -1], [42, 19], [36.5, 19.5], [34.5, 22], [30, 22.5], [28, 20.5], [24.5, 20.5], [22.5, 18], [21, 21], [20, 27], [13, 27]],
  },
  voss_g: {
    by: 0.84, chin: [30, 22.5], behind: box(18, 16, 37, 27),
    dabs: [[62, 27, 'ink'], [63, 27, 'white'], [64, 27, 'ink']],
    outline: [[18.5, 2], [36, 2], [36, 9], [35, 15], [34, 19], [33.5, 21], [32, 23.5], [27, 23.5], [25, 21.5], [23, 19.5], [21, 17], [18.5, 15]],
  },
  cael_g: {
    by: 0.83, chin: [36.5, 20.5], behind: box(22, 14, 46, 28),
    dabs: [[60, 32, 'white'], [63, 32, 'ink'], [62, 34, [61, 34]]],
    outline: [[25.5, -1], [42, -1], [43, 10], [43, 12.5], [41.5, 14], [41, 19], [39.5, 20.5], [33, 20.5], [31, 20], [29.5, 17.5], [28, 15.5], [22.5, 15.5], [22.5, 12], [25.5, 9.5]],
  },
  kira__field_marshal: {
    by: 0.78, chin: [25, 25], behind: box(13, 19, 34, 30),
    dabs: [[64, 32, 'white'], [65, 32, 'ink']],
    outline: [[5, -1], [36, -1], [36, 20], [33, 23.5], [31.5, 24.5], [29.5, 25.2], [20, 25.2], [18, 22.5], [15, 22.5], [14, 19], [12, 20], [11, 23], [5, 23]],
  },
  voss__winter_ranger: {
    by: 0.86, figure: 1.04, chin: [34, 25], behind: box(20, 15, 44, 30),
    dabs: [[65, 30, 'white'], [66, 30, 'ink']],
    outline: [[20.5, 0], [44, 0], [44, 12], [42.5, 20], [41, 22], [39, 25.5], [29, 25.5], [27, 23], [25, 20.5], [22.5, 18], [20.5, 15]],
  },
  voss_promoted__winter_ranger: {
    by: 0.88, figure: 1.03, chin: [34, 25], behind: box(16, 15, 44, 30),
    dabs: [[65, 30, 'white'], [66, 30, 'ink']],
    outline: [[17, 1], [44, 1], [44, 17], [42, 23], [38.5, 26], [31, 25.5], [27, 23.5], [24.5, 22], [20, 20.5], [17, 19]],
  },
  cael__old_guard: {
    by: 0.88, figure: 1.03, chin: [50, 25], behind: box(36, 18, 60, 30),
    outline: [[36.5, -1], [60, -1], [60, 19], [56, 21], [55, 25], [47, 25.5], [44, 23.5], [41, 20.5], [39.5, 19], [36.5, 19]],
  },
  edric__ashen_crown: {
    by: 0.83, figure: 1.04, chin: [41, 33], behind: box(24, 27, 52, 42),
    dabs: [[67, 33, 'ink'], [67, 32, 'ink'], [72, 32, 'ink'], [72, 33, 'ink'], [69, 37, [64, 36]], [70, 37, [64, 36]]],
    outline: [[17, -8], [66, -8], [66, 24.5], [58, 26], [52, 26.5], [50.5, 32.4], [33.8, 33.1], [29.5, 29.5], [26.5, 26.5], [17, 26.5]],
  },
};
