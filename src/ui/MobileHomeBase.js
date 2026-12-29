import { ignoreRepeatedActivation } from '../utils/domInputBoundary.js';
import { DOM_INPUT_EVENTS } from '../utils/domUI.js';
import { MobileUpgradeMenu } from './MobileUpgradeMenu.js';
import { purse } from './purse.js';
import { pushInputScope, popInputScope } from '../utils/inputFocus.js';
import { InputAction } from '../utils/InputActions.js';
import {
  transitionToSceneWithBlockedRetry,
  TRANSITION_REASONS,
  TRANSITION_RESULTS,
} from '../utils/SceneRouter.js';
import { hasPc98, pc98PortraitElement, portraitIdForUnit } from './portraitArt.js';
import { metLords } from '../engine/LordsMet.js';
import { lordRemarkText } from './lordBio.js';
import { BEGIN_RUN_CANCELLED } from '../engine/PrologueRouting.js';
import { NgPlusPanel } from './NgPlusPanel.js';
import { WardrobePanel } from './WardrobePanel.js';
import { WARDROBE_TAB_LABEL } from './wardrobeModel.js';
import { showRunRecords } from './RunRecordsMenu.js';
import { achievementChipText } from './achievementsModel.js';
import { achievementMedal } from './AchievementsTab.js';
import { NG_PLUS_TAB_LABEL, ngPlusTabVisible, openRideWarning } from './ngPlusModel.js';
import { CampPlateHost } from './CampPlateHost.js';
import { trackScrollEdges } from './scrollEdgeCue.js';
import { survivorsEntryShown } from '../utils/survivorsEntry.js';
const node = (tag, cls, text) => {
  const el = document.createElement(tag);
  el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};

// Presentation only: selection, unlocks, assignment, and persistence remain owned by meta.
export class MobileHomeBase {
  constructor(scene) {
    this.scene = scene;
    this.meta = scene.meta;
    this.role = 'commander';
    this.tab = 'lords';
    this.ngPlus = new NgPlusPanel(this);
    this.wardrobe = new WardrobePanel(this);
    this.camp = new CampPlateHost(() => scene.registry.get('settings'));
    const hints = scene.registry.get('hints');
    this.onboarding = [];
    const intro = hints?.shouldShow('homebase_intro');
    const begin = hints?.shouldShow('homebase_begin');
    // After the prologue one line stands for both (all three are spent by this visit).
    const grantNote = scene._prologueGrantNote?.(hints);
    if (grantNote) this.onboarding.push(grantNote);
    else {
      if (intro)
        this.onboarding.push(
          'Spend Valor and Supply in Upgrades to strengthen your army across runs.',
        );
      if (begin) this.onboarding.push('Choose your starting lords and skills, then Begin Run.');
    }
    scene.mobileUpgrades = new MobileUpgradeMenu(scene, {
      embedded: true,
      onClose: () => this.open(),
    });
    this.open();
  }
  button(label, action, pressed) {
    const b = node('button', '', label);
    b.type = 'button';
    b.onclick = action;
    if (pressed != null) b.setAttribute('aria-pressed', String(pressed));
    return b;
  }
  /**
   * The two who start the run, as people and not as pages: each card opens that place (the
   * lords who could take it, or the lord's starting skills).
   */
  pair(lords, selection) {
    const row = node('div', 'mh-pair');
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', 'Starting pair');
    for (const [key, label] of [
      ['commander', 'Commander'],
      ['partner', 'Partner'],
    ]) {
      const b = this.button(
        '',
        () => {
          this.role = key;
          this.render();
        },
        this.role === key,
      );
      b.className = 'mh-role';
      b.dataset.focus = key;
      const lord = lords.find((l) => l.name === selection[key]);
      if (lord) b.append(this.portrait(lord));
      b.append(node('strong', '', selection[key]), node('span', '', label));
      row.append(b);
    }
    return row;
  }
  /** Darkest Before Dawn, the survivors mode (web only, never the apps; utils/survivorsEntry.js). */
  survivorsButton() {
    const b = this.button('Darkest Before Dawn', () => void this.transition('Survivors'));
    b.dataset.focus = 'survivors';
    return b;
  }
  /** "Achievements 12 / 69": opens Records on its Achievements tab (every slot's, shared). */
  achievementsChip() {
    const chip = achievementChipText(this.meta?.getAchievements?.());
    // Records keeps the focus it took and hands it back to the chip when it closes.
    const b = this.button('', () => showRunRecords(this.scene, { tab: 'achievements' }));
    b.className = 'ach-chip';
    b.dataset.focus = 'achievements';
    b.setAttribute('aria-label', `${chip.label}, ${chip.count} earned`);
    b.append(achievementMedal('gold'), node('span', 'ach-chip-label', chip.label), node('span', 'ach-chip-count', chip.count)); // prettier-ignore
    return b;
  }
  open() {
    if (this.visible) return;
    this.visible = true;
    this.previousInput = this.scene.input.enabled;
    this.scene.input.enabled = false;
    this.root = node('section', 'mu-screen mh-screen');
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Home base');
    this.root.tabIndex = -1;
    for (const name of DOM_INPUT_EVENTS)
      this.root.addEventListener(name, (e) => e.stopPropagation());
    this.root.addEventListener('keydown', (e) => {
      if (ignoreRepeatedActivation(e)) return;
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        this.back();
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        this.moveFocus(e.shiftKey ? -1 : 1);
      }
    });
    document.getElementById('game-wrapper').append(this.root);
    pushInputScope(this, (action, payload) => {
      if ([InputAction.CANCEL, InputAction.PAUSE].includes(action)) this.back();
      if (action === InputAction.NAVIGATE) this.moveFocus(payload?.dy || payload?.dx || 1);
      if (action === InputAction.CONFIRM && this.root.contains(document.activeElement))
        document.activeElement.click();
    });
    this.render();
    this.root.querySelector('button')?.focus();
  }
  moveFocus(delta) {
    const buttons = [...this.root.querySelectorAll('button:not(:disabled)')];
    const i = buttons.indexOf(document.activeElement);
    buttons[(i + delta + buttons.length) % buttons.length]?.focus();
  }
  hide() {
    if (!this.visible) return;
    this.visible = false;
    popInputScope(this);
    this.camp?.destroy();
    this.copyEdges?.destroy();
    this.copyEdges = null;
    this.root.remove();
    this.scene.input.enabled = this.previousInput;
  }
  back({ allowExit = true } = {}) {
    if (this.tab !== 'lords') {
      this.tab = 'lords';
      this.render('lords');
    } else if (allowExit) void this.transition('Title');
    else return false;
    return true;
  }
  async transition(target) {
    if (this.pending) return;
    this.pending = true;
    this.render();
    const ok = await this.scene.runTransition(async () => {
      if (target === 'Title') this.scene.registry.get('audio')?.stopMusic(this.scene, 0);
      // Begin Run: the scene picks the road (the first run after the prologue takes
      // the fast path; otherwise Difficulty Select).
      if (target === 'BeginRun') return this.scene.startRunFromHomeBase();
      return (
        (
          await transitionToSceneWithBlockedRetry(
            this.scene,
            target,
            { gameData: this.scene.gameData },
            {
              reason: target === 'Title' ? TRANSITION_REASONS.BACK : TRANSITION_REASONS.BEGIN_RUN,
            },
          )
        ).status === TRANSITION_RESULTS.STARTED
      );
    });
    if (ok === BEGIN_RUN_CANCELLED) {
      // Backed out of a choice (the lost prologue's offer): Home Base as it was.
      this.pending = false;
      this.render();
      return;
    }
    if (!ok && this.visible) {
      this.pending = false;
      this.scene.input.enabled = false;
      this.message = 'Could not continue. Please try again.';
      this.render();
    }
  }
  portrait(lord, size = 48) {
    // The lord as the army shows them: the outfit they wear (the Wardrobe) or their own look.
    const own = `lord_${lord.name.toLowerCase()}`;
    const id = portraitIdForUnit({ name: lord.name, isLord: true, faction: 'player' }) || own;
    if (hasPc98(id))
      return pc98PortraitElement({
        id,
        size,
        faction: 'ember',
        className: 'mh-portrait',
        alt: lord.name,
      });
    const img = node('img', 'mh-portrait');
    img.alt = lord.name;
    return img;
  }
  render(preferredFocus = null) {
    if (!this.visible) return;
    const ownedFocus = this.root.contains(document.activeElement);
    const focus = preferredFocus || (ownedFocus ? document.activeElement?.dataset?.focus : null);
    const scroll = this.root.querySelector('.mu-list')?.scrollTop || 0;
    const selection = this.scene._getHealedLordSelection();
    const tier = this.meta.getCommanderChoiceTier();
    const lords = this.scene.gameData.lords || [];
    const lord = lords.find((l) => l.name === selection[this.role]);
    this.root.replaceChildren();
    if (this.tab !== 'lords') this.camp?.destroy();
    const header = node('header', 'mu-header');
    header.append(
      node('h1', '', 'Home base'),
      purse(this.meta, 'valor'),
      purse(this.meta, 'supply'),
      this.button('Upgrades', () => {
        this.hide();
        this.scene.mobileUpgrades.open();
      }),
      this.achievementsChip(),
      this.button('Title', () => void this.transition('Title')),
    );
    const tabs = node('nav', 'mu-tabs');
    tabs.setAttribute('aria-label', 'Pages');
    const ngPlusTab = ngPlusTabVisible(this.meta);
    if (!ngPlusTab && this.tab === 'ngplus') this.tab = 'lords';
    for (const [key, label, name] of [
      ['lords', 'Lords', 'Starting lords'],
      ['skills', 'Skills', 'Starting skills'],
      ...(ngPlusTab ? [['ngplus', NG_PLUS_TAB_LABEL]] : []),
      ['wardrobe', WARDROBE_TAB_LABEL],
    ]) {
      const b = this.button(
        label,
        () => {
          this.tab = key;
          this.confirmBegin = false;
          this.render();
        },
        this.tab === key,
      );
      b.dataset.focus = key;
      if (name) b.setAttribute('aria-label', name);
      tabs.append(b);
    }
    const pair = ['ngplus', 'wardrobe'].includes(this.tab) ? null : this.pair(lords, selection);
    const split = node('div', 'mu-split');
    const list = node('div', 'mu-list');
    const detail = node('section', 'mu-detail');
    const copy = node('div', 'mu-copy');
    if (lord && !['ngplus', 'wardrobe'].includes(this.tab)) {
      const identity = node('div', 'mh-identity');
      identity.append(this.portrait(lord, 64), node('h2', '', `${lord.name} · ${lord.class}`));
      copy.append(
        identity,
        node('p', '', lord.personalSkill),
        node('p', 'mu-help', `${lord.weapon} · Movement ${lord.baseStats.MOV}`),
      );
    }
    let ngAction = null;
    if (this.tab === 'ngplus') ngAction = this.ngPlus.render(list, copy);
    else if (this.tab === 'wardrobe') this.wardrobe.render(list, copy);
    else if (this.tab === 'lords') {
      const unlocked = tier >= (this.role === 'commander' ? 1 : 2);
      copy.append(
        node(
          'p',
          'mu-help',
          this.role === 'commander'
            ? 'Leads the run. If your commander falls, the run ends.'
            : 'Your second starting lord.',
        ),
      );
      // Only lords this save has met (Edric and Sera from the start).
      const isMet = (name) => this.meta.hasMetLord?.(name) === true;
      const met = metLords(lords, isMet);
      // Who else could stand in this place: the pair above already shows who does, so nobody
      // is listed twice. The partner may take command (the pair is rearranged), never the
      // other way round. Until the upgrade that opens the place, the others are greyed with
      // what they wait for.
      const candidates = met.filter(
        (l) =>
          l.name !== selection[this.role] &&
          (l.name !== selection.commander || this.role === 'commander') &&
          (l.name !== selection.partner || unlocked),
      );
      if (!unlocked && candidates.length)
        copy.append(
          node(
            'p',
            'mu-requirements',
            this.role === 'commander'
              ? 'Unlock Banner of Command in Upgrades → Lords to change commander.'
              : 'Unlock Chosen Companions in Upgrades → Lords to change partner.',
          ),
        );
      if (lord?.bio) copy.append(node('p', 'mh-bio', lord.bio));
      const remark = lordRemarkText(lord, lords, isMet);
      if (remark) copy.append(node('p', 'mu-help mh-remark', remark));
      for (const candidate of candidates) {
        const b = this.button('', () => {
          const ok =
            this.role === 'commander'
              ? this.meta.setCommander(candidate.name)
              : this.meta.setPartner(candidate.name);
          this.message = ok ? `${candidate.name} selected.` : `Unable to select ${candidate.name}.`;
          this.render(this.role);
        });
        b.className = 'mh-lord';
        b.dataset.focus = `lord-${candidate.name}`;
        b.disabled = !unlocked;
        b.append(
          this.portrait(candidate),
          node('strong', '', candidate.name),
          node('span', '', candidate.name === selection.partner ? 'Partner' : candidate.class),
        );
        list.append(b);
      }
      const more = met.length < lords.length;
      if (more) {
        const how =
          unlocked || candidates.length
            ? ''
            : ` You can change ${this.role === 'commander' ? 'who leads' : 'your partner'} in Upgrades.`;
        list.append(node('p', 'mu-help mh-more-lords', `More lords join as you meet them.${how}`));
      }
      // Upright only (CSS): the camp fills the room left under the court.
      list.style.setProperty(
        '--mh-rows',
        String(Math.ceil(candidates.length / 2) + (more ? 1 : 0)),
      );
      const camp = this.camp?.element();
      if (camp) list.append(camp);
    } else {
      const name = lord?.name;
      const assigned = this.meta.getSkillAssignments()[name] || [];
      const limit = this.meta.getStartingSkillSlots();
      const skills = this.scene.gameData.skills || [];
      copy.append(node('h2', 'mh-slots', `${assigned.length} / ${limit} starting slots used`));
      copy.append(
        node('p', 'mu-help', 'Personal skills are always active and do not use a starting slot.'),
      );
      for (const id of assigned) {
        const skill = skills.find((s) => s.id === id);
        const remove = this.button(`Remove ${skill?.name || id}`, () => {
          const ok = this.meta.unassignSkill(name, id);
          this.message = ok ? 'Skill removed.' : 'Unable to remove this skill.';
          this.render(ok ? `skill-${id}` : `remove-${id}`);
        });
        remove.dataset.focus = `remove-${id}`;
        copy.append(remove);
      }
      if (assigned.length >= limit)
        copy.append(node('p', 'mu-requirements', 'Slots full. Remove a skill to choose another.'));
      const unlocked = this.meta.getUnlockedSkills();
      if (!unlocked.length)
        list.append(
          node('p', '', 'No starting skills unlocked yet. Visit Upgrades → Skills to unlock them.'),
        );
      if (unlocked.length)
        copy.append(
          node('p', 'mu-help', 'Each skill goes to one lord. Choosing a held skill moves it.'),
        );
      for (const id of unlocked) {
        const skill = skills.find((s) => s.id === id);
        const active = assigned.includes(id);
        // A skill sits on one lord at a time: choosing another lord's moves it here.
        const holder = active ? null : this.meta.getSkillHolder(id);
        const b = this.button(
          '',
          () => {
            const ok = this.meta.assignSkill(name, id, { move: true });
            this.message = ok
              ? `${skill?.name || id} ${holder ? `moved from ${holder} to` : 'assigned to'} ${name}.`
              : 'Unable to assign this skill.';
            this.render(ok ? `remove-${id}` : `skill-${id}`);
          },
          active,
        );
        b.className = 'mh-skill';
        b.dataset.focus = `skill-${id}`;
        b.disabled = active || assigned.length >= limit;
        b.append(
          node(
            'strong',
            '',
            `${skill?.name || id}${active ? ' · Assigned' : holder ? ` · With ${holder}` : ''}`,
          ),
          node('span', '', skill?.description || ''),
        );
        list.append(b);
      }
    }
    const actions = node('div', 'mu-actions');
    actions.append(
      ngAction || node('span', 'mu-help', `${selection.commander} + ${selection.partner}`),
    );
    // An open "Who rides again?" is lost to the next eligible win: Begin Run asks once.
    const rideWarning = openRideWarning(this.meta);
    const confirmingBegin = Boolean(rideWarning && this.confirmBegin);
    const begin = this.button(confirmingBegin ? rideWarning.confirmLabel : 'Begin Run', () => {
      if (rideWarning && !this.confirmBegin) {
        this.confirmBegin = true;
        this.message = rideWarning.text;
        this.render();
        this.root.querySelector('[data-focus="begin"]')?.focus();
        return;
      }
      this.confirmBegin = false;
      void this.transition('BeginRun');
    });
    begin.className = 'mu-buy';
    begin.dataset.focus = 'begin';
    actions.append(begin);
    if (survivorsEntryShown() && this.tab !== 'ngplus') actions.append(this.survivorsButton());
    detail.append(copy, actions);
    if (pair) split.append(pair);
    split.append(list, detail);
    const status = node('div', 'mu-status', this.message || 'Progress stored on this device.');
    status.setAttribute('role', 'status');
    this.root.append(header, tabs, split);
    // The copy scrolls above Begin Run: fade the edge that has more to read.
    this.copyEdges?.destroy();
    this.copyEdges = trackScrollEdges(copy);
    if (this.onboarding.length) {
      const hint = node('aside', 'mh-onboarding');
      hint.append(
        node('span', '', this.onboarding.join(' ')),
        this.button('Got it', () => {
          this.onboarding = [];
          this.render();
          this.root.querySelector('[data-focus="begin"]')?.focus();
        }),
      );
      this.root.append(hint);
    }
    this.root.append(status);
    list.scrollTop = scroll;
    if (this.pending) for (const b of this.root.querySelectorAll('button')) b.disabled = true;
    if (ownedFocus || preferredFocus) {
      const buttons = [...this.root.querySelectorAll('button:not(:disabled)')];
      const target =
        buttons.find((b) => b.dataset.focus === focus) ||
        buttons.find((b) => b.dataset.focus === this.tab) ||
        buttons[0] ||
        this.root;
      target.focus({ preventScroll: true });
    }
  }
  destroy() {
    this.hide();
  }
}
