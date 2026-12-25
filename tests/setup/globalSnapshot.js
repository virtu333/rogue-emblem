// Snapshot and restore the own properties of the global objects a test can change, for
// tests/setup/sharedModuleIsolation.js. Pure but for the objects it is handed.

/** The objects whose own properties a file gets back as it found them. */
export function watchedGlobals() {
  return [
    globalThis,
    Math,
    Date,
    JSON,
    console,
    Object.prototype,
    Array.prototype,
    Function.prototype,
    String.prototype,
    Number.prototype,
    Promise.prototype,
    Map.prototype,
    Set.prototype,
    process.env,
  ];
}

/** Every own property's descriptor, keyed by name or symbol. */
export function snapshotOf(target) {
  const out = new Map();
  for (const key of Reflect.ownKeys(target))
    out.set(key, Object.getOwnPropertyDescriptor(target, key));
  return out;
}

/**
 * Puts `target`'s own properties back to `before`: added ones removed, changed or
 * removed ones redefined. A property made non-configurable since cannot be redefined;
 * its value is written back when it is writable. Returns the keys it could not restore.
 */
export function restoreSnapshot(target, before) {
  const stuck = [];
  for (const key of Reflect.ownKeys(target)) {
    if (before.has(key)) continue;
    if (Object.getOwnPropertyDescriptor(target, key)?.configurable) delete target[key];
    else stuck.push(key);
  }
  for (const [key, d] of before) {
    const now = Object.getOwnPropertyDescriptor(target, key);
    if (now && sameDescriptor(now, d)) continue;
    if (now && !now.configurable) {
      if (now.writable && 'value' in d) target[key] = d.value;
      else stuck.push(key);
      continue;
    }
    Object.defineProperty(target, key, d);
  }
  return stuck;
}

/**
 * Lays each named global down as a configurable, empty placeholder where none exists.
 * A test's Object.defineProperty without `configurable` would otherwise make a global
 * that can never be taken back; redefining a property that exists keeps its attributes.
 * `typeof name` still reads 'undefined'. Returns the keys it laid down.
 */
export function placeConfigurableGlobals(target, keys) {
  const placed = [];
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(target, key)) continue;
    Object.defineProperty(target, key, { value: undefined, writable: true, configurable: true });
    placed.push(key);
  }
  return placed;
}

function sameDescriptor(a, b) {
  return (
    a.value === b.value &&
    a.get === b.get &&
    a.set === b.set &&
    a.writable === b.writable &&
    a.enumerable === b.enumerable &&
    a.configurable === b.configurable
  );
}
