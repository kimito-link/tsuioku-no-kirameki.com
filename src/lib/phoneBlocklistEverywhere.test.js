/**
 * 🚩「見たくない人を隠す」は、板の約束(隠した人のコメントと顔は、この端末の画面に出なくなり)どおり、
 *   アプリの画面で人の名前・顔を出す欄の全部から抜く。コメントの流れと応援レーンだけ抜いて、
 *   応援者ランキング・投げ一覧・公式の貢献度/広告ランキングには隠した人が残っていた。
 *   まとめの形は本物の組み立て関数で作る(似せた形で試さない)。
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyPhoneBlocklist } from './phoneBlocklist.js';
import { buildSupporterRanking } from './supporterRanking.js';
import { buildGiftHistoryNorthStarViewModel } from './giftHistoryViewModel.js';
import { buildGiftHistoryMirrorSnapshot, restoreGiftHistoryMirror } from './giftHistoryMirror.js';
import { buildNorthStarMirrorSnapshot, restoreNorthStarMirrorRows } from './northStarMirror.js';
import { officialDomRankingRowsToStripRooms } from './officialDomRankingRowsToStripRooms.js';
import { phoneVenueSupportersFromSnapshot } from './phoneVenueModel.js';

const BLOCKED_ID = '12345';
const BLOCKED_NAME = 'イヤな人';
const KEEP_ID = '67890';
const KEEP_NAME = 'いい人';

/** PC から届く形のまとめ(status-entry.js が組むのと同じ関数で作る)。 */
function realBlob() {
  const topUsers = [
    { userId: BLOCKED_ID, nickname: BLOCKED_NAME, count: 9, avatarUrl: 'https://example.invalid/b.jpg' },
    { userId: KEEP_ID, nickname: KEEP_NAME, count: 3, avatarUrl: 'https://example.invalid/k.jpg' }
  ];
  const giftVm = buildGiftHistoryNorthStarViewModel({
    history: [
      { senderName: BLOCKED_NAME, userId: BLOCKED_ID, itemName: '星', points: 500, time: '1:00' },
      { senderName: KEEP_NAME, userId: KEEP_ID, itemName: '花', points: 50, time: '2:00' }
    ],
    source: 'koken-api'
  });
  const userPage = (/** @type {string} */ id) => `https://www.nicovideo.jp/user/${id}`;
  const official = [
    { rank: 1, name: BLOCKED_NAME, contribution: 900, thumbnailUrl: '', userPageUrl: userPage(BLOCKED_ID) },
    { rank: 2, name: KEEP_NAME, contribution: 100, thumbnailUrl: '', userPageUrl: userPage(KEEP_ID) }
  ];
  return {
    commentTimelineMirror: { liveId: 'lv1', rows: [{ userId: BLOCKED_ID, name: BLOCKED_NAME, text: 'x' }, { userId: KEEP_ID, name: KEEP_NAME, text: 'y' }] },
    laneMirror: { liveId: 'lv1', link: [{ userId: BLOCKED_ID }, { userId: KEEP_ID }] },
    topSupporters: { liveId: 'lv1', rows: buildSupporterRanking(topUsers, { limit: 10 }) },
    giftHistoryMirror: buildGiftHistoryMirrorSnapshot(giftVm, { liveId: 'lv1', nowMs: 1 }),
    northStarMirror: buildNorthStarMirrorSnapshot({ liveId: 'lv1', contributionRanking: official, adRanking: official }, 1)
  };
}

describe('🚩 隠した人は、名前と顔を出すどの欄にも出ない(この端末の画面だけ)', () => {
  const out = applyPhoneBlocklist(realBlob(), [BLOCKED_ID]);

  it('応援者ランキング(#topSupportRankStrip・paintSupporterRanking が読む topSupporters.rows)', () => {
    const names = out.topSupporters.rows.map((/** @type {any} */ r) => r.name);
    expect(names).not.toContain(BLOCKED_NAME);
    expect(names).toEqual([KEEP_NAME]);
  });

  it('投げ一覧(貢献者の strip と投げ明細・paintGiftHistoryMirror が読む giftHistoryMirror)', () => {
    const m = restoreGiftHistoryMirror(out.giftHistoryMirror);
    expect(m?.rooms.map((r) => r.nickname)).toEqual([KEEP_NAME]);
    expect(m?.ledgerRows.map((r) => r.senderLabel)).toEqual([KEEP_NAME]);
  });

  it('公式の貢献度・広告ランキング(paintNorthStarMirror と会場の応援者の欄が読む northStarMirror)', () => {
    for (const lane of ['contributionRanking', 'adRanking']) {
      const rooms = officialDomRankingRowsToStripRooms(restoreNorthStarMirrorRows(out.northStarMirror, lane), { userKeyKind: 'contrib' });
      expect(rooms.map((r) => r.nickname)).toEqual([KEEP_NAME]);
    }
    const venue = phoneVenueSupportersFromSnapshot(out);
    for (const kind of /** @type {const} */ (['gift', 'ad', 'comment'])) {
      expect(venue[kind]?.map((r) => r.name)).toEqual([KEEP_NAME]);
    }
  });

  it('これまでどおりコメントの流れと応援レーンからも抜く。元のまとめ(PC の記録)は変えない', () => {
    expect(out.commentTimelineMirror.rows.map((/** @type {any} */ r) => r.userId)).toEqual([KEEP_ID]);
    expect(out.laneMirror.link.map((/** @type {any} */ r) => r.userId)).toEqual([KEEP_ID]);
    expect(JSON.stringify(out)).not.toContain(BLOCKED_NAME);
    const original = realBlob();
    applyPhoneBlocklist(original, [BLOCKED_ID]);
    expect(JSON.stringify(original)).toContain(BLOCKED_NAME);
  });

  it('隠す人がいなければ同じまとめを返す(余計に作り直さない)', () => {
    const blob = realBlob();
    expect(applyPhoneBlocklist(blob, [])).toBe(blob);
  });

  it('配線: アプリの画面は、隠したあとのまとめだけで全部の欄を描く', () => {
    const liveView = readFileSync(new URL('../../app/live-view.js', import.meta.url), 'utf8');
    expect(liveView).toContain('return applyPhoneBlocklist(jsonBlob, readBlocklist());');
    expect(liveView).toContain('paintSupporterRanking(jsonBlob.topSupporters || null);');
    expect(liveView).toContain('paintGiftHistoryMirror(jsonBlob.giftHistoryMirror || null);');
    expect(liveView).toContain('paintNorthStarMirror(jsonBlob.northStarMirror || null);');
  });
});
