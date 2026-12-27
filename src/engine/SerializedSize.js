// Sizes of stored records that are never edited once stored (a changed record is a new
// object). Each is measured once, so asking how large a long history is costs only what was
// added to it since the last time. Never pass an object that is edited in place.
import { serializedBytes } from './BattleStateSnapshot.js';

const sizes = new WeakMap();

/** serializedBytes(record), remembered for this object. */
export function recordBytes(record) {
  if (record === null || typeof record !== 'object') return serializedBytes(record);
  let bytes = sizes.get(record);
  if (bytes === undefined) sizes.set(record, (bytes = serializedBytes(record)));
  return bytes;
}

const commas = (count) => Math.max(0, count - 1);

/** serializedBytes(list) for a list of stored records. */
export function arrayBytes(list) {
  return list.reduce((sum, item) => sum + recordBytes(item), 2 + commas(list.length));
}

/** serializedBytes(map) for stored records by plain key. */
export function mapBytes(map) {
  const keys = Object.keys(map);
  return keys.reduce(
    (sum, key) => sum + serializedBytes(key) + 1 + recordBytes(map[key]),
    2 + commas(keys.length),
  );
}
