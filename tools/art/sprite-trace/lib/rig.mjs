// The pose rig of a traced sprite: what the game needs to pose a body it already has the
// pixels of (src/art/spriteRig). One record per source drawing: its weapon's pixels, the
// hand and the tip, the waist it bends at, a rider's mount (which keeps still), the rows
// whose back edge is loose cloth, and where the legs part. No colours: every person,
// faction and outfit cut from one drawing shares its record. Pure.
import { anatomy, weaponOf } from './motion.mjs';
import { SLOT, WEAPON_SLOTS } from './slots.mjs';

const MOUNT_SLOTS = new Set([SLOT.mount, SLOT.mane]);
const LOOSE_SLOTS = new Set([SLOT.main, SLOT.accent, SLOT.sub, SLOT.linen, SLOT.hair]);
/** The most pixels a stray piece of a weapon has; anything larger is the figure. */
const LOOSE_END = 90;
const FLESH_SLOTS = new Set([SLOT.skin, SLOT.hair, SLOT.eye, SLOT.mount, SLOT.mane]);

/** Pixel indices as runs: [start, length, ...] with each start counted from the last end. */
export function runsOf(indices) {
  const runs = [];
  let end = 0;
  for (let k = 0; k < indices.length; ) {
    const start = indices[k];
    let n = 1;
    while (indices[k + n] === start + n) n++;
    runs.push(start - end, n);
    end = start + n;
    k += n;
  }
  return runs;
}

function distanceToSegment(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

/**
 * A weapon marked by hand (weapon-marks.mjs), for a drawing whose weapon the shape rules
 * misread. Takes every filled pixel (never skin, hair or a mount) inside the mark. `gone` are
 * the pixels a swing leaves behind and must not draw.
 */
export function markedWeapon(sp, mark) {
  const inBox = (x, y, [x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
  const path = mark.path || [mark.from || mark.grip, mark.to || mark.tip];
  const width = mark.width ?? 1.6;
  const pts = [];
  const gone = [];
  for (let y = 0; y < sp.h; y++)
    for (let x = 0; x < sp.w; x++) {
      const slot = sp.at(x, y);
      if (!slot) continue;
      const own = (mark.wood || []).some((b) => inBox(x, y, b));
      if (FLESH_SLOTS.has(slot) && !own) continue;
      if ((mark.gone || []).some((b) => inBox(x, y, b))) {
        gone.push([x, y]);
        continue;
      }
      const near = path.some((p, k) => k && distanceToSegment(x, y, path[k - 1], p) <= width);
      if (!near && !(mark.box || []).some((b) => inBox(x, y, b))) continue;
      if (!(mark.not || []).some((b) => inBox(x, y, b))) pts.push([x, y]);
    }
  return { pts, gone, grip: mark.grip, tip: mark.tip, bare: mark.bare, body: mark.body };
}

/**
 * Small pieces of a weapon its mark or its shape missed (the last pixels of a point, a barb):
 * they touch the weapon and, with it gone, nothing else, so a swing would leave them in the
 * air. They swing with it, unless the mark's `body` boxes say they are the figure's own (a
 * shin below the blade that crosses it).
 */
function withLooseEnds(sp, weapon) {
  const { w, h } = sp;
  const taken = new Uint8Array(w * h);
  for (const [x, y] of [...weapon.pts, ...(weapon.gone || [])]) taken[y * w + x] = 1;
  const seen = Uint8Array.from(taken);
  const pts = [...weapon.pts];
  for (let i = 0; i < w * h; i++) {
    if (seen[i] || !sp.slot[i]) continue;
    const piece = [i];
    let touches = false;
    seen[i] = 1;
    for (let k = 0; k < piece.length; k++) {
      const x = piece[k] % w;
      const y = (piece[k] / w) | 0;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const [nx, ny] = [x + dx, y + dy];
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (taken[j]) touches = true;
          else if (!seen[j] && sp.slot[j]) {
            seen[j] = 1;
            piece.push(j);
          }
        }
    }
    const own = (weapon.body || []).some(([x0, y0, x1, y1]) =>
      piece.some((j) => j % w >= x0 && j % w <= x1 && j >= y0 * w && j < (y1 + 1) * w),
    );
    if (touches && !own && piece.length <= LOOSE_END)
      for (const j of piece) pts.push([j % w, (j / w) | 0]);
  }
  return { ...weapon, pts };
}

/** The column the legs part at: the widest gap in the lowest rows, else the body's middle. */
function legSplit(sp, body, waist) {
  let best = 0;
  let at = Math.round(body.x + body.width / 2);
  for (let y = body.y + body.height - 2; y > waist + 2; y--) {
    let last = -1;
    for (let x = body.x; x < body.x + body.width; x++) {
      const slot = sp.at(x, y);
      if (!slot || WEAPON_SLOTS.has(slot)) continue;
      if (last >= 0 && x - last - 1 > best) {
        best = x - last - 1;
        at = last + 1 + Math.ceil(best / 2);
      }
      last = x;
    }
  }
  return at;
}

/** Where a spell leaves the body: the foremost hand between the chin and the knees. */
function castPoint(sp, body) {
  let best = null;
  for (let y = Math.round(body.y + body.height * 0.28); y < body.y + body.height * 0.72; y++)
    for (let x = body.x; x < body.x + body.width; x++)
      if (sp.at(x, y) === SLOT.skin && (!best || x > best[0])) best = [x, y];
  const middle = body.y + Math.round(body.height * 0.45);
  if (best && best[0] > body.x + body.width * 0.55) return best;
  let front = body.x;
  for (let x = body.x; x < body.x + body.width; x++) if (sp.at(x, middle)) front = x;
  return [front, middle];
}

/** Runs of rows [y, count] whose back edge (left: every figure faces right) hangs loose. */
function looseRows(sp, body, weapon, hem = sp.h) {
  const rows = [];
  const own = new Set(weapon.map(([x, y]) => y * sp.w + x));
  for (let y = body.y + 2; y < Math.min(hem + 1, body.y + body.height - 1); y++) {
    let edge = -1;
    for (let x = 0; x < sp.w && edge < 0; x++) if (sp.at(x, y) && !own.has(y * sp.w + x)) edge = x;
    if (edge < 0 || !LOOSE_SLOTS.has(sp.at(edge, y))) continue;
    const last = rows[rows.length - 1];
    if (last && last[0] + last[1] === y) last[1]++;
    else rows.push([y, 1]);
  }
  return rows.filter(([, n]) => n >= 4);
}

/**
 * The rig record of a traced sprite. `mark`: hand-marked weapon, or null to find it; `cast`:
 * where a spell leaves the body, or null to find the foremost hand.
 */
export function rigOf(sp, { pose, hint = null, mark = null, cast = null } = {}) {
  const a = anatomy(sp);
  const { body } = a;
  const armed = pose !== 'none' && pose !== 'breath' && mark !== false;
  const found = !armed
    ? null
    : mark
      ? markedWeapon(sp, mark)
      : weaponOf(sp, a, { type: pose, hint });
  const weapon = found && found.pts.length >= 3 ? withLooseEnds(sp, found) : null;
  const pts = weapon ? weapon.pts.map(([x, y]) => [x, y]) : [];
  const still = [];
  if (a.rider)
    for (let i = 0; i < a.waist * sp.w; i++) if (MOUNT_SLOTS.has(sp.slot[i])) still.push(i);
  const round = ([x, y]) => [Math.round(x), Math.round(y)];
  return {
    pose,
    size: sp.w,
    // top of the head, waist, exclusive foot row, the column the legs part at
    body: [body.y, a.waist, body.y + body.height, legSplit(sp, body, a.waist)],
    ...(weapon
      ? {
          weapon: runsOf(pts.map(([x, y]) => y * sp.w + x).sort((p, q) => p - q)),
          grip: round(weapon.grip),
          tip: round(weapon.tip),
          ...(weapon.bare ? { bare: weapon.bare } : {}),
          ...(weapon.gone?.length
            ? { gone: runsOf(weapon.gone.map(([x, y]) => y * sp.w + x)) }
            : {}),
        }
      : {}),
    cast: cast || castPoint(sp, body),
    ...(still.length ? { still: runsOf(still) } : {}),
    ...(a.rider ? { rider: 1 } : {}),
    loose: looseRows(sp, body, pts, mark?.hem),
  };
}
