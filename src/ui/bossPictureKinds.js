// bossPictureKinds — the two living pictures around a boss battle, as ui/BossPictures.js asks
// for them: the hall of mirrors (the Lieutenant) and the eye below (the Entity). A chunk of
// its own: painters and plates are fetched only by a battle that has one.
//
// Each has its plates in two sizes, for an upright and a sideways screen. Only the one the
// screen needs is waited for; the other follows, for a phone turned while the picture is up.

import { MIRROR_PLATES } from '../art/keyart/mirrorPlates.js';
import { createHallOfMirrors, hallLayout } from '../art/keyart/hallOfMirrors.js';
import { MIRROR_AFTER, MIRROR_BEATS, MIRROR_REST } from '../art/keyart/mirrorBeats.js';
import { EYE_PLATES } from '../art/keyart/eyePlates.js';
import { createEyeWakes, eyeLayout } from '../art/keyart/eyeWakes.js';
import { EYE_REST, eyeBeatsFor, eyeWakingFor } from '../art/keyart/eyeBeats.js';
import { createPicturePlayer } from '../art/keyart/pictureBeats.js';
import { computeComposedFrame } from '../art/keyart/keyArtBackdrop.js';
import { LivingPicture, PICTURE_FRAME, loadPlate, prefetchPlates } from './LivingPicture.js';

const SETS = ['tall', 'wide'];

const MIRRORS = {
  folder: 'mirrors',
  info: MIRROR_PLATES,
  setFor: (w, h) => hallLayout(w, h, MIRROR_PLATES.sizes).set,
  plate: (set, name) => {
    if (name === 'sword') return { ...MIRROR_PLATES.sword[set], palette: MIRROR_PLATES.palette };
    const side = MIRROR_PLATES.sizes[set];
    return { w: side, h: side, palette: MIRROR_PLATES.palette };
  },
};
const EYE = {
  folder: 'eye',
  info: EYE_PLATES,
  names: ['shut', 'open', 'iris', 'stair'],
  setFor: (w, h) => eyeLayout(w, h, EYE_PLATES).set,
  plate: (set, name) => ({ ...EYE_PLATES[set][name], palette: EYE_PLATES.palette }),
};
const BEFORE = ['whole', 'half', 'turned'];
const after = (beyond) => [...BEFORE, 'broken', beyond, 'sword'];

/** The plates' size for the screen as it is held now. */
function setNow(art) {
  const root = globalThis.document?.documentElement;
  const box = computeComposedFrame({
    width: root?.clientWidth || globalThis.innerWidth || 0,
    height: root?.clientHeight || globalThis.innerHeight || 0,
    dpr: globalThis.devicePixelRatio || 1,
    ...PICTURE_FRAME,
  });
  return art.setFor(box.cw, box.ch);
}

const loadSet = async (art, set, names) =>
  Object.fromEntries(
    await Promise.all(
      names.map(async (name) => [
        name,
        await loadPlate(art.folder, `${set}-${name}`, art.info.version, art.plate(set, name)),
      ]),
    ),
  );

/** Fetch what this boss's pictures need on this screen; decodes nothing. */
export function prefetchBossPicture(kind, { beyond = 'day' } = {}) {
  const art = kind === 'eye' ? EYE : MIRRORS;
  const set = setNow(art);
  const names = kind === 'eye' ? EYE.names : after(beyond);
  prefetchPlates(
    art.folder,
    names.map((name) => `${set}-${name}`),
    art.info.version,
  );
}

class TwoSizedPicture extends LivingPicture {
  constructor(scene, ceremonies, { art, names, name, label, beats, rest, paint }) {
    const first = setNow(art);
    const plates = { info: art.info };
    super(scene, ceremonies, {
      name,
      label,
      plates: loadSet(art, first, names).then((set) => Object.assign(plates, { [first]: set })),
      player: (clock) => createPicturePlayer({ beats, rest, ...clock }),
      paint: (box) => {
        // Turned before the other size is here: nothing, until it is (`_loadOther`).
        if (!plates[art.setFor(box.width, box.height)]) throw new Error('plates still loading');
        return paint(box);
      },
    });
    this._morePlates = true;
    void this._loading.then((loaded) => loaded && this._loadOther(plates, art, names, first));
  }

  /** The other size, once the screen's own is here; a picture waiting for it is painted now. */
  async _loadOther(plates, art, names, first) {
    const set = SETS.find((s) => s !== first);
    try {
      Object.assign(plates, { [set]: await loadSet(art, set, names) });
    } catch {
      /* it stays as it is */
    }
    if (this.destroyed) return;
    this._morePlates = false;
    if (!this.backdrop) return;
    if (plates[set]) this.backdrop.resize();
    else if (this._paintFailed) this._settleFirstFrame(false);
  }
}

/** The hall of mirrors: before his battle, or (`fallen`) after it, with what the last one hid. */
export class MirrorPicture extends TwoSizedPicture {
  constructor(scene, ceremonies, { fallen = false, beyond = 'day' } = {}) {
    super(scene, ceremonies, {
      art: MIRRORS,
      names: fallen ? after(beyond) : BEFORE,
      name: 'mirrors',
      label: fallen ? 'The mirrors break' : 'A hall of mirrors',
      beats: MIRROR_BEATS,
      rest: fallen ? MIRROR_AFTER : MIRROR_REST,
      paint: (box) => createHallOfMirrors({ ...box, beyond }),
    });
  }
}

/** The bottom of the stair, and as much of it awake as the Voices had time to wake. */
export class EyePicture extends TwoSizedPicture {
  constructor(scene, ceremonies, { band = null } = {}) {
    super(scene, ceremonies, {
      art: EYE,
      names: EYE.names,
      name: 'eye',
      label: 'Something opens its eyes',
      beats: eyeBeatsFor(band),
      rest: EYE_REST,
      paint: (box) => createEyeWakes({ ...box, waking: eyeWakingFor(band) }),
    });
  }
}
