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
  cael__old_guard: {
    by: 0.88, figure: 1.03, chin: [50, 25], behind: box(36, 18, 60, 30),
    outline: [[36.5, -1], [60, -1], [60, 19], [56, 21], [55, 25], [47, 25.5], [44, 23.5], [41, 20.5], [39.5, 19], [36.5, 19]],
  },
};

// Heads taken from another drawing of the same person (lib/headSize.mjs wearHead), in the finished
// sprites' pixels. Voss keeps the bodies he had, drawn in the same hand as everyone else's, and
// wears the face drawn from his portraits (owner, 2026-12-29: the new sprites "look too polished
// compared to our existing sprites").
const VOSS_HEAD = [
  [55.5, 12],
  [77, 12],
  [77, 25],
  [74, 26],
  [74, 31],
  [70, 33],
  [66, 33],
  [64, 31.5],
  [62, 30],
  [58, 30],
  [55.5, 28.5],
];
// prettier-ignore
export const HEADS_FROM = {
  voss_g: {
    from: 'voss_face', outline: VOSS_HEAD, by: [-5, 2], behind: box(50, 27, 72, 40),
    old: [[53, 14], [70.9, 14], [70.9, 23.5], [69, 24], [69, 33], [67, 35], [64, 35], [61.9, 34], [60, 33], [59, 32], [57, 31], [56, 30], [55.9, 28], [53, 27.9]],
  },
  voss_promoted_g: {
    from: 'voss_face', outline: VOSS_HEAD, by: [-3, 1], behind: box(56, 25, 74, 40),
    old: [[57, 17], [73, 17], [73, 26], [70.9, 26.5], [70, 28], [69.9, 30], [69, 32], [63, 32], [61.9, 30], [60, 29], [59.9, 28], [57, 27.9]],
  },
  voss__winter_ranger: {
    from: 'voss_face', outline: VOSS_HEAD, by: [0, 3], behind: box(55, 33, 79, 43),
    old: [[57.5, 15], [77, 15], [77, 29.5], [74.5, 30.5], [73.5, 33], [72.5, 35], [70.5, 38], [67, 37], [65, 35.5], [62, 33.5], [60.5, 31.5], [59.5, 29.5], [57.5, 29.5]],
  },
  voss_promoted__winter_ranger: {
    from: 'voss_face', outline: VOSS_HEAD, by: [-1, 3], behind: box(55, 33, 79, 43),
    old: [[55.5, 15], [75, 15], [76, 28], [74, 29.5], [73, 32.5], [71, 36.5], [66.5, 36.5], [63.5, 35], [60.5, 33.5], [60, 30], [59, 28.5], [55.5, 28.5]],
  },
};
