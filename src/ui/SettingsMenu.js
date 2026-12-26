import { BATTLE_SPEEDS } from '../utils/combatTiming.js';
import { resolveAtmosphereMode } from '../art/atmosphereConfig.js';
import { detectMobileRuntime } from '../utils/runtimeFlags.js';
import { sharpBattlesOn } from '../utils/canvasDensity.js';
import { MenuSurface, element, button } from './MenuSurface.js';
import { GUIDANCE_LABELS, isVeteranMeta, resolveGuidance } from '../engine/Guidance.js';
import {
  PORTRAIT_BATTLE_CHANGE_EVENT,
  getPortraitBattlePreference,
  setPortraitBattlePreference,
  showPortraitBattleSetting,
} from '../utils/portraitBattle.js';
import { trackScrollEdges } from './scrollEdgeCue.js';
import { haptic, hapticsSupported } from '../utils/haptics.js';
import { buildInfoSection } from './BuildInfoSection.js';
let settingIds = 0;
const nextId = (name) => `re-setting-${name}-${++settingIds}`;

// Settings is read as controls, not sentences: a switch shows its state where the
// thumb rests, a three-way choice shows every option with the chosen one lit, and the
// volume reads as a meter. Each control keeps the words a screen reader and the specs
// read ("Reduce motion · On"); the visible separator is hidden, not removed.

/** A heading that groups the rows below it. */
function sectionHeading(text) {
  const heading = element('h3', text, 're-sec');
  return heading;
}

/** A row's help line, under its control. */
function helpLine(text) {
  return element('p', text, 're-setting-help');
}

/** Volume: − meter + with the percentage; the meter itself takes a tap. */
function volumeRow(label, read, write) {
  const row = element('div', null, 're-card re-setting-item re-volume');
  row.dataset.setting = label.toLowerCase().replace(/\s+/g, '-');
  const output = element('output');
  output.setAttribute('aria-live', 'polite');
  const meter = element('span', null, 're-meter');
  meter.setAttribute('aria-hidden', 'true');
  const pips = Array.from({ length: 10 }, () => element('i'));
  meter.append(...pips);
  const render = () => {
    const value = read();
    output.textContent = `${Math.round(value * 100)}%`;
    const lit = Math.round(value * 10);
    pips.forEach((pip, index) => pip.classList.toggle('is-lit', index < lit));
  };
  const set = (value) => {
    write(Math.max(0, Math.min(1, Math.round(value * 10) / 10)));
    render();
  };
  const down = button('−', () => set(read() - 0.1), 're-btn re-step');
  down.setAttribute('aria-label', `Decrease ${label.toLowerCase()}`);
  const up = button('+', () => set(read() + 0.1), 're-btn re-step');
  up.setAttribute('aria-label', `Increase ${label.toLowerCase()}`);
  // A tap on the meter sets the level it lands on (the buttons stay for every other
  // input). Not focusable: − and + already reach every level.
  meter.addEventListener('click', (event) => {
    const box = meter.getBoundingClientRect();
    if (!box.width) return;
    set(Math.ceil(((event.clientX - box.left) / box.width) * 10) / 10);
  });
  const head = element('div', null, 're-setting-head');
  output.className = 're-choice-value';
  head.append(element('span', label, 're-setting-name'), output);
  const controls = element('div', null, 're-volume-controls');
  controls.append(down, meter, up);
  row.append(head, controls);
  render();
  return row;
}

/** An on/off row: the whole row is the switch. Returns { item, render }. */
function switchRow(label, read, write, help, values = ['Off', 'On'], key) {
  const item = element('div', null, 're-card re-setting-item');
  const state = element('span', '', 're-switch-state');
  const control = button(
    '',
    () => {
      write(!read());
      render();
    },
    're-switch',
  );
  control.append(element('span', label, 're-setting-name'), element('span', ' · ', 're-vh'), state);
  const track = element('span', null, 're-switch-track');
  track.setAttribute('aria-hidden', 'true');
  track.append(element('span', null, 're-switch-knob'));
  control.append(track);
  if (key) item.dataset.setting = key;
  const render = () => {
    const enabled = Boolean(read());
    state.textContent = values[Number(enabled)];
    control.setAttribute('aria-pressed', String(enabled));
  };
  render();
  item.append(control);
  if (help) item.append(helpLine(help));
  return { item, control, render };
}

/**
 * A choice of a few named options, all in sight: the chosen one is lit. `help(value)`
 * says what the chosen option does. Returns { item, render }.
 */
function choiceRow(label, options, read, write, { key, help, note } = {}) {
  const item = element('div', null, 're-card re-setting-item re-choice');
  const id = nextId(key || 'choice');
  const name = element('span', label, 're-setting-name');
  name.id = id;
  const chosen = element('span', '', 're-choice-value');
  chosen.setAttribute('aria-hidden', 'true');
  const head = element('div', null, 're-setting-head');
  head.append(name, chosen);
  const group = element('div', null, 're-seg');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-labelledby', id);
  if (key) group.dataset.setting = key;
  const segments = options.map(([value, text]) => {
    const segment = button(
      text,
      () => {
        write(value);
        render();
      },
      're-seg-option',
    );
    segment.dataset.value = value;
    return segment;
  });
  group.append(...segments);
  const helpText = help ? helpLine('') : null;
  item.append(head, group);
  if (helpText) item.append(helpText);
  if (note) item.append(helpLine(note));
  const render = () => {
    const value = read();
    for (const segment of segments)
      segment.setAttribute('aria-pressed', String(segment.dataset.value === value));
    chosen.textContent = options.find(([v]) => v === value)?.[1] || '';
    if (helpText) helpText.textContent = help(value);
  };
  render();
  return { item, group, render };
}

export class SettingsMenu {
  constructor(scene, onClose) {
    this.surface = new MenuSurface(scene, 'Settings', onClose, { modal: true });
    // Upright phones show Settings as a full-screen sheet (cohesion.css).
    this.surface.root.classList.add('re-settings');
    const settings = scene.registry.get('settings');
    const audio = scene.registry.get('audio');
    const list = element('div', null, 're-scroll re-menu re-settings-list');

    // ── Sound ──
    list.append(
      sectionHeading('Sound'),
      volumeRow(
        'Music',
        () => settings.getMusicVolume(),
        (value) => {
          settings.setMusicVolume(value);
          audio?.setMusicVolume(value);
        },
      ),
      volumeRow(
        'Sound effects',
        () => settings.getSFXVolume(),
        (value) => {
          settings.setSFXVolume(value);
          audio?.setSFXVolume(value);
          audio?.playSFX('sfx_confirm');
        },
      ),
    );

    // ── Play ──
    list.append(sectionHeading('Play'));
    // Guidance: Full / Light / Off. Shows the effective level; while untouched it is
    // Full for a save slot that has not finished a run and Light afterwards.
    const effectiveGuidance = () =>
      resolveGuidance(settings.getGuidance?.() || 'auto', {
        veteran: isVeteranMeta(scene.registry.get('meta')),
      });
    const guidanceHelp = {
      full: 'Field notes while you play (a fragile unit moved into reach, healing, your first turn) plus first-use explanations.',
      light: 'First-use explanations only. In the prologue, Light hides its tips.',
      off: 'No notes. In the prologue, Off also hides its field notes and guided steps (the story stays).',
    };
    list.append(
      choiceRow(
        'Guidance',
        ['full', 'light', 'off'].map((value) => [value, GUIDANCE_LABELS[value]]),
        effectiveGuidance,
        (value) => settings.setGuidance?.(value),
        {
          key: 'guidance',
          help: (value) => guidanceHelp[value] || '',
          note: 'New saves start on Full, then Light after a finished run.',
        },
      ).item,
    );
    list.append(
      choiceRow(
        'Battle speed',
        BATTLE_SPEEDS.map((value) => [value, `${value[0].toUpperCase()}${value.slice(1)}`]),
        () => settings.getBattleSpeed(),
        (value) => settings.setBattleSpeed(value),
        {
          key: 'battle-speed',
          help: () => 'Speeds up combat effects; dialogue and decisions stay at your pace.',
        },
      ).item,
    );
    list.append(
      switchRow(
        'Skip seen dialogue',
        () => settings.getSkipSeenDialogue?.() === true,
        (value) => settings.setSkipSeenDialogue(value),
        'Automatically skip run openings and act transitions already read in this save slot. New story variants, bosses and recruitment still appear.',
        undefined,
        'skip-seen-dialogue',
      ).item,
    );
    const hints = element('div', null, 're-card re-setting-item');
    const hintStatus = element('p', '', 're-setting-help');
    hintStatus.setAttribute('role', 'status');
    hints.append(
      button('Reset hints for this save slot', () => {
        const slotHints = scene.registry.get('hints');
        slotHints?.reset?.();
        hintStatus.textContent = slotHints
          ? 'Hints reset for this save slot.'
          : 'Start or select a save slot first.';
      }),
      hintStatus,
    );
    list.append(hints);

    // ── Display ──
    list.append(sectionHeading('Display'));
    list.append(
      switchRow(
        'Reduce motion',
        () => settings.getReduceMotion(),
        (value) => settings.setReduceMotion(value),
        'Keep combat information still. Removes lunges, sliding banners and camera shake.',
        undefined,
        'reduce-motion',
      ).item,
    );
    list.append(
      choiceRow(
        'Effects quality',
        [
          ['low', 'Low'],
          ['high', 'High'],
        ],
        () => (settings.getEffectsQuality() === 'high' ? 'high' : 'low'),
        (value) => settings.setEffectsQuality(value),
        {
          key: 'effects-quality',
          help: () =>
            'Low simplifies visual effects. Dialogue and combat information remain visible.',
        },
      ).item,
    );
    list.append(
      switchRow(
        'Sharp battles',
        () => sharpBattlesOn(settings),
        (value) => settings.setSharpBattles?.(value),
        'Draws battles at your screen’s full detail. Uses more battery. Needs High effects quality.',
        undefined,
        'sharp-battles',
      ).item,
    );
    // Atmosphere: the battlefield's act mood (grade, vignette, night darkness, weather). Shows the
    // effective mode; while untouched it follows the device default.
    const effectiveAtmosphere = () =>
      resolveAtmosphereMode(settings.getAtmosphere?.() || 'auto', {
        mobile: detectMobileRuntime(),
      }).mode;
    const atmosphereHelp = {
      full: 'Light, color, night darkness and weather on the battlefield.',
      reduced: 'Saves battery: no grain, lighter nights, light weather.',
      off: 'A plain battlefield: no grade, night darkness or weather.',
    };
    list.append(
      choiceRow(
        'Atmosphere',
        [
          ['full', 'Full'],
          ['reduced', 'Reduced'],
          ['off', 'Off'],
        ],
        effectiveAtmosphere,
        (value) => settings.setAtmosphere?.(value),
        {
          key: 'atmosphere',
          help: (value) => atmosphereHelp[value] || '',
          note: 'Default: Reduced on phones, Full on desktop. Low effects quality caps it at Reduced; Reduce motion stops the weather.',
        },
      ).item,
    );
    // Only on a device that can vibrate (the Capacitor haptics plugin, or a touch browser
    // with navigator.vibrate): elsewhere the switch would do nothing.
    if (hapticsSupported()) {
      list.append(
        switchRow(
          'Vibration',
          () => settings.getVibration?.() !== false,
          (value) => {
            settings.setVibration?.(value);
            if (value) haptic('medium');
          },
          'Short pulses for blows, kills, level-ups and cursor steps. Off silences them.',
          undefined,
          'vibration',
        ).item,
      );
    }
    // Touch devices only: device-local, never synced (see utils/portraitBattle.js). On by
    // default on a phone. Not in the iPad app, which holds the screen in landscape.
    if (showPortraitBattleSetting({ mobile: detectMobileRuntime() })) {
      const { item, render: renderPortrait } = switchRow(
        'Portrait mode',
        () => getPortraitBattlePreference(),
        (value) => setPortraitBattlePreference(value),
        'Hold the phone upright to play. Off: the game stays sideways.',
        undefined,
        'portrait-mode',
      );
      list.append(item);
      // The rotate prompt's "Play upright" can turn it on while this menu is open
      // behind the prompt: keep the label true to the setting.
      if (typeof window !== 'undefined') {
        window.addEventListener(PORTRAIT_BATTLE_CHANGE_EVENT, renderPortrait);
        const destroySurface = this.surface.destroy.bind(this.surface);
        this.surface.destroy = () => {
          window.removeEventListener(PORTRAIT_BATTLE_CHANGE_EVENT, renderPortrait);
          destroySurface();
        };
      }
    }
    // Last: what a bug report needs (commit, platform, app build, where the run stands).
    list.append(sectionHeading('About'));
    this.buildInfo = buildInfoSection(scene);
    list.append(this.buildInfo.element);
    this.surface.body.append(list);
    // The long list fades the edge that has more to scroll.
    this.edges = trackScrollEdges(list);
    this.surface.focusContent();
  }
  destroy() {
    this.buildInfo?.destroy();
    this.edges?.destroy();
    this.surface.destroy();
  }
}
