// SettingsManager — Pure class wrapping localStorage for user settings
// No Phaser deps.

import { BATTLE_SPEEDS } from './combatTiming.js';
import { ATMOSPHERE_PREFERENCES } from '../art/atmosphereConfig.js';
import { GUIDANCE_PREFERENCES } from '../engine/Guidance.js';

const STORAGE_KEY = 'emblem_rogue_settings';

function prefersReducedMotion() {
  try {
    return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  } catch (_) {
    return false;
  }
}

// Shared by local startup and cloud hydration. Normalize each new key independently.
export function normalizeSettings(saved = {}) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) saved = {};
  const legacyReduced = saved.reducedEffects === true;
  const volume = (value, fallback) =>
    Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
  // Guidance ('auto' | 'full' | 'light' | 'off') and the older hints switch stay in
  // step: hints false means Off (an older client may only know hints), and Off
  // means hints false. 'auto' = Full until the slot finishes a run, then Light.
  const hints = typeof saved.hints === 'boolean' ? saved.hints : true;
  let guidance = GUIDANCE_PREFERENCES.includes(saved.guidance) ? saved.guidance : 'auto';
  if (!hints) guidance = 'off';
  else if (guidance === 'off') guidance = 'auto';
  return {
    ...(Number.isFinite(saved.savedAt) ? { savedAt: saved.savedAt } : {}),
    hints,
    guidance,
    skipSeenDialogue: saved.skipSeenDialogue === true,
    battleSpeed: BATTLE_SPEEDS.includes(saved.battleSpeed) ? saved.battleSpeed : 'normal',
    musicVolume: volume(saved.musicVolume, 0.5),
    sfxVolume: volume(saved.sfxVolume, 0.7),
    reduceMotion:
      typeof saved.reduceMotion === 'boolean' ? saved.reduceMotion : prefersReducedMotion(),
    effectsQuality: ['high', 'low'].includes(saved.effectsQuality)
      ? saved.effectsQuality
      : legacyReduced
        ? 'low'
        : 'high',
    // 'auto' follows the device (Reduced on phones, Full on desktop) until the player
    // picks a mode. Stored as 'auto' so a desktop default synced through the cloud
    // never forces Full onto a phone.
    atmosphere: ATMOSPHERE_PREFERENCES.includes(saved.atmosphere) ? saved.atmosphere : 'auto',
    // Haptic feedback (utils/haptics.js): on unless the player turned it off. The menu shows
    // the switch only on a device that can vibrate; the preference syncs like the rest.
    vibration: saved.vibration !== false,
    // Battles drawn at the screen's own resolution (utils/canvasDensity.js): 'auto' follows
    // the device (off on phones, on elsewhere) until the player picks, and stays 'auto' in
    // the save so a computer's default synced through the cloud never reaches a phone.
    sharpBattles: typeof saved.sharpBattles === 'boolean' ? saved.sharpBattles : 'auto',
  };
}

export class SettingsManager {
  constructor() {
    this.onSave = null;
    this._listeners = new Set();
    this._notifying = false;
    this.data = normalizeSettings();
    this.migrationResult = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        this.data = normalizeSettings(saved);
        if (
          !Number.isFinite(saved.savedAt) ||
          Object.keys(saved).length !== Object.keys(this.data).length ||
          Object.keys(this.data).some((key) => saved[key] !== this.data[key])
        ) {
          this.migrationResult = this._save();
        }
      }
    } catch (_) {
      /* incognito / malformed data */
    }
  }

  adoptPersisted() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && Number(saved.savedAt) > Number(this.data.savedAt || 0)) {
        this.data = normalizeSettings(saved);
        this.onHydrate?.(this.data);
        this._notify();
      }
    } catch {
      /* Keep the last valid in-memory preferences. */
    }
  }

  get(key) {
    this.adoptPersisted();
    return this.data[key];
  }

  set(key, value) {
    this.adoptPersisted();
    this.data[key] = value;
    const result = this._save();
    this._notify();
    return result;
  }

  /** Subscribe to any settings change (live presentation). Returns an unsubscribe. */
  onChange(listener) {
    if (typeof listener !== 'function') return () => {};
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  _notify() {
    if (this._notifying || !this._listeners?.size) return;
    this._notifying = true;
    try {
      for (const listener of [...this._listeners]) {
        try {
          listener(this.data);
        } catch (err) {
          console.warn('[Settings] change listener error:', err?.message || err);
        }
      }
    } finally {
      this._notifying = false;
    }
  }

  getMusicVolume() {
    this.adoptPersisted();
    return this.data.musicVolume;
  }
  setMusicVolume(v) {
    this.set('musicVolume', Math.max(0, Math.min(1, v)));
  }

  getSFXVolume() {
    this.adoptPersisted();
    return this.data.sfxVolume;
  }
  setSFXVolume(v) {
    this.set('sfxVolume', Math.max(0, Math.min(1, v)));
  }

  getHints() {
    this.adoptPersisted();
    return this.data.hints !== false;
  }
  setHints(value) {
    // Turning helpers back on restores automatic guidance; off means Off.
    this.adoptPersisted();
    const current = this.data.guidance;
    this.data.guidance = value ? (current === 'off' ? 'auto' : current) : 'off';
    return this.set('hints', !!value);
  }

  /** Stored preference: 'auto' | 'full' | 'light' | 'off'. */
  getGuidance() {
    this.adoptPersisted();
    return this.data.guidance;
  }
  setGuidance(value) {
    if (!GUIDANCE_PREFERENCES.includes(value)) return { ok: false, reason: 'invalid_guidance' };
    this.adoptPersisted();
    this.data.hints = value !== 'off';
    return this.set('guidance', value);
  }

  getSkipSeenDialogue() {
    return this.get('skipSeenDialogue') === true;
  }
  setSkipSeenDialogue(value) {
    return this.set('skipSeenDialogue', value === true);
  }

  getBattleSpeed() {
    this.adoptPersisted();
    return this.data.battleSpeed;
  }
  setBattleSpeed(value) {
    if (!BATTLE_SPEEDS.includes(value)) return { ok: false, reason: 'invalid_speed' };
    return this.set('battleSpeed', value);
  }

  getReduceMotion() {
    this.adoptPersisted();
    return this.data.reduceMotion;
  }
  setReduceMotion(value) {
    return this.set('reduceMotion', !!value);
  }
  getEffectsQuality() {
    this.adoptPersisted();
    return this.data.effectsQuality;
  }
  setEffectsQuality(value) {
    if (!['high', 'low'].includes(value)) return { ok: false, reason: 'invalid_quality' };
    return this.set('effectsQuality', value);
  }

  /** 'auto' | 'full' | 'reduced' | 'off' (see resolveAtmosphereMode for the effect). */
  getAtmosphere() {
    this.adoptPersisted();
    return this.data.atmosphere;
  }
  setAtmosphere(value) {
    if (!ATMOSPHERE_PREFERENCES.includes(value)) return { ok: false, reason: 'invalid_atmosphere' };
    return this.set('atmosphere', value);
  }

  /** Haptic feedback on (default) or off. */
  getVibration() {
    this.adoptPersisted();
    return this.data.vibration !== false;
  }
  setVibration(value) {
    return this.set('vibration', !!value);
  }

  /** The player's choice, or 'auto': canvasDensity's sharpBattlesOn says what it means here. */
  getSharpBattles() {
    this.adoptPersisted();
    return this.data.sharpBattles;
  }
  setSharpBattles(value) {
    return this.set('sharpBattles', !!value);
  }

  _save() {
    this.data.savedAt = Math.max(Date.now(), Number(this.data.savedAt || 0) + 1);
    let localOk = false;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      localOk = true;
    } catch (err) {
      console.warn('[Settings] localStorage write failed:', err?.message || err);
    }

    if (localOk && this.onSave) {
      try {
        this.onSave(this.data);
      } catch (err) {
        console.warn('[Settings] onSave callback error:', err?.message || err);
      }
    }

    return { ok: localOk };
  }
}
