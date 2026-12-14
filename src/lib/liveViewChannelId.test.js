import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readBroadcastIdParam } from './broadcastUrl.js';

/**
 * 応援ライブビュー(live-view.html?lv=…)はチャンネル放送(ch…)でも開ける。
 * 以前は ?lv= を lv だけで検証していたので、ch の配信は「配信が指定されていません」の画面になり、
 * 状態ページの「🔥 応援ライブビューを開く」も ch の配信カードには出していなかった。
 */
const srcRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** lv だけを通す旧い正規表現の頭(`^lv` + バックスラッシュ + `d`)。 */
const LV_ONLY_HEAD = '^lv' + String.fromCharCode(92) + 'd';
const read = (/** @type {string} */ rel) =>
  readFileSync(path.join(srcRoot, rel), 'utf8').replace(/\r\n/g, '\n');

describe('readBroadcastIdParam: ?lv= から放送 ID を読む', () => {
  it('lv… をそのまま返す(従来どおり)', () => {
    expect(readBroadcastIdParam('?lv=lv345678')).toBe('lv345678');
  });
  it('★チャンネル放送の ch… も返す', () => {
    expect(readBroadcastIdParam('?lv=ch2646436')).toBe('ch2646436');
  });
  it('大文字・前後空白・? 無しも正規化する', () => {
    expect(readBroadcastIdParam('lv=%20CH12%20')).toBe('ch12');
  });
  it('不正・空・欠落は空文字', () => {
    expect(readBroadcastIdParam('?lv=abc')).toBe('');
    expect(readBroadcastIdParam('?lv=lv12x')).toBe('');
    expect(readBroadcastIdParam('?lv=')).toBe('');
    expect(readBroadcastIdParam('')).toBe('');
    expect(readBroadcastIdParam(undefined)).toBe('');
    expect(readBroadcastIdParam('?lv=lv1234567890123456')).toBe('');
  });
  it('別のクエリ名も読める', () => {
    expect(readBroadcastIdParam('?liveId=ch9', 'liveId')).toBe('ch9');
  });
});

describe('応援ライブビューの入口が ch… を通す配線', () => {
  it('★live-view-entry は ?lv= を readBroadcastIdParam で読む(lv だけの正規表現を使わない)', () => {
    const src = read('extension/live-view-entry.js');
    const body = src.slice(src.indexOf('function liveIdFromUrl() {'));
    const fn = body.slice(0, body.indexOf('\n}\n'));
    expect(fn).toContain('readBroadcastIdParam(');
    expect(src).not.toContain(LV_ONLY_HEAD);
  });
  it('★状態ページの「🔥 応援ライブビューを開く」は isBroadcastId で判定する(ch の配信カードにも出す)', () => {
    const src = read('extension/status-entry.js');
    const body = src.slice(src.indexOf('function buildLiveViewButton(live) {'));
    const fn = body.slice(0, body.indexOf('\n}\n'));
    expect(fn).toContain('if (!isBroadcastId(lv)) return null;');
    expect(fn).not.toContain(LV_ONLY_HEAD);
    expect(fn).toContain('live-view.html?lv=');
  });
});
