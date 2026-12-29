// A battle saves after every action, so recording one must cost what it adds, not what the
// battle has already recorded. Histories share their unchanged parts and remember sizes to do
// that; these tests hold the two ways it could go wrong: an edit that reaches an older history
// (or outlives a remembered size), and a step that walks everything again.
import { describe, expect, it, vi } from 'vitest';
import { loadGameData } from './testData.js';
import { createRewindBattleSim } from './helpers/rewindBattleSim.js';
import {
  appendBattleTimeline,
  createBattleTimeline,
  finishBattleTimelineAction,
  getEntryState,
  timelineBytes,
  timelineCoreBytes,
} from '../src/engine/BattleTimeline.js';
import { packPreviewTiles } from '../src/engine/BattleTimelineFacts.js';
import {
  appendHistoryPresentation,
  createHistoryPresentation,
  historyFrameAt,
  retainHistoryPresentation,
} from '../src/engine/BattleHistoryPresentation.js';
import { captureHistoryFrame } from '../src/ui/BattleHistoryRecorder.js';

// Every step is recorded twice and compared whole: about 2 s alone, past the default 5 s on a
// busy CI runner. Cost is held by counting what is written, never by the clock.
vi.setConfig({ testTimeout: 60000 });
const data = loadGameData();
const plainBytes = (value) => new TextEncoder().encode(JSON.stringify(value)).byteLength;

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  Object.values(value).forEach(deepFreeze);
  return value;
}

/** Every save of a scripted battle: { kind, state, finish }. */
function* battle(sim, turns) {
  for (let turn = 1; turn <= turns; turn++) {
    sim.beginPlayerPhase(turn);
    yield { kind: 'turn_start', state: sim.state(), destination: true };
    for (const unit of [...sim.scene.playerUnits]) {
      sim.playerAct(unit);
      yield { kind: 'recovery', state: sim.state() };
      yield { kind: 'player_action', state: sim.state(), destination: true, finish: true };
    }
    sim.beginEnemyPhase();
    for (const enemy of sim.scene.enemyUnits.slice(0, 8)) {
      sim.enemyAct(enemy);
      yield { kind: 'enemy_action', state: sim.state() };
    }
  }
}

/** One save as BattleTimelineRecorder makes it: the entry, then its frame. */
function record(sim, history, { kind, state, destination = false, finish = false }) {
  const phase = kind === 'enemy_action' ? 'enemy' : 'player';
  const frame = captureHistoryFrame({ ...sim.scene, gameData: data }, state, history.presentation);
  const next = (finish ? finishBattleTimelineAction : appendBattleTimeline)(history, {
    kind,
    turnNumber: state.turnNumber,
    phase,
    facts: [`${kind} – ${state.turnNumber}`],
    preview: packPreviewTiles(sim.preview(state)),
    snapshot: destination ? state : null,
    destination,
  });
  const entry = next.entries.at(-1);
  const archive = appendHistoryPresentation(
    history.presentation || createHistoryPresentation(history.presentationNextId),
    frame,
    {
      entryId: entry.id,
      anchorId: entry.id,
      revision: entry.revision,
      generation: history.presentationGeneration,
      kind,
      turnNumber: entry.turnNumber,
      phase,
      parentId: null,
      actorId: null,
      parents: {},
      beats: [{ type: 'moved', actorId: null, targetId: null, label: 'A unit moved → east.' }],
      facts: entry.facts,
      gap: false,
      endpointOnly: false,
      enemiesActNext: frame.enemiesActNext,
    },
  );
  next.presentationNextId = Math.max(next.presentationNextId, archive.nextId);
  next.presentation = retainHistoryPresentation(
    archive,
    Math.max(0, Math.min(128 * 1024, next.limits.maxBytes - timelineCoreBytes(next))),
  );
  return { next, frame };
}

describe('recording a battle action', () => {
  it.each([
    ['the full budget', undefined, 5],
    ['a tight budget, which sheds rows and points all the time', { maxBytes: 200 * 1024 }, 4],
    ['few rows', { maxEntries: 12, previousTurns: 1 }, 3],
  ])(
    'never edits what was recorded before, and counts its bytes exactly: %s',
    (_, limits, turns) => {
      const sim = createRewindBattleSim(data);
      let history = createBattleTimeline({ limits });
      let shed = false;
      for (const save of battle(sim, turns)) {
        deepFreeze(history);
        // A copy shares nothing and has no remembered size, so it is the answer to compare with.
        const fresh = record(sim, structuredClone(history), save).next;
        const { next, frame } = record(sim, history, save);
        expect(JSON.stringify(next)).toBe(JSON.stringify(fresh));
        expect(timelineBytes(next)).toBe(plainBytes(next));
        expect(timelineCoreBytes(next)).toBe(plainBytes({ ...next, presentation: null }));
        expect(plainBytes(next)).toBeLessThanOrEqual(next.limits.maxBytes);
        if (save.destination)
          expect(getEntryState(next, next.entries.at(-1).id)).toEqual(
            JSON.parse(JSON.stringify(save.state)),
          );
        if (next.presentation?.records.length)
          expect(historyFrameAt(next.presentation, next.presentation.records.length - 1)).toEqual(
            frame,
          );
        shed ||= next.earlierHistoryUnavailable;
        history = next;
      }
      expect(shed).toBe(true);
    },
    30_000, // every save is copied, recorded twice and compared: 3 to 5 s on a CI runner
  );

  it('hands out states and frames that can be edited without touching the history', () => {
    const sim = createRewindBattleSim(data);
    let history = createBattleTimeline();
    for (const save of battle(sim, 1)) history = record(sim, history, save).next;
    const before = JSON.stringify(history);
    const entry = history.entries.findLast((e) => e.destination);
    getEntryState(history, entry.id).playerUnits[0].stats.HP = 999;
    const frame = historyFrameAt(history.presentation, history.presentation.records.length - 1);
    frame.tiles[0].label = 'edited';
    frame.units[0].conditions.push('edited');
    frame.summary.push('edited');
    expect(JSON.stringify(history)).toBe(before);
  });

  it('costs no more late in a long battle than early in it', () => {
    const sim = createRewindBattleSim(data);
    let history = createBattleTimeline();
    const written = [];
    const stringify = JSON.stringify;
    let characters = 0;
    const spy = vi.spyOn(JSON, 'stringify').mockImplementation((...args) => {
      const text = stringify(...args);
      characters += text?.length || 0;
      return text;
    });
    try {
      for (const save of battle(sim, 7)) {
        characters = 0;
        history = record(sim, history, save).next;
        if (save.kind === 'enemy_action') written.push(characters);
      }
    } finally {
      spy.mockRestore();
    }
    const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
    const early = middle(written.slice(0, 8));
    const late = middle(written.slice(-16));
    expect(plainBytes(history)).toBeGreaterThan(300 * 1024);
    // Measuring the whole history even once would be more than ten times this.
    expect(late).toBeLessThan(Math.max(early * 2, 40 * 1024));
  });
});
