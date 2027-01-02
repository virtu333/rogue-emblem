import { seenDialogueKey } from '../utils/seenDialogue.js';
import { DOM_UI_DEPTHS } from '../utils/uiDepths.js';
import { dialoguePortraitKey } from './RebuiltPortraits.js';
import { textureImageSource } from './textureImageSource.js';
import { MenuSurface, element, button } from './MenuSurface.js';
import { pc98PortraitElement, portraitFaction, portraitIdFromKey } from './portraitArt.js';
import { prefersStill } from './itemMoments.js';
// DialogueOverlay.js - Lightweight dialogue box with portrait support.
// Recruit dialogue auto-dismisses; story sequences are manual-advance.

/** A plate colour for a speaker with no PC-98 portrait (portraitFaction's names). */
function speakerPlate(unit) {
  if (!unit) return null;
  if (unit.faction === 'enemy') return 'blood';
  if (unit.faction === 'npc') return 'verdigris';
  return unit.isLord ? 'ember' : 'steel';
}

/** A press this soon after a line appears was meant for the one before it (a double tap). */
const LINE_GUARD_MS = 350;
const TAP_SLOP_PX = 12;

/**
 * A tap or click anywhere on the line's surface moves on, as Continue does. It must begin and
 * end there: one that began on the line before never reaches this surface, and one that began
 * on a button, or dragged, is not a tap. Acts on the click, the last event of a press, so
 * nothing of it is left to fall on what is under the surface.
 */
function bindSurfaceTap(root, panel, onTap) {
  const shownAt = Date.now();
  const onButton = (event) => Boolean(event.target?.closest?.('button'));
  let press = null;
  root.addEventListener('pointerdown', (event) => {
    press = null;
    if (onButton(event) || Date.now() - shownAt < LINE_GUARD_MS) return;
    // Under an act's title the panel holds back a beat: a line nobody has seen is not passed.
    if (Number(globalThis.getComputedStyle?.(panel)?.opacity ?? 1) < 0.5) return;
    press = { x: event.clientX, y: event.clientY };
  });
  root.addEventListener('click', (event) => {
    const from = press;
    press = null;
    if (!from || onButton(event)) return;
    if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > TAP_SLOP_PX) return;
    onTap();
  });
}

export class DialogueOverlay {
  /**
   * @param {Phaser.Scene} scene
   */
  constructor(scene) {
    this.scene = scene;
    this.visible = false;
    this._timer = null;
    this._pendingResolve = null;
    this._sequenceSkipRequested = false;
    this._destroyed = false;

    this._onSceneShutdown = () => this.destroy();
    this.scene?.events?.once?.('shutdown', this._onSceneShutdown);
  }

  /**
   * Show recruitment dialogue (auto-dismiss after 3s).
   * @param {string} name
   * @param {string} line
   * @param {string|null} portraitKey
   * @returns {Promise<void>}
   */
  show(name, line, portraitKey) {
    return this._showEntry(name, line, portraitKey, true);
  }

  /**
   * Show a manual-advance story sequence.
   * @param {Array<{speaker?: string|null, portrait?: string|null, line?: string}>} entries
   * @param {{ category?: string, key?: string, beforeLine?: (i: number) => unknown }} [options]
   *   `beforeLine`: awaited before line i shows (a moment in the picture behind it).
   *   Never called for a sequence left out as seen, nor past "Skip conversation".
   * @returns {Promise<void>}
   */
  async showSequence(entries, options = {}) {
    this.lastSequenceSkippedAsSeen = false;
    if (!Array.isArray(entries) || entries.length <= 0 || this._destroyed) return;
    const seenKey = seenDialogueKey(options.category, options.key, entries);
    const meta = this.scene?.registry?.get?.('meta');
    const settings = this.scene?.registry?.get?.('settings');
    if (seenKey && settings?.getSkipSeenDialogue?.() && meta?.hasSeenDialogue?.(seenKey)) {
      // Ceremonies that frame a sequence (act titles) hold on their own instead.
      this.lastSequenceSkippedAsSeen = true;
      return true;
    }
    this._sequenceSkipRequested = false;
    let completed = true;
    for (let i = 0; i < entries.length; i++) {
      if (this._sequenceSkipRequested || this._destroyed) break;
      if (options.beforeLine) {
        await options.beforeLine(i);
        if (this._destroyed) break;
      }
      const entry = entries[i] || {};
      const remaining = entries.length - i - 1;
      const acknowledged = await this._showEntry(
        entry.speaker ?? null,
        entry.line ?? '',
        entry.portrait ?? null,
        false,
        {
          allowSkip: remaining > 0,
          onSkip: () => {
            this._sequenceSkipRequested = true;
          },
        },
      );
      if (!acknowledged || this._destroyed) {
        completed = false;
        break;
      }
    }
    if (completed && !this._destroyed && seenKey) meta?.markDialogueSeen?.(seenKey);
    this._sequenceSkipRequested = false;
    return completed;
  }

  _showEntry(name, line, portraitKey, autoAdvance, options = {}) {
    if (this._destroyed || !this.scene) return Promise.resolve();
    const { allowSkip = false, onSkip = null } = options;
    this.hide();
    this.visible = true;

    const scene = this.scene;
    portraitKey = dialoguePortraitKey(scene, name, portraitKey);
    return new Promise((resolve) => {
      this._pendingResolve = resolve;
      this.surface = new MenuSurface(this.scene, name || 'Story', () => this.hide(true), {
        sound: false,
      });
      this.surface.root.className = 're re-screen re-dialogue';
      this.surface.root.style.setProperty('--re-z', DOM_UI_DEPTHS.DIALOGUE);
      this.surface.root.replaceChildren();
      const panel = element('div', null, 're-panel');
      const copy = element('div', null, 're-dialogue-copy');
      const speaker = this._speakerUnit(name);
      const pc98Id = portraitIdFromKey(portraitKey);
      // The nameplate takes the speaker's plate colour (cohesion.css data-plate).
      const plate = pc98Id ? portraitFaction(speaker, pc98Id) : speakerPlate(speaker);
      if (plate) panel.dataset.plate = plate;
      if (prefersStill(this.scene)) this.surface.root.classList.add('is-still');
      if (pc98Id) {
        copy.append(
          pc98PortraitElement({
            id: pc98Id,
            size: 96,
            faction: plate,
            alt: name || '',
          }),
        );
      } else if (portraitKey && this.scene.textures.exists(portraitKey)) {
        const image = element('img');
        image.src = textureImageSource(this.scene.textures.get(portraitKey));
        image.alt = name || '';
        copy.append(image);
      }
      const text = element('div');
      if (name) text.append(element('h2', name, 're-nameplate'));
      const words = element('p', String(line || ''));
      // The advance mark: the line is whole, a tap moves on.
      const mark = element('span', null, 're-dialogue-next');
      mark.setAttribute('aria-hidden', 'true');
      words.append(mark);
      text.append(words);
      copy.append(text);
      const footer = element('footer');
      if (allowSkip)
        footer.append(
          button(
            'Skip conversation',
            () => {
              onSkip?.();
              this.hide(true);
            },
            're-btn re-btn--quiet',
          ),
        );
      const next = button('Continue', () => this.hide(true), 're-btn re-btn--primary');
      footer.append(next);
      panel.append(copy, footer);
      this.surface.root.append(panel);
      bindSurfaceTap(this.surface.root, panel, () => this.hide(true));
      next.focus();
      if (autoAdvance) this._timer = this.scene.time.delayedCall(3000, () => this.hide());
    });
  }

  /** The unit speaking (for its plate faction), if it is on the field or roster. */
  _speakerUnit(name) {
    const scene = this.scene;
    const key = String(name || '').toLowerCase();
    if (!key) return null;
    const units = [
      ...(scene.runManager?.roster || []),
      ...(scene.playerUnits || []),
      ...(scene.npcUnits || []),
      ...(scene.enemyUnits || []),
    ];
    return units.find((unit) => String(unit?.name || '').toLowerCase() === key) || null;
  }

  _resolvePending(acknowledged = false) {
    const resolve = this._pendingResolve;
    this._pendingResolve = null;
    if (resolve) resolve(acknowledged);
  }

  hide(acknowledged = false) {
    this.surface?.destroy();
    this.surface = null;
    if (this._timer) {
      this._timer.remove();
      this._timer = null;
    }

    this.visible = false;
    this._resolvePending(acknowledged);
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this.hide();
    this.scene = null;
  }
}
