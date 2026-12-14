// HTML レポートの保存名(buildYtReportFilename)の性質テスト(2026-12-14・テストだけ・動作は変えていない)。
//   - 保存名に壊れた字(相手のいないサロゲート=Chrome で「�」)を残さない
//   - フォルダの区切りや Windows で使えない字(\ / : * ? " < > |)を残さない・改行やタブも残さない
//   - 長さは題名40字(UTF-16)まで・形は「yt-…-YYYYMMDD-HHMM-題名.html」
//   乱数は固定の種(SEED)を使う。落ちたら同じ種でいつでも同じ入力を作り直せる。
import { describe, it, expect } from 'vitest';
import { buildYtReportFilename } from './ytReportHtml.js';

const SEED = 20261214;

/** 固定の種から決まった並びを返す乱数(mulberry32)。 @param {number} seed */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BROKEN_SURROGATE_RE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
const PATH_CHAR_RE = /[\\/:*?"<>|]/;
const SHAPE_RE = /^(yt-comments|yt-marketing)-[0-9]{8}-[0-9]{4}-(.+)\.html$/su;
const NOW = new Date(2026, 11, 14, 9, 5).getTime();

/** 配信の題名によく出る部品(絵文字・つなぎ文字・国旗・サロゲートの漢字・区切り文字・空白の仲間)。 */
const PARTS = [
  'あ', '歌枠', 'Live', ' ', '　', '\t', '\n', '\r\n', '🎤', '👨‍👩‍👧', '🇯🇵', '👍🏽', '𠮷', '【', '】',
  '/', '\\', ':', '*', '?', '"', '<', '>', '|', '#', '!', '♪', '..', 'ー', 'ｶﾅ', '1️⃣'
];

/** @param {() => number} r */
function randomTitle(r) {
  const n = Math.floor(r() * 40);
  let s = '';
  for (let i = 0; i < n; i += 1) s += PARTS[Math.floor(r() * PARTS.length)];
  return s;
}

describe('buildYtReportFilename の性質(固定の種)', () => {
  it('どんな題名でも、壊れた字・パスの字・改行やタブを残さず、形と長さを守る', () => {
    const r = rng(SEED);
    for (let i = 0; i < 3000; i += 1) {
      const title = randomTitle(r);
      const kind = r() < 0.5 ? 'marketing' : 'html';
      const name = buildYtReportFilename(kind, { title }, NOW);
      const m = SHAPE_RE.exec(name);
      expect(m, JSON.stringify(title)).not.toBeNull();
      const part = /** @type {RegExpExecArray} */ (m)[2];
      expect(BROKEN_SURROGATE_RE.test(name), JSON.stringify(title)).toBe(false);
      expect(PATH_CHAR_RE.test(part), JSON.stringify(title)).toBe(false);
      expect(/[\t\n\r\v\f]/.test(name), JSON.stringify(title)).toBe(false);
      expect(/\s/.test(part), JSON.stringify(title)).toBe(false);
      expect(part.length).toBeLessThanOrEqual(40);
      expect(name.startsWith(kind === 'marketing' ? 'yt-marketing-' : 'yt-comments-')).toBe(true);
    }
  });

  it('題名の先頭からの切り出しになっている(使えない字を抜いて空白を _ にした文の頭)', () => {
    const r = rng(SEED + 1);
    for (let i = 0; i < 1000; i += 1) {
      const title = randomTitle(r);
      const part = /** @type {RegExpExecArray} */ (SHAPE_RE.exec(buildYtReportFilename('html', { title }, NOW)))[2];
      const cleaned = title.replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_');
      if (cleaned) expect(cleaned.startsWith(part), JSON.stringify(title)).toBe(true);
      else expect(part).toBe('youtube');
    }
  });

  it('同じ入力なら毎回同じ名前(時刻は渡した nowMs の手元の時刻)', () => {
    expect(buildYtReportFilename('html', { title: '歌枠' }, NOW)).toBe('yt-comments-20261214-0905-歌枠.html');
    expect(buildYtReportFilename('marketing', { title: '歌枠' }, NOW)).toBe('yt-marketing-20261214-0905-歌枠.html');
  });

  it('題名が無ければ動画ID、それも無ければ youtube', () => {
    expect(buildYtReportFilename('html', { title: '', videoId: 'dQw4w9WgXcQ' }, NOW)).toBe('yt-comments-20261214-0905-dQw4w9WgXcQ.html');
    expect(buildYtReportFilename('html', null, NOW)).toBe('yt-comments-20261214-0905-youtube.html');
    expect(buildYtReportFilename('html', { title: '///***' }, NOW)).toBe('yt-comments-20261214-0905-youtube.html');
  });

  it('marketing 以外の種類はすべてコメント記録の名前(yt-comments)', () => {
    expect(buildYtReportFilename('csv', { title: 'a' }, NOW)).toMatch(/^yt-comments-/);
    expect(buildYtReportFilename('', { title: 'a' }, NOW)).toMatch(/^yt-comments-/);
  });

  it('改行・タブ・全角空白のまとまりは _ 1つにする', () => {
    expect(buildYtReportFilename('html', { title: '歌枠\r\n\t　ライブ' }, NOW)).toBe('yt-comments-20261214-0905-歌枠_ライブ.html');
  });

  it('40字目で国旗(サロゲート2つ)の2つ目が半分に切れても、壊れた字は残さない', () => {
    const title = 'あ'.repeat(37) + '🇯🇵';
    const name = buildYtReportFilename('html', { title }, NOW);
    expect(BROKEN_SURROGATE_RE.test(name)).toBe(false);
    expect(name).toBe(`yt-comments-20261214-0905-${'あ'.repeat(37)}🇯.html`);
  });
});
