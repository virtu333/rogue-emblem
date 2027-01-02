// LastThreadMap.js — what a Black Sun run's road says and does on the way to its last battle
// (docs/specs/last-thread.md; rules: engine/LastThread.js). NodeMapScene asks it once as the
// player travels (`beginRoadScene`), before the stop opens:
//   the Landing     the night before his door: a talk, a promise, and the four keepsakes laid out.
//                   It takes the place of the stop's event
//   the Ruins       what the boatman did, once Sera has said the name above
//   the last door   four rewinds let go, one tap each, and the cloth is tied at four corners
// and `campfireLines` adds to a new run's first words what the last win was worth.
//
// A scene that fails to show never costs the stop: the stop opens, or is passed, all the same.

import {
  canTieLastThread,
  LAST_THREAD_MILESTONES,
  holdsEveryKeepsake,
  lastThreadConfig,
  lastThreadOn,
  lastThreadRecord,
  lastThreadRules,
  onLastThreadRung,
  peopleTakenBack,
  tieLastThread,
  winsThatDidNotLast,
  writableLastThreadRecord,
} from '../../engine/LastThread.js';
import { doorShot } from '../../art/lastThread/hallShots.js';
import { NODE_TYPES } from '../../utils/constants.js';
import { el } from '../ceremonyDom.js';
import { eventVignetteUrl } from '../itemMoments.js';
import { safeBattlePresentation } from '../safeBattlePresentation.js';
import { unitPortrait } from '../unitPortrait.js';
import { ceremoniesOf, FilmStage, tell } from './FilmStage.js';
import { keepsakeRow } from './keepsakeCard.js';
import { wonMilestone } from './LastThreadBattle.js';
import { countWord, entriesOf, runTokens } from './lines.js';
import './lastThread.css';

const HAGEN_HEARD = 'lastThread:ruins';
const SHORT_HEARD = 'lastThread:short';
/** The stair with a lantern on it, which the game has already. */
const STAIR = 'last_lantern';

/**
 * Called as the player travels to `node`. True when a scene of this road is playing there: it
 * opens the stop itself when it is over.
 */
export function beginRoadScene(scene, node) {
  if (scene._lastThreadRoad?.busy) return true;
  if (!onLastThreadRung(scene.runManager)) return false;
  return (scene._lastThreadRoad ||= new LastThreadMap(scene)).begin(node);
}

/** What she says at the fire after a first win on each rung, or after a run that got his name. */
export function campfireLines(scene) {
  const config = lastThreadConfig(scene?.gameData);
  const meta = scene?.registry?.get?.('meta');
  const pair = scene?.runManager?.getStartingLordNames?.() || [];
  if (!config || !meta?.hasMilestone || !config.lords.every((name) => pair.includes(name)))
    return [];
  const once = (milestone, lines) => {
    const heard = `${milestone}:camp`;
    if (!lines || !meta.hasMilestone(milestone) || meta.hasMilestone(heard)) return null;
    meta.recordMilestone(heard);
    return entriesOf(scene, lines);
  };
  if (meta.hasMilestone(LAST_THREAD_MILESTONES.done)) return [];
  const lost = once(LAST_THREAD_MILESTONES.lostNamed, config.afterLoss.camp);
  if (lost) return lost;
  for (const rung of ['lunatic', 'hard', 'dusk', 'normal']) {
    const lines = once(wonMilestone(rung), config.wins[rung]?.camp);
    if (lines) return lines;
  }
  return [];
}

export class LastThreadMap {
  constructor(scene) {
    this.scene = scene;
    this.busy = false;
    scene.events?.once?.('shutdown', () => {
      this.stage?.destroy();
      this.scene = null;
    });
  }

  get run() {
    return this.scene?.runManager || null;
  }

  get config() {
    return lastThreadConfig(this.scene?.gameData);
  }

  /** The scene due at this stop, or null. */
  sceneAt(node) {
    const { run } = this;
    if (!run || !node || node.completed) return null;
    const record = lastThreadRecord(run);
    if (node.descentKey === 'landing' && lastThreadOn(run)) return () => this.landing(node);
    if (!record.named) return null;
    if (node.type === NODE_TYPES.RUINS && run.currentAct === 'finalBoss')
      return run.hasShownDialogue(HAGEN_HEARD) ? null : () => this.ruins(node);
    if (node.battleParams?.bossRole !== 'finale' || record.tied) return null;
    if (canTieLastThread(run)) return () => this.door(node);
    return lastThreadOn(run) && !run.hasShownDialogue(SHORT_HEARD) ? () => this.short(node) : null;
  }

  begin(node) {
    const play = this.sceneAt(node);
    if (!play) return false;
    this.busy = true;
    void safeBattlePresentation('last thread road', play, { scene: this.scene }).then((next) => {
      this.busy = false;
      if (this.scene && next !== 'passed') this.scene.onNodeClick(node);
    });
    return true;
  }

  say(lines, tokens = null) {
    return tell(this.scene, entriesOf(this.scene, lines, { tokens }));
  }

  /** A painted place with a line under it, for a talk over it. Null where it can't be shown. */
  place(title, setting) {
    const layer = ceremoniesOf(this.scene).showPicture('road', title);
    if (!layer) return null;
    const page = el('div', 'lt-place');
    const art = el('div', 'lt-place-art');
    art.style.backgroundImage = `url("${eventVignetteUrl(STAIR)}")`;
    const words = el('p', 'lt-place-setting', setting);
    page.append(art, el('h2', 'lt-place-title', title), words);
    layer.stage.append(page);
    layer.stage.classList.add('re-keyart-ready');
    layer.stage.removeAttribute('aria-hidden');
    return { ...layer, page, words };
  }

  /** Buttons under the picture; resolves with the id of the one pressed. */
  choose(layer, options) {
    const row = el('div', 'lt-choice');
    return new Promise((resolve) => {
      for (const [id, label] of Object.entries(options)) {
        const option = el('button', 're-btn lt-choice-button', label);
        option.type = 'button';
        option.addEventListener('click', () => {
          row.remove();
          resolve(id);
        });
        row.append(option);
      }
      layer.root.append(row);
      row.querySelector('button')?.focus({ preventScroll: true });
    });
  }

  save() {
    return this.scene?.persistRunSave?.();
  }

  // ── The Landing ────────────────────────────────────────────────────────

  async landing(node) {
    const { scene, run } = this;
    const { landing } = this.config;
    run.currentNodeId = node.id;
    const { runRecords } = scene.registry.get('meta') || {};
    const tokens = runTokens(scene, { winsLeft: winsThatDidNotLast(runRecords) });
    const layer = this.place(landing.title, landing.setting);
    try {
      await this.say(landing.talk, tokens);
      if (!this.scene) return 'passed';
      const answer = layer ? await this.choose(layer, landing.choices) : 'silent';
      if (!this.scene) return 'passed';
      writableLastThreadRecord(run).promised = answer === 'promise';
      if (holdsEveryKeepsake(run)) {
        if (layer) {
          layer.words.textContent = landing.keepsakeSetting;
          layer.page.append(keepsakeRow(run, scene.gameData));
          layer.page.classList.add('has-keepsakes');
        }
        await this.say(landing.keepsakeTalk, tokens);
        if (!this.scene) return 'passed';
      }
    } finally {
      await layer?.close?.(500);
    }
    if (!this.scene) return 'passed';
    run.markNodeComplete(node.id);
    this.save();
    scene.checkActComplete();
    return 'passed';
  }

  // ── The Ruins ──────────────────────────────────────────────────────────

  async ruins() {
    const layer = this.place('The last stair', '');
    try {
      await this.say(this.config.ruins.talk);
    } finally {
      await layer?.close?.(400);
    }
    if (!this.scene) return 'passed';
    this.run.markDialogueShown(HAGEN_HEARD);
    this.save();
    return 'on';
  }

  // ── The last door ──────────────────────────────────────────────────────

  async _openDoor(title) {
    const stage = (this.stage = new FilmStage(this.scene, { label: title }));
    return (await stage.open(['door-loose', 'door-tied'])) ? stage : null;
  }

  async short() {
    const { door } = this.config;
    const stage = await this._openDoor(door.title);
    stage?.show(doorShot());
    await this.say(door.short);
    await stage?.close(500);
    if (!this.scene) return 'passed';
    this.run.markDialogueShown(SHORT_HEARD);
    return 'on';
  }

  async door() {
    const { scene, run } = this;
    const { door } = this.config;
    const corners = lastThreadRules(scene.gameData).threads;
    const stage = await this._openDoor(door.title);
    stage?.show(doorShot());
    await stage?.wait(900);
    await this.say(door.before);
    for (let i = 0; i < corners && this.scene; i++) {
      if (stage?.live) {
        await this._letGo(stage, door.tap, run.visionChargesRemaining - i);
        if (!this.scene) return 'passed';
        stage.show(doorShot({ tied: Math.min(3, i), tying: true }));
        await stage.wait(1500);
        stage.show(doorShot({ tied: Math.min(4, i + 1) }));
      }
      if (i === corners - 1) {
        // The four go together, and only once every corner is tied: a page closed before this
        // has spent nothing.
        tieLastThread(run);
        this.save();
      }
      if (door.corners[i]) await this.say([['Sera', door.corners[i]]]);
    }
    if (!this.scene) return 'passed';
    await this.say(lastThreadRecord(run).promised ? door.promised : door.unpromised);
    const people = peopleTakenBack(run);
    if (people.length) {
      const faces = stage?.live ? this._faces(stage, people) : null;
      await this.say(door.kept);
      faces?.remove();
    }
    if (!this.scene) return 'passed';
    await stage?.run(doorShot({ tied: 4, open: true }));
    await stage?.close(500);
    return this.scene ? 'on' : 'passed';
  }

  /** One rewind, held up to be let go. */
  _letGo(stage, label, held) {
    return new Promise((resolve) => {
      const offer = el('button', 'lt-letgo');
      offer.type = 'button';
      offer.append(
        el('span', 'lt-letgo-thread'),
        el('strong', '', label),
        el('small', '', `Rewinds: ${countWord(held)}`),
      );
      offer.addEventListener('click', () => {
        offer.remove();
        resolve();
      });
      stage.over.append(offer);
      offer.focus({ preventScroll: true });
    });
  }

  _faces(stage, people) {
    const row = el('div', 'lt-faces');
    for (const { uid, name } of people.slice(0, 6)) {
      const unit = this.run.roster.find((each) => each.unitUid === uid);
      if (!unit) continue;
      const cell = el('figure', 'lt-face');
      const face = unitPortrait(this.scene, this.scene.gameData, unit, 'rs-face');
      if (face) cell.append(face);
      cell.append(el('figcaption', '', name));
      row.append(cell);
    }
    stage.over.append(row);
    return row;
  }
}
