import { ignoreRepeatedActivation } from '../utils/domInputBoundary.js';
import { DOM_INPUT_EVENTS } from '../utils/domUI.js';
import { MobileUpgradeMenu } from './MobileUpgradeMenu.js';
import { purse } from './purse.js';
import { dressLeaveButton } from './leaveButton.js';
import { menuGlyph } from './menuGlyphs.js';
import { itemIcon } from './itemIcons.js';
import { pushInputScope, popInputScope } from '../utils/inputFocus.js';
import { InputAction } from '../utils/InputActions.js';
import {
  transitionToSceneWithBlockedRetry,
  TRANSITION_REASONS,
  TRANSITION_RESULTS,
} from '../utils/SceneRouter.js';
import { hasPc98, pc98PortraitElement, portraitIdForUnit } from './portraitArt.js';
import { BEGIN_RUN_CANCELLED } from '../engine/PrologueRouting.js';
import { NgPlusPanel } from './NgPlusPanel.js';
import { WardrobePanel } from './WardrobePanel.js';
import { WARDROBE_TAB_LABEL } from './wardrobeModel.js';
import { NamesPanel } from './NamesPanel.js';
import { NAMES_TAB_LABEL, namesTabVisible } from './rememberedModel.js';
import { showRunRecords } from './RunRecordsMenu.js';
import { achievementChipText } from './achievementsModel.js';
import { NG_PLUS_TAB_LABEL, ngPlusTabVisible, openRideWarning } from './ngPlusModel.js';
import { CampCourt } from './CampCourt.js';
import { campView, lordCard } from './homeBaseModel.js';
import { reachMark } from './reachMark.js';
import { trackScrollEdges } from './scrollEdgeCue.js';
import { survivorsEntryShown } from '../utils/survivorsEntry.js';
import './wordTabs.css';
import './homeBase.css';

const node = (tag, cls, text) => {
  const el = document.createElement(tag);
  el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};
const signed = (n) => (n > 0 ? `+${n}` : `\u2212${Math.abs(n)}`);

// Presentation only: selection, unlocks, assignment, and persistence remain owned by meta.
export class MobileHomeBase {
  constructor(scene) {
    this.scene = scene;
    this.meta = scene.meta;
    this.role = 'commander'; // whose starting skills the Skills tab shows
    this.seen = null; // the lord whose card is open; null: the commander
    this.tab = 'lords';
    this.ngPlus = new NgPlusPanel(this);
    this.wardrobe = new WardrobePanel(this);
    this.names = new NamesPanel(this);
    this.camp = new CampCourt({
      getSettings: () => scene.registry.get('settings'),
      textures: scene.textures,
    });
    // One line, once: what the two currencies are for. After the prologue its own line, which
    // says what it paid, stands for it (both are spent by this visit).
    const hints = scene.registry.get('hints');
    const intro = hints?.shouldShow('homebase_intro');
    this.onboarding =
      scene._prologueGrantNote?.(hints) ||
      (intro ? 'Spend Valor and Supply in Upgrades to strengthen your army across runs.' : null);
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
  /** Drop what the last press said, so an old line never stands beside a new choice. */
  hush() {
    this.message = null;
    this.confirmBegin = false;
  }
  /** Said to a screen reader only: the screen itself already shows what changed. */
  sayQuietly(message) {
    this.message = this.quiet = message;
  }
  header() {
    const header = node('header', 'mu-header');
    header.append(
      dressLeaveButton(this.button('Title', () => void this.transition('Title'))),
      node('h1', '', 'Home base'),
      this.achievementsCup(),
    );
    return header;
  }
  /** The way to Upgrades: what there is to spend, on the button that spends it. */
  upgradesDoor() {
    const door = this.button('', () => {
      this.hide();
      this.scene.mobileUpgrades.open();
    });
    door.className = 'mh-door';
    door.dataset.focus = 'upgrades';
    door.setAttribute('aria-label', 'Upgrades');
    door.setAttribute('aria-describedby', 'mh-purses');
    const purses = node('span', 'mh-purses');
    purses.id = 'mh-purses';
    purses.append(purse(this.meta, 'valor'), purse(this.meta, 'supply'));
    door.append(node('strong', '', 'Upgrades'), purses, node('i', 'mh-chevron'));
    return door;
  }
  /** Achievements: opens Records on its Achievements tab (every slot's, shared). */
  achievementsCup() {
    const chip = achievementChipText(this.meta?.getAchievements?.());
    // Records keeps the focus it took and hands it back to the cup when it closes.
    const b = this.button('', () => showRunRecords(this.scene, { tab: 'achievements' }));
    b.className = 'mh-cup';
    b.dataset.focus = 'achievements';
    b.setAttribute('aria-label', `${chip.label}, ${chip.count} earned`);
    const cup = menuGlyph('cup');
    if (cup) b.append(cup);
    return b;
  }
  tabs() {
    const tabs = node('nav', 'mu-tabs re-word-tabs');
    tabs.setAttribute('aria-label', 'Pages');
    const ngPlusTab = ngPlusTabVisible(this.meta);
    if (!ngPlusTab && this.tab === 'ngplus') this.tab = 'lords';
    const namesTab = namesTabVisible(this.meta);
    if (!namesTab && this.tab === 'names') this.tab = 'lords';
    for (const [key, label, name] of [
      ['lords', 'Lords', 'Starting lords'],
      ['skills', 'Skills', 'Starting skills'],
      ...(namesTab ? [['names', NAMES_TAB_LABEL, 'Remembered names']] : []),
      ...(ngPlusTab ? [['ngplus', NG_PLUS_TAB_LABEL]] : []),
      ['wardrobe', WARDROBE_TAB_LABEL],
    ]) {
      const b = this.button(
        label,
        () => {
          this.tab = key;
          this.names.hush();
          this.hush();
          this.render();
        },
        this.tab === key,
      );
      b.dataset.focus = key;
      if (name) b.setAttribute('aria-label', name);
      tabs.append(b);
    }
    return tabs;
  }
  /** Darkest Before Dawn, the survivors mode (web only, never the apps; utils/survivorsEntry.js). */
  survivorsButton() {
    const b = this.button('Darkest Before Dawn', () => void this.transition('Survivors'));
    b.className = 'mh-second';
    b.dataset.focus = 'survivors';
    return b;
  }
  /** Lords: the camp, and the card of the lord who was tapped. */
  renderLords({ list, copy, choices }, lords, selection) {
    const isMet = (name) => this.meta.hasMetLord?.(name) === true;
    const view = campView(lords, selection, isMet);
    const inCamp = [...view.pair, ...view.spares].map((p) => p.lord);
    const lord = inCamp.find((l) => l.name === this.seen) || view.pair[0]?.lord;
    if (!lord) return;
    list.classList.add('is-camp');
    const court = this.camp?.element(view, {
      open: lord.name,
      button: (...args) => this.button(...args),
      onOpen: (name) => {
        this.seen = name;
        this.hush();
        this.render(`lord-${name}`);
      },
    });
    if (court) list.append(court);
    if (view.unmet.length)
      list.append(
        node('p', 'mh-more-lords re-visually-hidden', 'More lords join as you meet them.'),
      );
    const tier = this.meta.getCommanderChoiceTier();
    const card = lordCard({ lord, lords, selection, tier, meta: this.meta, isMet });
    copy.append(this.identity(lord, card), this.personalSkill(card));
    if (card.stats) copy.append(...this.statRow(card.stats, card.against));
    // Who they are: only where the card has the room (homeBase.css); the Compendium has it too.
    if (card.bio) copy.append(node('p', 'mh-bio', card.bio));
    if (card.remark) copy.append(node('p', 'mh-remark', card.remark));
    if (card.locked) copy.append(node('p', 'mh-locked', card.locked));
    const choose = (label, focus, set, said) => {
      const b = this.button(label, () => {
        if (set(lord.name)) this.sayQuietly(said);
        else this.message = `Unable to choose ${lord.name}. Please try again.`;
        this.render(`lord-${lord.name}`);
      });
      b.dataset.focus = focus;
      choices.append(b);
    };
    if (card.lead)
      choose(
        'Lead the run',
        'lead',
        (name) => this.meta.setCommander(name),
        `${lord.name} leads the run.`,
      );
    if (card.join)
      choose(
        'Join as partner',
        'join',
        (name) => this.meta.setPartner(name),
        `${lord.name} joins as partner.`,
      );
  }
  /** A lord's face, name, place and gear. */
  identity(lord, card) {
    const box = node('div', 'mh-identity');
    const words = node('div', '');
    words.append(
      node('h2', '', card.name),
      node('p', 'mh-line', card.line),
      node('p', 'mh-line', card.gear),
    );
    box.append(this.portrait(lord, 64), words);
    return box;
  }
  /** The personal skill: its rule, and its tiles where it is about tiles. */
  personalSkill({ skill }) {
    const box = node('div', 'mh-personal');
    const words = node('div', '');
    words.append(node('strong', '', skill.name), node('p', '', skill.rule));
    box.append(words);
    const reach = skill.reach ? reachMark(skill.reach) : null;
    if (reach) box.append(reach);
    return box;
  }
  /** What lords are compared by: each number, and how far it is from the commander's. */
  statRow(stats, against) {
    const row = node('dl', 'mh-stats');
    for (const { key, value, delta } of stats) {
      const cell = node('div', '');
      const number = node('dd', '', String(value));
      if (delta) {
        const gap = node('small', delta > 0 ? 'is-more' : 'is-less', signed(delta));
        number.append(' ', gap);
      }
      cell.append(node('dt', '', key), number);
      row.append(cell);
    }
    if (!against) return [row];
    const head = node('p', 'mh-against', 'Compared with ');
    head.append(node('b', '', against));
    return [head, row];
  }
  /** Skills: the pair with what each carries, over the skills this save has unlocked. */
  renderSkills({ split, list, copy }, lords, selection) {
    const lord = lords.find((l) => l.name === selection[this.role]);
    const name = lord?.name;
    const skills = this.scene.gameData.skills || [];
    const assignments = this.meta.getSkillAssignments();
    const limit = this.meta.getStartingSkillSlots();
    const assigned = assignments[name] || [];
    const full = assigned.length >= limit;
    const skillOf = (id) => skills.find((s) => s.id === id) || { id, name: id };
    const icon = (id, size) => itemIcon({ id: `unlock_${id}` }, { size, kind: 'upgrade' });
    const pair = node('div', 'mh-pair');
    pair.setAttribute('role', 'group');
    pair.setAttribute('aria-label', 'Starting pair');
    for (const role of ['commander', 'partner']) {
      const held = assignments[selection[role]] || [];
      const b = this.button(
        '',
        () => {
          this.role = role;
          this.hush();
          this.render();
        },
        this.role === role,
      );
      b.className = 'mh-role';
      b.dataset.focus = role;
      b.setAttribute(
        'aria-label',
        `${selection[role]}, ${role}, ${held.length} of ${limit} starting ${limit === 1 ? 'skill' : 'skills'}`,
      );
      const person = lords.find((l) => l.name === selection[role]);
      if (person) b.append(this.portrait(person));
      const slots = node('span', 'mh-slots');
      for (let i = 0; i < limit; i += 1)
        slots.append(held[i] ? icon(held[i], 32) : node('i', 'mh-slot'));
      b.append(node('strong', '', selection[role]), slots);
      pair.append(b);
    }
    split.prepend(pair);
    if (lord) {
      const isMet = (who) => this.meta.hasMetLord?.(who) === true;
      const card = lordCard({ lord, lords, selection, tier: 0, meta: this.meta, isMet });
      copy.append(this.identity(lord, card), this.personalSkill(card));
    }
    const unlocked = this.meta.getUnlockedSkills();
    if (!unlocked.length) {
      list.append(
        node('p', 'mh-empty', 'No starting skills yet. Upgrades has them, under Skills.'),
      );
      return;
    }
    if (full && unlocked.length > assigned.length)
      copy.append(
        node('p', 'mh-locked', `${name} can carry no more. Tap a held skill to take it back.`),
      );
    for (const id of unlocked) {
      const skill = skillOf(id);
      const active = assigned.includes(id);
      // A skill sits on one lord at a time: choosing another lord's moves it here.
      const holder = active ? null : this.meta.getSkillHolder(id);
      const b = this.button(
        '',
        () => {
          const ok = active
            ? this.meta.unassignSkill(name, id)
            : this.meta.assignSkill(name, id, { move: true });
          if (!ok) this.message = `Unable to change ${skill.name}. Please try again.`;
          else if (active) this.sayQuietly(`${skill.name} taken back.`);
          else
            this.sayQuietly(
              `${skill.name} ${holder ? `moved from ${holder} to` : 'given to'} ${name}.`,
            );
          this.render(`skill-${id}`);
        },
        active,
      );
      b.className = 'mh-skill';
      b.dataset.focus = `skill-${id}`;
      b.disabled = !active && full;
      const words = node('span', 'mh-skill-words');
      words.append(node('strong', '', skill.name), node('span', '', skill.description || ''));
      b.append(icon(id, 32), words);
      const bearer = active ? name : holder;
      const face = bearer && lords.find((l) => l.name === bearer);
      if (face) {
        b.append(this.portrait(face, 32), node('span', 're-visually-hidden', `With ${bearer}`));
      }
      list.append(b);
    }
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
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (['Tab', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        this.moveFocus(e.shiftKey || ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 1);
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
    this.root.querySelector('[data-focus="upgrades"]')?.focus();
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
      this.hush();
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
    const lords = this.scene.gameData.lords || [];
    this.root.replaceChildren();
    const bar = node('div', 'mh-bar');
    bar.append(this.upgradesDoor(), this.tabs());
    if (this.tab !== 'lords') this.camp?.destroy();
    const split = node('div', 'mu-split');
    const list = node('div', 'mu-list');
    const detail = node('section', 'mu-detail');
    const copy = node('div', 'mu-copy');
    const choices = node('div', 'mh-choices');
    split.append(list, detail);
    const page = { split, list, copy, choices };
    let ngAction = null;
    if (this.tab === 'ngplus') ngAction = this.ngPlus.render(list, copy);
    else if (this.tab === 'wardrobe') this.wardrobe.render(list, copy);
    else if (this.tab === 'names') this.names.render(list, copy);
    else if (this.tab === 'skills') this.renderSkills(page, lords, selection);
    else this.renderLords(page, lords, selection);
    const actions = node('div', 'mu-actions');
    if (ngAction) actions.append(ngAction);
    if (choices.childElementCount) actions.append(choices);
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
    if (survivorsEntryShown() && this.tab === 'lords') actions.append(this.survivorsButton());
    detail.append(copy, actions);
    const quiet = this.message && this.message === this.quiet;
    const status = node(
      'div',
      quiet ? 'mu-status re-visually-hidden' : 'mu-status',
      this.message || '',
    );
    status.setAttribute('role', 'status');
    this.root.append(this.header(), bar, split);
    // The copy scrolls above Begin Run: fade the edge that has more to read.
    this.copyEdges?.destroy();
    this.copyEdges = trackScrollEdges(copy);
    if (this.onboarding) {
      const hint = node('aside', 'mh-onboarding');
      hint.append(
        node('span', '', this.onboarding),
        this.button('Got it', () => {
          this.onboarding = null;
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
