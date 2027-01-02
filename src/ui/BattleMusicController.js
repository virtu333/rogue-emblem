// BattleMusicController — starts a battle's music and drives its layers:
// the calm/full layers of adaptive battle themes (see engine/MusicIntensity.js)
// and, for a boss, the boss's own enrage layer once turn pressure enrages it.
// Single-layer tracks simply play; layer requests are no-ops for them.
//
// The Entity is different: its theme plays until the first time anyone wounds
// it (or turn pressure enrages it first). Then the theme stops dead, a silence,
// one violin's Thread (the hinge cue), and the finale starts on the downbeat
// the cue hands over to. Under the finale the Entity's hum is a stem of its
// own whose level follows the Entity's remaining HP (see ENTITY_FINALE).
//
// A scripted last battle (ui/lastThread) moves the Entity's music itself, through `holdTheme`,
// `hush` and `release`: its theme stays through every wound, then only the hum is left, then the
// other finale answers, with a bigger mix for the last third of its health (TRUE_FINALE).
//
// The Lieutenant's theme gives way to the opening film's song on his last health bar
// (LIEUTENANT_LAST), and comes back if a rewind gives him a bar again.

import { selectBattleMusic } from '../engine/BattleMusicSelection.js';
import {
  INTENSITY,
  createIntensityState,
  initialIntensity,
  nextIntensity,
} from '../engine/MusicIntensity.js';
import {
  ENTITY_FINALE,
  LIEUTENANT_LAST,
  MUSIC,
  TRUE_FINALE,
  getBossEnrageLayer,
  hasOwnBossTheme,
  getBossMusicKey,
  getMusicKey,
  getMusicLayers,
} from '../utils/musicConfig.js';
import { MUSIC_STINGERS } from '../utils/musicStingers.js';

const RISE_FADE_MS = 1200;
const SETTLE_FADE_MS = 3000;
// The calm mix is freed this long after a blow: the rise to full has finished by then.
const CALM_RELEASE_MS = RISE_FADE_MS + 800;
const ENRAGE_FADE_MS = 2500;
const HUM_FADE_MS = 900;
// how long the hinge cue may take to decode before the finale starts without it
const HINGE_WAIT_MS = 1500;
// one bar of the finale (12/8 at dotted quarter = 136): the hinge cue is two
const FINALE_BAR_MS = 1000 * ((MUSIC_STINGERS[ENTITY_FINALE.hinge]?.handoff || 3.529) / 2);

// The hum at full HP. The finale and its hum are mastered apart and summed at
// runtime; at 1 the sum just reaches full scale, so it tops out a little under.
export const HUM_MAX_GAIN = 0.9;

/** The Entity's hum level under its finale: highest at full HP, gone as it dies. */
export function entityHumGain(ratio) {
  const r = Number(ratio);
  return HUM_MAX_GAIN * (Number.isFinite(r) ? Math.max(0, Math.min(1, r)) : 1);
}

export default class BattleMusicController {
  /**
   * @param {Phaser.Scene} scene BattleScene
   * @param {object} [options]
   * @param {() => boolean} [options.playersInDanger] true when a player unit stands
   *   inside the (visible) enemy threat range
   * @param {() => boolean} [options.bossEnraged] true once turn pressure has
   *   enraged the boss (read at start and each phase, so a resumed battle catches up)
   * @param {() => ({current: number, max: number, ratio: number}|null)} [options.entityHealth]
   *   the Entity's health (null when there is no Entity)
   * @param {() => ({hurt: boolean, last: boolean}|null)} [options.lieutenantStand]
   *   how near the Lieutenant is to his end (null when he is not standing)
   * @param {() => string[]} [options.cues] the lords' own cues this battle may play,
   *   decoded once its track has started
   * @param {(beat: {leadMs: number, barMs: number}) => void} [options.onFinale]
   *   the finale's answer is coming: its first downbeat is `leadMs` from now
   *   (the allies' rally lines ride on it); not called for a resumed battle
   */
  constructor(
    scene,
    { playersInDanger, bossEnraged, entityHealth, lieutenantStand, cues, onFinale } = {},
  ) {
    this.scene = scene;
    this._playersInDanger = playersInDanger || (() => false);
    this._bossEnraged = bossEnraged || (() => false);
    this._entityHealth = entityHealth || (() => null);
    this._lieutenantStand = lieutenantStand || (() => null);
    this._cues = cues || (() => []);
    this._onFinale = onFinale || null;
    this.state = createIntensityState();
    this.key = null;
    this.adaptive = false;
    this.enrageLayer = null;
    this.enraged = false;
    // Entity finale: null (not an Entity battle) | 'theme' | 'hinge' | 'finale', and where its
    // battle is scripted 'held' (the theme, whatever wounds it) | 'hush' (the hum alone)
    this.entityStage = null;
    this._finale = ENTITY_FINALE;
    // The Lieutenant's last bar: null (not his battle) | 'theme' | 'song'
    this.lastStage = null;
    this._songLoading = false;
    this._finaleToken = 0;
    this._finaleTimer = null;
    this._hinge = null; // the answer's voice, while it may still be cut short
    this._tellAnswer = null;
  }

  _audio() {
    return this.scene?.registry?.get?.('audio') || null;
  }

  _danger() {
    try {
      return Boolean(this._playersInDanger());
    } catch (_) {
      return false;
    }
  }

  _isEnraged() {
    try {
      return Boolean(this._bossEnraged());
    } catch (_) {
      return false;
    }
  }

  _health() {
    try {
      const h = this._entityHealth();
      return h && Number(h.max) > 0 ? h : null;
    } catch (_) {
      return null;
    }
  }

  _stand() {
    try {
      return this._lieutenantStand() || null;
    } catch (_) {
      return null;
    }
  }

  /**
   * Choose and start the battle's track. Returns the music key. Bosses play
   * their theme; any other battle plays what its situation, place and act
   * call for (`context`, from battleMusicContext: engine/BattleMusicSelection.js).
   */
  create({
    act = 'act1',
    isBoss = false,
    bossName = null,
    objective = null,
    context = null,
    fadeMs = 800,
    releaseFirst = false,
    intensityFadeMs = 0,
  } = {}) {
    let key;
    // A boss with a theme of its own is heard wherever it is fought: the Iron Guardian's
    // hall is an event battle, never a boss node.
    isBoss = isBoss || hasOwnBossTheme(bossName);
    if (isBoss) key = getBossMusicKey(bossName, act);
    else {
      key =
        selectBattleMusic({ ...(context || {}), act, objective }, MUSIC).key ||
        getMusicKey('battle', act);
    }
    this.key = key;
    this.adaptive = Boolean(getMusicLayers(key));
    this.enrageLayer = isBoss ? getBossEnrageLayer(key, bossName) : null;
    this.enraged = Boolean(this.enrageLayer) && this._isEnraged();
    this.state = createIntensityState();
    this.state.level = this.adaptive
      ? initialIntensity({ playersInDanger: this._danger() })
      : INTENSITY.FULL;
    const health = isBoss && key === ENTITY_FINALE.theme ? this._health() : null;
    this.entityStage = health ? 'theme' : null;
    this._finale = ENTITY_FINALE;
    const audio = this._audio();
    if (audio) {
      if (releaseFirst) audio.releaseMusic(this.scene, 0);
      audio.setMusicIntensity?.(this.enraged ? 'enrage' : this.state.level, intensityFadeMs);
    }
    // A resumed battle where the Entity is already wounded (or enraged) goes
    // straight to the finale: the hinge belongs to the moment of the wound.
    if (health && (health.current < health.max || this._isEnraged())) {
      this._playFinale({ fadeMs });
      return this.key;
    }
    this.lastStage = isBoss && key === LIEUTENANT_LAST.theme ? 'theme' : null;
    if (this.lastStage && this._stand()?.last) {
      this._loadCues(this._playSong(fadeMs));
      return this.key;
    }
    if (audio) {
      const started = this.enrageLayer
        ? audio.playMusic(key, this.scene, fadeMs, { layers: { enrage: this.enrageLayer } })
        : audio.playMusic(key, this.scene, fadeMs);
      this._loadCues(started);
      if (this.entityStage) {
        // The finale and its hum (about 3 MB) download once the theme plays, so they
        // never share the line with the track the battle is waiting to hear.
        const scene = this.scene;
        const preload = () => {
          if (this.scene === scene)
            audio.preloadMusic?.([ENTITY_FINALE.track, ENTITY_FINALE.hum], scene);
        };
        Promise.resolve(started).then(preload, preload);
        audio.preloadStingers?.([ENTITY_FINALE.hinge]);
      }
    }
    return key;
  }

  /** The lords' cues, decoded in the track's key once it has started. */
  _loadCues(started) {
    const load = () => {
      if (!this.scene) return;
      const names = this._cues().filter(Boolean);
      if (names.length) this._audio()?.preloadStingers?.(names);
    };
    Promise.resolve(started).then(load, load);
  }

  /**
   * Turn pressure enraged the boss: its theme crossfades to the boss's enrage
   * layer. For the Entity it starts the finale, if no wound has already.
   */
  onBossEnrage(fadeMs = ENRAGE_FADE_MS) {
    if (this.entityStage) return this._startFinale();
    if (!this.enrageLayer || this.enraged) return false;
    this.enraged = true;
    this._audio()?.setMusicIntensity?.('enrage', fadeMs);
    return true;
  }

  _apply(prevLevel, fadeMs) {
    if (!this.adaptive || this.state.level === prevLevel) return;
    this._audio()?.setMusicIntensity?.(this.state.level, fadeMs);
  }

  /** Any exchange of blows (either side). */
  onCombat() {
    const prev = this.state.level;
    this.state = nextIntensity(this.state, { type: 'combat' });
    this._apply(prev, RISE_FADE_MS);
    // Once blows are traded a battle seldom goes quiet again (about one in ten), so the calm
    // mix gives its memory back; a quiet round loads it again.
    if (this.adaptive) this._audio()?.releaseMusicLayer?.('calm', CALM_RELEASE_MS);
  }

  /** An exchange of blows has been resolved and its damage applied. */
  onCombatResolved() {
    this._checkEntity();
    this._checkLieutenant();
  }

  /** A rewind has put an earlier moment back: what has not happened yet is not heard either. */
  onRewind() {
    this._checkLieutenant({ rewound: true });
    if (this.enraged && !this._isEnraged()) {
      this.enraged = false;
      this._audio()?.setMusicIntensity?.(this.state.level, SETTLE_FADE_MS);
    }
  }

  /** A phase is starting. */
  onPhaseStart(phase) {
    this._checkEntity();
    this._checkLieutenant();
    if (this.enrageLayer && !this.enraged && this._isEnraged()) this.onBossEnrage();
    if (this.entityStage === 'theme' && this._isEnraged()) this._startFinale();
    const prev = this.state.level;
    this.state = nextIntensity(this.state, {
      type: 'phase',
      phase,
      playersInDanger: this.adaptive ? this._danger() : false,
    });
    this._apply(prev, this.state.level === INTENSITY.CALM ? SETTLE_FADE_MS : RISE_FADE_MS);
  }

  // ------------------------------------------------------------ the Lieutenant's last bar

  /** Once begun, the song stays (his throne may heal him back over half); only a rewind ends it. */
  _checkLieutenant({ rewound = false } = {}) {
    if (!this.lastStage) return;
    const stand = this._stand();
    if (!stand) return;
    const audio = this._audio();
    if (this.lastStage === 'theme' && stand.last) {
      void this._playSong(LIEUTENANT_LAST.fadeMs);
    } else if (rewound && this.lastStage === 'song' && !stand.last) {
      this.lastStage = 'theme';
      this.key = LIEUTENANT_LAST.theme;
      const layers = this.enrageLayer ? { enrage: this.enrageLayer } : null;
      void audio?.playMusic?.(this.key, this.scene, LIEUTENANT_LAST.fadeMs, { layers });
    } else if (stand.hurt && !this._songLoading) {
      // his first wound: the song is fetched now, so that it starts on the blow that calls it
      this._songLoading = true;
      audio?.preloadMusic?.([LIEUTENANT_LAST.track], this.scene);
    }
  }

  _playSong(fadeMs) {
    this.lastStage = 'song';
    this.key = LIEUTENANT_LAST.track;
    return this._audio()?.playMusic?.(this.key, this.scene, fadeMs);
  }

  // ------------------------------------------------------------ the Entity finale

  /** First wound -> the finale; afterwards the hum follows the Entity's HP. */
  _checkEntity() {
    if (!this.entityStage) return;
    const health = this._health();
    if (!health) return;
    if (this.entityStage === 'theme' && health.current < health.max) {
      this._startFinale();
    } else if (this.entityStage === 'finale') {
      this._audio()?.setMusicLayerGain?.('hum', entityHumGain(health.ratio), HUM_FADE_MS);
      this._sizeFinale(health.ratio, RISE_FADE_MS);
    }
  }

  _stopFinaleClock() {
    this._finaleToken++;
    if (this._finaleTimer) clearTimeout(this._finaleTimer);
    this._finaleTimer = null;
    this._answered(null);
  }

  /** The downbeat of the finale is `beat.leadMs` away (null: it won't come this way). */
  _answered(beat) {
    this._tellAnswer?.(beat);
    this._tellAnswer = null;
  }

  /** A scripted battle's first half: the theme, and no wound or rage ends it. */
  holdTheme() {
    if (this.entityStage === null || this.entityStage === 'held') return;
    this._stopFinaleClock();
    const playing = this.entityStage === 'theme';
    this.entityStage = 'held';
    this.key = TRUE_FINALE.theme;
    const audio = this._audio();
    if (!playing) void audio?.playMusic?.(TRUE_FINALE.theme, this.scene, 400);
    audio?.preloadMusic?.([TRUE_FINALE.hum, TRUE_FINALE.track], this.scene);
    audio?.preloadStingers?.([TRUE_FINALE.tookBack, TRUE_FINALE.bell, TRUE_FINALE.hinge]);
  }

  /** The theme stops dead (`cut`), or only the hum is left, until `release`. */
  hush({ cut = false } = {}) {
    if (this.entityStage === null) return;
    this._stopFinaleClock();
    const audio = this._audio();
    if (cut) {
      this.entityStage = 'hush';
      audio?.stopMusic?.(this.scene, TRUE_FINALE.cutMs, true);
      return;
    }
    if (this.entityStage === 'hush' && audio?.currentMusicKey === TRUE_FINALE.hum) return;
    this.entityStage = 'hush';
    this.key = TRUE_FINALE.hum;
    void audio?.playMusic?.(TRUE_FINALE.hum, this.scene, 800);
  }

  /**
   * The script lets go. `hinge`: silence, the answer, and the other finale on its downbeat;
   * `finale`: straight into it; `full`: into it where the whole band plays (`fullMs`), whatever
   * of the answer is still sounding; `ordinary`: the battle goes on as any other against the Entity.
   * @returns {Promise<{ leadMs: number }|null>} after `hinge`, once the answer has begun: how far
   *   off the song's first downbeat is. Null when nothing will answer.
   */
  release({ at = 'hinge' } = {}) {
    if (this.entityStage === null) return Promise.resolve(null);
    this._finale = at === 'ordinary' ? ENTITY_FINALE : TRUE_FINALE;
    if (at === 'finale') {
      this._stopFinaleClock();
      if (this.entityStage !== 'finale' || this.key !== this._finale.track)
        this._playFinale({ fadeMs: 400 });
      return Promise.resolve(null);
    }
    if (at === 'full') {
      this._stopFinaleClock();
      this._hinge?.stop?.(120);
      this._hinge = null;
      this._audio()?.stopMusic?.(this.scene, TRUE_FINALE.cutMs, true);
      this._playFinale({ fadeMs: TRUE_FINALE.cutMs, from: TRUE_FINALE.fullMs / 1000 });
      return Promise.resolve(null);
    }
    if (at === 'hinge' && this.entityStage !== 'hush') return Promise.resolve(null);
    this._stopFinaleClock();
    this.entityStage = 'theme';
    const answer = new Promise((resolve) => (this._tellAnswer = resolve));
    this._startFinale();
    return answer;
  }

  /** The hinge: the theme stops dead, then a silence, then the answer. */
  _startFinale() {
    if (this.entityStage !== 'theme') return false;
    this.entityStage = 'hinge';
    const audio = this._audio();
    if (!audio) {
      this.entityStage = 'finale';
      this._answered(null);
      return true;
    }
    audio.stopMusic(this.scene, this._finale.cutMs, true);
    // A lord's tune, when their critical hit drew the blood. The names' own tunes may ring out.
    if (this._finale === ENTITY_FINALE) audio.stopStingers?.(ENTITY_FINALE.cutMs);
    const token = ++this._finaleToken;
    this._finaleTimer = setTimeout(() => {
      this._finaleTimer = null;
      void this._answer(token);
    }, this._finale.silenceMs);
    return true;
  }

  /** Still the Entity's silence: nothing else has taken the music, and it lives. */
  _hingeCurrent(token) {
    if (token !== this._finaleToken || !this.scene || this.entityStage !== 'hinge') return false;
    const audio = this._audio();
    if (!audio || audio.currentMusicKey) return false;
    const health = this._health();
    return !health || health.current > 0;
  }

  async _answer(token) {
    if (!this._hingeCurrent(token)) {
      if (token === this._finaleToken) this._answered(null);
      return;
    }
    const audio = this._audio();
    const hinge = MUSIC_STINGERS[this._finale.hinge];
    let voice = null;
    try {
      voice = await audio.playStinger?.(this._finale.hinge, { duck: 1, waitMs: HINGE_WAIT_MS });
    } catch (_) {
      voice = null;
    }
    if (!this._hingeCurrent(token)) {
      voice?.stop?.();
      if (token === this._finaleToken) this._answered(null);
      return;
    }
    this._hinge = voice;
    const handoff = Number(hinge?.handoff ?? hinge?.notesEnd);
    const startAt =
      voice && Number.isFinite(voice.startTime) && Number.isFinite(handoff)
        ? voice.startTime + handoff
        : null;
    this._playFinale({ startAt });
    // the downbeat everyone answers on: how far away it is on the audio clock
    const now = audio.audioTime?.();
    const leadMs =
      startAt !== null && Number.isFinite(now) ? Math.max(0, (startAt - now) * 1000) : 0;
    this._answered({ leadMs });
    // Only the ordinary finale is the army's to answer; the other's script has its own lines.
    if (this._finale !== ENTITY_FINALE) return;
    try {
      this._onFinale?.({ leadMs, barMs: FINALE_BAR_MS });
    } catch (_) {
      /* the rally is decoration */
    }
  }

  _playFinale({ startAt = null, fadeMs = 0, from = null } = {}) {
    this.entityStage = 'finale';
    const { track, hum, last } = this._finale;
    this.key = track;
    const audio = this._audio();
    if (!audio) return;
    const health = this._health();
    const ratio = health ? health.ratio : 1;
    this._big = null;
    this._sizeFinale(ratio, 0);
    void audio.playMusic(track, this.scene, fadeMs, {
      layers: last ? { hum, enrage: last } : { hum },
      layerGains: { hum: entityHumGain(ratio) },
      startAt,
      ...(from === null ? {} : { from }),
    });
  }

  /** The scripted finale's bigger mix, for the last of its health; a rewind can take it back. */
  _sizeFinale(ratio, fadeMs) {
    const { last, lastBelow } = this._finale;
    if (!last) return;
    const big = ratio <= lastBelow;
    if (big === this._big) return;
    this._big = big;
    this._audio()?.setMusicIntensity?.(big ? 'enrage' : INTENSITY.FULL, fadeMs);
  }

  destroy() {
    this._stopFinaleClock();
    this._hinge = null;
    this.scene = null;
    this._playersInDanger = () => false;
    this._bossEnraged = () => false;
    this._entityHealth = () => null;
    this._lieutenantStand = () => null;
    this._cues = () => [];
    this._onFinale = null;
  }
}
