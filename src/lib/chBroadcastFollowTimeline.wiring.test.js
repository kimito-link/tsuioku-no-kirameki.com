import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * チャンネル放送(watch/ch…)のタブでも、応援タイムライン・コメントした人の名前/アイコン・フォロー取得・
 * HTML レポートのフォロー欄と「きらめきの賞」のかよい/はじまり判定が動くこと。
 * コメント・ギフト・フォロー一覧はどれも ch… のキーで保存され、プロフィール/フォロー先の API は数値 uid だけで叩く。
 * 以前はどこも `/^lv\d{1,15}$/` で ch… を弾いていたため、チャンネル放送では空のまま・取りに行かないままだった。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** @param {string} rel */
const read = (rel) => readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

/** @param {string} src @param {string} name */
function bodyOf(src, name) {
  const re = new RegExp(`\\n(?:export )?(?:async )?function ${name}\\(`);
  const m = re.exec(src);
  expect(m, name).not.toBeNull();
  const start = /** @type {RegExpExecArray} */ (m).index + 1;
  const ends = ['\nfunction ', '\nasync function ', '\nexport function ', '\nexport async function ']
    .map((s) => src.indexOf(s, start + 10))
    .filter((n) => n > -1);
  return src.slice(start, ends.length ? Math.min(...ends) : undefined);
}

const LV_ONLY = /\/\^lv\\d/;

describe('content: 名前/アイコン・フォロー・フォロー先の取得は ch… のタブでも走る', () => {
  const content = read('src/extension/content-entry.js');
  it('フォロー先一覧の配信中の自動取得は無い', () => {
    expect(content).not.toContain('maybeFetchCommenterFollowingListBatchOnce');
  });
  for (const fn of [
    'maybeResolveNamedUserProfilesOnce',
    'maybeFetchCommenterFollowBatchOnce'
  ]) {
    it(fn, () => {
      const b = bodyOf(content, fn);
      expect(b).toContain('if (!isBroadcastId(lid)) return;');
      expect(b).not.toMatch(LV_ONLY);
      // 読むのは lid(ch… のまま)のコメント。API へは数値 uid だけを渡す。
      expect(b).toContain('commentsStorageKey(lid)');
      expect(b).toMatch(/type: NICO_USER_(?:PROFILE|FOLLOWING)_FETCH_MESSAGE_TYPE, uid/);
    });
  }
});

describe('popup: 応援タイムラインとフォロー再取得ボタン', () => {
  const popup = read('src/extension/popup-entry.js');
  it('refreshSupportActivityTimeline は ch… でもコメント・ギフトを読む', () => {
    const b = bodyOf(popup, 'refreshSupportActivityTimeline');
    expect(b).toContain('if (!isBroadcastId(lid)) {');
    expect(b).not.toMatch(LV_ONLY);
    expect(b).toContain('readAllCommentsForLive(lid)');
    // 個別ギフトは 500 件からあふれた古い分の置き場と合わせて読む(giftEventsKeysWithArchive)
    expect(b).toContain('giftEventsKeysWithArchive(lid)');
  });
  it('forceRefetchAllCommenterFollowProfiles は ch… で「配信 ID が不明」と言わない', () => {
    const b = bodyOf(popup, 'forceRefetchAllCommenterFollowProfiles');
    expect(b).toContain('if (!isBroadcastId(lid)) {');
    expect(b).not.toMatch(LV_ONLY);
    expect(b).toContain('{ type: NICO_USER_PROFILE_FETCH_MESSAGE_TYPE, uid }');
  });
});

describe('HTML レポート: フォロー欄と「きらめきの賞」', () => {
  const report = read('src/extension/popup/report/htmlReportDocument.js');
  it('フォロー一覧の補完・後付けは ch… のキーも読む', () => {
    for (const fn of ['attachCommenterFollowingListToReport', 'attachCommenterFollowToReport']) {
      const b = bodyOf(report, fn);
      expect(b, fn).toContain('isBroadcastId(lid)');
      expect(b, fn).not.toMatch(LV_ONLY);
    }
  });
  it('かよい/はじまりの過去スキャンは ch… でも走る', () => {
    const at = report.indexOf('let kiramekiReturningUserKeys = [];');
    expect(at).toBeGreaterThan(-1);
    const block = report.slice(at, report.indexOf('openBroadcastSessionSummaryDb()', at));
    expect(block).toContain('isBroadcastId(lid)');
    expect(block).not.toMatch(LV_ONLY);
  });
  it('ファイル全体に lv だけの判定が残っていない', () => {
    expect(report).not.toMatch(LV_ONLY);
  });
});
