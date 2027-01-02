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
          action: entry.action === true,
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
    const { allowSkip = false, onSkip = null, action = false } = options;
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
      // What somebody does, not what they say: in italics.
      const words = element('p', String(line || ''), action ? 're-dialogue-action' : '');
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

  /** Leave what is up and the rest of its sequence, as its own "Skip conversation" does. */
  skipSequence() {
    if (!this.visible) return;
    this._sequenceSkipRequested = true;
    this.hide(true);
  }

  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    this.hide();
    this.scene = null;
  }
}
