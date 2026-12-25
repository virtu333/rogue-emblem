// One phone size per pull request (Dave's call, 2026-12-25): a spec that repeats its
// tests across phone sizes runs only the first size of each phone shape (sideways,
// upright) when E2E_ONE_SIZE is set, which CI does on pull requests only. A push to
// main runs every size, so the release gate still needs every size green on the exact
// commit. Desktops are never collapsed. Locally every size runs unless you set it.
export const ONE_SIZE = /^(1|true|yes)$/i.test(process.env.E2E_ONE_SIZE || '');

// The viewport an entry of a size list describes: a viewport itself, `{ viewport }`,
// `{ use: { viewport } }`, a `[width, height, ...]` tuple or a `[label, use]` tuple.
export function viewportOf(entry) {
  if (Array.isArray(entry)) {
    if (typeof entry[0] === 'number') return { width: entry[0], height: entry[1] };
    return viewportOf(entry[1]);
  }
  if (!entry || typeof entry !== 'object') return null;
  if (entry.viewport) return entry.viewport;
  if (entry.use?.viewport) return entry.use.viewport;
  if (Number.isFinite(entry.width) && Number.isFinite(entry.height)) return entry;
  return null;
}

/**
 * The shape a viewport is tested as: `upright` (a phone held upright), `sideways` (a
 * phone held sideways: under 480 CSS px tall) or a desktop, each desktop size its own.
 */
export function sizeShapeOf(entry) {
  const vp = viewportOf(entry);
  if (!vp) return `other:${JSON.stringify(entry)}`;
  if (vp.height > vp.width) return 'upright';
  if (vp.height < 480) return 'sideways';
  return `desktop:${vp.width}x${vp.height}`;
}

/**
 * The sizes to run: every entry, or with E2E_ONE_SIZE the first entry of each shape
 * (desktops all kept). Order is kept.
 */
export function phoneSizes(list, { shapeOf = sizeShapeOf, oneSize = ONE_SIZE } = {}) {
  if (!oneSize) return list;
  const seen = new Set();
  return list.filter((entry) => {
    const shape = shapeOf(entry);
    if (seen.has(shape)) return false;
    seen.add(shape);
    return true;
  });
}
