// PlaceRecord.js — the places a save has walked (docs/specs/named-places.md). Pure.
//
// `meta.placesWalked`: `{ <place id>: [visits, last run's key, talks heard] }`. A visit is one
// run that finished the stop (a map holds a place once, so never two in a run); a stop the dark
// took is no visit. It decides what a place says of itself, whether an Act II stop goes by its
// old name yet, and which of the army's few words there have been said. It only grows.

import { placeById, placeOfNode } from './PlaceNames.js';

const whole = (value) => Math.max(0, Math.trunc(Number(value)) || 0);

/** A run's short name in the record: which run a visit was last counted for. */
export function placeRunKey(run) {
  const text = String(run?.runRecordId || run?.runSeed || '');
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return hash.toString(36);
}

/** A saved record made whole: known shapes only. An id of a later build's place is kept. */
export function normalizePlacesWalked(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, entry] of Object.entries(raw)) {
    if (!Array.isArray(entry)) continue;
    const [visits, talks] = [whole(entry[0]), whole(entry[2])];
    if (visits || talks) out[id] = [visits, typeof entry[1] === 'string' ? entry[1] : '', talks];
  }
  return out;
}

/** Two copies of a save's record: of each place the fuller count, and every talk either heard. */
export function mergePlacesWalked(a, b) {
  const out = normalizePlacesWalked(a);
  for (const [id, theirs] of Object.entries(normalizePlacesWalked(b))) {
    const ours = out[id] || [0, '', 0];
    const [visits, run] = theirs[0] > ours[0] ? theirs : ours;
    out[id] = [visits, run, Math.max(ours[2], theirs[2])];
  }
  return out;
}

/** The places of the current map this run has finished with. */
function finishedPlaces(run) {
  return (run?.nodeMap?.nodes || [])
    .filter((node) => node?.completed === true && !node.eclipse)
    .map(placeOfNode)
    .filter(Boolean);
}

/** The record with this run's finished stops counted; the same object when nothing is new. */
export function withRunPlaces(walked, run) {
  const key = placeRunKey(run);
  let out = walked;
  for (const { id } of finishedPlaces(run)) {
    const [visits, last, talks] = out[id] || [0, '', 0];
    if (visits && last === key) continue;
    if (out === walked) out = { ...walked };
    out[id] = [visits + 1, key, talks];
  }
  return out;
}

/** The visits a save made to a place before this run. */
export function visitsBefore(meta, run, id) {
  const [visits, last] = meta?.placesWalked?.[id] || [0, ''];
  return visits - (visits && last === placeRunKey(run) ? 1 : 0);
}

/** True once this save has finished with the place, or stands in its battle. */
export function placeKnown(meta, run, node) {
  if (!node?.place) return false;
  if (node.completed === true && !node.eclipse) return true;
  if (run?.battleInProgress?.nodeId === node.id) return true;
  return visitsBefore(meta, run, node.place) > 0;
}

const portrayed = (name) => ({
  speaker: name,
  portrait: `portrait_lord_${name.toLowerCase()}`,
});

/**
 * What the army says at a place once the fight is won: the next of its talks this save has not
 * heard, when the lords it needs are alive in the army and the place has been seen often enough
 * (`visit`). `@friend` is spoken by whoever leads, or another lord when the leader is speaking.
 * @returns {{ index: number, entries: { speaker: string, portrait: string, line: string }[] }|null}
 */
export function placeTalk(node, { meta = null, run = null } = {}) {
  const place = node?.eclipse ? null : placeOfNode(node);
  const talks = place?.after;
  if (!talks?.length) return null;
  const index = meta?.placesWalked?.[place.id]?.[2] || 0;
  const talk = talks[index];
  if (!talk || visitsBefore(meta, run, place.id) + 1 < (talk.visit || 1)) return null;
  const lords = (run?.roster || []).filter((unit) => unit?.isLord && unit.currentHP !== 0);
  if (!talk.needs.every((name) => lords.some((lord) => lord.name === name))) return null;
  const others = lords.filter((lord) => !talk.needs.includes(lord.name));
  const friend = (others.find((lord) => lord.isCommander) || others[0])?.name;
  if (!friend && talk.say.some(({ speaker }) => speaker === '@friend')) return null;
  return {
    index,
    entries: talk.say.map(({ speaker, line }) => ({
      ...portrayed(speaker === '@friend' ? friend : speaker),
      line,
    })),
  };
}

/** The record with a place's talk heard. */
export function withTalkHeard(walked, id, index) {
  if (!placeById(id)) return walked;
  const [visits, last, talks] = walked[id] || [0, '', 0];
  if (talks > index) return walked;
  return { ...walked, [id]: [visits, last, index + 1] };
}
