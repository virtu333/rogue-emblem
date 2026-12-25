import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadRun } from '../src/engine/RunManager.js';
import { loadGameData } from './testData.js';
import { getRunKey } from '../src/engine/SlotManager.js';
import { createFakeStorage } from './helpers/fakeStorage.js';

// Mock localStorage
const localStorageMock = createFakeStorage();
Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, writable: true });

describe('loadRun corruption logging', () => {
  let gameData;
  let errorSpy;

  beforeEach(() => {
    localStorageMock.clear();
    localStorageMock.getItem.mockReset();
    localStorageMock.setItem.mockReset();
    gameData = loadGameData();
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs console.error with slot number on corrupted JSON', () => {
    const slot = 2;
    localStorageMock.setItem(getRunKey(slot), '{{{bad json');

    const result = loadRun(gameData, slot);

    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(`slot ${slot}`),
      expect.any(String),
    );
  });

  it('logs console.error when fromJSON throws (no lord in roster)', () => {
    const slot = 1;
    // Valid JSON but roster has no lord and no name matching any lord
    const fakeRun = {
      version: 1,
      status: 'active',
      actIndex: 0,
      roster: [
        {
          name: 'NonExistentUnit',
          class: 'Soldier',
          level: 1,
          stats: { hp: 20, str: 8, mag: 0, skl: 5, spd: 5, lck: 3, def: 6, res: 1, mov: 5 },
          maxHp: 20,
          weapon: null,
          skills: [],
          isLord: false,
        },
      ],
      fallenUnits: [],
      gold: 100,
      accessories: [],
      scrolls: [],
      convoy: { weapons: [], consumables: [] },
      metaEffects: null,
    };
    localStorageMock.setItem(getRunKey(slot), JSON.stringify(fakeRun));

    const result = loadRun(gameData, slot);

    expect(result).toBeNull();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining(`slot ${slot}`),
      expect.stringContaining('no lord'),
    );
  });
});
