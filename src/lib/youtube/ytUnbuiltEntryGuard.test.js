/**
 * extension-youtube/src の入口(*-entry.js)は、どれかの束(scripts/youtube-build.mjs)に入っているか、
 * 「使われていない」と下の表に書いてあるかのどちらか。使われていないファイルは書き換えると止める。
 *
 * 2026-12-15: #1473 は横の欄の「💾 HTML」「📊 マーケ」を直したつもりで、どの束にも入っていない
 *   sidepanel-entry.js と、そこからしか使われない ytReportHtml.js だけを書き換えていた(画面は何も変わらない)。
 *   本物の横の欄は sidepanel-nico-entry.js(ニコ生版 popup-entry.js + ytNicoShim.js)。
 * ★表は減らすだけ(ファイルを消したら行も消す)。直したいことがあるなら本物の経路を直す。
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (/** @type {string} */ p) => readFileSync(join(root, p), 'utf8');
const sha = (/** @type {string} */ p) => createHash('sha256').update(read(p).replace(/\r\n/g, '\n')).digest('hex');

/** 使われていない(どの束にも入っていない)ファイル → 中身の sha256。 */
const UNBUILT = Object.freeze({
  'extension-youtube/src/sidepanel-entry.js': 'b4e847dd79a0202dc9c2cec29c9c7ca763a33242bd4eb1fb839e47a740751a6e',
  'src/lib/youtube/ytReportHtml.js': '7495be7b11fac6dc99b86764829f636ffc9e0b0269c1813db08726156805e982',
});

describe('extension-youtube/src の使われていない入口', () => {
  it('入口はどれも束に入っているか、使われていないと書いてある', () => {
    const build = read('scripts/youtube-build.mjs');
    const built = new Set([...build.matchAll(/src\('([\w-]+\.js)'\)/g)].map((m) => m[1]));
    const entries = readdirSync(join(root, 'extension-youtube/src')).filter((f) => f.endsWith('-entry.js'));
    expect(entries.length).toBeGreaterThan(5);
    const stray = entries.filter((f) => !built.has(f) && !(`extension-youtube/src/${f}` in UNBUILT));
    expect(stray, 'scripts/youtube-build.mjs の束に入っていない入口がある').toEqual([]);
    for (const p of Object.keys(UNBUILT).filter((k) => k.startsWith('extension-youtube/src/'))) {
      expect(built.has(p.split('/').pop() || ''), `${p} は束に入った。表から消す`).toBe(false);
    }
  });

  it('ytReportHtml.js を使う画面のプログラムは、使われていない sidepanel-entry.js だけ', () => {
    /** @type {string[]} */
    const users = [];
    const walk = (/** @type {string} */ dir) => {
      for (const d of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, d.name);
        if (d.isDirectory()) walk(p);
        else if (d.name.endsWith('.js') && !d.name.includes('.test.') && /ytReportHtml\.js['"]/.test(readFileSync(p, 'utf8'))) {
          users.push(relative(root, p).replace(/\\/g, '/'));
        }
      }
    };
    walk(join(root, 'src'));
    walk(join(root, 'extension-youtube/src'));
    expect(users).toEqual(['extension-youtube/src/sidepanel-entry.js']);
  });

  it('使われていないファイルは書き換えない(直しても画面は変わらない。本物の経路を直す)', () => {
    for (const [p, hash] of Object.entries(UNBUILT)) {
      expect(sha(p), `${p} はどの束にも入っていない。横の欄の本物は sidepanel-nico-entry.js(popup-entry.js + ytNicoShim.js)`).toBe(hash);
    }
  });
});
