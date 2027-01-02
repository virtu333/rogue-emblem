import { ignoreRepeatedActivation } from '../utils/domInputBoundary.js';
import { DOM_INPUT_EVENTS } from '../utils/domUI.js';
import { DOM_UI_DEPTHS } from '../utils/uiDepths.js';
import { element, button } from './MenuSurface.js';
import { hasOpenOverlay, isTopOverlay } from '../utils/overlayStack.js';
import { pushInputScope, popInputScope } from '../utils/inputFocus.js';
import { InputAction } from '../utils/InputActions.js';
import { createHealthBar } from './healthBar.js';
import { pc98PortraitElement, portraitFaction, portraitIdForUnit } from './portraitArt.js';
import { createRouteGraph } from './RouteGraph.js';
import {
  appendLoomCardNote,
  createLoomHeading,
  renderLoomCard,
  trackLoomCardOverflow,
} from './LoomPanels.js';
import { portraitListLayout, watchPortraitListLayout } from './portraitListLayout.js';
import { throttledRead } from '../utils/throttledRead.js';
import { createEclipseMedallion, openEclipseCard } from './EclipsePanels.js';
import { fallToastText, kindlePrice } from '../engine/EclipseSystem.js';
import { showMinorHint } from './HintDisplay.js';
import { rosterBenchedUnseen } from '../engine/SkillLoadout.js';
import { playCue } from './ceremonyMusic.js';
import { isPrologueRun } from '../engine/ScriptedBattle.js';
import { rewardsOwed } from '../engine/LevelUpNotice.js';
import { eventState } from '../engine/EventCommands.js';
import { swapCalledAt } from '../engine/CalledRecruits.js';
import { describeBurdens } from '../engine/Burdens.js';
import {
  contractRewardOwedAt,
  describeContract,
  describeOwedContract,
} from '../engine/Contracts.js';
import { contractChipModel, owedContractChipModel } from './eventMenuModel.js';
import { riteChipModel } from './riteModel.js';
import { riteNoteContent } from './RiteView.js';
import { showRunGold } from './countUp.js';
import { guidanceLevelOf } from './guidanceGate.js';
import { createMoreAboveArrow } from './moreAboveArrow.js';
import { withCommas } from '../utils/numberText.js';

const ECLIPSE_TOAST_MS = 4200;
// How long an event's change to the route (a new road, a redrawn place) stays ringed.
const ROUTE_CHANGE_MS = 7000;

/** Every node the party can still reach from the available choices (inclusive). */
function reachableFrom(nodes, available) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const seen = new Set();
  const stack = [...available];
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id) || !byId.has(id)) continue;
    seen.add(id);
    for (const e of byId.get(id).edges || []) stack.push(e);
  }
  return seen;
}

// Node choice/encounters still go through NodeMapScene.onNodeClick and RunManager.
// The route is drawn as the Loom (RouteGraph); selection is local presentation state
// until Travel commits it.
export class NodeMapMenu {
  constructor(scene) {
    this.scene = scene;
    this.root = element('section', null, 're re-screen re-node-map re-loom-screen');
    this.root.style.setProperty('--re-z', DOM_UI_DEPTHS.ROUTE);
    this.root.setAttribute('aria-label', 'Campaign route');
    for (const type of DOM_INPUT_EVENTS)
      this.root.addEventListener(type, (e) => e.stopPropagation());
    this.root.addEventListener('keydown', (e) => {
      if (ignoreRepeatedActivation(e)) return;
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        scene.requestCancel();
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        this._moveFocus(['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 1);
      }
    });
    document.getElementById('game-wrapper').append(this.root);
    this.sync = () => {
      const s = this.scene;
      const hidden = !!(
        !s.isSceneReady ||
        s.shopOverlay ||
        s.churchOverlay ||
        s.eventOverlay ||
        s.colosseumOverlay?.visible ||
        s._colosseumLoading ||
        s.rosterOverlay?.visible ||
        s.pauseOverlay?.visible ||
        // The Eclipse card is read over the loom it explains.
        (hasOpenOverlay(s) && !isTopOverlay(s, this._eclipseCard?.surface?.token)) ||
        s.isTransitioning ||
        s.battleLaunchInFlight
      );
      if (this.root.hidden !== hidden || this.ownsInput == null) {
        this.root.hidden = hidden;
        if (hidden) popInputScope(this);
        else
          pushInputScope(this, (action, payload) => {
            if ([InputAction.CANCEL, InputAction.PAUSE].includes(action)) scene.requestCancel();
            if (action === InputAction.ROSTER) scene._openRoster();
            if (action === InputAction.NAVIGATE) this._moveFocus(payload?.dy || payload?.dx || 1);
            if (action === InputAction.CONFIRM && this.root.contains(document.activeElement))
              document.activeElement.click();
          });
        this.ownsInput = !hidden;
        if (!hidden) {
          this._syncRosterFlag();
          // Guidance may have changed in Settings while the route was covered.
          this._syncScrollHint();
        }
        // Glints and vision dashes only run while the route can be seen.
        this.routeGraph?.setActive(!hidden);
        if (!hidden)
          this.root.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
      }
      const reduced = this._reducedMotion();
      if (reduced !== this._lastReduced) {
        this._lastReduced = reduced;
        this.routeGraph?.refreshMotion();
      }
      this._syncEclipseFalls(hidden);
    };
    scene.events.on('postupdate', this.sync);
    // Turning the phone moves the sheet's controls into reading order for the new
    // layout (and the Eclipse's fall line to where that layout shows it).
    this._unwatchLayout = watchPortraitListLayout(() => {
      this._orderSheet();
      this._placeToast();
    });
    this.shutdown = () => this.destroy();
    scene.events.once('shutdown', this.shutdown);
  }

  _reducedMotion() {
    // The settings read parses storage; sync() and the fx loop ask every frame.
    this._readReduced ||= throttledRead(
      () => !!this.scene.registry?.get?.('settings')?.getReduceMotion?.(),
    );
    return this._readReduced();
  }

  _available() {
    const rm = this.scene.runManager;
    const available = new Set(rm.getAvailableNodes().map((n) => n.id));
    for (const node of rm.nodeMap.nodes)
      if (rm.canReenterService?.(node.id)) available.add(node.id);
    return available;
  }

  /**
   * Keep the selection on the road ahead. Nothing selected yet, or the stop the party has just
   * finished (a shop, church or ruins it may still re-enter): the next stop is selected, so the
   * gold button travels on. Once per stop: a player who taps the finished stop keeps it.
   */
  _selectOnward(nodes, available) {
    const rm = this.scene.runManager;
    const onward = new Set(rm.getAvailableNodes().map((n) => n.id));
    const first = nodes.find((n) => onward.has(n.id))?.id;
    if (!nodes.some((n) => n.id === this.selected))
      this.selected = first || nodes.find((n) => available.has(n.id))?.id || nodes[0]?.id;
    if (
      this.selected === rm.currentNodeId &&
      this._leftStop !== this.selected &&
      rm.canReenterService?.(this.selected)
    ) {
      this._leftStop = this.selected;
      if (first) this.selected = first;
    }
  }

  render() {
    const s = this.scene,
      rm = s.runManager,
      nodes = rm.nodeMap.nodes;
    const available = this._available();
    // The Eclipse: the act's fall state, and the falls whose ceremony has not played.
    this._playedFalls ||= new Set();
    const eclipse = rm.getEclipseView?.({ reachableIds: reachableFrom(nodes, available) }) || null;
    this.eclipseView = eclipse;
    const pendingFalls = new Set(
      (eclipse?.unseen || []).map((n) => n.id).filter((id) => !this._playedFalls.has(id)),
    );
    this._selectOnward(nodes, available);
    const focus = this.root.contains(document.activeElement)
      ? document.activeElement.dataset.node
      : null;
    // Preserve browsing position across selection, services and redraws of the same
    // act (even if the loom turned upright meanwhile); a new act's loom anchors on its
    // first choices.
    const sameMap = this._nodeMap === rm.nodeMap;
    const scroll = sameMap ? (this.routeGraph?.scrollPosition ?? null) : null;
    this._nodeMap = rm.nodeMap;
    this.routeGraph?.destroy();
    this.root.replaceChildren();

    const current = nodes.find((n) => n.id === rm.currentNodeId) ? rm.currentNodeId : null;
    this.routeGraph = createRouteGraph({
      nodes,
      startNodeId: rm.nodeMap.startNodeId,
      available,
      currentId: current,
      selectedId: this.selected,
      actId: rm.nodeMap.actId,
      reducedMotion: () => this._reducedMotion(),
      onSelect: (id) => this._select(id),
      eclipse,
      pendingFalls,
    });
    const model = this.routeGraph.model;

    const header = element('header', null, 're-header re-loom-header');
    const meta = element('div', null, 're-loom-meta');
    if (eclipse) meta.append(createEclipseMedallion(eclipse, () => this._openEclipse()));
    // The coin is the chip's own ::before; the number counts in a span of its own.
    const gold = element('span', null, 're-loom-gold');
    const goldValue = element('span');
    gold.append(goldValue);
    showRunGold(goldValue, rm, (n) => `${withCommas(n)} G`);
    meta.append(gold);
    meta.append(
      element(
        'span',
        `${rm.difficultyModifiers?.label || 'Normal'}${rm.noMetaMode ? ' · No upgrades' : ''}`,
        're-loom-diff',
      ),
    );
    header.classList.toggle('has-eclipse', !!eclipse);
    header.append(
      createLoomHeading({
        actId: rm.currentAct,
        actIndex: rm.actIndex,
        rows: model.rows,
        frontierRow: model.frontierRow,
        nodeMap: rm.nodeMap,
        // The prologue's route is its own road, not Act I.
        ...(isPrologueRun(rm)
          ? { act: 'Prologue', title: rm.nodeMap?.prologue?.title || 'The first thread' }
          : {}),
      }),
      meta,
    );

    const layout = element('div', null, 're-node-layout');
    const wrap = element('div', null, 're-loom-wrap');
    this.scroll = element('div', null, 're-node-scroll');
    this.scroll.setAttribute('aria-label', 'Route threads');
    this.scroll.append(this.routeGraph.graph);
    const frame = element('div', null, 're-loom-frame');
    frame.setAttribute('aria-hidden', 'true');
    // Upright, a small arrow says the road goes on above (loom.css shows it only then).
    this.loomWrap = wrap;
    wrap.append(this.scroll, frame, createMoreAboveArrow());
    this._syncScrollHint();

    // Pane order (README): Menu/Roster, inspect card, Travel, lord chips. Upright the
    // sheet reads card, Travel, then Menu/Roster beside the lords (_orderSheet).
    const side = element('aside', null, 're-node-side');
    side.setAttribute('aria-label', 'Route actions');
    const actions = element('div', null, 're-node-actions');
    this.rosterButton = button('Roster', () => s._openRoster());
    actions.append(
      button('Menu', () => s.requestCancel()),
      this.rosterButton,
    );
    this._syncRosterFlag();
    this.detail = element('section', null, 're-scroll re-node-detail re-loom-card');
    this.detail.setAttribute('aria-live', 'polite');
    this._cardOverflow?.destroy();
    this._cardOverflow = trackLoomCardOverflow(this.detail);
    this.travel = button(
      null,
      () => {
        if (rewardsOwed(rm) && !s.isStoryInputLocked?.()) {
          s.openPendingRewards();
          return;
        }
        if (this._available().has(this.selected) && !s.isStoryInputLocked?.())
          s.onNodeClick(nodes.find((n) => n.id === this.selected));
        this.sync();
      },
      're-btn re-btn--primary re-loom-travel',
    );
    const party = element('div', null, 're-node-party re-loom-party');
    for (const unit of (rm.roster || []).filter((u) => u.isLord).slice(0, 2)) {
      const row = button(null, () => s._openRoster(unit), 're-btn re-node-unit');
      const pc98Id = portraitIdForUnit(unit, s.gameData || {});
      if (pc98Id) {
        row.append(
          pc98PortraitElement({ id: pc98Id, size: 32, faction: portraitFaction(unit, pc98Id) }),
        );
      }
      const info = element('span');
      const name = element('strong');
      name.append(
        element('span', unit.name),
        element('small', unit.className || '', 're-loom-class'),
      );
      const hp = element('small', `${unit.currentHP}/${unit.stats.HP}`);
      hp.append(element('span', ' HP', 're-loom-hp-unit'));
      info.append(name, hp, createHealthBar(unit));
      row.append(info);
      party.append(row);
    }
    side.append(actions, this.detail, this.travel, party);
    Object.assign(this, { side, actions, party, wrap });
    this._orderSheet();
    layout.append(wrap, side);
    // The run's burdens (an event's lasting price), when it carries any: a chip each.
    const burdens = this._burdenRow();
    if (burdens) this.root.append(header, burdens, layout);
    else this.root.append(header, layout);
    if (this._toast?.isConnected === false && this._toastUntil > Date.now()) this._placeToast();

    this._renderSelection();
    this._applyRouteChange();
    // The route owns the edge cues (more-left/right, or more-up/down upright).
    this.routeGraph.mount(this.scroll, { position: scroll, cues: wrap });
    this.routeGraph.setActive(!this.root.hidden);
    if (focus)
      [...this.root.querySelectorAll('[data-node]')]
        .find((b) => b.dataset.node === focus)
        ?.focus({ preventScroll: true });
    this.sync();
  }

  /**
   * The burden chips (Burdens.describeBurdens): "Ill Omen · 2 left", "Debt · 450 G", the open
   * contract's ("Contract · Under par", Contracts.describeContract) and, in the Descent, the
   * Rite's ("The Rite · 7 words · Spoken", riteModel.js; it leads the row). A tap or Enter shows
   * the chip's line and what is left under the row (hover and long-press read its title). Null
   * when the run carries none.
   */
  _burdenRow() {
    const rm = this.scene.runManager;
    const burdens = describeBurdens(rm, this.scene.gameData?.events).map((burden) => ({
      ...burden,
      name: burden.label,
      note: `${burden.line} ${burden.detail}.`,
    }));
    // An open contract, or one earned and not yet delivered (its chip reads "Reward waiting").
    const contract =
      contractChipModel(describeContract(rm)) || owedContractChipModel(describeOwedContract(rm));
    const rite = riteChipModel(rm);
    const chipsData = [
      ...(rite
        ? [
            {
              ...rite,
              name: rite.label,
              note: rite.terms,
              noteContent: () => riteNoteContent(rite),
            },
          ]
        : []),
      ...burdens,
      ...(contract ? [{ ...contract, name: contract.label, note: contract.terms }] : []),
    ];
    if (!chipsData.length) {
      this._burdenOpen = null;
      return null;
    }
    const row = element('div', null, 're-loom-burdens');
    row.setAttribute('role', 'group');
    row.setAttribute(
      'aria-label',
      rite
        ? burdens.length || contract
          ? 'The Rite, burdens and contract'
          : 'The Rite'
        : contract
          ? 'Burdens and contract'
          : 'Burdens',
    );
    const note = element('div', null, 're-burden-note');
    note.setAttribute('role', 'status');
    note.hidden = true;
    const chips = [];
    // The Rite's note lies over the loom: a tap on it closes it, as the chip does.
    note.addEventListener('click', () => {
      const rite = chipsData.find((b) => b.id === 'rite');
      if (rite && this._burdenOpen === 'rite') show(rite);
    });
    const show = (chipData) => {
      const open = this._burdenOpen === chipData.id ? null : chipData.id;
      this._burdenOpen = open;
      for (const [chip, b] of chips) chip.setAttribute('aria-expanded', String(b.id === open));
      note.hidden = !open;
      // The Rite's note is a small list (the tier, each boss, the sources); the rest say a line.
      if (open && chipData.noteContent) note.replaceChildren(chipData.noteContent());
      else note.textContent = open ? chipData.note : '';
      note.classList.toggle('is-contract', open === 'contract');
      note.classList.toggle('is-rite', open === 'rite');
    };
    for (const chipData of chipsData) {
      const isContract = chipData.id === 'contract';
      const isRite = chipData.id === 'rite';
      const chip = button(
        null,
        // A settlement that waits opens its page (Claim / Roster / Give up); a contract in force
        // and a burden only say their line.
        () =>
          chipData.owed ? this.scene.handleContractSettlement?.({ manual: true }) : show(chipData),
        isContract ? 're-burden re-contract' : isRite ? 're-burden re-rite' : 're-burden',
      );
      chip.dataset.burden = chipData.id;
      if (chipData.owed) {
        chip.dataset.owed = 'true';
        chip.classList.add('is-owed');
      }
      chip.title = `${chipData.name}: ${chipData.note}`;
      chip.setAttribute('aria-expanded', 'false');
      chip.append(
        element('span', chipData.name, 're-burden-name'),
        element('span', chipData.short, 're-burden-short'),
      );
      chips.push([chip, chipData]);
      row.append(chip);
    }
    row.append(note);
    // The line a chip showed stays open through a redraw of the same map.
    const open = this._burdenOpen;
    this._burdenOpen = null;
    const still = chipsData.find((b) => b.id === open);
    if (still) show(still);
    return row;
  }

  /**
   * A road drawn or a place changed by an event (EventController.noteRouteChange): select the
   * first changed place, ring each of them on the next draw, and say it in one line. Shown once
   * the event page has closed; the change itself is already in the map (the engine did it).
   */
  noteRouteChange(change) {
    if (!change?.nodeIds?.length) return;
    this._routeChange = {
      ids: [...change.nodeIds],
      text: change.text || '',
      until: 0,
      toasted: false,
    };
    this.selected = change.nodeIds[0];
  }

  _applyRouteChange() {
    const change = this._routeChange;
    if (!change || this.scene.eventOverlay) return;
    if (!change.until) change.until = Date.now() + ROUTE_CHANGE_MS;
    if (Date.now() >= change.until) {
      this._routeChange = null;
      return;
    }
    const pulse = !this._reducedMotion();
    for (const id of change.ids) {
      const node = [...this.root.querySelectorAll('.re-node')].find((b) => b.dataset.node === id);
      if (!node || node.querySelector('.re-loom-changed')) continue;
      node.classList.add('is-changed');
      const ring = element('span', null, pulse ? 're-loom-changed is-pulsing' : 're-loom-changed');
      ring.setAttribute('aria-hidden', 'true');
      node.append(ring);
    }
    if (!change.toasted && change.text) {
      change.toasted = true;
      this._showToast(change.text);
    }
    clearTimeout(this._changeTimer);
    this._changeTimer = setTimeout(
      () => {
        this._routeChange = null;
        for (const ring of [...this.root.querySelectorAll('.re-loom-changed')]) {
          ring.parentNode?.classList.remove('is-changed');
          ring.remove();
        }
      },
      Math.max(0, change.until - Date.now()),
    );
  }

  /**
   * Keyboard, gamepad and screen-reader order follow what the player sees: sideways
   * the pane reads Menu/Roster, card, Travel, lords; upright the sheet reads card,
   * Travel, then Menu/Roster beside the lords (loom.css grid areas).
   */
  _orderSheet() {
    const { side, actions, party, detail } = this;
    if (!side || !actions || !party || !detail || this.destroyed) return;
    const before = portraitListLayout() ? party : detail;
    if (actions.nextElementSibling === before) return;
    const focused = actions.contains(document.activeElement) ? document.activeElement : null;
    side.insertBefore(actions, before);
    focused?.focus({ preventScroll: true });
  }

  /** The fall line sits over the loom's head upright, over the screen's foot sideways. */
  _placeToast() {
    const toast = this._toast;
    if (!toast || this.destroyed || !(this._toastUntil > Date.now())) return;
    const host = portraitListLayout() && this.wrap ? this.wrap : this.root;
    if (toast.parentElement !== host) host.append(toast);
  }

  _select(id) {
    this.selected = id;
    this.routeGraph?.setSelected(id);
    this._renderSelection();
  }

  _renderSelection() {
    const s = this.scene,
      rm = s.runManager,
      nodes = rm.nodeMap.nodes;
    const available = this._available();
    const selected = nodes.find((n) => n.id === this.selected);
    const shopOpen = !!rm.canReenterService?.(this.selected);
    renderLoomCard(this.detail, selected, {
      model: this.routeGraph.model,
      actId: rm.nodeMap.actId || rm.currentAct,
      gameData: s.gameData,
      runManager: rm,
      meta: s.registry?.get?.('meta'),
      canTravel: true,
      shopOpen,
      isFirstBattle: (node) => available.has(node.id),
      eclipse: this.eclipseView,
      // Open Roll: meet the node's other candidate (saved at once; the card is redrawn and the
      // button keeps the focus, now offering the first candidate back).
      onSwapRecruit: (nodeId) => {
        if (!rm.swapRecruitCandidate?.(nodeId)?.ok) return;
        s.persistRunSave?.();
        this._renderSelection();
        this.detail?.querySelector('.re-loom-recruit-swap')?.focus({ preventScroll: true });
      },
      // The same for a remembered name called to this act.
      onSwapCalled: (nodeId) => {
        if (!swapCalledAt(rm, nodeId).ok) return;
        s.persistRunSave?.();
        this._renderSelection();
        this.detail?.querySelector('.re-loom-recruit-swap')?.focus({ preventScroll: true });
      },
    });
    if (rm.pendingBattleReward)
      appendLoomCardNote(
        this.detail,
        'Choose your remaining battle rewards before advancing. You can still review your roster and menu.',
      );
    else if (rewardsOwed(rm)) appendLoomCardNote(this.detail, 'Your army has new levels to see.');
    // An event the party already walked into and has not left (its page is reopened,
    // nothing re-rolls), or whose won fight still owes a page.
    const eventReturn =
      selected?.type === 'event' &&
      rm.currentNodeId === selected.id &&
      (!selected.completed || shopOpen) &&
      !!eventState(rm, selected.id);
    const contractHold = !!selected && contractRewardOwedAt(rm, selected);
    const label = rm.pendingBattleReward
      ? 'Return to rewards'
      : rewardsOwed(rm)
        ? 'See level-ups'
        : eventReturn
          ? 'Return to the event'
          : contractHold
            ? 'Settle contract'
            : shopOpen
              ? selected?.type === 'ruins'
                ? 'Return to ruins'
                : `Re-enter ${selected?.type === 'church' ? 'church' : 'shop'}`
              : 'Travel';
    this.travel.replaceChildren(element('span', label));
    // Going back into a finished stop is never the way on: the gold is for Travel.
    this.travel.classList.toggle('re-btn--primary', !(shopOpen && !eventReturn && !contractHold));
    // A long label ("Return to the event") steps down a size rather than wrapping.
    this.travel.classList.toggle('is-long', label.length > 16);
    const enabled = rewardsOwed(rm) || available.has(this.selected);
    if (enabled && label === 'Travel') {
      const arrow = element('span', null, 're-loom-arrow');
      arrow.setAttribute('aria-hidden', 'true');
      this.travel.append(arrow);
    }
    this.travel.disabled = !enabled;
  }

  // ── The Eclipse ──────────────────────────────────────────────────────

  _openEclipse() {
    const s = this.scene,
      rm = s.runManager;
    if (!this.eclipseView || this._eclipseCard) return;
    const config = rm.getEclipseConfig?.();
    this._eclipseCard = openEclipseCard(s, {
      view: this.eclipseView,
      config,
      kindlePrice: kindlePrice(rm.currentAct, config),
      onClose: () => {
        this._eclipseCard = null;
        this.root.querySelector('.re-eclipse-medal')?.focus({ preventScroll: true });
      },
    });
  }

  /**
   * The fall ceremony: once the loom is visible, newly fallen knots bleed to ink one
   * after another, then a single line names the loss. The fall is marked seen (and
   * saved) once it has played, so it never replays; covering the loom finishes it.
   */
  _syncEclipseFalls(hidden) {
    const graph = this.routeGraph;
    if (!graph) return;
    if (hidden) {
      if (this._falling) graph.finishFalls();
      return;
    }
    if (this._falling || !graph.pendingFalls.length) return;
    const ids = graph.pendingFalls;
    for (const id of ids) this._playedFalls.add(id);
    this._falling = true;
    void playCue(this.scene, 'eclipse', { waitMs: 400, duck: 0.35 });
    void graph.playFalls().then(() => {
      this._falling = false;
      this._finishFalls(ids);
    });
  }

  _finishFalls(ids) {
    const s = this.scene,
      rm = s?.runManager;
    if (!rm || this.destroyed) return;
    const fell = rm.nodeMap?.nodes?.filter((n) => ids.includes(n.id)) || [];
    if (rm.markEclipseSeen?.(ids)) s.persistRunSave?.();
    this._showToast(fallToastText(fell, rm.getEclipseConfig?.()));
    // First fall of the save: teach it once, after the line above has been read.
    const hints = s.registry?.get?.('hints');
    if (hints?.shouldShow?.('eclipse_first_fall')) {
      const teach = () => {
        if (this.destroyed || s.scene?.isActive?.() === false) return;
        void showMinorHint(
          s,
          'Time spent in battle darkens the Hollow Sun. When the dark takes a place, it becomes a harder battle with elite spoils. Tap the Eclipse to see what falls next.',
        );
      };
      if (s.time?.delayedCall) s.time.delayedCall(ECLIPSE_TOAST_MS * 0.6, teach);
      else teach();
    }
  }

  /** A short line over the map (Redraw road's result). */
  showToast(text) {
    this._showToast(text);
  }

  _showToast(text) {
    if (!text) return;
    this._toast?.remove();
    const toast = element('p', text, 're-eclipse-toast');
    toast.setAttribute('role', 'status');
    this._toast = toast;
    this._toastUntil = Date.now() + ECLIPSE_TOAST_MS;
    this._placeToast();
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      toast.remove();
      if (this._toast === toast) this._toast = null;
    }, ECLIPSE_TOAST_MS);
  }

  /** The "more above" arrow is a coaching aid: Guidance Full only. */
  _syncScrollHint() {
    this.loomWrap?.classList.toggle('is-guided', guidanceLevelOf(this.scene) === 'full');
  }

  /** Roster wears a gold mark while a unit has a new skill on its bench. */
  _syncRosterFlag() {
    const b = this.rosterButton;
    if (!b) return;
    const waiting = rosterBenchedUnseen(this.scene?.runManager?.roster);
    b.classList.toggle('re-attention', waiting > 0);
    // Described, not renamed: the button is still "Roster" to anything looking for it.
    const note =
      waiting === 1 ? 'A new skill is on the bench' : `${waiting} units have new skills benched`;
    if (waiting > 0) {
      b.setAttribute('aria-description', note);
      b.title = note;
    } else {
      b.removeAttribute('aria-description');
      b.removeAttribute('title');
    }
  }
  /** The next control from the focused one, in reading order (arrow keys and the pad). */
  _moveFocus(delta) {
    const controls = [...this.root.querySelectorAll('button:not(:disabled)')];
    const i = controls.indexOf(document.activeElement);
    controls[(i + delta + controls.length) % controls.length]?.focus();
  }
  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    clearTimeout(this._toastTimer);
    clearTimeout(this._changeTimer);
    this._unwatchLayout?.();
    this._cardOverflow?.destroy();
    this._eclipseCard?.destroy();
    this._eclipseCard = null;
    popInputScope(this);
    this.routeGraph?.destroy();
    this.routeGraph = null;
    this.scene.events.off('postupdate', this.sync);
    this.scene.events.off('shutdown', this.shutdown);
    this.root.remove();
  }
}
