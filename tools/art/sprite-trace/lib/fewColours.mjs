// One small palette per drawing. A generated drawing holds hundreds of near-identical tones
// and a reduction makes more; a pixel artist would use a few dozen. Gathering them removes
// the last of the grain, and an atlas of few colours packs far smaller. Pure, deterministic.

/** Split the colours at the middle of their widest axis until there are `k` groups. */
function medianCut(points, k) {
  const boxes = [points];
  while (boxes.length < k) {
    let pick = -1,
      best = 0,
      axis = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      for (let c = 0; c < 3; c++) {
        let lo = Infinity,
          hi = -Infinity;
        for (const p of box) {
          if (p[c] < lo) lo = p[c];
          if (p[c] > hi) hi = p[c];
        }
        // wide and full boxes first: a broad fold deserves its steps, one odd pixel does not
        const score = (hi - lo) * Math.sqrt(box.length);
        if (score > best) [best, pick, axis] = [score, i, c];
      }
    });
    if (pick < 0) break;
    const box = boxes[pick].sort((a, b) => a[axis] - b[axis]);
    boxes.splice(pick, 1, box.slice(0, box.length >> 1), box.slice(box.length >> 1));
  }
  return boxes;
}

const mean = (box) => [0, 1, 2].map((c) => box.reduce((a, p) => a + p[c], 0) / box.length);

/** Move every pixel's own colour (`sp.lab`) to the nearest of at most `k` colours. */
export function fewColours(sp, k = 64, passes = 4) {
  const at = [];
  for (let i = 0; i < sp.w * sp.h; i++)
    if (sp.slot[i] && Number.isFinite(sp.lab[i * 3])) at.push(i);
  if (at.length <= k) return sp;
  const points = at.map((i) => [sp.lab[i * 3], sp.lab[i * 3 + 1], sp.lab[i * 3 + 2]]);
  let centres = medianCut(points.slice(), k).map(mean);
  let nearest = [];
  for (let pass = 0; pass <= passes; pass++) {
    const groups = centres.map(() => []);
    nearest = points.map((p) => {
      let best = 0,
        d = Infinity;
      for (let c = 0; c < centres.length; c++) {
        const q = centres[c];
        const e = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
        if (e < d) [d, best] = [e, c];
      }
      groups[best].push(p);
      return best;
    });
    if (pass < passes) centres = centres.map((c, i) => (groups[i].length ? mean(groups[i]) : c));
  }
  at.forEach((i, j) => sp.lab.set(centres[nearest[j]], i * 3));
  return sp;
}
