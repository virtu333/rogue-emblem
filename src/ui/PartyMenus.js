import { resolveDeploymentSelection } from '../engine/DeploymentSelection.js';
import { traitLines, markLine } from './traitContent.js';
import { MenuSurface, element, button } from './MenuSurface.js';
import { unitPortrait, withUnitFace } from './unitPortrait.js';
import { getDisplayLevel, inventoryDisplayOrder } from '../engine/UnitManager.js';
import { findCommander } from '../engine/Commander.js';
import { isStandaloneScriptedBattle } from '../engine/ScriptedBattle.js';
import { previewObjectives } from '../engine/ObjectivePreview.js';
import { MobileRosterSheet } from './MobileRosterSheet.js';
import { getStaticCombatStats } from '../engine/Combat.js';
import { lentSkillLine } from '../engine/AccessorySkillNames.js';
import { transitionToScene, TRANSITION_REASONS } from '../utils/SceneRouter.js';
import { candidateCards } from './choiceContent.js';
import {
  choiceReducedMotion,
  draftFooter,
  draftRow,
  draftScrollTop,
  fitDraft,
  keepDraftScroll,
  sealChoice,
  softList,
  statLegend,
  unitCardLabel,
  unitChoiceCard,
} from './choiceCards.js';
import { unitTemperament } from './unitVoiceDisplay.js';
import { portraitListLayout, watchPortraitListLayout } from './portraitListLayout.js';
import { recruitDetail, recruitPick } from './recruitBoard.js';

function unitRow(scene, gameData, unit, action, selected) {
  const row = button(null, action, 're-btn re-row re-party-row');
  row.setAttribute('aria-pressed', String(selected));
  const portrait = unitPortrait(scene, gameData, unit, 'mr-unit-face');
  if (portrait) row.append(portrait);
  row.append(
    element('strong', unit.name),
    element(
      'small',
      `${unit.className} · Lv ${getDisplayLevel(unit)} · HP ${unit.currentHP}/${unit.stats.HP}`,
    ),
  );
  return row;
}
export function describeUnit(gameData, unit, scene = null) {
  const box = element('div');
  box.append(
    withUnitFace(element('h3', unit.name), scene, gameData, unit),
    element(
      'p',
      gameData.classes?.find((c) => c.name === unit.className)?.description || unit.className,
    ),
  );
  box.append(
    element(
      'p',
      ['HP', 'STR', 'MAG', 'SKL', 'SPD', 'DEF', 'RES', 'LCK', 'MOV']
        .map((key) => `${key} ${unit.stats[key]}`)
        .join(' · '),
    ),
  );
  if (unit.proficiencies?.length)
    box.append(element('p', unit.proficiencies.map((p) => `${p.type} ${p.rank}`).join(' · ')));
  for (const trait of traitLines(unit, gameData))
    box.append(element('p', `${trait.special ? 'Special · ' : ''}${trait.name}: ${trait.text}`));
  const mark = markLine(unit, gameData);
  if (mark) box.append(element('p', `Mark · ${mark.name}: ${mark.text}`));
  for (const id of unit.skills || []) {
    const skill = gameData.skills?.find((s) => s.id === id);
    box.append(element('p', `${skill?.name || id}: ${skill?.description || ''}`));
  }
  // An accessory's skill is lent, not learned: its own line, never counted with the list above.
  const lent = lentSkillLine(unit, gameData.skills);
  if (lent)
    box.append(
      element(
        'p',
        lent.known
          ? `${lent.name}: ${lent.label}`
          : `${lent.label}: ${lent.name}${lent.text ? `: ${lent.text}` : ''}`,
      ),
    );
  if (unit.inventory?.length)
    box.append(
      element(
        'p',
        inventoryDisplayOrder(unit)
          .map((w) => `${w === unit.weapon ? 'E ' : ''}${w.name}`)
          .join(' · '),
      ),
    );
  const combat = getStaticCombatStats(unit, unit.weapon);
  box.append(
    element('p', `Atk ${combat.atk} · AS ${combat.as} · Hit ${combat.hit} · Crit ${combat.crit}`),
  );
  return box;
}

// Boss recruit and lord arrival: the draft. Candidates stand side by side as
// cards (portrait, crest, idling sprite, stats against each other, traits,
// the roster cue), or upright as faces over the picked one in full
// (recruitBoard.js); confirm seals the picked one and hands the
// unit to the caller, whose join ceremony follows. `resolve` is the same
// one-shot command as before; nothing here touches the run. `hints: false`
// (the boss reward) shows the units without advice: no roster cue, no
// best-in-draft / grows-fastest marks or legend, no hold tip in the details.
export function showArrivalMenu(
  owner,
  title,
  candidates,
  resolve,
  { skip = false, reroll = null, hints = true } = {},
) {
  const lord = title === 'Lord arrival';
  const confirmLabel = lord ? 'Welcome' : 'Recruit';
  let selected = candidates[0];
  let done = false;
  let sealing = false;
  let unwatch = null;
  const finish = (unit) => {
    if (done || surface.destroyed) return;
    done = true;
    unwatch?.();
    resolve(unit);
  };
  const decline = () => {
    if (!sealing) finish(null);
  };
  const feedback = element('span', null, 'ch-feedback');
  feedback.setAttribute('role', 'status');
  const surface = new MenuSurface(owner.scene, title, () => {
    if (skip) decline();
    else if (!sealing) feedback.textContent = 'Choose a lord and press Welcome to continue.';
  });
  owner.domMenu = surface;
  surface.root.classList.add('ch-arrival');
  surface.header.querySelector('h2').textContent = lord ? 'Choose a lord' : 'Choose a recruit';
  if (choiceReducedMotion(owner.scene)) surface.root.classList.add('is-still');
  surface.header.querySelector('button').remove();
  // The other ways out: in the header beside the cards, words under the gold button upright.
  const exits = [];
  if (skip) exits.push(button('Take nobody', decline));
  if (reroll)
    exits.push(
      button('Reroll', () => {
        if (!done && !sealing) {
          done = true;
          unwatch?.();
          reroll();
        }
      }),
    );
  const units = candidates.map((c) => c.unit);
  const content = candidateCards(units, {
    roster: owner.runManager?.roster || owner.scene?.runManager?.roster || [],
    gameData: owner.gameData,
    temperamentOf: (unit) => unitTemperament(owner.scene, unit),
    hints,
  });
  const PICKED = ':is(.ch-card, .rb-pick)[aria-pressed="true"]';
  const focusPicked = () => surface.body.querySelector(PICKED)?.focus({ preventScroll: true });
  const pick = (candidate) => {
    if (sealing || done) return;
    if (selected !== candidate) owner.scene?.registry?.get?.('audio')?.playSFX?.('sfx_cursor');
    selected = candidate;
    render();
    focusPicked();
  };
  const openDetails = (opener) => {
    if (sealing || (owner.inspector && !owner.inspector.destroyed)) return;
    surface.root.inert = true;
    owner.inspector = new MobileRosterSheet({
      scene: owner.scene,
      gameData: owner.gameData,
      units,
      index: candidates.indexOf(selected),
      run: null,
      tips: hints,
      onClose: () => {
        owner.inspector.destroy();
        surface.root.inert = false;
        (opener?.isConnected ? opener : surface.body.querySelector(PICKED))?.focus();
      },
    });
  };
  const confirmButton = (label, row) =>
    button(
      label,
      () => {
        if (sealing || done) return;
        sealing = true;
        for (const b of surface.root.querySelectorAll('button')) b.disabled = true;
        owner.scene?.registry?.get?.('audio')?.playSFX?.('sfx_confirm');
        sealChoice(row, row.querySelector(PICKED), choiceReducedMotion(owner.scene), () =>
          finish(selected.unit),
        );
      },
      're-btn re-btn--primary',
    );
  const renderUpright = () => {
    const row = element('div', null, 'rb-picks');
    candidates.forEach((candidate, i) =>
      row.append(
        recruitPick({
          scene: owner.scene,
          gameData: owner.gameData,
          unit: candidate.unit,
          content: content[i],
          selected: selected === candidate,
          onSelect: () => pick(candidate),
        }),
      ),
    );
    const detail = softList(
      recruitDetail({
        gameData: owner.gameData,
        unit: selected.unit,
        content: content[candidates.indexOf(selected)],
        count: candidates.length,
        hints,
        openDetails: () => openDetails(surface.body.querySelector('.re-info-btn')),
      }),
    );
    const footer = element('div', null, 'rb-footer');
    const words = element('div', null, 'rb-exits');
    words.append(...exits);
    footer.append(feedback, confirmButton(`${confirmLabel} ${selected.unit.name}`, row), words);
    surface.body.replaceChildren(row, detail, footer);
  };
  const renderCards = () => {
    const scrollTop = draftScrollTop(surface.body);
    const row = draftRow(candidates.length, 'ch-candidates');
    candidates.forEach((candidate, i) => {
      const card = unitChoiceCard({
        scene: owner.scene,
        gameData: owner.gameData,
        unit: candidate.unit,
        content: content[i],
        selected: selected === candidate,
        label: unitCardLabel(content[i]),
        onSelect: () => pick(candidate),
      });
      row.append(card);
    });
    surface.header.append(...exits);
    const inspect = button('Full unit details', () => openDetails(inspect));
    const { footer, lead } = draftFooter(inspect, confirmButton(confirmLabel, row));
    if (hints) lead.append(statLegend());
    lead.append(feedback);
    surface.body.replaceChildren(row, footer);
    keepDraftScroll(row, scrollTop);
    stopFit = fitDraft(row);
  };
  let stopFit = null;
  const render = () => {
    stopFit?.();
    stopFit = null;
    const upright = portraitListLayout();
    surface.root.classList.toggle('is-upright', upright);
    if (upright) renderUpright();
    else renderCards();
  };
  render();
  focusPicked();
  // Turned while it is up: the same pick, drawn the other way (an open sheet stays over it).
  unwatch = watchPortraitListLayout(() => {
    if (surface.destroyed) unwatch();
    else if (!sealing && !done) render();
  });
}

/**
 * The deploy menu's objective words. The menu opens before the map exists, so a defeat set
 * piece's kind and targets come from its data (ObjectivePreview), the params' legacy string being
 * only its family; any kind without words here reads as the rout it started as.
 */
export function deployObjectiveLine(battleParams, setPieces, mapTemplates = null) {
  const preview = previewObjectives(battleParams, setPieces, mapTemplates);
  const words = {
    rout: 'Rout: defeat all enemies',
    seize: 'Seize: defeat the boss, then capture the throne with a Lord',
    escape: 'Escape: only Lords must exit; others retreat safely',
    defeat: preview?.view.primary.map((p) => p.text).join(' '),
  };
  return words[preview?.kind ?? battleParams?.objective] || words.rout;
}

export function showDeploymentMenu(owner, roster, limits, onConfirm, initialNames) {
  const { scene, gameData, runManager } = owner;
  let commander = findCommander(roster);
  const selected = new Set(resolveDeploymentSelection(roster, limits, [...(initialNames || [])]));
  let busy = false;
  // Back returns to the route map; a standalone prologue replay (no run) to the title.
  const replay = !runManager && isStandaloneScriptedBattle(scene?.battleParams, runManager);
  const surface = new MenuSurface(scene, 'Deploy units', async () => {
    if (busy || (!runManager && !replay)) return;
    busy = true;
    try {
      const ok = replay
        ? await transitionToScene(scene, 'Title', { gameData }, { reason: TRANSITION_REASONS.BACK })
        : await transitionToScene(
            scene,
            'NodeMap',
            { gameData, runManager },
            { reason: TRANSITION_REASONS.BACK },
          );
      if (ok) owner._cleanup();
      else
        status.textContent = replay
          ? 'Could not leave. Try again.'
          : 'Could not return to map. Try again.';
    } finally {
      busy = false;
    }
  });
  owner.domMenu = surface;
  surface.header.querySelector('button').textContent = 'Back';
  const rosterButton = button('Roster', () => {
    if (busy || (owner.inspector && !owner.inspector.destroyed)) return;
    const names = new Set([...selected].map((unit) => unit.name));
    surface.root.inert = true;
    owner.inspector = new MobileRosterSheet({
      scene,
      gameData,
      units: runManager.roster,
      run: runManager,
      overview: true,
      isDeployed: (unit) => names.has(unit.name),
      onClose: () => {
        owner.inspector.destroy();
        surface.root.inert = false;
        roster = runManager.getRoster?.() || roster;
        scene.roster = roster;
        commander = findCommander(roster);
        selected.clear();
        if (commander) selected.add(commander);
        for (const unit of roster)
          if (names.has(unit.name) && selected.size < limits.max) selected.add(unit);
        render();
        rosterButton.focus();
      },
    });
  });
  // A standalone prologue replay has no run (no roster sheet to open, nothing to save).
  if (runManager) surface.header.append(rosterButton);
  const status = element('p');
  status.setAttribute('role', 'status');
  const objectiveLine = deployObjectiveLine(
    scene.battleParams,
    gameData?.setPieces,
    gameData?.mapTemplates,
  );
  const list = element('div', null, 're-scroll re-party-list');
  const confirm = button(
    'Deploy',
    () => {
      if (busy || surface.destroyed || selected.size < limits.min || selected.size > limits.max)
        return;
      busy = true;
      owner._cleanup();
      onConfirm(roster.filter((unit) => selected.has(unit)));
    },
    're-btn re-btn--primary',
  );
  const render = () => {
    list.replaceChildren();
    status.textContent = `${selected.size} / ${limits.max} selected · Minimum ${limits.min} · ${objectiveLine}${limits.lockedTo ? ` · This battle's field was set for ${limits.lockedTo} units when you first entered it` : ''}`;
    confirm.disabled = selected.size < limits.min || selected.size > limits.max;
    for (const unit of roster) {
      const row = unitRow(
        scene,
        gameData,
        unit,
        () => {
          if (busy || unit === commander) return;
          if (selected.has(unit)) selected.delete(unit);
          else if (selected.size < limits.max) selected.add(unit);
          render();
          list.children[roster.indexOf(unit)]?.focus();
        },
        selected.has(unit),
      );
      if (unit === commander) row.append(element('small', 'Commander · Required'));
      row.setAttribute(
        'aria-disabled',
        String(unit === commander || (!selected.has(unit) && selected.size >= limits.max)),
      );
      list.append(row);
    }
  };
  surface.body.style.display = 'flex';
  surface.body.style.flexDirection = 'column';
  surface.body.style.gap = '8px';
  const selectionActions = element('div');
  selectionActions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;flex-shrink:0';
  const restore = button('Same as last battle', () => {
    if (busy) return;
    selected.clear();
    for (const unit of resolveDeploymentSelection(roster, limits, runManager?.lastDeployment))
      selected.add(unit);
    render();
  });
  restore.disabled = !runManager?.lastDeployment?.length;
  const clear = button('Clear optional selections', () => {
    if (busy) return;
    selected.clear();
    if (commander) selected.add(commander);
    render();
  });
  selectionActions.append(restore, clear);
  surface.body.append(status, selectionActions, list, confirm);
  render();
  surface.focusContent();
}
