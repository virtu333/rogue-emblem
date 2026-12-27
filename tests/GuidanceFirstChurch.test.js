// guide_first_church (docs/specs/prologue-chapter.md §7): a real run's first church says
// what a church is as its status line (never over the services), once per save slot,
// honouring Guidance; the prologue's chapel teaches it and marks it read, and its
// watchtower (a ruins sanctuary) says what the watchtower holds instead.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/ui/serviceSave.js', () => ({ saveServiceRun: vi.fn(() => '') }));

import { installFakeDom } from './helpers/fakeDom.js';
import { _resetInputFocus } from '../src/utils/inputFocus.js';
import { createLordUnit, createRecruitUnit } from '../src/engine/UnitManager.js';
import { ChurchMenu } from '../src/ui/ChurchMenu.js';
import { guidanceText } from '../src/engine/Guidance.js';
import { PROLOGUE_SERVICE_LINES } from '../src/data/prologueContent.js';
import { loadGameData } from './testData.js';

const gameData = loadGameData();

function church({
  mode = 'standard',
  guidance = 'full',
  ruins = false,
  seen = new Set(),
  roster = [],
  fallenUnits = [],
  ruinsPath = null,
} = {}) {
  const hints = { hasSeen: (id) => seen.has(id), markSeen: vi.fn((id) => seen.add(id)) };
  const settings = { getHints: () => true, getGuidance: () => guidance };
  const run = {
    mode,
    roster,
    fallenUnits,
    gold: 1000,
    currentAct: 'act1',
    getDifficultyModifier: (_k, d) => d,
    getChurchPromotionCount: () => 0,
    getRuinsChoice: () => null,
    ruinsChoices: {},
    ruinsChoiceByNodeId: ruinsPath ? { 'church-1': ruinsPath } : {},
  };
  const scene = {
    gameData,
    runManager: run,
    events: { on: vi.fn(), once: vi.fn(), off: vi.fn() },
    registry: { get: (k) => ({ hints, settings, meta: { runsCompleted: 0 } })[k] },
    textures: { exists: () => false },
    _churchNode: { id: 'church-1' },
    _churchRuinsMode: ruins,
  };
  const menu = new ChurchMenu({ scene, leaveChurchNode: vi.fn() });
  return { menu, hints, seen };
}

beforeEach(() => {
  installFakeDom(vi);
  _resetInputFocus();
});
afterEach(() => {
  vi.unstubAllGlobals();
  _resetInputFocus();
  vi.clearAllMocks();
});

describe('a church lists only the services someone here can use', () => {
  const edric = (level) => {
    const lord = gameData.lords.find((l) => l.name === 'Edric');
    const cls = gameData.classes.find((c) => c.name === lord.class);
    return { ...createLordUnit(lord, cls, gameData.weapons), level };
  };
  const headings = ({ menu }) =>
    menu.surface.root.querySelectorAll('.svc-sec').map((h) => h.textContent);

  it('nobody fallen, nobody ready to promote: neither section, and the vow comes first', () => {
    const quiet = headings(church({ roster: [edric(3)] }));
    expect(quiet.slice(0, 2)).toEqual(['Services', 'Your vow here']);
    expect(quiet.join()).not.toMatch(/Revive|Promot/);
    expect(headings(church({ ruins: true, ruinsPath: 'rest' }))).toEqual(['Services']);
  });

  it('a Dancer, whose one promotion is closed, is not listed to promote', () => {
    const cls = gameData.classes.find((c) => c.name === 'Dancer');
    const dancer = createRecruitUnit({ name: 'Lio', level: 12 }, cls, gameData.weapons);
    expect(headings(church({ roster: [dancer] })).join()).not.toMatch(/Promot/);
    expect(headings(church({ roster: [dancer, edric(10)] })).join()).toMatch(/Promot/);
  });

  it('each section is there once it has someone in it', () => {
    const busy = headings(church({ roster: [edric(10)], fallenUnits: [edric(4)] }));
    expect(busy.slice(0, 2)).toEqual(['Services', 'Revive fallen ally']);
    expect(busy.join()).toMatch(/Promot/);
    expect(headings(church({ ruins: true, ruinsPath: 'rest', fallenUnits: [edric(4)] }))).toContain(
      'Revive fallen ally',
    );
  });
});

describe('guide_first_church', () => {
  it("a real run's first church: the note is the status line, once per slot", () => {
    const first = church();
    expect(first.menu.status).toBe(guidanceText('guide_first_church'));
    expect(first.hints.markSeen).toHaveBeenCalledWith('guide_first_church');
    first.menu.surface?.destroy?.();
    const again = church({ seen: first.seen });
    expect(again.menu.status).toBe('');
  });

  it('Guidance Off: no note; a ruins sanctuary never shows it', () => {
    expect(church({ guidance: 'off' }).menu.status).toBe('');
    const ruins = church({ ruins: true });
    expect(ruins.menu.status).toBe('');
    expect(ruins.hints.markSeen).not.toHaveBeenCalled();
  });

  it("the prologue's chapel teaches it (marked read); its watchtower says what it holds", () => {
    const chapel = church({ mode: 'prologue' });
    expect(chapel.menu.status).toBe(PROLOGUE_SERVICE_LINES.church);
    expect(chapel.seen.has('guide_first_church')).toBe(true);
    const tower = church({ mode: 'prologue', ruins: true });
    expect(tower.menu.status).toBe(PROLOGUE_SERVICE_LINES.ruins);
    expect(tower.seen.has('guide_first_church')).toBe(false);
  });
});
