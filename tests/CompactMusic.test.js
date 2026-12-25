// tools/ios/compactMusic.mjs: the iOS app's lighter music keeps every track's timeline,
// and the TestFlight workflow puts it into the app (and only the app).
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MIN_SAVING,
  compactMusic,
  decodedSamples,
  musicFiles,
} from '../tools/ios/compactMusic.mjs';

const ROOT = join(import.meta.dirname, '..');
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

describe('iOS music', () => {
  it.skipIf(!hasFfmpeg)('re-encodes a track smaller, sample for sample the same length', () => {
    const dir = mkdtempSync(join(tmpdir(), 'compact-music-'));
    try {
      const inDir = join(dir, 'in');
      const outDir = join(dir, 'out');
      mkdirSync(inDir, { recursive: true });
      // 12 s of stereo pink noise, encoded like the build encodes (LAME V4)
      const made = spawnSync('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'anoisesrc=d=12:c=pink:a=0.2',
        '-ac',
        '2',
        '-ar',
        '44100',
        '-c:a',
        'libmp3lame',
        '-q:a',
        '4',
        join(inDir, 'music_test.mp3'),
      ]);
      expect(made.status).toBe(0);
      const r = compactMusic({ inDir, outDir });
      expect(r.files).toBe(1);
      expect(musicFiles(outDir)).toEqual(['music_test.mp3']);
      expect(r.after).toBeLessThan(r.before);
      expect(decodedSamples(join(outDir, 'music_test.mp3'))).toBe(
        decodedSamples(join(inDir, 'music_test.mp3')),
      );
      expect(statSync(join(outDir, 'music_test.mp3')).size).toBe(r.after);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.skipIf(!hasFfmpeg)('copies a track already at V6 as it is (no second generation)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'compact-music-'));
    try {
      const inDir = join(dir, 'in');
      const outDir = join(dir, 'out');
      mkdirSync(inDir, { recursive: true });
      const made = spawnSync('ffmpeg', [
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'anoisesrc=d=12:c=pink:a=0.2',
        '-ac',
        '2',
        '-ar',
        '44100',
        '-c:a',
        'libmp3lame',
        '-q:a',
        '6',
        join(inDir, 'music_test.mp3'),
      ]);
      expect(made.status).toBe(0);
      const r = compactMusic({ inDir, outDir });
      expect(r.kept).toEqual(['music_test.mp3']);
      expect(
        readFileSync(join(outDir, 'music_test.mp3')).equals(
          readFileSync(join(inDir, 'music_test.mp3')),
        ),
      ).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it.skipIf(!hasFfmpeg)(
    'the shipped music is already small: the app step re-encodes none of it',
    () => {
      // every loop in the repo is a V6 render, so the workflow's pass keeps each one
      const dir = join(ROOT, 'assets', 'audio', 'music');
      const sample = musicFiles(dir).slice(0, 2);
      const tmp = mkdtempSync(join(tmpdir(), 'compact-music-'));
      try {
        const inDir = join(tmp, 'in');
        mkdirSync(inDir, { recursive: true });
        for (const f of sample) {
          spawnSync('cp', [join(dir, f), inDir]);
        }
        const r = compactMusic({ inDir, outDir: join(tmp, 'out') });
        expect(r.kept).toEqual(sample);
        expect(MIN_SAVING).toBeGreaterThan(0.05);
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },
  );

  it('the TestFlight workflow selects compact bytes before generating the bundled manifest', () => {
    const wf = readFileSync(join(ROOT, '.github', 'workflows', 'testflight.yml'), 'utf8');
    expect(wf).toContain('node tools/ios/compactMusic.mjs --in assets/audio/music');
    expect(wf).toMatch(/needs: \[ci-passed, ios-music\]/);
    expect(wf).toContain(
      'ER_MUSIC_ASSET_DIR="$RUNNER_TEMP/ios-music" ER_PRUNE_LEGACY_AUDIO=1 npm run build',
    );
    expect(wf).not.toContain('cp "$RUNNER_TEMP"/ios-music/*.mp3');
    expect(wf.indexOf('ER_MUSIC_ASSET_DIR=')).toBeLessThan(wf.indexOf('npx cap sync ios'));
  });
});
