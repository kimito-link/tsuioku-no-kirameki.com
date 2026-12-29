// マーケ分析「応援が届いた瞬間」: 円に直せない通貨(₫ の VND など)のスーパーチャットを、数のまま円の物差しで比べない。
//   ₫50,000 は約300円。数のまま 50,000 として比べると ¥10,000 より上に来て、
//   新しい ₫ が10件あると ¥10,000 が上の10件から外れ「すべて見る」に畳まれていた。
//   #1804(ytGiftToNico.js の ytAmountToPoints)と同じく、円に直せない通貨は円の数に入れない(0)。
//   行は本物の返事の形(get_live_chat_replay の liveChatPaidMessageRenderer)を ytReplayItemToRecord で読み、
//   ytNicoShim.js がニコ生形の行に直すときと同じ項目(ytKind・ytAmount・ytCurrency)で渡す。
import { describe, expect, it } from 'vitest';
import { parsePurchaseAmount } from '../youtube/ytChatParse.js';
import { ytReplayItemToRecord } from '../youtube/ytReplayChatJson.js';
import { jpyPerCurrencyUnit } from '../estimatedViewerSpend.js';
import { analyzeSupportArrivals } from './supportArrival.js';
import { sectionSupportArrivalHtml } from './marketingPlatformChapters.js';

const T = Date.parse('2026-12-20T12:00:00.000Z');

/**
 * @param {string} id
 * @param {string} name
 * @param {string} amountText
 * @param {number} atMs
 */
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

/**
 * ytNicoShim.js の行の形(使う項目だけ)。
 * @param {string} id @param {string} name @param {string} amountText @param {number} atMs
 */
function shimRow(id, name, amountText, atMs) {
  const rec = /** @type {any} */ (ytReplayItemToRecord(paidItem(id, name, amountText, atMs)));
  return {
    id: rec.id,
    liveId: 'lv900000000001',
    text: rec.text,
    userId: `UC${id.padEnd(22, 'x')}`,
    nickname: rec.name,
    name: rec.name,
    capturedAt: rec.postedAtMs,
    ytPostedAt: rec.postedAtMs,
    ytKind: rec.kind,
    ytAmount: Number(rec.amount || 0),
    ytCurrency: String(rec.currency || ''),
  };
}

/** 最初に ¥10,000、あとに ₫50,000 が10件(どれも新しい) */
function mixedRows() {
  const rows = [shimRow('Y1', '@yen_fan', '￥10,000', T)];
  for (let i = 1; i <= 10; i += 1) rows.push(shimRow(`V${i}`, `@vnd_fan_${i}`, '₫50,000', T + i * 60_000));
  return rows;
}

describe('応援が届いた瞬間: 円に直せない通貨', () => {
  it('前提: ₫ は VND と読め、VND は ECB 基準為替に無い', () => {
    expect(parsePurchaseAmount('₫50,000')).toEqual({ amount: 50_000, currency: 'VND' });
    expect(mixedRows()[1]).toMatchObject({ ytKind: 'superchat', ytAmount: 50_000, ytCurrency: 'VND' });
    expect(jpyPerCurrencyUnit('VND')).toBeNull();
  });

  it('₫50,000 は ¥10,000 より上に来ない(円の数に入れない)。金額の文字は元のまま', () => {
    const out = analyzeSupportArrivals({ platformId: 'youtube', comments: mixedRows(), startedAtMs: T });
    const yen = out?.rows.find((r) => r.who === '@yen_fan');
    const vnd = out?.rows.find((r) => r.who === '@vnd_fan_1');
    expect(yen?.amountValue).toBe(10_000);
    expect(vnd?.amountValue).toBe(0);
    // 2026-12-29: 書き方はほかの章と同じ「数 単位」(supportArrivalCurrencyUnit.test.js)
    expect(vnd?.amountText).toBe('50,000 VND');
  });

  it('¥10,000 は「すべて見る」に畳まれず、上の10件に入る', () => {
    const html = sectionSupportArrivalHtml({ platformId: 'youtube', comments: mixedRows(), startedAtMs: T });
    const foldAt = html.indexOf('<details class="mkt-arrival-more">');
    expect(foldAt).toBeGreaterThan(0);
    expect(html.slice(0, foldAt)).toContain('10,000円');
    expect(html.slice(foldAt)).not.toContain('10,000円');
    expect(html.slice(foldAt)).toContain('50,000 VND');
  });

  it('円の通貨・Bits・KICKs・アイテムの点など円にしない単位は今まで通り', () => {
    const yt = analyzeSupportArrivals({
      platformId: 'youtube',
      comments: [
        { capturedAt: T, ytKind: 'superchat', ytAmount: 5, ytCurrency: 'USD', nickname: 'usd' },
        { capturedAt: T + 1000, ytKind: 'superchat', ytAmount: 300, ytCurrency: '', nickname: 'nocur' },
      ],
    });
    expect(yt?.rows[0].amountValue).toBeCloseTo(5 * /** @type {number} */ (jpyPerCurrencyUnit('USD')));
    expect(yt?.rows[1].amountValue).toBe(300);
    const tw = analyzeSupportArrivals({
      platformId: 'twitch',
      comments: [{ capturedAt: T, ytKind: 'superchat', ytAmount: 1000, ytCurrency: 'BITS', nickname: 'b' }],
    });
    expect(tw?.rows[0].amountValue).toBe(1000);
    const kk = analyzeSupportArrivals({
      platformId: 'kick',
      comments: [{ capturedAt: T, ytKind: 'superchat', ytAmount: 250, ytCurrency: 'KICKS', nickname: 'k' }],
    });
    expect(kk?.rows[0].amountValue).toBe(250);
    const ww = analyzeSupportArrivals({
      platformId: 'whowatch',
      comments: [{ capturedAt: T, ytKind: 'superchat', ytAmount: 500, ytCurrency: 'WWPT', nickname: 'w' }],
    });
    expect(ww?.rows[0].amountValue).toBe(500);
    const tt = analyzeSupportArrivals({
      platformId: 'tiktok',
      comments: [{ capturedAt: T, ytKind: 'superchat', ytAmount: 99, ytCurrency: 'TTCOIN', nickname: 't' }],
    });
    expect(tt?.rows[0].amountValue).toBe(99);
  });
});
