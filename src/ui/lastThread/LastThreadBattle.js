// LastThreadBattle.js — what a Black Sun run's battles say and do on the way to its last one
// (docs/specs/last-thread.md; rules: engine/LastThread.js and engine/LastBattle.js).
//
// One controller for a battle, made on first use (`lastThreadOf(scene)`), and every method is a
// plain no-op where its moment isn't: BattleScene, the beats, the music and PostCombatController
// each call one line of it. Four kinds of battle have something here:
//   mark     a captain's stop: words before, and after the win what they were carrying
//   emperor  his words before and at his fall
//   gate     Sera's Talk beside the one at the door
//   last     the battle where the army loses its names, until the bell
// plus what a rewind costs and says in any battle of that rung.
//
// The rules settle first and are saved with the action or the turn they belong to; everything
// drawn or said comes after and is safe to miss. Nothing here draws from Math.random.

import {
  grantKeepsake,
  holdsEveryKeepsake,
  LAST_THREAD_MILESTONES as MILESTONES,
  lastThreadConfig,
  lastThreadOn,
  lastThreadRecord,
  lastThreadRules,
  onLastThreadRung,
  peopleTakenBack,
  recordWholeWin,
  takeBackRewinds,
  talkAtGate,
  writableLastThreadRecord,
} from '../../engine/LastThread.js';
import {
  ALLY_NAME,
  buildAlly,
  canRing,
  comeLoose,
  entityAmong,
  firstBarSpent,
  isEcho,
  isLastAlly,
  isLastVictory,
  lastBattleOf,
  openLastBattle,
  openTileNear,
  reinforce,
  ringBell,
  takeFightBack,
  wayIn,
} from '../../engine/LastBattle.js';
import { callTruce, partTheWay, settleTruce, truceHolds } from '../../engine/Truce.js';
import { trueNameOf } from '../../engine/TakenNames.js';
import { combatDistance, isEntity } from '../../engine/EntitySystem.js';
import { registerBattleEntity } from '../../engine/BattleEntityIdentity.js';
import { lineHoldMs } from '../../engine/BattleBanter.js';
import { enemyDifficultyConfigFromParams } from '../../engine/UnitManager.js';
import { unitUidOf } from '../../engine/UnitIdentity.js';
import { lordCue, TRUE_FINALE } from '../../utils/musicConfig.js';
import { UI_PALETTE } from '../../utils/uiStyles.js';
import { drawArrivalGraphic } from '../arrivalGraphic.js';
import { settleAndPresent } from '../BattleActionSettlement.js';
import { observeHistoryAction } from '../BattleHistoryRecorder.js';
import { battleSession, isCurrentBattleSession } from '../BattleSession.js';
import { playCue } from '../ceremonyMusic.js';
import { restUnitTint } from '../UnitRestAppearance.js';
import { floatCombatNumber } from '../CombatNumberFloat.js';
import { safeBattlePresentation } from '../safeBattlePresentation.js';
import { BELL, NAMED_TRACK, NAME_MS, TAKEN } from './cues.js';
import { drawGoldThread } from './goldThread.js';
import { bubblesOf, entriesOf, runTokens, speakerNamed } from './lines.js';
import { NameTags } from './nameTags.js';
import { SceneSkip } from './SceneSkip.js';
import { playTakenBack } from './takenBack.js';
import { slideFrom, walkIn } from './walkIn.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The battle's controller while the run is on that rung, or null. */
export function lastThreadOf(scene) {
  if (!scene?.runManager || scene._lastThread === null) return scene?._lastThread ?? null;
  if (scene._lastThread) return scene._lastThread;
  scene._lastThread = onLastThreadRung(scene.runManager, scene.gameData)
    ? new LastThreadBattle(scene)
    : null;
  return scene._lastThread;
}

/** A rung's first ordinary win, in meta's milestones: its last talk has been heard. */
export const wonMilestone = (difficultyId) => `lastThread:won:${difficultyId}`;

/**
 * After a run's last boss: why this win will not hold, said once a save for each rung by the two
 * it was written for. Null when there is nothing to say (or the whole of it has just been won).
 * @returns {Promise<void> | null}
 */
export function runWonTalk(scene) {
  const run = scene?.runManager;
  const config = lastThreadConfig(scene?.gameData);
  const lines = config?.wins?.[run?.difficultyId]?.end;
  const meta = scene?.registry?.get?.('meta');
  const pair = run?.getStartingLordNames?.() || [];
  if (!lines || !meta?.recordMilestone || lastThreadOf(scene)?.quietWin) return null;
  if (!config.lords.every((name) => pair.includes(name)) || !speakerNamed(scene, 'Sera'))
    return null;
  const heard = wonMilestone(run.difficultyId);
  if (meta.hasMilestone(heard)) return null;
  meta.recordMilestone(heard);
  return safeBattlePresentation(
    'what the win was worth',
    () => scene._showStorySequence(entriesOf(scene, lines), { cast: 'exact' }),
    { scene },
  );
}

export class LastThreadBattle {
  constructor(scene) {
    this.scene = scene;
    this.config = lastThreadConfig(scene.gameData);
    this.params = lastBattleOf(scene.battleParams);
    this._tags = null;
    this._calling = null; // the units whose names have been said, while they are being said
    this._wearing = null; // and the copies still wearing one
    this._talks = { death: 0, change: 0 };
    this._barShare = null; // while its bar grows: 0..1 of the way
    this._tapHint = false;
    this._sealed = false; // the last blow has landed: no fanfare, no quips
    this._fallen = null; // its body, left on the board for the ending
    this._ally = null; // and who stood beside them
    this._from = null; // a review link's first scene of the ending
    this._turnDue = false; // the turn is over and no enemy acts: the next begins (sync)
    this._ringDue = false; // the next turn's start points at the bell
  }

  // ── Which battle this is ───────────────────────────────────────────────

  get run() {
    return this.scene?.runManager || null;
  }

  get on() {
    return lastThreadOn(this.run, this.scene?.gameData);
  }

  /** 'mark' | 'emperor' | 'gate' | 'last' | null. */
  get stage() {
    const { battleParams, _bossName } = this.scene || {};
    if (this.params) return 'last';
    if (!this.on) return null;
    if (battleParams?.lieutenantMark) return 'mark';
    if (battleParams?.bossRole === 'gate') return 'gate';
    return _bossName === 'The Emperor' ? 'emperor' : null;
  }

  get state() {
    return this.params ? this.scene?._lastBattleState || null : null;
  }

  get nameless() {
    return ['nameless', 'taken'].includes(this.state?.phase);
  }

  /** How much of its full length the Entity's bar is drawn at (BossPresenceController). */
  get barShare() {
    const { firstBar = 1, secondBar = 1 } = this.params?.rules || {};
    const first = Math.min(1, firstBar / secondBar);
    if (this._barShare !== null) return first + (1 - first) * this._barShare;
    return this.state?.phase === 'nameless' ? first : 1;
  }

  /** No quip, banter, half-health line or music of anybody's over this battle now. */
  get hushed() {
    return this._sealed || this.nameless || Boolean(this._calling);
  }

  /**
   * What the side panel may say of a unit while the names come back: they are all settled before
   * the first is said, and he is on the field before he walks onto it.
   * @returns {{ name: string, here: boolean }}
   */
  shownAs(unit) {
    const unsaid = this._calling && !unit?._lastAlly && !this._calling.has(unit);
    return {
      name: unsaid && unit?.faction === 'player' ? unit.className : unit?.name,
      here: !this._calling || !unit?._lastAlly || Boolean(unit.graphic),
    };
  }

  _meta() {
    return this.scene?.registry?.get?.('meta') || null;
  }

  /** This save has seen the ending: the last battle's two scenes play in their short form. */
  get _short() {
    return this._meta()?.hasMilestone?.(MILESTONES.done) === true;
  }

  /** A scene on the map begins: its Skip, over everything. */
  _beginScene() {
    this._skip?.end();
    return (this._skip = new SceneSkip(this.scene));
  }

  _endScene(skip) {
    skip.end();
    if (this._skip === skip) this._skip = null;
  }

  _audio() {
    return this.scene?.registry?.get?.('audio') || null;
  }

  _live(session) {
    return Boolean(this.scene) && isCurrentBattleSession(this.scene, session);
  }

  _say(lines, options) {
    const entries = entriesOf(this.scene, lines, options);
    return entries.length
      ? safeBattlePresentation(
          'last thread lines',
          () => this.scene._showStorySequence(entries, { cast: 'exact' }),
          { scene: this.scene },
        )
      : Promise.resolve();
  }

  _once(key, lines, options) {
    const entries = entriesOf(this.scene, lines, options);
    return safeBattlePresentation(
      'last thread lines',
      () => this.scene._showStoryDialogueOnce(`lastThread:${key}`, entries, { cast: 'exact' }),
      { scene: this.scene },
    );
  }

  /** Lines over the map, one after another, each gone before the next. Never awaited by play. */
  async _bubbles(
    lines,
    { session = battleSession(this.scene), tokens = null, skip = null, as = {} } = {},
  ) {
    for (const { unit, line } of bubblesOf(this.scene, lines, { tokens, as })) {
      if (!this._live(session) || skip?.skipped) return;
      const holdMs = lineHoldMs(line) + (skip ? 350 : 0);
      const gone = this.scene._battleBeats?.speakOver?.(unit, line, { holdMs, fadeMs: 220 });
      if (!skip) await wait(holdMs + 220);
      else {
        await skip.wait(holdMs + 220);
        if (skip.skipped) gone?.();
      }
    }
  }

  // ── Before the battle ──────────────────────────────────────────────────

  /** A boss's own lines on this road, in place of the pool's; null keeps the pool's. */
  bossLines() {
    const { config, stage, scene } = this;
    if (stage === 'emperor') return entriesOf(scene, config.emperor.before);
    if (stage === 'last') return entriesOf(scene, config.battle.before);
    if (stage === 'gate') {
      const forgotten = this._meta()?.hasMilestone?.(MILESTONES.lostNamed)
        ? [config.gate.afterLoss]
        : [];
      const truce = holdsEveryKeepsake(this.run) ? config.gate.truce : [];
      return entriesOf(scene, [...forgotten, ...config.gate.before, ...truce]);
    }
    return null;
  }

  /** Words before the army takes its places (a captain's). */
  async beforeFormation() {
    if (this.stage !== 'mark') return;
    const keepsake = this.config.keepsakes[this.scene.battleParams.act];
    const captain = this.scene.enemyUnits?.find((unit) => unit.isBoss || unit.isElite);
    if (!keepsake || !captain) return;
    await this._once(`captain:${this.scene.battleParams.act}`, keepsake.before, {
      as: {
        captain: { name: captain.name, portrait: this.scene._getPortraitKey?.(captain) },
      },
    });
  }

  /** A fresh battle is about to begin: in the last one, the names go. */
  async open() {
    const { scene } = this;
    const session = battleSession(scene);
    const prior = scene.battleState;
    scene.battleState = 'PAUSED'; // the first turn has not begun, so none can be ended
    try {
      await this._open();
    } finally {
      if (this._live(session) && scene.battleState === 'PAUSED') scene.battleState = prior;
    }
  }

  async _open() {
    const { scene, params } = this;
    if (!params) {
      if (this.stage === 'gate' && holdsEveryKeepsake(this.run)) await this._callTruce();
      return;
    }
    const session = battleSession(scene);
    scene._lastBattleState = openLastBattle({
      params,
      playerUnits: scene.playerUnits,
      enemyUnits: scene.enemyUnits,
    });
    if (!this.nameless) return;
    if (this.opened) {
      this.opened(); // a review link that starts further in (utils/devScenarios.js)
      this._musicToPhase();
      this._dress();
      return;
    }
    this._musicToPhase();
    const entity = entityAmong(scene.enemyUnits);
    if (entity) scene.updateHPBar?.(entity);
    scene._bossPresence?.sync?.({ silent: true });
    await safeBattlePresentation('names taken', () => this._presentNameless(session), { scene });
    if (this._live(session)) this.sync();
  }

  // ── His door: nobody strikes first ─────────────────────────────────────

  /**
   * She has all four keepsakes, so his guard lets her come: they stand still, and whoever is in
   * the middle of the hall steps out of it. Hurting any of them ends it (engine/Truce.js).
   */
  async _callTruce() {
    const { scene } = this;
    const boss = scene.enemyUnits.find((unit) => unit.isBoss && unit.currentHP > 0);
    if (!boss) return;
    callTruce(scene.enemyUnits);
    const moves = partTheWay({ enemyUnits: scene.enemyUnits, boss, board: this._board() });
    this._truceShown();
    await safeBattlePresentation(
      'the guard steps aside',
      () =>
        Promise.all(
          moves.map(({ unit, from }) =>
            slideFrom(scene, unit, from, { live: () => Boolean(this.scene) }),
          ),
        ),
      { scene },
    );
    if (!this.scene) return;
    safeBattlePresentation('gate hint', () => this._hint(this.config.gate.hint), { scene });
  }

  /** The red zones and the music say whether it holds: only the hum from under the floor. */
  _truceShown() {
    const { scene } = this;
    if (this.stage !== 'gate') return;
    scene.dangerZoneStale = true;
    safeBattlePresentation(
      'truce',
      () => {
        scene._pinnedThreats?.invalidate?.();
        const audio = this._audio();
        const quiet = truceHolds(scene.enemyUnits);
        if (quiet) audio?.playMusic?.(TRUE_FINALE.hum, scene, 900);
        else if (audio?.currentMusicKey === TRUE_FINALE.hum)
          audio.playMusic(scene._musicCtrl?.key, scene, 300);
      },
      { scene },
    );
  }

  /** Somebody has struck: he says so once, and the battle is a battle. */
  _truceBroken() {
    const { scene, config } = this;
    this._truceShown();
    const boss = scene.enemyUnits.find((unit) => unit.isBoss && unit.currentHP > 0);
    if (boss)
      scene._battleBeats?.speakOver?.(boss, config.gate.broken[1], {
        foe: true,
        holdMs: lineHoldMs(config.gate.broken[1]),
        fadeMs: 220,
      });
  }

  /** It turns over, and every plate on the board says a class. */
  async _presentNameless(session) {
    const { scene, config } = this;
    const skip = this._beginScene();
    try {
      await skip.until(() =>
        scene.showBriefBanner?.(config.battle.turnsOver, UI_PALETTE.rarityEpic),
      );
      if (!this._live(session)) return;
      this.sync();
      scene._combatFx?.shake?.('crit');
      await skip.wait(700);
      if (!this._short) await this._bubbles(config.battle.nameless, { session, skip });
    } finally {
      this._endScene(skip);
    }
  }

  /** Straight to after the bell, nothing shown (a review link). */
  skipToNames() {
    const { scene } = this;
    const { arrivals } = this._takeBack(null);
    const seer = scene.playerUnits.find((unit) => unit.isLord && trueNameOf(unit) === 'Sera');
    const { ally } = this._callNames(seer);
    for (const unit of [...arrivals, ally].filter(Boolean))
      drawArrivalGraphic(scene, unit, 'last battle arrival');
    for (const unit of scene.playerUnits) scene.updateHPBar(unit);
  }

  /** A suspended battle is back on screen: its music and its plates follow its phase. */
  resume() {
    if (truceHolds(this.scene.enemyUnits)) this._truceShown();
    if (!this.params) return;
    this._musicToPhase();
    this._dress();
    // Closed between the blow that emptied its bar and what came of it: it happens now.
    if (this.scene.turnManager?.currentPhase === 'player')
      void this._checkBar(battleSession(this.scene));
  }

  /** Plates, and the copies' colour, on sprites that were drawn again. */
  _dress() {
    this.sync();
    for (const unit of this.scene.enemyUnits.filter(isEcho))
      safeBattlePresentation('copy look', () => restUnitTint(unit), { scene: this.scene });
  }

  _musicToPhase() {
    const music = this.scene._musicCtrl;
    const audio = this._audio();
    const phase = this.state?.phase;
    audio?.setBattleHush?.(phase === 'taken');
    if (phase === 'nameless') music?.holdTheme?.();
    else if (phase === 'taken') music?.hush?.();
    else if (phase === 'named') music?.release?.({ at: 'finale' });
  }

  _hint(text) {
    return this.scene.showBriefBanner?.(text, UI_PALETTE.accentText);
  }

  // ── As it goes on ──────────────────────────────────────────────────────

  /** The player's turn begins, its effects done and nothing captured yet. */
  async onPlayerTurn() {
    // Ended by something other than a blow (a staff, a shove): the music and the red zones follow.
    if (this.stage === 'gate' && this._audio()?.currentMusicKey === TRUE_FINALE.hum)
      if (!truceHolds(this.scene.enemyUnits)) this._truceShown();
    if (!this.params || !this.state) return;
    this._turnDue = false;
    await this._checkBar(battleSession(this.scene));
    this._turnDue = false; // it emptied on the enemy's turn: this one has only just begun
    if (!this._ringDue || this.state.phase !== 'taken' || !this.scene) return;
    this._ringDue = false;
    void safeBattlePresentation('bell hint', () => this._hint(this.config.battle.ringHint), {
      scene: this.scene,
    });
  }

  /** The rules of its turning point, whole: the army goes back, the others come in. */
  _takeBack(actor) {
    const { scene, params, state } = this;
    const moves = takeFightBack({
      params,
      state,
      playerUnits: scene.playerUnits,
      enemyUnits: scene.enemyUnits,
      board: this._board(),
      actor,
    });
    const entity = entityAmong(scene.enemyUnits);
    observeHistoryAction(scene, 'took the fight back', entity);
    const battle = this.run.battleInProgress?.startedAt ?? null;
    const army = [
      ...scene.playerUnits,
      ...(scene.escapedUnits || []),
      ...(scene.nonDeployedUnits || []),
      ...(this.run.roster || []),
    ];
    const arrivals = reinforce({
      params,
      state,
      here: peopleTakenBack(this.run).filter(({ battles }) => battles.includes(battle)),
      findPerson: (uid) => army.find((unit) => unitUidOf(unit) === uid) || null,
      board: this._board(),
      playerUnits: scene.playerUnits,
      enemyUnits: scene.enemyUnits,
      world: {
        seed: scene.getReinforcementSeed(),
        turn: scene.turnManager?.turnNumber ?? 1,
        classes: scene.gameData.classes,
        weapons: scene.gameData.weapons,
        skills: scene.gameData.skills,
        difficultyConfig: enemyDifficultyConfigFromParams(scene.battleParams),
      },
    });
    for (const unit of arrivals) {
      registerBattleEntity(scene, unit);
      scene.enemyUnits.push(unit);
      observeHistoryAction(scene, 'came in', unit);
    }
    scene.dangerZoneStale = true;
    return { moves, arrivals, entity };
  }

  _board() {
    const { scene } = this;
    return {
      cols: scene.battleConfig?.cols ?? scene.grid.cols,
      rows: scene.battleConfig?.rows ?? scene.grid.rows,
      unitAt: (col, row) => scene.getUnitAt(col, row),
      isOccupied: (col, row) => Boolean(scene.getUnitAt(col, row)),
      moveCostAt: (col, row, moveType) => scene.grid.getTerrainAt(col, row)?.moveCost?.[moveType],
    };
  }

  /** A combat has settled. The bar's own moment waits for the player's turn. */
  async onSettled(actor = null) {
    if (this.stage === 'gate' && settleTruce(this.scene.enemyUnits)) this._truceBroken();
    if (!this.params || !this.state) return;
    const session = battleSession(this.scene);
    await this._checkAlly(session);
    if (!this._live(session) || this.scene.turnManager?.currentPhase !== 'player') return;
    await this._checkBar(session, actor);
  }

  async _checkBar(session, actor = null) {
    const { scene, state, config } = this;
    const words = config.battle;
    if (!firstBarSpent({ state, enemyUnits: scene.enemyUnits })) {
      const entity = entityAmong(scene.enemyUnits);
      if (state.phase === 'taken' && entity?.currentHP <= 1 && !this._tapHint) {
        this._tapHint = true;
        await safeBattlePresentation('held at one', () => this._hint(words.holdsNothing), {
          scene,
        });
      }
      return;
    }
    const facts = this._takeBack(actor);
    this._turnDue = this._ringDue = true;
    const priorState = scene.battleState;
    scene.battleState = 'PAUSED';
    await safeBattlePresentation('the fight taken back', () => this._presentTaken(facts, session), {
      scene,
    });
    if (!this._live(session)) return;
    // Whatever of it was missed, the board shows the rules.
    this._barShare = null;
    for (const { unit } of facts.moves)
      safeBattlePresentation('back at the start', () => scene.updateUnitPosition(unit), { scene });
    for (const unit of facts.arrivals)
      if (!unit.graphic) drawArrivalGraphic(scene, unit, 'last battle arrival');
    scene._bossPresence?.sync?.({ silent: true });
    if (scene.battleState === 'PAUSED') scene.battleState = priorState;
  }

  /**
   * It is beaten, and then it is not: everything runs backwards, and who is waiting comes up out
   * of the floor. About twenty seconds; three once this save has seen the ending, or this battle
   * has already played it and was rewound past it.
   */
  async _presentTaken({ moves, arrivals, entity }, session) {
    const { scene, config } = this;
    const words = config.battle;
    const short = this._short || this._seenTaken;
    this._seenTaken = true;
    const skip = this._beginScene();
    const live = () => this._live(session);
    try {
      // The card still shows the board as it was: the bar empty, everyone where they stood.
      this._audio()?.setBattleHush?.(true);
      scene._musicCtrl?.hush?.({ cut: true });
      this._barShare = 0;
      scene._bossPresence?.sync?.({ silent: true });
      scene._bossPresence?.fillTo?.(0);
      await skip.wait(short ? 350 : 1000);
      if (!live()) return;
      if (!short) await this._bubbles([words.takesBack], { session, skip });
      if (!live()) return;
      const { cue, ms } = short ? TAKEN.short : TAKEN;
      const heard = await playCue(scene, cue, { waitMs: 400, duck: 1, overHush: true });
      if (!live()) return;
      scene._combatFx?.shake?.('boss');
      await skip.until(() =>
        playTakenBack(scene, moves, {
          ms,
          live: () => live() && !skip.skipped,
          grow: (k) => {
            this._barShare = k;
            scene._bossPresence?.fillTo?.(k);
          },
        }),
      );
      if (!live()) return;
      for (const { unit } of moves) scene.updateUnitPosition(unit);
      this._barShare = null;
      scene._bossPresence?.fillTo?.(null);
      scene.updateHPBar?.(entity);
      // The cue's own blow falls here. Without it (sound off, the short form) a plain one does.
      if (short || skip.skipped || !heard) {
        heard?.stop?.(120);
        this._audio()?.playSFX?.(TAKEN.short.hit, 1, { overHush: true });
      }
      scene._combatFx?.shake?.('crit');
      scene._visionController?.playRewindEffect?.({ silent: true });
      for (const { unit, lost } of moves) {
        scene.updateHPBar?.(unit);
        scene._removeAllConditionIcons?.(unit);
        if (lost > 0) this._number(unit, lost);
      }
      await skip.wait(short ? 300 : TAKEN.humMs);
      if (!live()) return;
      scene._musicCtrl?.hush?.();
      await skip.wait(short ? 0 : 400);
      if (!live()) return;
      for (const unit of arrivals) {
        drawArrivalGraphic(scene, unit, 'last battle arrival');
        safeBattlePresentation('arrival look', () => restUnitTint(unit), { scene });
        safeBattlePresentation('arrival fx', () => void scene._combatFx?.raise?.(unit), { scene });
        await skip.wait(short ? 40 : 180);
        if (!live()) return;
      }
      if (scene.grid?.fogEnabled) scene.updateEnemyVisibility?.();
      safeBattlePresentation('arrival threats', () => scene._pinnedThreats?.invalidate?.(), {
        scene,
      });
      this.sync();
      await skip.wait(short ? 200 : 700);
      if (!live() || short) return;
      // The line about the copies is said by whoever one of them is a copy of.
      const copies = new Set(arrivals.filter(isEcho).map((echo) => echo._echoOf));
      const army = scene.playerUnits.filter((unit) => unit.currentHP > 0);
      const copied = army.find((unit) => copies.has(unitUidOf(unit))) || null;
      const ask = copies.size
        ? words.ask
        : words.ask.map((line) => (line[0] === 'copied' ? words.askNoCopies : line));
      await this._bubbles(ask, { session, skip, as: copied ? { copied } : {} });
    } finally {
      this._endScene(skip);
      if (live() && this.state.phase === 'taken') this._musicToPhase();
    }
  }

  _number(unit, value) {
    safeBattlePresentation(
      'last thread number',
      () => {
        const { x, y } = this.scene.grid.gridToPixel(unit.col, unit.row);
        floatCombatNumber(this.scene, { kind: 'damage', value, x, y });
      },
      { scene: this.scene },
    );
  }

  /** He goes down on a knee at 1 HP: off the field, still holding. */
  async _checkAlly(session) {
    const { scene, state, config } = this;
    const ally = scene.playerUnits.find(isLastAlly);
    if (!ally || state.ally !== 'here' || ally.currentHP > 1) return;
    state.ally = 'kneeling';
    await safeBattlePresentation(
      'the ally kneels',
      async () => {
        scene._battleBeats?.speakOver?.(ally, config.battle.kneels[1], {
          holdMs: 2200,
          fadeMs: 220,
        });
        await wait(1800);
      },
      { scene },
    );
    if (!this._live(session)) return;
    this._ally = ally;
    this._takeOff(ally, scene.playerUnits);
  }

  _takeOff(unit, roster) {
    const at = roster.indexOf(unit);
    if (at >= 0) roster.splice(at, 1);
    safeBattlePresentation('last thread graphic', () => this.scene.removeUnitGraphic(unit), {
      scene: this.scene,
    });
    this.scene.dangerZoneStale = true;
  }

  /** A unit has left the field: without the seer the corners come loose. */
  async onRemoved(unit) {
    if (!this.params || !this.state || unit?.faction !== 'player') return;
    if (!unit.isLord || trueNameOf(unit) !== 'Sera' || this.state.phase === 'loose') return;
    const { scene } = this;
    const { phase } = this.state;
    comeLoose({ state: this.state, enemyUnits: scene.enemyUnits });
    this._calling = null;
    await safeBattlePresentation(
      'the corners come loose',
      () => scene.showBriefBanner?.(this.config.battle.loose, UI_PALETTE.bad),
      { scene },
    );
    safeBattlePresentation(
      'the music after her',
      () => {
        this._audio()?.setBattleHush?.(false);
        if (phase !== 'named') scene._musicCtrl?.release?.({ at: 'ordinary' });
      },
      { scene },
    );
  }

  // ── The unit menu ──────────────────────────────────────────────────────

  commandsFor(unit) {
    const { scene, config } = this;
    if (!config || !unit) return [];
    if (canRing({ params: this.params, state: this.state, unit }))
      return [{ id: 'ring', label: config.battle.ring, run: () => this.ring(unit) }];
    const talk = this._gateTalk(unit);
    return talk
      ? [{ id: 'talk', label: 'Talk', run: () => void this.talk(unit, talk) }]
      : scene._lastThreadRows || [];
  }

  _gateTalk(unit) {
    if (this.stage !== 'gate') return null;
    return talkAtGate({
      run: this.run,
      battleParams: this.scene.battleParams,
      unit,
      enemyUnits: this.scene.enemyUnits,
      distance: combatDistance,
    });
  }

  /** Beside him at his door. With all four keepsakes it ends the battle; without, it costs nothing. */
  async talk(unit, { boss, names }) {
    const { scene, config } = this;
    const session = battleSession(scene);
    const priorState = scene.battleState;
    scene.hideActionMenu();
    scene.grid.clearHighlights?.();
    scene.battleState = 'PAUSED';
    if (!names) {
      const again = this._meta()?.hasMilestone?.(MILESTONES.named);
      await this._say([...config.gate.missing, ...(again ? config.gate.missingNamedBefore : [])]);
      if (!this._live(session)) return;
      scene.battleState = priorState;
      scene.showActionMenu(unit);
      return;
    }
    const record = writableLastThreadRecord(this.run);
    await safeBattlePresentation('his name', () => this._sayHisName(boss, session), { scene });
    if (!this._live(session)) return;
    record.named = true;
    boss.name = boss._look?.name || boss.name;
    delete boss._look;
    this._named = true;
    this._meta()?.recordMilestone?.(MILESTONES.named);
    observeHistoryAction(scene, 'spoke to', unit, boss);
    scene.onVictory();
  }

  /** The hall of mirrors: what she says to him, his name, and the door behind him. */
  async _sayHisName(boss, session) {
    const { scene, config } = this;
    const live = () => this._live(session);
    const { FilmStage } = await import('./FilmStage.js');
    const { HIM_HEAD } = await import('./plates.js');
    const { hallBefore, hallNamed, hallOpens, MEMORY_PLATES, NAMED_BELL_MS } = await import('../../art/lastThread/hallShots.js'); // prettier-ignore
    if (!live()) return;
    const stage = new FilmStage(scene, { label: 'The hall of mirrors' });
    const shown = await stage.open(['hall-many', 'hall-child', 'hall-bare', 'hall-open', 'figures', ...MEMORY_PLATES]); // prettier-ignore
    if (!live()) return;
    try {
      this._audio()?.stopMusic?.(scene, 1600, true);
      if (shown) {
        stage.show(hallBefore);
        await stage.wait(2200);
      }
      await this._say(config.gate.talk);
      if (!live()) return;
      boss._look = { name: boss.name, isBoss: true };
      boss.name = ALLY_NAME;
      scene._bossPresence?.sync?.({ silent: true });
      const bell = () =>
        void playCue(scene, BELL.cue, { waitMs: 300, duck: 0.25, overHush: true }).catch(() => {});
      if (shown) {
        // The bell alone, as the child rang it; then the music under what comes back to him.
        stage.show(hallNamed);
        if (stage.still) bell();
        else stage.at(NAMED_BELL_MS, bell);
        await stage.wait(2600);
        if (!live()) return;
        void this._audio()?.playMusic?.(NAMED_TRACK, scene, 900);
        await stage.hold(hallNamed.ms - 2600);
      } else {
        bell();
        await wait(1600);
        void this._audio()?.playMusic?.(NAMED_TRACK, scene, 900);
      }
      if (!live()) return;
      await this._say(config.gate.named);
      if (!live()) return;
      if (shown) {
        const opens = hallOpens(HIM_HEAD);
        stage.show(opens);
        await stage.wait(opens.ms);
        if (!live()) return;
      }
      await this._say(shown ? config.gate.opens.filter(([who]) => who) : config.gate.opens);
    } finally {
      await stage.close(700);
    }
  }

  // ── The bell ───────────────────────────────────────────────────────────

  ring(unit) {
    const { scene, params, state } = this;
    scene.hideActionMenu();
    scene.grid.clearHighlights?.();
    return settleAndPresent(scene, {
      session: battleSession(scene),
      unit,
      label: 'ring_bell',
      validate: () => canRing({ params, state, unit }),
      settle: () => this._callNames(unit),
      present: (facts, { session }) => this._presentCall(facts, session),
    });
  }

  /** The rules of it, whole: names, health, the copies' names, the ally on, the rewinds. */
  _callNames(seer) {
    const { scene, state } = this;
    const { restored, echoes } = ringBell({
      state,
      playerUnits: scene.playerUnits,
      enemyUnits: scene.enemyUnits,
    });
    const ally = buildAlly({
      seed: this.run.runSeed,
      classes: scene.gameData.classes,
      weapons: scene.gameData.weapons,
      skills: scene.gameData.skills,
    });
    const tile = ally && openTileNear(seer, this._board(), ally.moveType);
    if (ally && tile) {
      Object.assign(ally, tile);
      registerBattleEntity(scene, ally);
      scene.playerUnits.push(ally);
      state.ally = 'here';
    }
    scene.dangerZoneStale = true;
    takeBackRewinds(this.run, scene.gameData);
    observeHistoryAction(scene, 'rang the bell', seer);
    const way = tile && wayIn(tile, this._board(), { moveType: ally.moveType, mayPass: (unit) => unit.faction === 'player' }); // prettier-ignore
    return { restored, echoes, ally: tile ? ally : null, seer, way: way || null };
  }

  /** He comes, and the names with him: about twenty seconds, or all at once in the short form. */
  async _presentCall({ restored, echoes, ally, seer, way }, session) {
    const { scene, config } = this;
    const words = config.battle;
    const short = this._short || this._seenCall;
    this._seenCall = true;
    const audio = this._audio();
    const said = new Set();
    this._calling = said;
    // A copy's plate says the name until the person it belongs to has it back.
    this._wearing = new Map(echoes.map((echo) => [echo, echo._look?.name || echo.name]));
    const skip = this._beginScene();
    const live = () => this._live(session);
    const arrive = () => {
      if (!ally || ally.graphic) return false;
      drawArrivalGraphic(scene, ally, 'last battle ally');
      return true;
    };
    let played = false; // the song has come in under the scene
    try {
      this.sync();
      this._rings(seer, skip);
      await skip.wait(short ? 1500 : BELL.ms);
      if (!live()) return;
      const walks = arrive() && !short && way;
      this.sync();
      if (walks)
        await safeBattlePresentation('the ally walks in', () => walkIn(scene, ally, way, { skip, live }), { scene }); // prettier-ignore
      await skip.wait(500);
      if (!live()) return;
      if (!short) await this._bubbles(words.comes, { session, skip });
      for (const unit of restored) {
        if (!live()) return;
        if (!(unit.currentHP > 0)) continue;
        const name = trueNameOf(unit);
        const isSeer = unit === seer;
        const cue = lordCue({ isLord: unit.isLord, name });
        if (cue && !short && !skip.skipped) void playCue(scene, cue, { duck: 1, overHush: true });
        said.add(unit);
        for (const [echo, worn] of this._wearing) if (worn === name) this._wearing.delete(echo);
        scene.updateHPBar?.(unit);
        this.sync();
        if (skip.skipped) continue;
        this._returns(unit);
        if (short) continue;
        if (isSeer) await this._bubbles(words.sera, { session, skip });
        else if (name === 'Edric') await this._bubbles([words.edric], { session, skip });
        else {
          const hold = unit.isLord ? NAME_MS.lord : NAME_MS.other;
          scene._battleBeats?.speakOver?.(ally || seer, `${name}.`, {
            holdMs: hold - 300,
            fadeMs: 160,
          });
          await skip.wait(hold);
        }
      }
      if (!live()) return;
      this._wearing.clear();
      scene.updateVisionHud?.();
      if (short || skip.skipped) await skip.wait(900);
      else played = await this._theSongAnswers(words.gives, { session, skip, ally, seer });
    } finally {
      this._endScene(skip);
      if (live()) arrive();
      for (const unit of scene?.playerUnits || []) scene.updateHPBar?.(unit);
      this._calling = null;
      this._wearing = null;
      if (live()) {
        scene.updateVisionHud?.();
        audio?.setBattleHush?.(false);
        if (!played) scene._musicCtrl?.release?.({ at: 'full' });
        this.sync();
      }
    }
  }

  /**
   * The last name is said. Everything stops; one violin answers, and while it plays a thread runs
   * from him to her and on through the whole army. His last words go over the song's first bars,
   * and the battle is given back on the beat where all of it plays.
   * @returns {Promise<boolean>} the song is in, at its full strength
   */
  async _theSongAnswers(gives, { session, skip, ally, seer }) {
    const { scene } = this;
    const lines = [];
    try {
      this._audio()?.setBattleHush?.(false);
      const answer = Promise.resolve(scene._musicCtrl?.release?.() ?? null);
      const beat = await Promise.race([answer, skip.pressed]);
      if (!this._live(session) || skip.skipped) return false;
      const leadMs = beat?.leadMs ?? 0;
      await safeBattlePresentation(
        'the army tied together',
        () => this._tieTogether([ally, seer], lines, { skip, ms: leadMs }),
        { scene },
      );
      if (!this._live(session) || skip.skipped) return false;
      const said = this._bubbles(gives, { session, skip });
      await Promise.all([said, beat ? skip.wait(TRUE_FINALE.fullMs) : null]);
      if (!this._live(session) || skip.skipped) return false;
      scene._combatFx?.shake?.('crit');
      return Boolean(beat);
    } finally {
      for (const line of lines) line?.destroy?.();
      if (this._live(session))
        for (const unit of scene.playerUnits)
          if (unit.graphic && unit.currentHP > 0)
            safeBattlePresentation('tied', () => this._ringAround(unit, 26, 600), { scene });
    }
  }

  /** A thread from him to her and on to everybody, nearest first, for as long as the violin has. */
  async _tieTogether([ally, seer], lines, { skip, ms }) {
    const { scene } = this;
    const still = Boolean(scene._reduceMotion?.());
    const left = scene.playerUnits.filter((u) => u !== ally && u !== seer && u.currentHP > 0);
    const order = [ally, seer].filter((unit) => unit?.graphic);
    while (left.length) {
      const at = order.at(-1) || left[0];
      left.sort((a, b) => combatDistance(at, a) - combatDistance(at, b));
      order.push(left.shift());
    }
    const step = Math.max(120, ms / Math.max(1, order.length));
    for (let i = 1; i < order.length; i++) {
      if (skip.skipped || !this.scene) return;
      const draw = () => drawGoldThread(scene, order[i - 1], order[i], { still, ms: step * 1.2, live: () => !skip.skipped }); // prettier-ignore
      lines.push(draw());
      await skip.wait(ms > 0 ? step : 0);
    }
    await skip.wait(ms > 0 ? step : 0);
  }

  _ringAround(unit, radius, duration) {
    const { scene } = this;
    const ring = scene.add
      .circle(unit.graphic?.x ?? 0, unit.graphic?.y ?? 0, 6)
      .setStrokeStyle(1.5, 0xffe7a8, 0.9)
      .setDepth(13);
    scene.tweens.add({
      targets: ring,
      radius,
      alpha: 0,
      duration,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy(),
    });
  }

  _rings(seer, skip) {
    const { scene } = this;
    safeBattlePresentation(
      'bell rings',
      () => {
        void playCue(scene, BELL.cue, { waitMs: 500, duck: 0.25, overHush: true }).then(() => {
          for (const ms of BELL.at)
            scene.time?.delayedCall?.(ms, () => {
              if (!skip?.skipped && seer.graphic) this._ringAround(seer, 120, 1100);
            });
        });
      },
      { scene },
    );
  }

  /** A name has been said: its person lights up, whole. */
  _returns(unit) {
    const { scene } = this;
    safeBattlePresentation(
      'a name returns',
      () => {
        this._ringAround(unit, 30, 700);
        scene._combatFx?.playHeal?.(unit.graphic.x, unit.graphic.y);
      },
      { scene },
    );
  }

  // ── Rewinds ────────────────────────────────────────────────────────────

  /** What a rewind will cost, for the button and the prompt ("Costs Sera 1 HP"), or null. */
  costNote() {
    const payer = this.payerName;
    if (!payer) return null;
    return lastThreadRules(this.scene.gameData).rewindCost === 'max'
      ? `Costs ${payer} 1 max HP`
      : `Costs ${payer} 1 HP`;
  }

  /**
   * A rewind has been made, paid for and redrawn.
   * @param {{ undone: { uid, name }[], paid: { uid, name, lost }|null }} facts
   */
  async onRewound({ undone = [], paid = null } = {}) {
    const { scene, config } = this;
    const session = battleSession(scene);
    if (this.params && this.state) {
      // The hush and the plates follow the phase gone back to.
      this._musicToPhase();
      this._dress();
      this._tapHint = false;
    }
    this._truceShown();
    if (paid?.lost > 0) {
      const unit = scene.playerUnits.find((u) => unitUidOf(u) === paid.uid);
      if (unit) {
        scene.updateHPBar?.(unit);
        this._number(unit, paid.lost);
      }
    }
    if (this.hushed) return;
    await wait(900);
    if (!this._live(session)) return;
    const seerFell = undone.some(({ name }) => name === 'Sera');
    const pool = undone.length ? 'death' : 'change';
    const lines = config.rewindTalk[pool];
    const count = Math.max(0, (Number(this.run.visionCount) || 1) - 1);
    await this._bubbles(seerFell ? config.rewindTalk.seraFell : lines[count % lines.length], {
      session,
    });
    if (this.stage !== 'mark' || !this._live(session) || this._felt) return;
    const captain = scene.enemyUnits?.find((unit) => unit.isBoss || unit.isElite);
    if (!captain) return;
    this._felt = true;
    scene._battleBeats?.speakOver?.(captain, config.captainFeltIt, {
      foe: true,
      holdMs: lineHoldMs(config.captainFeltIt),
      fadeMs: 220,
    });
  }

  // ── The end of it ──────────────────────────────────────────────────────

  /** The blow that ends it: the music stops on the hit, and the body stays where it lies. */
  onFall(unit) {
    if (!this.params || !isEntity(unit) || !this._ends()) return false;
    this._sealed = true;
    this._fallen = unit;
    this._tags?.destroy();
    this._tags = null;
    safeBattlePresentation(
      'the last blow',
      () => this._audio()?.stopMusic?.(this.scene, 60, true),
      { scene: this.scene },
    );
    return true;
  }

  _ends() {
    return isLastVictory({ state: this.state, playerUnits: this.scene.playerUnits });
  }

  /** The thing is down with every name on the board and the seer standing: nothing to seize. */
  won() {
    return Boolean(this.params) && !entityAmong(this.scene.enemyUnits) && this._ends();
  }

  /** The win is decided and nothing is settled yet: what the battle lent goes back. */
  beforeVictory() {
    const { scene } = this;
    this.scene._musicCtrl && this._audio()?.setBattleHush?.(false);
    if (!this.params) return;
    this._wonAll = this.won();
    // He may have left the field on one knee: he is in the ending all the same.
    this._ally = scene.playerUnits.find(isLastAlly) || this._ally || null;
    for (let i = scene.playerUnits.length - 1; i >= 0; i--)
      if (isLastAlly(scene.playerUnits[i])) scene.playerUnits.splice(i, 1);
  }

  /** No fanfare, no gold band: a win that goes on in words. */
  get quietWin() {
    return Boolean(this._wonAll || this._named);
  }

  /** The win is on the run, not yet saved: what is written down with it (RunPayout.js tells meta). */
  onVictoryCommitted() {
    if (this._wonAll) recordWholeWin(this.run, this._meta());
    if (this.stage === 'mark')
      this._keepsake = grantKeepsake(this.run, this.scene.battleParams.act, this.scene.gameData);
  }

  /**
   * After the band, in place of the boss's last words. Resolves true when it said them (or there
   * are none to say), so the pool's are not.
   */
  async celebrate() {
    const { scene, config } = this;
    const session = battleSession(scene);
    if (this._wonAll) {
      const { playLastThreadEnding } = await import('./Ending.js');
      if (!this._live(session)) return true;
      await playLastThreadEnding(this, {
        fallen: this._fallen,
        ally: this._ally,
        seen: this._short,
        from: this._from,
      });
      return true;
    }
    if (this._named) return true;
    if (this.stage === 'emperor') {
      await this._once('emperor:fall', config.emperor.fall);
      return true;
    }
    if (this._keepsake) {
      const { showKeepsake } = await import('./keepsakeCard.js');
      if (!this._live(session)) return false;
      await safeBattlePresentation('keepsake', () => showKeepsake(scene, this._keepsake), {
        scene,
      });
      if (!this._live(session)) return false;
      await this._once(`keepsake:${this._keepsake.act}`, this._keepsake.after);
      this._keepsake = null;
    }
    return false;
  }

  /** What Edric and Sera say at an act's end, after the act's own lines. */
  betweenActs(fromAct, toAct) {
    const talk = this.on ? this.config.betweenActs[`${fromAct}_to_${toAct}`] : null;
    if (!talk) return [];
    const quiet = talk.noRewinds && !(Number(this.run.visionCount) > 0);
    return entriesOf(this.scene, quiet ? talk.noRewinds : talk.base, {
      tokens: runTokens(this.scene),
    });
  }

  /** The run was lost after he was named: the next one begins with what she knows. */
  onDefeat() {
    if (lastThreadRecord(this.run).named) this._meta()?.recordMilestone?.(MILESTONES.lostNamed);
  }

  // ── Per frame ──────────────────────────────────────────────────────────

  sync() {
    if (!this.params || !this.scene?.grid || this._sealed) return;
    if (this._turnDue && this.scene.battleState === 'PLAYER_IDLE') {
      this._turnDue = false;
      this.scene.turnManager.startNextPlayerTurn();
    }
    this._pointAtBell();
    const copies = this.scene.enemyUnits.filter(isEcho);
    if (!this.nameless && !this._calling && !copies.length) {
      this._tags?.destroy();
      this._tags = null;
      return;
    }
    this._tags ||= new NameTags(this.scene);
    const units = [...this.scene.playerUnits, ...copies];
    this._tags.sync(units, {
      phase: this.state?.phase,
      calling: Boolean(this._calling),
      back: this._calling,
      wearing: this._wearing,
    });
  }

  /** While the bell is hers to ring, a slow gold ring goes out from her. */
  _pointAtBell() {
    const { scene, state } = this;
    const now = scene.time?.now ?? 0;
    if (state?.phase !== 'taken' || scene.battleState !== 'PLAYER_IDLE') return;
    if (now < (this._pulseAt || 0) || scene._reduceMotion?.()) return;
    this._pulseAt = now + 1500;
    const seer = scene.playerUnits.find((unit) => canRing({ state, unit }));
    if (seer?.graphic)
      safeBattlePresentation('bell pulse', () => this._ringAround(seer, 26, 1200), { scene });
  }

  destroy() {
    this._skip?.end();
    this._skip = null;
    this._tags?.destroy();
    this._tags = null;
    this._calling = null;
    this._turnDue = false;
    this._audio()?.setBattleHush?.(false);
    this.scene = null;
  }
}
