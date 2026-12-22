// The prologue's opening card and lines. They can go wrong by replaying (a chapter restart, a
// resume), by playing in a standalone replay or another chapter, or by a failed card keeping the
// battle from starting.
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('phaser', () => ({ default: {} }));
const cards = vi.hoisted(() => ({ show: null }));
vi.mock('../src/ui/CeremonyController.js', () => ({
  canRenderCeremony: () => true,
  CeremonyController: class {
    showActCard(args) {
      return cards.show(args);
    }
  },
}));
vi.mock('../src/ui/ceremonyDom.js', async (original) => ({
  ...(await original()),
  canRenderCeremony: () => true,
}));
import { playPrologueOpening } from '../src/ui/PrologueOpening.js';
import { validatePrologueConfig } from '../src/engine/Prologue.js';
import dialogue from '../data/dialogue.json';
import { loadGameData } from './testData.js';

const gameData = { ...loadGameData(), dialogue };
const card = { close: vi.fn(async () => {}), finish: vi.fn(async () => {}), destroy: vi.fn() };

function scene({ chapter = 'p1_banner_at_dawn', mode = 'prologue', resume = null } = {}) {
  const shown = new Set();
  const spoken = [];
  return {
    gameData,
    spoken,
    battleParams: { prologueChapter: chapter },
    _resumeCheckpoint: resume,
    runManager: mode && {
      mode,
      roster: [],
      hasShownDialogue: (k) => shown.has(k),
      markDialogueShown: (k) => shown.add(k),
    },
    dialogueOverlay: {
      showSequence: vi.fn(async (lines) => void spoken.push(...lines.map((l) => l.line))),
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  cards.show = vi.fn(() => card);
});

describe('the prologue opens on its title and three lines', () => {
  it('once per run: a restarted chapter goes straight to the field', async () => {
    const s = scene();
    expect(await playPrologueOpening(s)).toBe(true);
    expect(cards.show.mock.calls[0][0].content).toEqual({
      kicker: 'Prologue',
      title: 'Banner at Dawn',
      grade: 'The Border Marches',
      plate: 'prologue',
    });
    expect(s.spoken).toHaveLength(3);
    expect(card.close).toHaveBeenCalled();
    expect(await playPrologueOpening(s)).toBe(false);
    expect(s.spoken).toHaveLength(3);
  });

  it('never on a resume, in a standalone replay, a later chapter or a standard run', async () => {
    for (const args of [
      { resume: {} },
      { mode: null },
      { mode: 'standard' },
      { chapter: 'p2_old_hands' },
    ])
      expect(await playPrologueOpening(scene(args)), JSON.stringify(args)).toBe(false);
    expect(cards.show).not.toHaveBeenCalled();
  });

  it('a card or a line that fails still lets the battle begin', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    cards.show = vi.fn(() => {
      throw new Error('no canvas');
    });
    await expect(playPrologueOpening(scene())).resolves.toBe(true);
    const s = scene();
    cards.show = vi.fn(() => card);
    s.dialogueOverlay.showSequence = vi.fn(async () => {
      throw new Error('closed');
    });
    await expect(playPrologueOpening(s)).resolves.toBe(true);
    expect(card.destroy).toHaveBeenCalled();
  });

  it('data: an opening must name lines that exist', () => {
    const bad = structuredClone(gameData.prologue);
    bad.chapters[0].opening.dialogue = 'nobody_wrote_this';
    expect(JSON.stringify(validatePrologueConfig(bad, gameData))).toContain('has no lines');
    expect(JSON.stringify(validatePrologueConfig(gameData.prologue, gameData))).not.toContain('opening'); // prettier-ignore
  });
});
