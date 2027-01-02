import { isScriptedBattle } from '../engine/ScriptedBattle.js';
import { safeBattlePresentation } from './safeBattlePresentation.js';
import { createSeededRng } from '../engine/BlessingEngine.js';
/**
 * BattleBeatsController -- mid-battle story beats.
 *
 * Three beats, all data-driven from dialogue.json and all safe to miss
 * (missing sections or prologue/standalone battles without a runManager safely skip):
 *  - checkBossHalfHealth: once per battle, when the boss first drops below
 *    half HP, a brief auto-dismissing dialogue line (farewell-style).
 *    Gated through runManager.shownDialogueKeys so suspend/resume never
 *    replays it. Shows even in reduced-effects mode -- it's story.
 *  - onCritStrike / onKill: rare floating one-liner quips above a lord
 *    (all lords, both phases). 20% chance on crit or regular kill under a
 *    shared 10s cooldown; a lord's killing blow on a boss always quips.
 *    Preserved at every effects quality with isolated presentation randomness.
 *  - lord banter (engine/BattleBanter.js, dialogue.json lordBanter): when a lord fells a foe or
 *    comes out of a combat badly hurt, a lord beside it says something and it answers. Two
 *    floating lines, one after the other; once a pair a battle, BANTER_PER_BATTLE in all.
 *  - boss barks (dialogue.json bossBarks): a boss answers a lord it knows after their first
 *    blows (once a run), speaks over a unit it fells, when a health bar breaks and when it
 *    enrages. Floating lines too: only the half-health line stops play. The Entity is silent.
 *  - getBossPreBattleEntries: composes the boss's preBattle entries with
 *    the commander's reply (preBattleReply, variant-gated per commander).
 *    A rematch may instead play one exchange from preBattleExchange (a pool
 *    walked across runs: the boss's line and the commander's answer together).
 *  - entityRally: when the Entity's finale answers (see BattleMusicController),
 *    the army says its lines, one every two bars from the finale's first
 *    downbeat (engine/FinaleRally.js, dialogue.json finaleRally): the
 *    commander opens, the lords answer each other, the strongest recruits
 *    join in, Sera closes. Each line is a portrait card on the map's edge with
 *    a Skip button, its speaker marked on the board (EntityRallyController).
 *    Never blocks input: the music keeps time, the words ride on it.
 */

import {
  buildNarrativeContext,
  roadIncludesAct4,
  selectDialogueEntries,
} from '../engine/NarrativeDirector.js';
import { adaptDialogueEntries } from '../engine/DialogueCast.js';
import { composeFinaleRally, heraldHeard } from '../engine/FinaleRally.js';
import { showSpeechBubble } from './speechBubble.js';
import { isEntity } from '../engine/EntitySystem.js';
import { everFallenUnits } from '../engine/LaidToRest.js';
import { isUnitSeenAt } from '../engine/BattleInformation.js';
import {
  bossBarkPool,
  bossClashExchange,
  isBadlyHurt,
  lineHoldMs,
  planLordBanter,
} from '../engine/BattleBanter.js';
import { playCue } from './ceremonyMusic.js';
import { lordCue } from '../utils/musicConfig.js';
import EntityRallyController from './EntityRallyController.js';

const QUIP_DEPTH = 501; // Screen-pinned above battlefield effects.
const QUIP_FADE_MS = 400;
// The phase band crosses the middle of the board for this long: a line spoken late in the
// enemy's phase stays up that much longer, so it can still be read once the band has gone.
const PHASE_BAND_MS = 1400;
const QUIP_COOLDOWN_MS = 10000; // shared across ALL quips so exchanges never chain
const QUIP_CHANCE = 0.2;
// A lord's tune lasts about two seconds: the next one waits for the music to have come back.
const LORD_TUNE_GAP_MS = 6000;
const RALLY_HOLD_MS = 2600; // the no-DOM fallback's floating line
const RALLY_FADE_MS = 600;
const SPEECH_FADE_MS = 220; // between two lines of an exchange: the second waits for the first to go
const BANTER_CHANCE = 0.4;
const BANTER_PER_BATTLE = 3;
const CLASH_REPEAT_CHANCE = 0.5; // a clash this save has already heard

/** The scene's one beats controller, made on first use. */
export function battleBeatsOf(scene) {
  return (scene._battleBeats ||= new BattleBeatsController(scene));
}

export class BattleBeatsController {
  constructor(scene, random = createSeededRng(Date.now() >>> 0)) {
    this._random = random;
    this.scene = scene;
    this._lastQuipAt = -Infinity;
    this._lastSpecialQuipAt = -Infinity;
    this._lowHealthSpoken = new Set();
    this._live = new Set(); // quip texts still on screen (for destroy())
    this._rally = null; // EntityRallyController: the cards (and the no-DOM floating lines)
    this._rallied = false;
    this._banterPairs = new Set(); // pairs that have spoken this battle
    this._speech = null; // the timer that brings an exchange's second line
    this._speechEndsAt = -Infinity;
    this._tuneEndsAt = -Infinity;
    this._quipEndsAt = -Infinity;
    this._halfHealthLines = 0;
    this._brokenStone = null; // a boss whose bar broke in the combat being resolved
  }

  destroy() {
    this._speech?.remove?.(false);
    this._speech = null;
    this._speechEndsAt = -Infinity;
    this._quipEndsAt = -Infinity;
    for (const obj of this._live) {
      if (obj?.scene) obj.destroy();
    }
    this._live.clear();
    this._rally?.destroy();
    this._rally = null;
  }

  _ctx(bossName = null) {
    const scene = this.scene;
    return buildNarrativeContext({
      meta: scene.registry?.get?.('meta') || null,
      runManager: scene.runManager || null,
      battleParams: scene.battleParams || null,
      bossName,
      gameData: scene.gameData || null,
    });
  }

  /**
   * Boss preBattle entries + the commander's reply, in order. Bosses without
   * a preBattleReply section get just their preBattle lines. When the boss's
   * preBattleExchange has an exchange for this context (a rematch, by its
   * `when`), that exchange is the whole pre-battle beat: it carries its own
   * answer, so the reply would be a second one. Its first entry carries the
   * pool's `lineKey`, which the scene records once the beat is shown.
   */
  getBossPreBattleEntries(bossName) {
    const encounters = this.scene.gameData?.dialogue?.bossEncounters;
    const boss = encounters?.[bossName];
    if (!boss) return [];
    const ctx = this._ctx(bossName);
    const exchange = selectDialogueEntries(boss.preBattleExchange, ctx);
    if (Array.isArray(exchange) && exchange.length > 0) return exchange;
    const pre = selectDialogueEntries(boss.preBattle, ctx) || [];
    const reply = selectDialogueEntries(boss.preBattleReply, ctx) || [];
    return [...pre, ...reply];
  }

  /**
   * The Vigil's battle-entry beat (no boss card, so no boss lines): the Voices speak as the army
   * comes in (dialogue.json `vigil.entry`, by the Rite's tier at entry), then the commander
   * answers (`vigil.entryReply`). Only on a map whose config carries `vigil`, in a run.
   */
  getVigilEntryEntries() {
    const scene = this.scene;
    if (!scene.battleConfig?.vigil || !scene.runManager) return [];
    const pool = scene.gameData?.dialogue?.vigil;
    if (!pool) return [];
    const ctx = this._ctx(null);
    const voices = selectDialogueEntries(pool.entry, ctx) || [];
    if (voices.length === 0) return [];
    return [...voices, ...(selectDialogueEntries(pool.entryReply, ctx) || [])];
  }

  /**
   * The Lieutenant, seen once in an Act III boss battle on every road with an Act IV after it
   * (Dusk, Nightfall, Black Sun; never First Light, which meets him straight after Act III):
   * Sera's rival appears to her as a vision, so the road knows who he is before Act IV says he
   * has gone below. The rule is the road's own act list, not where it ends: Dusk now ends at
   * him, and the vision is still what introduces him there. A road that ends at him has its
   * own closing line (`when: { finale: 'lieutenant' }`: he withdrew below, out of her sight
   * for now); the Entity's roads keep the base lines.
   */
  getLieutenantVisionEntries() {
    const scene = this.scene;
    if (!scene.isBoss || scene.battleParams?.act !== 'act3' || !scene.runManager) return [];
    if (!roadIncludesAct4(scene.runManager)) return [];
    const vision = scene.gameData?.dialogue?.bossEncounters?.['The Lieutenant']?.vision;
    return selectDialogueEntries(vision, this._ctx('The Lieutenant')) || [];
  }

  /**
   * Fire the boss's half-health line the first time it drops strictly below
   * 50% HP. Awaited by the combat resolvers after deaths are applied, so a
   * boss killed outright from above half never speaks.
   */
  async checkBossHalfHealth() {
    const scene = this.scene;
    if (!scene.isBoss || !scene.runManager || !scene._bossName) return;
    const boss = scene.enemyUnits?.find((u) => u?.isBoss && u.currentHP > 0);
    if (!boss) return;
    const maxHP = Number(boss.stats?.HP) || 0;
    // A bar that already broke (Revival Stones) crossed half on its way down, even when one
    // exchange took it from above half to empty and the refill hides it: the line is still
    // the first bar's, said once (the shown-dialogue key below).
    const barFell = Number(boss.revivalStones) < Number(boss.revivalStonesMax);
    if (maxHP <= 0 || (boss.currentHP * 2 >= maxHP && !barFell)) return;

    const bossName = scene._resolveBossDialogueName?.(scene._bossName);
    if (!bossName) return;
    const dialogueKey = `boss_half_${bossName}`;
    if (scene.runManager.hasShownDialogue?.(dialogueKey)) return;

    const entries = selectDialogueEntries(
      scene.gameData?.dialogue?.bossEncounters?.[bossName]?.halfHealth,
      this._ctx(bossName),
    );
    if (!Array.isArray(entries) || entries.length === 0) return;

    // Mark before showing (matches _showStoryDialogueOnce): a refresh
    // mid-dialogue loses the line, never replays it.
    scene.runManager.markDialogueShown?.(dialogueKey);
    this._halfHealthLines += 1;
    const adapted = adaptDialogueEntries(entries, scene.runManager.getStartingLordNames?.());
    for (const entry of adapted) {
      if (!entry || typeof entry.line !== 'string') continue;
      // Auto-dismisses after ~3s; input is locked while visible via
      // isStoryInputLocked()'s dialogueOverlay.visible check.
      await safeBattlePresentation(
        'boss half health dialogue',
        () => scene.dialogueOverlay?.show(entry.speaker, entry.line, entry.portrait),
        { scene },
      );
    }
  }

  /**
   * A combat (or an area blast) is settled and its dead removed: the boss's half-health line if
   * it is due, else at most one floating exchange. The two units are the combat's sides.
   */
  async onCombatSettled(attacker = null, defender = null) {
    const scene = this.scene;
    const stone = this._brokenStone;
    this._brokenStone = null;
    const halfHealthLines = this._halfHealthLines;
    await this.checkBossHalfHealth();
    if (this._halfHealthLines !== halfHealthLines) return; // it has just had its say
    if (!scene.runManager || isScriptedBattle(scene.battleParams)) return;
    if (scene.battleState === 'BATTLE_END' || this._speaking()) return;
    if (stone && this._bossSays(stone, 'stone')) return;
    if (this._bossClash(attacker, defender)) return;
    if ((scene.time?.now ?? 0) < this._quipEndsAt) return;
    for (const lord of [defender, attacker])
      if (lord?.faction === 'player' && isBadlyHurt(lord) && this._lordBanter('hurt', lord)) return;
  }

  /** A boss's Revival Stone broke: it says so once the combat is settled (onCombatSettled). */
  onStoneBreak(unit) {
    if (unit?.isBoss) this._brokenStone = unit;
  }

  /** Turn pressure enraged the boss (the banner and the aura are BattleScene's). */
  onBossEnrage(boss) {
    const scene = this.scene;
    if (!scene.runManager || isScriptedBattle(scene.battleParams)) return;
    this._bossSays(boss, 'enrage');
  }

  /** The Lieutenant's double turn begins (engine/LieutenantSight.js). */
  onDoubleTurn(boss) {
    const scene = this.scene;
    if (!scene.runManager || isScriptedBattle(scene.battleParams)) return;
    this._bossSays(boss, 'again');
  }

  _speaking() {
    return (this.scene.time?.now ?? 0) < this._speechEndsAt;
  }

  /** The dialogue name of a boss that can be heard: standing, in sight, with barks. */
  _barkName(boss) {
    const scene = this.scene;
    if (!boss?.isBoss || boss.faction === 'player' || !(boss.currentHP > 0) || isEntity(boss))
      return null;
    if (!isUnitSeenAt(scene.grid, boss)) return null;
    const name = scene._resolveBossDialogueName?.(boss.name) || boss.name;
    return scene.gameData?.dialogue?.bossBarks?.[name] ? name : null;
  }

  _bossLine(boss, moment) {
    const name = this._barkName(boss);
    if (!name) return null;
    const pool = bossBarkPool(this.scene.gameData.dialogue.bossBarks, name, moment);
    return this._pickLine(pool, `bark:${moment}:${name}`);
  }

  _bossSays(boss, moment) {
    const line = this._bossLine(boss, moment);
    if (!line) return false;
    this._say([{ unit: boss, line, foe: true }]);
    return true;
  }

  /** A lord and a boss that knows them have traded blows: once a run, rarer once heard. */
  _bossClash(a, b) {
    const boss = [a, b].find((u) => u?.isBoss && u.faction !== 'player');
    const lord = [a, b].find((u) => u?.isLord && u.faction === 'player');
    if (!boss || !(lord?.currentHP > 0)) return false;
    const name = this._barkName(boss);
    if (!name) return false;
    const { runManager, gameData } = this.scene;
    const lines = bossClashExchange(gameData.dialogue.bossBarks, name, lord.name);
    const key = `boss_clash_${name}_${lord.name}`;
    if (!lines || runManager.hasShownDialogue?.(key)) return false;
    runManager.markDialogueShown?.(key);
    const heard = Boolean(runManager.narrativeSeen?.[key]);
    if (heard && this._random() >= CLASH_REPEAT_CHANCE) return false;
    runManager.pickNarrativeLine?.([lines[0]], key);
    this._say([
      { unit: boss, line: lines[0], foe: true },
      { unit: lord, line: lines[1] },
    ]);
    return true;
  }

  /** A lord beside `lord` says something about it, and it answers. */
  _lordBanter(kind, lord) {
    const scene = this.scene;
    if (this._banterPairs.size >= BANTER_PER_BATTLE) return false;
    const plan = planLordBanter(
      kind,
      lord,
      scene.playerUnits,
      scene.gameData?.dialogue?.lordBanter,
      this._banterPairs,
    );
    if (!plan) return false;
    const openers = plan.exchanges.map(([opener]) => opener);
    const first = this._pickLine(openers, `banter:${kind}:${lord.name}:${plan.opener.name}`);
    const lines = plan.exchanges.find(([opener]) => opener === first);
    if (!lines) return false;
    this._banterPairs.add(plan.pair);
    this._say([
      { unit: plan.opener, line: lines[0] },
      { unit: lord, line: lines[1] },
    ]);
    return true;
  }

  _pickLine(pool, key) {
    if (!pool.length) return null;
    return (
      this.scene.runManager?.pickNarrativeLine?.(pool, key) ||
      pool[Math.floor(this._random() * pool.length)]
    );
  }

  /**
   * Lines said one after another, each over its speaker, each gone before the next (two bubbles
   * over neighbours would cover each other). A speaker that has fallen by its turn, or a battle
   * that has ended, drops the rest. A quip already up is let finish. Never awaited.
   */
  _say(lines) {
    const scene = this.scene;
    this._speech?.remove?.(false);
    this._speech = null;
    const now = scene.time?.now ?? 0;
    const hold = ({ line, extraMs = 0 }) => lineHoldMs(line) + extraMs;
    const total = lines.reduce((ms, entry) => ms + hold(entry) + SPEECH_FADE_MS, 0);
    const wait = Math.max(0, this._quipEndsAt - now) || 0;
    this._speechEndsAt = now + wait + total;
    this._lastQuipAt = this._speechEndsAt; // the quips' cooldown starts when the talk ends
    let clear = null;
    const speak = (index) => {
      this._speech = null;
      clear?.(); // on a slow device the fade can lag behind the clock that brings the answer
      clear = null;
      const entry = lines[index];
      if (!entry || !(entry.unit?.currentHP > 0)) return;
      if ((index > 0 || wait) && scene.battleState === 'BATTLE_END') return;
      const holdMs = hold(entry);
      clear = this.speakOver(entry.unit, entry.line, {
        foe: entry.foe === true,
        holdMs,
        fadeMs: SPEECH_FADE_MS,
      });
      if (index + 1 < lines.length)
        this._speech = scene.time?.delayedCall?.(holdMs + SPEECH_FADE_MS, () => speak(index + 1));
    };
    if (wait) this._speech = scene.time?.delayedCall?.(wait, () => speak(0));
    else speak(0);
  }

  /**
   * The Entity's finale answers: the army speaks, the first line on the
   * finale's downbeat (`leadMs` from now), then one every `barMs * 2`. Once
   * per battle. Returns the composed rally ([{ unit, speaker, line }]).
   * Skipping it (the card's button, Cancel) drops what is left of it for the battle.
   */
  entityRally({ leadMs = 0, barMs = 1765 } = {}) {
    const scene = this.scene;
    if (this._rallied) return [];
    this._rallied = true;
    const rm = scene.runManager || null;
    let rally = [];
    try {
      const ctx = this._ctx('The Entity');
      const entity = (scene.enemyUnits || []).find((u) => isEntity(u));
      const maxHP = Number(entity?.stats?.HP) || 0;
      const fallen = everFallenUnits(rm)
        .filter((u) => typeof u?.name === 'string')
        .sort((a, b) => Number(Boolean(b.isLord)) - Number(Boolean(a.isLord)))
        .map((u) => u.name);
      rally = composeFinaleRally({
        units: scene.playerUnits,
        pool: scene.gameData?.dialogue?.finaleRally,
        voice: scene.gameData?.dialogue?.unitVoice || null,
        commander: ctx.commander,
        seed: Number(rm?.runSeed) >>> 0,
        memory: ctx.bossSlainCount + ctx.bossKilledYouCount > 0,
        herald: heraldHeard(rm?.storyFlags, rm?.difficultyId),
        fallen,
        hurt: !entity || maxHP <= 0 || entity.currentHP < maxHP,
        // The Descent: the gate's glass broken on the way down, the Rite's tier at this battle.
        glass: ctx.glassBroken === true,
        riteBand: ctx.riteBand !== 'none' ? ctx.riteBand : null,
      });
    } catch (_) {
      rally = [];
    }
    if (rally.length) {
      this._rally = new EntityRallyController(scene, {
        fallback: (unit, line) => this._showRallyText(unit, line),
      });
      this._rally.start(rally, { leadMs, barMs });
    }
    return rally;
  }

  /** A rally card is on screen: Cancel would dismiss it. */
  rallyActive() {
    return Boolean(this._rally?.cardVisible);
  }

  /**
   * An explicit Cancel reaches the rally card only when the battle has nothing else to close
   * (`somethingToClose`, from BattleScene.requestCancel, which calls this only for a press with
   * `cancelAction`); returns whether it took the press.
   */
  skipRallyOnCancel(somethingToClose) {
    if (!this._rally?.yieldsCancel(somethingToClose)) return false;
    return this._rally.skip();
  }

  /**
   * A line said over a unit on the field (or over `tile`, for one that has just left it), with
   * the speaker's name on a tab: the Vigil's Voices and called Hollowed (VigilController). Never
   * blocks; a line that cannot be drawn is simply not shown.
   * @param {object} unit the speaker (its `name` heads the line)
   * @param {string} line
   * @param {{ tile?: { col: number, row: number }, foe?: boolean, holdMs?: number,
   *   fadeMs?: number }} [options]
   *   `foe`: an enemy's words (the threat-red tab and ink, not the army's gold)
   * @returns {(() => void) | null} takes the line down early; null when none was drawn
   */
  speakOver(unit, line, options = {}) {
    if (!unit || typeof line !== 'string' || !line.trim()) return null;
    return this._showRallyText(unit, line, options);
  }

  /** The line as floating text over its speaker: speakOver's, and the rally's no-DOM fallback. */
  _showRallyText(
    unit,
    line,
    { tile = null, foe = false, holdMs = RALLY_HOLD_MS, fadeMs = RALLY_FADE_MS } = {},
  ) {
    try {
      return showSpeechBubble(this.scene, {
        unit,
        line,
        tile,
        name: unit.name,
        foe,
        holdMs,
        fadeMs,
        depth: QUIP_DEPTH + 1,
        live: this._live,
      });
    } catch (_) {
      return null; // a line of dialogue must never break combat
    }
  }

  onLowHealth(unit) {
    if (
      unit?.specialCharId &&
      unit.faction === 'player' &&
      unit.currentHP > 0 &&
      unit.currentHP * 2 <= unit.stats.HP
    ) {
      const id = unit.unitUid || unit.battleEntityId || unit;
      if (this._lowHealthSpoken.has(id)) return;
      if (this._maybeQuip(unit, 'lowHP', { specialCooldown: true })) this._lowHealthSpoken.add(id);
    }
  }

  /** The lord's own few notes over the blow: one at a time, never one on top of another. */
  _lordTune(lord) {
    const cue = lordCue(lord);
    const now = this.scene.time?.now ?? 0;
    if (!cue || now < this._tuneEndsAt) return;
    this._tuneEndsAt = now + LORD_TUNE_GAP_MS;
    void playCue(this.scene, cue, { duck: 0.45 });
  }

  /** A lord landed a critical strike (either phase). Fire-and-forget. */
  onCritStrike(striker) {
    if ((!striker?.isLord && !striker?.specialCharId) || striker.faction !== 'player') return;
    this._lordTune(striker);
    this._maybeQuip(striker, 'onCrit', { chance: QUIP_CHANCE });
  }

  /** A unit died; quip for a lord's killing blow. Fire-and-forget. */
  onKill(victim, killer) {
    if ((!killer?.isLord && !killer?.specialCharId) || killer.faction !== 'player') return;
    if (!(killer.currentHP > 0)) return;
    const key = killer.specialCharId && killer.weapon?.type === 'Sword' ? 'onKillSword' : 'onKill';
    if (victim?.isBoss) {
      this._maybeQuip(killer, key, { guaranteed: true });
    } else if (!this._killBanter(killer)) {
      this._maybeQuip(killer, key, { chance: QUIP_CHANCE });
    }
  }

  /** A lord beside the killer remarks on it, in place of the killer's own quip. */
  _killBanter(killer) {
    const scene = this.scene;
    if (!killer.isLord || !scene.runManager || isScriptedBattle(scene.battleParams)) return false;
    if ((scene.time?.now ?? 0) - this._lastQuipAt < QUIP_COOLDOWN_MS) return false;
    if (!scene.gameData?.dialogue?.lordBanter || this._random() >= BANTER_CHANCE) return false;
    return this._lordBanter('kill', killer);
  }

  onChipLance(unit, foe) {
    if (
      unit?.specialCharId &&
      unit.faction === 'player' &&
      unit.currentHP > 0 &&
      unit.weapon?.type === 'Lance' &&
      foe?.currentHP > 0
    )
      return this._maybeQuip(unit, 'onChipLance', { chance: 0.35 });
  }

  /**
   * An ally fell: a lord on the field says so (playtest 2026-09-28: nobody reacted).
   * The commander speaks if it stands, else the lord nearest the fallen (ties by
   * name). Always shown, as a quip over the speaker; never for the commander's own
   * fall (that ends the run) or in a prologue chapter. A boss that felled it speaks first.
   * In the enemy's phase it outlasts the phase band that may come over it.
   */
  onAllyFall(fallen, killer = null) {
    const scene = this.scene;
    if (!fallen || fallen.faction !== 'player' || fallen.isCommander) return null;
    if (isScriptedBattle(scene.battleParams)) return null;
    const taunt = this._bossLine(killer, 'fells');
    const lords = (scene.playerUnits || []).filter(
      (u) => u && u !== fallen && u.isLord && u.currentHP > 0,
    );
    if (!lords.length) {
      if (taunt) this._say([{ unit: killer, line: taunt, foe: true }]);
      return null;
    }
    const dist = (u) => Math.abs(u.col - fallen.col) + Math.abs(u.row - fallen.row);
    const speaker =
      lords.find((u) => u.isCommander) ||
      [...lords].sort((a, b) => dist(a) - dist(b) || (a.name < b.name ? -1 : 1))[0];
    return this._maybeQuip(speaker, 'onAllyFall', {
      guaranteed: true,
      tokens: { '{fallen}': fallen.name },
      after: taunt ? { unit: killer, line: taunt, foe: true } : null,
      extraMs: scene.turnManager?.currentPhase === 'enemy' ? PHASE_BAND_MS : 0,
    });
  }

  _maybeQuip(
    lord,
    poolKey,
    {
      chance = 1,
      guaranteed = false,
      tokens = null,
      specialCooldown = false,
      after = null, // a line said first: this one answers it
      extraMs = 0, // held this much longer than it takes to read
    } = {},
  ) {
    const scene = this.scene;
    const now = scene.time?.now ?? 0;
    if (!guaranteed) {
      const last = specialCooldown
        ? Math.max(this._lastQuipAt, this._lastSpecialQuipAt)
        : this._lastQuipAt;
      if (now - last < QUIP_COOLDOWN_MS) return;
      if (this._random() >= chance) return;
    }
    const pool = lord.specialCharId
      ? scene.gameData?.dialogue?.specialChars?.[lord.specialCharId]?.[poolKey]
      : scene.gameData?.dialogue?.lordQuips?.[poolKey]?.[lord.name];
    if (!Array.isArray(pool) || pool.length === 0) return;
    let line =
      scene.runManager?.pickNarrativeLine?.(pool, `quip:${poolKey}:${lord.name}`) ||
      pool[Math.floor(this._random() * pool.length)];
    if (typeof line !== 'string' || !line) return;
    for (const [token, value] of Object.entries(tokens || {})) line = line.split(token).join(value);
    if (guaranteed) {
      // A boss-kill quip replaces any quip already on screen (e.g. the crit
      // quip from the same killing strike) instead of stacking with it.
      this.destroy();
    }
    if (specialCooldown) this._lastSpecialQuipAt = now;
    else this._lastQuipAt = now;
    if (after) this._say([after, { unit: lord, line, extraMs }]);
    else this._showQuipText(lord, line, lineHoldMs(line) + extraMs);
    return { speaker: lord.name, line };
  }

  _showQuipText(lord, line, holdMs = lineHoldMs(line)) {
    const scene = this.scene;
    this._quipEndsAt = (scene.time?.now ?? 0) + holdMs + QUIP_FADE_MS;
    safeBattlePresentation(
      'battle quip',
      () =>
        showSpeechBubble(scene, {
          unit: lord,
          line,
          holdMs,
          fadeMs: QUIP_FADE_MS,
          depth: QUIP_DEPTH,
          live: this._live,
        }),
      { scene },
    );
  }
}
