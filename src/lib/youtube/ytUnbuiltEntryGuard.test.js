/**
 * extension-youtube/src の入口(*-entry.js)は、どれかの束(scripts/youtube-build.mjs)に入っている。
 *
 * 2026-12-15: #1473 は横の欄の「💾 HTML」「📊 マーケ」を直したつもりで、どの束にも入っていない古い入口だけを
 *   書き換えていた(画面は何も変わらない)。古い入口は 2026-12-28 に消した。
 *   本物の横の欄は sidepanel-nico-entry.js(ニコ生版 popup-entry.js + ytNicoShim.js)。
 *   部品まで含めた見張りは scripts/check-unbuilt-edits.mjs。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');

describe('extension-youtube/src の使われていない入口', () => {
  it('入口はどれも束に入っている', () => {
    const build = readFileSync(join(root, 'scripts/youtube-build.mjs'), 'utf8');
    const built = new Set([...build.matchAll(/src\('([\w-]+\.js)'\)/g)].map((m) => m[1]));
    const entries = readdirSync(join(root, 'extension-youtube/src')).filter((f) => f.endsWith('-entry.js'));
    expect(entries.length).toBeGreaterThan(5);
    expect(entries.filter((f) => !built.has(f)), 'scripts/youtube-build.mjs の束に入っていない入口がある').toEqual([]);
  });
});
