import { getCloudSaveConflict } from '../engine/CloudSaveConflict.js';
import { MenuSurface, element, button } from './MenuSurface.js';
import { MAX_SLOTS, getSlotSummary } from '../engine/SlotManager.js';
import { TRANSITION_REASONS } from '../utils/SceneRouter.js';
import { deedsOfTheMarchSection } from './deedDisplay.js';
import { slotCardModel } from './slotCardModel.js';
import { latestSlot } from './titleMenuModel.js';
import { buildSlotCard, mountSlotPickerArt } from './SlotPickerView.js';
import { ngPlusResultNote } from './ngPlusModel.js';
import { gradeRunOf } from '../engine/RunLedger.js';
import { firstLossTopUpNote } from '../engine/FirstUpgrades.js';
import { runSummaryModel } from './runSummaryModel.js';
import { runRememberBlock } from './runRememberView.js';
import { mountRunSummaryPlate, renderRunSummary } from './runSummaryView.js';
import { choiceReducedMotion } from './choiceCards.js';

/** Shown when a finished run's rewards could not be written (they retry on Continue). */
const PAYOUT_PENDING_NOTE =
  "Rewards couldn't be saved yet. They'll be added the next time you open this slot.";

export function runResultMenu(scene, rewards, meta) {
  const leave = (home) =>
    scene._attemptSceneTransition(
      home ? 'HomeBase' : 'Title',
      home ? TRANSITION_REASONS.RETURN_HOME : TRANSITION_REASONS.RETURN_TITLE,
    );
  const menu = new MenuSurface(
    scene,
    scene.result === 'victory' ? 'Run complete' : 'Game over',
    () => leave(true),
  );
  // The summary's own word leads (runSummaryView.js): the dialog keeps its name, Escape and
  // Cancel still go home, and the header steps aside.
  menu.root.classList.add('re-run-flow', 'rs-summary');
  menu.header.querySelector('button').textContent = 'Home Base';
  menu.header.hidden = true;
  const rm = scene.runManager;
  const model = runSummaryModel(rm, {
    result: scene.result,
    rewards,
    meta,
    gameData: scene.gameData,
    grade: gradeRunOf(rm, scene.result),
  });
  menu.root.classList.add(`is-${model.tone}`);
  const reducedMotion = () => choiceReducedMotion(scene);
  if (reducedMotion()) menu.root.classList.add('is-static');
  const badge =
    scene.result === 'victory' &&
    meta?.runRecords?.some(
      (record) =>
        record.id === (rm.runRecordId || `legacy-${rm.runSeed}`) && record.noMetaMode === true,
    )
      ? 'Badge earned: No Meta Victory'
      : '';
  const notes = [];
  const topUp = rewards.appliedToMeta !== false && firstLossTopUpNote(rewards);
  if (topUp) notes.push(topUp);
  const ngPlusNote = rewards.appliedToMeta !== false && ngPlusResultNote(meta, rm);
  if (ngPlusNote) notes.push(ngPlusNote);
  if (meta && rewards.appliedToMeta === false) notes.push(PAYOUT_PENDING_NOTE);
  // The Battle report (last battle's timeline) is off for now: it misbehaved on the
  // phone (playtest 2026-09-29). The run still records rm.lastBattleReport.
  const primary = renderRunSummary(menu, scene, model, {
    badge,
    notes,
    deeds: deedsOfTheMarchSection(rm),
    remember: rewards.appliedToMeta === false ? null : runRememberBlock(scene, meta),
    still: reducedMotion(),
    actions: [
      ['Home Base', () => leave(true), true],
      ['Title', () => leave(false)],
    ],
  });
  const plate = mountRunSummaryPlate(menu.root, model.plate, reducedMotion);
  const destroy = menu.destroy.bind(menu);
  menu.destroy = () => {
    plate?.destroy();
    destroy();
  };
  // Home Base takes the focus, so Confirm goes home, without scrolling the summary to it.
  if (primary) primary.focus({ preventScroll: true });
  else menu.focusContent();
  return menu;
}

export function slotMenu(scene) {
  const menu = new MenuSurface(scene, 'Select save', () => scene.requestCancel());
  menu.root.classList.add('re-run-flow', 'sp-shrine');
  menu.header.querySelector('button').textContent = 'Back to Title';
  menu.header.append(element('p', 'Three candles. Three chronicles.', 'sp-motto'));
  const reducedMotion = () => choiceReducedMotion(scene);
  const art = mountSlotPickerArt(menu.root, { reducedMotion });
  let kindling = false;
  const kindle = (card, slot, summary) => {
    if (kindling || scene.isTransitioning) return;
    kindling = true;
    card.classList.add('is-kindling');
    menu.root.classList.add('is-choosing');
    const settle = () => {
      kindling = false;
      if (menu.destroyed || scene.isTransitioning) return;
      card.classList.remove('is-kindling');
      menu.root.classList.remove('is-choosing');
    };
    // The flare plays while the scene transition runs: selection is never delayed,
    // so dialogs (suspended battle, cloud choice) open exactly as before.
    Promise.resolve(scene.selectSlot(slot, summary)).finally(settle);
  };
  menu.render = () => {
    menu.body.replaceChildren();
    art.refresh();
    const cards = element('div', null, 'sp-cards');
    const now = Date.now();
    const summaries = Array.from({ length: MAX_SLOTS }, (_, i) => getSlotSummary(i + 1));
    // The save played last wears a gold rim, so a returning player finds it at once.
    const latest = latestSlot(summaries);
    for (let slot = 1; slot <= MAX_SLOTS; slot++) {
      const summary = summaries[slot - 1];
      const model = slotCardModel(slot, summary, {
        gameData: scene.gameData,
        now,
        conflict: Boolean(summary && getCloudSaveConflict(slot)),
      });
      if (slot === latest) model.latest = true;
      cards.append(
        buildSlotCard(model, {
          onPrimary: (card) => kindle(card, slot, summary),
          onDelete: () => scene.confirmDelete(slot, summary),
        }),
      );
    }
    menu.body.append(cards);
    menu.focusContent();
  };
  const destroy = menu.destroy.bind(menu);
  menu.destroy = () => {
    art.destroy();
    destroy();
  };
  menu.render();
  return menu;
}

export function slotDialog(scene, title, message, actions) {
  const close = () => scene.requestCancel({ allowExit: false });
  const menu = new MenuSurface(scene, title, close, { modal: true });
  menu.root.classList.add('re-run-flow');
  const copy = element('p', message);
  copy.style.whiteSpace = 'pre-line';
  menu.body.append(copy);
  const row = element('div', null, 're-flow-actions');
  for (const [label, act, primary] of actions)
    row.append(button(label, act, primary ? 're-btn re-btn--primary' : 're-btn'));
  menu.body.append(row);
  menu.focusContent();
  return menu;
}
