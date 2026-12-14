import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * PR B1(2026-12-14): 読み手が全部「読む ID」(src/lib/chProgramReadId.js)と「両辺を引き直す照合」を通っていることの配線固定。
 * content(書く側)はまだ ch… のまま書く=この PR では動きは変わらない(読み手は lv… のキーに何も無いので ch… を読む)。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** @param {string} rel */
const read = (rel) => readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const popup = read('extension/popup-entry.js');
const status = read('extension/status-entry.js');
const comeview = read('extension/comeview-entry.js');
const phone = read('extension/phonePostRelay.js');
const pushClient = read('extension/comeviewLivePushClient.js');
const content = read('extension/content-entry.js');

describe('popup', () => {
  it('refresh の一括読みに対応表を載せ(get を増やさない)、読む ID は _popupChRead.resolve で決める', () => {
    expect(popup).toMatch(/if \(openBagRaw\) _popupChRead\.setAliasBag\(openBagRaw\[KEY_CH_PROGRAM_ALIAS\]\);/);
    expect(popup).toMatch(/KEY_FOLD_ANONYMOUS_IN_RANK_STRIP,\n[^\n]*\n\s*KEY_CH_PROGRAM_ALIAS\n\s*\]\),\n\s*1500,\n\s*'refresh_open_bag_timeout'/);
    expect(popup).toMatch(/const resolvedLv = await _popupChRead\.resolve\(extractLiveIdFromUrl\(url\) \|\| ''\);/);
    expect(popup).toMatch(/const lv = resolvedLv;/);
    expect(popup).not.toMatch(/const lv = extractLiveIdFromUrl\(url\);/);
  });
  it('応答・snapshot の照合はすべて popupChAliasCtx() を渡す(片側だけ引き直さない)', () => {
    const calls = popup.match(/(?:responseAlignedWithWatchUrl|snapshotLooksAlignedWithWatchUrl)\([^;]*?\)(?=\s*(?:\)|;|\?|:|\{|$))/gs) || [];
    expect(calls.length).toBeGreaterThanOrEqual(7);
    for (const c of calls) expect(c, c).toMatch(/popupChAliasCtx\(\)/);
  });
  it('投稿先のタイブレーク・受動ビューの鏡照合も対応表を渡す', () => {
    expect(popup).toMatch(/resolveCommentPostWatchTarget\(\s*openCandidates,\s*exportBtn\.dataset\.liveId \|\| '',\s*popupChAliasCtx\(\)\s*\)/);
    const skips = popup.match(/shouldSkipMirrorForLiveId\([^;]*\)/g) || [];
    expect(skips.length).toBe(5);
    for (const c of skips) expect(c).toMatch(/popupChAliasCtx\(\)/);
  });
  it('tick は自タブ URL の ID を popupChReadIdFor に通す', () => {
    expect(popup).toMatch(/readIdFor: popupChReadIdFor/);
  });
});

describe('状態の画面', () => {
  it('配信一覧(enumerateActiveLives)の 3 つの出口がすべて resolveStatusReadLvList を通る', () => {
    const i = status.indexOf('async function enumerateActiveLives(');
    const body = status.slice(i, status.indexOf('\nfunction uniqLvSorted(', i));
    expect(body.match(/return resolveStatusReadLvList\(uniqLvSorted\(lvList\)\)/g)?.length).toBe(3);
    expect(body).not.toMatch(/return uniqLvSorted\(lvList\)/);
  });
  it('lv… のタブだけなら storage を触らない・タブの地図は引き直した lv… の鍵も持つ', () => {
    expect(status).toMatch(/const resolveStatusReadLvList = async \([^)]*lvList\) => uniqLvSorted\(await _statusChRead\.resolveList\(lvList\)\);/);
    expect(status).toMatch(/const canon = canonicalBroadcastId\(lv, _statusChRead\.aliasBag\(\), Date\.now\(\)\);/);
  });
});

describe('コメビュ・スマホ投稿', () => {
  it('コメビュは読む ID を resolveComeviewReadId で決め、lv… に記録が来たら決め直す', () => {
    expect(comeview).toMatch(/_liveId = await resolveComeviewReadId\(_liveIdRaw\);/);
    expect(comeview).toMatch(/maybeReResolveComeviewReadId\(changes\);/);
    expect(pushClient).toMatch(/pickWatchTabIdForLive\(tabs, liveId, aliasCtx\)/);
  });
  it('スマホの送り先のタブ探しは両辺を引き直す(watchUrlMatchesBroadcastId)', () => {
    expect(phone).toMatch(/watchUrlMatchesBroadcastId\(String\(t\.url\), lv, aliasBag, nowMs\)/);
    expect(phone).not.toMatch(/extractLiveIdFromUrl/);
  });
});

describe('書く側(content)はこの PR では変えない', () => {
  it('content は読む ID の部品を使わない(保存 ID は ch… のまま=PR B2 で切り替える)', () => {
    expect(content).not.toMatch(/chProgramReadId|resolveChProgramReadId/);
  });
});
