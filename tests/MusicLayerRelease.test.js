// The calm mix gives its memory back once a fight starts, and comes back in step if the
// battle goes quiet. Real AudioManager, LoopedMusic and BattleMusicController; only the
// audio context and the download are stand-ins.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BattleMusicController from '../src/ui/BattleMusicController.js';
import { AudioManager } from '../src/utils/AudioManager.js';
import { rememberAudioBuffer } from '../src/utils/audioAssets.js';
import { getMusicLayers, getMusicLoop } from '../src/utils/musicConfig.js';

function decoded(key) {
  const { duration } = getMusicLoop(key);
  return rememberAudioBuffer(key, {
    duration,
    length: Math.round(duration * 44100),
    numberOfChannels: 2,
    getChannelData: () => new Float32Array(1),
  });
}

function makeContext() {
  const param = () => ({
    value: 1,
    setTargetAtTime() {},
    setValueAtTime() {},
    cancelScheduledValues() {},
    linearRampToValueAtTime(v) {
      this.value = v;
    },
  });
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: {},
    sources: [],
    createGain: () => ({ gain: param(), connect() {}, disconnect() {} }),
    createBufferSource: () => {
      const source = { connect() {}, disconnect() {}, start: vi.fn(), stop: vi.fn() };
      ctx.sources.push(source);
      return source;
    },
  };
  return ctx;
}

async function openBattle() {
  const store = new Map();
  const context = makeContext();
  const audio = new AudioManager({
    locked: false,
    sounds: [],
    context,
    destination: {},
    game: {
      cache: {
        audio: {
          has: (k) => store.has(k),
          get: (k) => store.get(k),
          add: (k, v) => store.set(k, v),
          remove: (k) => store.delete(k),
        },
      },
    },
  });
  audio.preloadStingers = () => {};
  audio.prefetchStingers = () => {};
  const load = vi
    .spyOn(audio, '_ensureMusicLoaded')
    .mockImplementation(async (k) => void store.set(k, decoded(k)));
  const ctrl = new BattleMusicController({
    registry: { get: (k) => (k === 'audio' ? audio : null) },
  });
  const key = ctrl.create({ act: 'act1', fadeMs: 0 });
  await vi.advanceTimersByTimeAsync(0);
  return { audio, context, ctrl, key, calm: getMusicLayers(key).calm, load, store };
}

const quietRound = (ctrl) => {
  ctrl.onPhaseStart('enemy');
  ctrl.onPhaseStart('player');
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('the calm mix after the first blow', () => {
  it('is freed once the rise to full is over, while the full mix plays on', async () => {
    const { audio, context, ctrl, key, calm, store } = await openBattle();
    expect(audio.currentMusic.layer).toBe('calm');
    const both = audio._cachedMusicBytes();

    ctrl.onCombat();
    await vi.advanceTimersByTimeAsync(1200);
    expect(audio.currentMusic.hasLayer('calm')).toBe(true); // still fading out

    await vi.advanceTimersByTimeAsync(2000);
    expect(store.has(calm)).toBe(false);
    expect(audio._cachedMusicBytes()).toBeCloseTo(both / 2, -4);
    expect(audio.currentMusic.layerNames).toEqual(['full']);
    expect(audio.currentMusic.isPlaying).toBe(true);
    expect(store.has(key)).toBe(true);
    const stopped = context.sources.filter((s) => s.stop.mock.calls.length);
    expect(stopped.map((s) => s.buffer.duration)).toEqual([getMusicLoop(calm).duration]);
  });

  it('is kept while nobody has struck, even with a unit in reach', async () => {
    const { audio, ctrl } = await openBattle();
    ctrl._playersInDanger = () => true;
    ctrl.onPhaseStart('enemy');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(audio.currentMusic.layer).toBe('full');
    expect(audio.currentMusic.hasLayer('calm')).toBe(true);
  });

  it('comes back at the full mix’s own place in the loop, every time the battle goes quiet', async () => {
    const { audio, context, ctrl, key, calm } = await openBattle();
    const { loopStart, loopEnd } = getMusicLoop(key);
    for (const at of [loopEnd + 5, loopEnd + 20]) {
      ctrl.onCombat();
      await vi.advanceTimersByTimeAsync(3000);
      expect(audio.currentMusic.hasLayer('calm')).toBe(false);

      context.currentTime = at;
      quietRound(ctrl); // the round with the blow
      quietRound(ctrl); // a quiet one
      await vi.advanceTimersByTimeAsync(0);
      expect(audio.currentMusic.layer).toBe('calm');
      const joined = context.sources.at(-1);
      expect(joined.buffer.duration).toBe(getMusicLoop(calm).duration);
      const [, offset] = joined.start.mock.calls[0];
      // the voice started 0.03 s in, and a joining source starts 0.03 s ahead
      expect(offset).toBeCloseTo(loopStart + (at - loopEnd), 3);
    }
  });

  it('stays if the music has settled back to calm before the release', async () => {
    const { audio, ctrl } = await openBattle();
    ctrl.onCombat();
    audio.setMusicIntensity('calm', 0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(audio.currentMusic.layer).toBe('calm');
    expect(audio.currentMusic.hasLayer('calm')).toBe(true);
  });

  it('leaves the full mix playing when the calm one cannot be loaded again', async () => {
    const { audio, ctrl, load } = await openBattle();
    ctrl.onCombat();
    await vi.advanceTimersByTimeAsync(3000);
    load.mockRejectedValue(new Error('offline'));
    quietRound(ctrl);
    quietRound(ctrl);
    await vi.advanceTimersByTimeAsync(0);
    expect(audio.currentMusic.layer).toBe('full');
    expect(audio.currentMusic.isPlaying).toBe(true);
  });

  it('does not touch a track that has replaced the battle’s', async () => {
    const { audio, ctrl } = await openBattle();
    ctrl.onCombat();
    await audio.playMusic('music_battle_act2', null, 0);
    await vi.advanceTimersByTimeAsync(5000);
    expect(audio.currentMusic.hasLayer('calm')).toBe(true);
  });
});
