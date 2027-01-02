// CeremonyController — Souls staging for the story beats of a scene.
//
// Owns the DOM ceremonies a scene shows: the boss encounter card, the
// FOE VANQUISHED / objective / defeat bands, the phase banner, act title
// cards and the end of a run. Every ceremony
//  - is presentation only (never touches units, RNG, saves or checkpoints);
//  - covers the map area (phones keep the command rail) or, for act and run
//    titles, the whole screen;
//  - honors reduced motion and Instant speed through ceremonyTiming();
//  - is skippable by tap / Enter / Space / Esc / gamepad when it blocks;
//  - is torn down with the scene (DOM, listeners, timers, input scopes).
// Callers fall back to their canvas presentation when there is no DOM host.

import { DOM_UI_DEPTHS } from '../utils/uiDepths.js';
import { prologueBossDefinitions } from '../engine/Prologue.js';
import { setPieceCaptainDefinitions } from '../engine/SetPieces.js';
import {
  actCardContent,
  arrivalContent,
  bossCardContent,
  CEREMONY_TIMING,
  ceremonyTiming,
  enemyPhaseBandTiming,
  defeatContent,
  felledContent,
  phaseContent,
  runEndContent,
  victoryContent,
} from './ceremonyContent.js';
import {
  CeremonyClock,
  CeremonyLayer,
  bindCeremonySkip,
  canRenderCeremony,
  ceremonyPortrait,
  el,
  fitText,
  hairline,
  partedLine,
  skipHint,
} from './ceremonyDom.js';
import { mountCeremonyTip } from './ceremonyTip.js';
import { actPhaseName } from './eclipseContent.js';
import { bossCardCue, duckMusic, playCue, stopCues } from './ceremonyMusic.js';
import { mountActVista } from '../art/keyart/actVistaBackdrop.js';
import { ACT_VISTA_IDS } from '../art/keyart/actVista.js';
import { reduceMotionOf } from '../utils/motionRoot.js';

/**
 * Review only (dev server and deploy previews): `?actCard=act3` shows that act's card and
 * vista wherever an act card plays, e.g. `?devScene=nodemap&preset=fresh&actCard=finalBoss`.
 */
function devActCardOverride() {
  try {
    const env = import.meta.env;
    if (!(env?.DEV || env?.VITE_DEV_ROUTES === 'true')) return null;
    const id = new URLSearchParams(globalThis.location?.search || '').get('actCard');
    return ACT_VISTA_IDS.includes(id) ? id : null;
  } catch {
    return null;
  }
}

// The plate behind the end of a run, by the card's tone (runEndContent).
const RUN_END_PLATES = { holds: 'threadHolds', cut: 'threadCut' };

export class CeremonyController {
  constructor(scene) {
    this.scene = scene;
    this._layers = new Set();
    this._pictures = new Set();
    this._unbinders = new Set();
    this._blocking = 0;
    this._clock = new CeremonyClock(scene);
    this.destroyed = false;
    this._onShutdown = () => this.destroy();
    scene?.events?.once?.('shutdown', this._onShutdown);
  }

  static available() {
    return canRenderCeremony();
  }

  /** True while a ceremony owns input (the scene treats it like story dialogue). */
  isBlocking() {
    return this._blocking > 0;
  }

  prefs() {
    const settings = this.scene?.registry?.get?.('settings');
    return {
      reducedMotion: Boolean(settings?.getReduceMotion?.()),
      speed: settings?.getBattleSpeed?.() || 'normal',
    };
  }

  timing(kind) {
    return ceremonyTiming(kind, this.prefs());
  }

  _open({ frame = 'map', className = '', blocking = false, label = '', animate = true, depth }) {
    if (this.destroyed || !canRenderCeremony()) return null;
    const layer = new CeremonyLayer(this.scene, {
      frame,
      className,
      blocking,
      label,
      depth: depth ?? DOM_UI_DEPTHS.CEREMONY,
    });
    layer.root.classList.toggle('is-static', !animate);
    this._layers.add(layer);
    return layer;
  }

  async _close(layer, exitMs = 0) {
    if (!layer || layer.destroyed) return;
    if (exitMs > 0 && !this.destroyed) {
      layer.root.style.setProperty('--ce-exit', `${exitMs}ms`);
      layer.root.classList.add('is-leaving');
      await this._clock.wait(exitMs);
    }
    layer.destroy();
    this._layers.delete(layer);
  }

  _bindSkip(layer, onSkip, name) {
    const unbind = bindCeremonySkip(this.scene, layer.root, onSkip, { name });
    this._unbinders.add(unbind);
    return () => {
      this._unbinders.delete(unbind);
      unbind();
    };
  }

  _block(delta) {
    this._blocking = Math.max(0, this._blocking + delta);
  }

  /**
   * Claim the scene's story-input lock for a ceremony owned elsewhere (the
   * growth ceremonies). Returns an idempotent release.
   */
  holdInput() {
    if (this.destroyed) return () => {};
    this._block(1);
    let held = true;
    return () => {
      if (!held || this.destroyed) return;
      held = false;
      this._block(-1);
    };
  }

  // ── Boss encounter ─────────────────────────────────────────────────────

  /**
   * Card before the pre-battle lines: dark band across the map, the bust
   * breaking the frame, NAME + epithet, crimson hairline. The Entity gets
   * no name card — only "· · ·" while its image splits and drains.
   * Resolves once dismissed (tap or timeout). Returns false when not shown.
   */
  async showBossIntro({ unit, actId }) {
    if (!unit || !canRenderCeremony() || this.destroyed) return false;
    const content = bossCardContent({
      unit,
      enemiesData: this.scene.gameData?.enemies,
      actId,
      // The prologue's own boss (Varro) is in no act pool: its epithet comes from there.
      // So is a set piece's captain (the Iron Guardian).
      extraBosses: [
        ...prologueBossDefinitions(this.scene.gameData?.prologue),
        ...setPieceCaptainDefinitions(this.scene.gameData?.setPieces),
      ],
    });
    if (!content) return false;
    const t = this.timing('bossIntro');
    const entity = content.kind === 'entity';
    const layer = this._open({
      // Over a living picture the card is its title: the whole screen, no bust (ceremony.css).
      frame: this._pictures.size ? 'screen' : 'map',
      className: `ce-boss-layer${entity ? ' ce-boss-layer--entity' : ''}`,
      blocking: true,
      label: entity ? 'Something stirs' : `${content.name}, ${content.epithet}`,
      animate: t.animate,
    });
    if (!layer) return false;
    const portrait = ceremonyPortrait(this.scene, unit);
    layer.root.append(el('div', 'ce-dim'), buildBossCard(content, portrait), skipHint());
    const name = layer.root.querySelector('.ce-boss-name');
    const epithet = layer.root.querySelector('.ce-boss-epithet');
    if (!entity) {
      layer.addFitter(() => fitText(name, { min: 16 }));
      if (epithet) layer.addFitter(() => fitText(epithet, { min: 11 }));
    }
    // Music: the boss's own motif over its ducked theme. The Entity has no
    // motif: its card is heard as the music draining away.
    const cue = entity ? null : bossCardCue(unit.name);
    const hole = !cue;
    if (hole) {
      duckMusic(this.scene, 0.06, {
        attack: 0.6,
        hold: (t.enterMs + t.holdMs) / 1000,
        release: 1.8,
      });
    } else void playCue(this.scene, cue, { waitMs: 600, duck: 0.2 });
    this._block(1);
    try {
      await this._holdUntilSkip(layer, t.enterMs + t.holdMs, 'Boss encounter');
      if (hole) duckMusic(this.scene, 1, { attack: 1.2, hold: 0, release: 0 });
      else stopCues(this.scene, 450);
      await this._close(layer, t.exitMs);
    } finally {
      this._block(-1);
    }
    return true;
  }

  async _holdUntilSkip(layer, ms, name, waiting = this._clock.wait(ms)) {
    let release;
    const skipped = new Promise((resolve) => {
      release = resolve;
    });
    const unbind = this._bindSkip(layer, () => release('skipped'), name);
    try {
      return await Promise.race([waiting, skipped]);
    } finally {
      unbind();
    }
  }

  // ── Bands ──────────────────────────────────────────────────────────────

  _band({ kind, tone, word, sub, dim = null, blocking = false, frame = 'map', label = '' }) {
    const t = this.timing(kind);
    const layer = this._open({
      frame,
      className: `ce-band-layer ce-band-layer--${kind}`,
      blocking,
      label: label || [word, sub].filter(Boolean).join('. '),
      animate: t.animate,
    });
    if (!layer) return null;
    if (dim) layer.root.append(el('div', `ce-dim ce-dim--${dim}`));
    const band = el('div', `ce-band ce-band--${tone}`);
    const wordEl = el('div', 'ce-band-word', word);
    band.append(wordEl);
    if (sub) band.append(partedLine('ce-band-sub', sub));
    band.append(hairline(tone === 'gold' ? 'gold' : 'crimson'));
    layer.root.append(band);
    layer.addFitter(() => fitText(wordEl, { min: 18 }));
    const sublineEl = band.querySelector('.ce-band-sub');
    if (sublineEl) layer.addFitter(() => fitText(sublineEl, { min: 11 }));
    return { layer, timing: t };
  }

  /**
   * FOE VANQUISHED: a boss fell and the battle goes on. Non-blocking —
   * the map stays live underneath — and it leaves by itself.
   */
  showBossFelled({ objective, remaining = 0, targetsLeft = 0, targetsLabel = '' } = {}) {
    if (!canRenderCeremony() || this.destroyed) return null;
    const content = felledContent({ objective, remaining, targetsLeft, targetsLabel });
    const built = this._band({ kind: 'bossFelled', tone: 'felled', ...content });
    if (!built) return null;
    void playCue(this.scene, 'boss_felled', { duck: 0.3 });
    const { layer, timing } = built;
    void this._clock
      .wait(timing.enterMs + timing.holdMs)
      .then(() => this._close(layer, timing.exitMs));
    return { destroy: () => this._close(layer, 0) };
  }

  /**
   * The objective's word (ROUTED / SEIZED / ESCAPED / DEFENDED) with turn,
   * par and rank. `onSkip` lets a tap move the victory flow on early; the
   * band stays until the flow `release()`s it.
   */
  showVictory(
    { objective, turn, par, rating, shadowGain = null, shadowMeterGain = null, shadowRelief = 0 },
    { onSkip = null } = {},
  ) {
    if (!canRenderCeremony() || this.destroyed) return null;
    const content = victoryContent({
      objective,
      turn,
      par,
      rating,
      shadowGain,
      shadowMeterGain,
      shadowRelief,
    });
    const built = this._band({
      kind: 'victory',
      tone: 'gold',
      dim: 'soft',
      blocking: typeof onSkip === 'function',
      ...content,
    });
    if (!built) return null;
    const { layer, timing } = built;
    let unbind = null;
    if (typeof onSkip === 'function') {
      layer.root.append(skipHint());
      unbind = this._bindSkip(
        layer,
        () => {
          unbind?.();
          onSkip();
        },
        'Victory',
      );
    }
    let tip = null;
    const release = () => {
      unbind?.();
      tip?.leave();
      return this._close(layer, timing.exitMs);
    };
    // One small tooltip beside the band (ceremonyTip.js), never part of its result line.
    const addTip = (text, options) => {
      tip ||= mountCeremonyTip(layer, text, options);
    };
    // What the victory commit settled after the band opened (a burden's share: "Debt
    // −120 G"): more parts on the same line, refitted. Nothing is added when empty.
    const addParts = (parts) => {
      const list = (Array.isArray(parts) ? parts : []).filter(Boolean);
      if (!list.length || layer.destroyed) return;
      let sub = layer.root.querySelector('.ce-band-sub');
      if (sub) {
        for (const part of list) sub.append(' · ', el('span', 'ce-part', part));
      } else {
        const bandEl = layer.root.querySelector('.ce-band');
        sub = partedLine('ce-band-sub', list.join(' · '));
        bandEl?.insertBefore(sub, bandEl.querySelector('.ce-hairline'));
        layer.addFitter(() => fitText(sub, { min: 11 }));
      }
      layer.applyFrame();
    };
    return { release, addParts, addTip, destroy: () => void release() };
  }

  /** In-battle defeat: the flow to the run's end is unchanged. */
  showDefeat({ commanderName } = {}) {
    if (!canRenderCeremony() || this.destroyed) return null;
    const built = this._band({
      kind: 'defeat',
      tone: 'crimson',
      dim: 'heavy',
      ...defeatContent({ commanderName }),
    });
    if (!built) return null;
    const { layer, timing } = built;
    return { destroy: () => void this._close(layer, timing.exitMs) };
  }

  /**
   * A battle notice (village saved, a status staff's result, an error the
   * player must read): a slim toned band high over the map, never blocking.
   * Stacks under a notice that is still showing. Resolves after its reading
   * window (the canvas banner's contract: callers may await it).
   */
  showNotice({ message, tone = 'gold' } = {}) {
    if (!message || !canRenderCeremony() || this.destroyed) return null;
    const t = this.timing('notice');
    // Brief banners carry information: the reading window never shrinks.
    const hold = CEREMONY_TIMING.notice.holdMs;
    const layer = this._open({
      className: `ce-notice-layer ce-notice-layer--${tone}`,
      label: message,
      animate: t.animate,
    });
    if (!layer) return null;
    const slot = this._noticeSlot();
    layer.root.style.setProperty('--ce-notice-slot', String(slot));
    const band = el('div', `ce-notice ce-notice--${tone}`);
    band.append(el('span', 'ce-notice-mark'), el('span', 'ce-notice-text', message));
    layer.root.append(band);
    layer.root.setAttribute('aria-live', 'polite');
    layer.noticeSlot = slot;
    // A long notice wraps (two or three lines on a phone map): the next one
    // stacks under its real height, not a fixed one-line pitch.
    layer.addFitter(() => this._stackNotices());
    let closed = false;
    const close = (exitMs) => {
      if (closed) return Promise.resolve();
      closed = true;
      return this._close(layer, exitMs);
    };
    const done = this._clock.wait(t.enterMs + hold).then(() => close(t.exitMs));
    return { root: layer.root, done, destroy: () => void close(0) };
  }

  /**
   * Seat each showing notice, in slot order, below the one above it: never
   * higher than its slot's place, never over a taller (wrapped) neighbour.
   * The bands share one frame, so layout offsets compare directly; a notice
   * already leaving is left to fade where it is. Layout only.
   */
  _stackNotices() {
    const showing = [...this._layers]
      .filter(
        (l) => !l.destroyed && l.noticeSlot != null && !l.root.classList.contains('is-leaving'),
      )
      .sort((a, b) => a.noticeSlot - b.noticeSlot);
    let below = 0;
    for (const layer of showing) {
      const band = layer.root.querySelector('.ce-notice');
      if (!band) continue;
      band.style.removeProperty('top');
      if (band.offsetTop < below) band.style.top = `${below}px`;
      below = band.offsetTop + band.offsetHeight + 4;
    }
  }

  _noticeSlot() {
    const used = new Set(
      [...this._layers]
        .filter(
          (l) => !l.destroyed && l.noticeSlot != null && !l.root.classList.contains('is-leaving'),
        )
        .map((l) => l.noticeSlot),
    );
    let slot = 0;
    while (used.has(slot)) slot++;
    return Math.min(slot, 3);
  }

  /**
   * Reinforcements: a crimson thread band ("the empire's drills") naming how
   * many arrived; the scene marks the arrival tiles. Never blocks.
   */
  showArrival({ count = 0, bandits = 0 } = {}) {
    const content = arrivalContent({ count, bandits });
    if (!content || !canRenderCeremony() || this.destroyed) return null;
    const t = this.timing('arrival');
    const layer = this._open({
      className: 'ce-arrival-layer',
      label: `${content.word}. ${content.sub}`,
      animate: t.animate,
    });
    if (!layer) return null;
    const band = el('div', 'ce-arrival');
    const word = el('div', 'ce-arrival-word', content.word);
    const thread = el('div', 'ce-thread ce-thread--crimson');
    thread.append(el('span', 'ce-thread-a'), el('span', 'ce-thread-b'));
    band.append(word, thread, el('div', 'ce-arrival-sub', content.sub));
    layer.root.append(band);
    layer.addFitter(() => fitText(word, { min: 14 }));
    void playCue(this.scene, 'arrival', { duck: 0.5 });
    let closed = false;
    const close = (exitMs) => {
      if (closed) return Promise.resolve();
      closed = true;
      return this._close(layer, exitMs);
    };
    void this._clock.wait(t.enterMs + t.holdMs).then(() => close(t.exitMs));
    return { root: layer.root, destroy: () => void close(0) };
  }

  /** Player / Enemy Phase: thin band, never blocks, leaves by itself. */
  showPhase({ phase, turn, place = '' }) {
    if (!canRenderCeremony() || this.destroyed) return null;
    const t = phase === 'enemy' ? enemyPhaseBandTiming(this.prefs()) : this.timing('phase');
    const content = phaseContent({ phase, turn, place });
    const layer = this._open({
      className: `ce-phase-layer ce-phase-layer--${content.tone}`,
      label: [content.kicker, content.word, content.sub].filter(Boolean).join('. '),
      animate: t.animate,
    });
    if (!layer) return null;
    const band = el('div', `ce-phase ce-phase--${content.tone}`);
    if (content.kicker) band.append(el('div', 'ce-phase-kicker', content.kicker));
    const word = el('div', 'ce-phase-word', content.word);
    band.append(word);
    if (content.sub) band.append(el('div', 'ce-phase-sub', content.sub));
    layer.root.append(band);
    layer.addFitter(() => fitText(word, { min: 14 }));
    const sub = band.querySelector('.ce-phase-sub');
    if (sub) layer.addFitter(() => fitText(sub, { min: 10 }));
    const hold = place ? t.placeHoldMs : t.holdMs;
    let closed = false;
    const close = (exitMs) => {
      if (closed) return Promise.resolve();
      closed = true;
      return this._close(layer, exitMs);
    };
    void this._clock.wait(t.enterMs + hold).then(() => close(t.exitMs));
    return {
      get visible() {
        return !closed && !layer.destroyed;
      },
      root: layer.root,
      destroy: () => void close(0),
    };
  }

  // ── Act titles and the end of a run ───────────────────────────────────

  _storyCard({ kind, className, frame = 'screen', build, label, withLines }) {
    const t = this.timing(kind);
    const layer = this._open({
      frame,
      className: `ce-story-layer ${className}${withLines ? ' has-lines' : ''}`,
      label,
      animate: t.animate,
    });
    if (!layer) return null;
    build(layer);
    // Let the title land before the first line of dialogue shows over it.
    if (t.animate && withLines) {
      layer.root.classList.add('is-revealing');
      void this._clock.wait(t.enterMs).then(() => layer.root.classList.remove('is-revealing'));
    }
    const shownAt = Date.now();
    let finished = null;
    const finish = () => {
      finished ||= (async () => {
        const elapsed = Date.now() - shownAt;
        const remaining = t.enterMs + t.holdMs - elapsed;
        if (!layer.destroyed && remaining > 0) {
          // No lines came (none, or already seen): the title holds alone, centred.
          layer.root.classList.remove('has-lines', 'is-revealing');
          layer.root.classList.add('is-blocking');
          this._block(1);
          try {
            layer.root.append(skipHint());
            await this._holdUntilSkip(layer, remaining, label);
          } finally {
            this._block(-1);
          }
        }
        await this._close(layer, t.exitMs);
      })();
      return finished;
    };
    return {
      root: layer.root,
      /** Hold for the rest of the reading window (skippable), then leave. */
      finish,
      /** Leave now (the dialogue over it already gave the reading time). */
      close: () => this._close(layer, t.exitMs),
      destroy: () => void this._close(layer, 0),
    };
  }

  /** A code-drawn plate (art/keyart/actVista.js) behind a story card, `.ce-vista`. */
  _paintBehind(layer, plateId) {
    const vista = el('div', 'ce-vista');
    vista.setAttribute('aria-hidden', 'true');
    layer.root.prepend(vista);
    const backdrop = mountActVista(vista, {
      actId: plateId,
      reducedMotion: () => reduceMotionOf(this.scene?.registry?.get?.('settings')),
    });
    if (backdrop) layer.onDestroy(() => backdrop.destroy());
    else vista.remove();
  }

  /** ACT n · region · grade · hairline — then the existing story lines. */
  showActCard({ actId: givenActId, withLines = false, content: given = null }) {
    if (!canRenderCeremony() || this.destroyed) return null;
    const actId = devActCardOverride() || givenActId;
    // The run's Eclipse phase rides the kicker ("Act III · Umbral").
    // `content`: a title that is not an act's (the prologue's first chapter), over
    // its own `plate`.
    const content = given || actCardContent(actId, { phase: actPhaseName(this.scene?.runManager) }); // prettier-ignore
    if (!content.title && !content.kicker) return null;
    // Edric's oath, voiced for the act (in that act's map key).
    void playCue(this.scene, `act_card_${actId}`, { waitMs: 800, duck: 0.15 });
    return this._storyCard({
      kind: 'act',
      className: 'ce-act-layer',
      label: [content.kicker, content.title, content.grade].filter(Boolean).join(' · '),
      withLines,
      build: (layer) => {
        this._paintBehind(layer, content.plate || actId); // the road ahead
        const card = el('div', 'ce-act');
        if (content.kicker) card.append(el('div', 'ce-act-kicker', content.kicker));
        const title = el('div', 'ce-act-title', content.title);
        card.append(title);
        if (content.grade) card.append(el('div', 'ce-act-grade', content.grade));
        card.append(hairline('gold'));
        layer.root.append(card);
        layer.addFitter(() => fitText(title, { min: 16 }));
      },
    });
  }

  /** THE THREAD IS CUT — or its gold counterpart — with where and when. */
  showRunEnd(args, { withLines = false, content: given = null } = {}) {
    if (!canRenderCeremony() || this.destroyed) return null;
    // `content`: a card that is not a run's (the prologue's ending breaks its thread).
    const content = given || runEndContent(args);
    return this._storyCard({
      kind: 'runEnd',
      className: `ce-runend-layer ce-runend-layer--${content.tone}`,
      label: [content.word, content.sub, content.meta].filter(Boolean).join('. '),
      withLines,
      build: (layer) => {
        // Dawn over the marches, or the Hollow Sun over the field. The prologue's card has
        // its own veil behind it.
        if (!given) this._paintBehind(layer, RUN_END_PLATES[content.tone]);
        const card = el('div', `ce-runend ce-runend--${content.tone}`);
        const word = el('div', 'ce-runend-word', content.word);
        const thread = el('div', 'ce-thread');
        thread.append(el('span', 'ce-thread-a'), el('span', 'ce-thread-b'));
        card.append(word, thread);
        if (content.sub) card.append(el('div', 'ce-runend-sub', content.sub));
        if (content.meta) card.append(partedLine('ce-runend-meta', content.meta));
        layer.root.append(card);
        layer.addFitter(() => fitText(word, { min: 16 }));
        for (const line of card.querySelectorAll('.ce-runend-sub, .ce-runend-meta'))
          layer.addFitter(() => fitText(line, { min: 11 }));
      },
    });
  }

  /**
   * A veil over the field that holds until closed, under any dialogue ('hollow_sun', the
   * prologue's ending: the sky darkening around a hollow sun; 'night', a run that opens on the
   * night before the banner: the dark its picture comes out of). Never takes input.
   * Returns { close, destroy } or null.
   */
  showVeil(kind) {
    if (!canRenderCeremony() || this.destroyed || typeof kind !== 'string') return null;
    const t = this.timing('runEnd');
    const layer = this._open({
      frame: 'screen',
      className: `ce-veil-layer ce-veil-layer--${kind.replace(/[^a-z_]/g, '')}`,
      animate: t.animate,
    });
    if (!layer) return null;
    const sky = el('div', 'ce-veil-sky');
    if (kind === 'hollow_sun') sky.append(el('div', 'ce-hollow-sun'));
    layer.root.append(sky);
    return {
      root: layer.root,
      close: () => this._close(layer, t.exitMs),
      destroy: () => void this._close(layer, 0),
    };
  }

  /**
   * When a scene happens, small at the top of the screen ("Day three"), over a picture and
   * beside its dialogue until closed. Never takes input. Returns { close, destroy } or null.
   */
  showCaption(text) {
    if (!canRenderCeremony() || this.destroyed || typeof text !== 'string' || !text) return null;
    const layer = this._open({
      frame: 'screen',
      className: 'ce-caption-layer',
      animate: this.timing('runEnd').animate,
    });
    if (!layer) return null;
    layer.root.append(el('div', 'ce-caption', text));
    return {
      root: layer.root,
      close: () => this._close(layer, this.timing('runEnd').exitMs),
      destroy: () => void this._close(layer, 0),
    };
  }

  /**
   * A living picture over the whole screen, under any dialogue, until closed
   * (ui/LivingPicture.js paints on `stage`). It takes input only while a wordless moment is
   * held (`hold`, resolving 'skipped' when a tap ended it; `waiting`: the picture's own wait,
   * so the moment ends with what it shows), which a screen reader hears as `label`.
   */
  showPicture(name, label = 'A scene') {
    const layer = this._open({
      frame: 'screen',
      className: `ce-picture-layer ce-picture-layer--${name}`,
      animate: !this.prefs().reducedMotion,
    });
    if (!layer) return null;
    const stage = el('div', 'ce-picture-stage');
    stage.setAttribute('aria-hidden', 'true');
    layer.root.append(stage);
    this._pictures.add(layer);
    const close = (ms = 0) => {
      this._pictures.delete(layer);
      return this._close(layer, ms);
    };
    const hold = async (ms, waiting) => {
      const hint = skipHint();
      layer.root.classList.add('is-blocking');
      layer.root.append(hint);
      this._block(1);
      try {
        return await this._holdUntilSkip(layer, ms, label, waiting);
      } finally {
        this._block(-1);
        hint.remove();
        layer.root.classList.remove('is-blocking');
      }
    };
    return { root: layer.root, stage, hold, close, destroy: () => void close() };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.scene?.events?.off?.('shutdown', this._onShutdown);
    for (const unbind of [...this._unbinders]) unbind();
    this._unbinders.clear();
    this._clock.cancelAll();
    for (const layer of [...this._layers]) layer.destroy();
    this._layers.clear();
    this._pictures.clear();
    this._blocking = 0;
    this.scene = null;
  }
}

/** Boss card DOM (exported for review tooling and tests). */
export function buildBossCard(content, portrait) {
  const entity = content.kind === 'entity';
  const card = el(
    'div',
    `ce-boss${entity ? ' ce-boss--entity' : ''}${portrait?.pc98 ? ' is-pc98' : ''}`,
  );
  const band = el('div', 'ce-boss-band');
  const bust = el('div', 'ce-boss-bust');
  if (portrait?.src) {
    const copies = entity
      ? ['ce-split ce-split--base', 'ce-split ce-split--a', 'ce-split ce-split--b']
      : [''];
    for (const extra of copies) {
      const img = el('img', `ce-boss-portrait ${extra}`.trim());
      img.alt = '';
      img.decoding = 'async';
      img.src = portrait.src;
      img.classList.add('pc98-portrait');
      bust.append(img);
    }
  }
  band.append(bust);
  const text = el('div', 'ce-boss-text');
  if (entity) {
    text.append(el('div', 'ce-boss-mark', content.name));
  } else {
    if (content.kicker) text.append(el('div', 'ce-kicker', content.kicker));
    text.append(el('div', 'ce-boss-name', content.name));
    if (content.epithet) text.append(el('div', 'ce-boss-epithet', content.epithet));
    text.append(hairline('crimson'));
  }
  band.append(text);
  card.append(band);
  return card;
}
