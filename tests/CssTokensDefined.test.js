import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// src/ui/uiTokens.css is generated from uiPalette.json, so a token typed into it by hand
// works until the next build and then draws nothing. An undefined var() fails silently in
// the browser.
const files = readdirSync('src', { recursive: true }).map((name) => join('src', String(name)));
const read = (ext) => files.filter((f) => f.endsWith(ext)).map((f) => [f, readFileSync(f, 'utf8')]);

describe('CSS tokens', () => {
  it('every --re-* token a style reads without a fallback is defined', () => {
    const palette = JSON.parse(readFileSync('src/ui/uiPalette.json', 'utf8'));
    const kebab = (key) => `--re-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
    const defined = new Set(Object.keys(palette).map(kebab));
    const styles = read('.css').filter(([file]) => !file.endsWith('uiTokens.css'));
    for (const [, text] of styles)
      for (const [, token] of text.matchAll(/(--re-[\w-]+)\s*:/g)) defined.add(token);
    for (const [, text] of read('.js'))
      for (const [, token] of text.matchAll(/['"`](--re-[\w-]+)/g)) defined.add(token);

    const missing = styles.flatMap(([file, text]) =>
      [...text.matchAll(/var\(\s*(--re-[\w-]+)\s*\)/g)]
        .filter(([, token]) => !defined.has(token))
        .map(([, token]) => `${file}: ${token}`),
    );
    expect([...new Set(missing)]).toEqual([]);
  });
});
