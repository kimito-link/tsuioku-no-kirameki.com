// マーケHTML「声をかけてくれた人」(配信)の並べ順で、円に直せない通貨(₫ の VND など)を数のまま円と比べない。
//   ₫50,000 は約300円。giftSortKey が数のまま 50,000 として足していたため ¥10,000 の人より上に並び、
//   ₫ の人が8人いると ¥10,000 の人が8人の枠から外れていた。
//   #1809(supportArrival.js の amountValue)と同じ物差し(estimatedViewerSpend.js の yenSortValue)を使う。
//   行は本物の返事の形(get_live_chat_replay の liveChatPaidMessageRenderer)を ytReplayItemToRecord で読み、
//   保存した行 → マーケ出力の行(exportCommentFromStoredRow)に通してから使う。
import { describe, expect, it } from 'vitest';
import { parsePurchaseAmount } from './youtube/ytChatParse.js';
import { ytReplayItemToRecord } from './youtube/ytReplayChatJson.js';
import { exportCommentFromStoredRow } from './youtube/exportStoredComments.js';
import { jpyPerCurrencyUnit } from './estimatedViewerSpend.js';
import { buildOperatorReportModel } from './marketingOperatorReport.js';

const T = Date.parse('2026-12-20T12:00:00.000Z');

/** @param {string} id @param {string} name @param {string} amountText @param {number} atMs */
function paidItem(id, name, amountText, atMs) {
  return {
    liveChatPaidMessageRenderer: {
      id,
      authorName: { simpleText: name },
      authorExternalChannelId: `UC${id.padEnd(22, 'x')}`,
      purchaseAmountText: { simpleText: amountText },
      message: { runs: [{ text: '応援しています' }] },
      timestampUsec: String(atMs * 1000),
    },
  };
}

/** @param {string} id @param {string} name @param {string} amountText @param {number} i */
function storedRow(id, name, amountText, i) {
  const at = T + i * 60_000;
  const rec = /** @type {any} */ (ytReplayItemToRecord(paidItem(id, name, amountText, at)));
  return exportCommentFromStoredRow({ ...rec, recordedAt: at, platform: 'youtube' }, i, 'yt-unconverted', {});
}

/** @param {any[]} comments */
function giftItems(comments) {
  const model = buildOperatorReportModel({ liveId: 'yt-unconverted', platformId: 'youtube', contentKind: 'live', comments });
  const thanks = model.sections.find((s) => s.key === 'thanks');
  return (thanks?.data?.items || []).filter((/** @type {any} */ x) => x.kind === 'gift');
}

/** 最初に ¥10,000 の人、あとに ₫50,000 の人が8人 */
function mixedRows() {
  const rows = [storedRow('Y1', '@yen_fan', '￥10,000', 0)];
  for (let i = 1; i <= 8; i += 1) rows.push(storedRow(`V${i}`, `@vnd_fan_${i}`, '₫50,000', i));
  return rows;
}

describe('声をかけてくれた人: 円に直せない通貨の並べ順', () => {
  it('前提: ₫ は VND と読め、VND は ECB 基準為替に無い', () => {
    expect(parsePurchaseAmount('₫50,000')).toEqual({ amount: 50_000, currency: 'VND' });
    expect(mixedRows()[1]).toMatchObject({ ytKind: 'superchat', ytAmount: 50_000, ytCurrency: 'VND' });
    expect(jpyPerCurrencyUnit('VND')).toBeNull();
  });

  it('₫50,000 の人は ¥10,000 の人より上に来ず、¥10,000 の人が8人の枠から外れない', () => {
    const items = giftItems(mixedRows());
    expect(items).toHaveLength(8);
    expect(items.map((x) => x.name)).toContain('@yen_fan');
    expect(items[0].name).toBe('@yen_fan');
    expect(items[0].giftLabel).toBe('スーパーチャット・メンバー 10,000円');
  });

  it('₫ だけの人の金額の欄は円を名乗らず、元の通貨のまま', () => {
    const [vnd] = giftItems([storedRow('V1', '@vnd_only', '₫50,000', 0)]);
    expect(vnd.giftLabel).toBe('スーパーチャット・メンバー 50,000 VND');
    expect(vnd.giftLabel).not.toMatch(/円|¥/);
  });

  it('₫ と ¥ を両方贈った人は円の合計を名乗らず件数で出す', () => {
    const rows = [storedRow('M1', '@mixed', '￥1,000', 0), storedRow('M1', '@mixed', '₫50,000', 1)];
    rows[1].id = 'M1b';
    const [person] = giftItems(rows);
    expect(person.giftLabel).toBe('スーパーチャット・メンバー 2件');
  });

  it('円に直せる通貨・Bits は今まで通り(USD は円のめやす、Bits は数のまま)', () => {
    const yt = giftItems([
      storedRow('U1', '@usd_fan', '$5.00', 0),
      storedRow('Y2', '@yen_small', '￥500', 1),
    ]);
    // $5 は約700円なので ¥500 より上
    expect(yt.map((x) => x.name)).toEqual(['@usd_fan', '@yen_small']);
    const tw = buildOperatorReportModel({
      liveId: 'tw-bits',
      platformId: 'twitch',
      contentKind: 'live',
      comments: [
        { capturedAt: T, userId: '1', nickname: 'small', login: 'small', ytKind: 'superchat', ytAmount: 100, ytCurrency: 'BITS', text: 'a' },
        { capturedAt: T + 1, userId: '2', nickname: 'big', login: 'big', ytKind: 'superchat', ytAmount: 1000, ytCurrency: 'BITS', text: 'b' },
      ],
    });
    const twItems = (tw.sections.find((s) => s.key === 'thanks')?.data?.items || []).filter((/** @type {any} */ x) => x.kind === 'gift');
    expect(twItems.map((/** @type {any} */ x) => x.name)).toEqual(['big', 'small']);
  });
});
