// What each colour of a shipped sprite is mostly used for, so a drawing of the same fighter in
// the same colours (a critical hit, a filmed strike) can be resized as the sprite was: its face
// is known for a face. figureSize.mjs takes that from the slots.
import { allEntries, bakeFrames } from './pipeline.mjs';

/** { 'r,g,b': slot } for the sprite `key` names; empty for one that is not baked. */
export async function slotsOf(key) {
  const entry = allEntries().find((e) => e.key === key);
  if (!entry) return {};
  const { still, sprite } = await bakeFrames(entry);
  const seen = {};
  for (let i = 0; i < sprite.slot.length; i++) {
    if (!sprite.slot[i]) continue;
    const uses = (seen[[...still.d.subarray(i * 4, i * 4 + 3)]] ??= {});
    uses[sprite.slot[i]] = (uses[sprite.slot[i]] ?? 0) + 1;
  }
  const most = (uses) => Number(Object.keys(uses).sort((a, b) => uses[b] - uses[a])[0]);
  return Object.fromEntries(Object.entries(seen).map(([rgb, uses]) => [rgb, most(uses)]));
}
