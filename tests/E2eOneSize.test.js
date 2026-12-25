import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { phoneSizes, sizeShapeOf } from './e2e/sizes.js';

const ROOT = join(import.meta.dirname, '..');

describe('one phone size per pull request (tests/e2e/sizes.js)', () => {
  const PORTRAIT = [
    { width: 375, height: 667 },
    { width: 390, height: 844 },
    { width: 430, height: 932 },
  ];
  const MIXED = [
    { name: 'phone 568x320', width: 568, height: 320, mobile: true },
    { name: 'phone 844x390', width: 844, height: 390, mobile: true },
    { name: 'desktop 640x480', width: 640, height: 480, mobile: false },
    { name: 'desktop 1280x800', width: 1280, height: 800, mobile: false },
    { name: 'upright 390x844', viewport: { width: 390, height: 844 } },
    { name: 'upright 375x667', viewport: { width: 375, height: 667 } },
  ];

  it('runs every size unless asked for one', () => {
    expect(phoneSizes(PORTRAIT, { oneSize: false })).toBe(PORTRAIT);
    expect(phoneSizes(MIXED, { oneSize: false })).toBe(MIXED);
  });

  it('keeps the first size of each phone shape and every desktop, in order', () => {
    expect(phoneSizes(PORTRAIT, { oneSize: true })).toEqual([PORTRAIT[0]]);
    expect(phoneSizes(MIXED, { oneSize: true }).map((e) => e.name)).toEqual([
      'phone 568x320',
      'desktop 640x480',
      'desktop 1280x800',
      'upright 390x844',
    ]);
  });

  it('reads every size-list shape the specs use', () => {
    expect(sizeShapeOf({ width: 1000, height: 460 })).toBe('sideways');
    expect(sizeShapeOf({ width: 932, height: 430 })).toBe('sideways');
    expect(sizeShapeOf({ width: 640, height: 480 })).toBe('desktop:640x480');
    expect(sizeShapeOf([844, 390, null])).toBe('sideways');
    expect(sizeShapeOf(['upright', { viewport: { width: 390, height: 844 } }, true])).toBe(
      'upright',
    );
    expect(sizeShapeOf({ name: 'x', use: { viewport: { width: 375, height: 667 } } })).toBe(
      'upright',
    );
    // An entry it cannot read is its own shape: never dropped.
    const odd = [{ label: 'a' }, { label: 'b' }];
    expect(phoneSizes(odd, { oneSize: true })).toEqual(odd);
  });

  it('is turned on for pull requests only, so main runs every size', () => {
    const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
    expect(ci).toContain("E2E_ONE_SIZE: ${{ github.event_name == 'pull_request' && '1' || '' }}");
    expect(ci.match(/E2E_ONE_SIZE/g)).toHaveLength(1);
  });
});
