import { describe, expect, it } from 'vitest';
import { parsePurchaseAmount } from './youtube/ytChatParse.js';
import { sectionSupportArrivalHtml } from './platform/marketingPlatformChapters.js';
import { analyzeSupportArrivals } from './platform/supportArrival.js';
import { buildOperatorReportModel } from './marketingOperatorReport.js';

// 違う通貨のスーパーチャットを並べるとき、数字をそのまま比べない。
//   ₩20,000 は約 2,000 円、¥10,000 は 10,000 円。数のままだと ₩ の方が上に来て、
//   マーケの「応援が届いた瞬間」では ¥10,000 が「すべて見る」に畳まれ、
//   「声をかけてくれた人」(8人まで)では ¥10,000 の人が外れていた。
//   金額の文字はチャット欄に出る形のまま parsePurchaseAmount で読む(ytChatParse.test.js の実ページ断片と同じ書き方)。

const T = Date.parse('2026-12-20T12:00:00.000Z');

/** @param {string} amountText @param {number} i @param {number} at */
function paidRow(amountText, i, at) {
  const { amount, currency } = parsePurchaseAmount(amountText);
  return {
    id: `sc${i}`,
    liveId: 'yt-sc-rank',
    commentNo: String(i + 1),
    text: 'スパチャ応援です！',
    userId: `UC${String(i).padStart(22, '0')}`,
    nickname: `@supporter_${i}`,
    capturedAt: at,
    ytPlatform: 'youtube',
    ytKind: 'superchat',
    ytAmount: amount,
    ytCurrency: currency,
  };
}

/** 最初に ¥10,000、あとに ₩20,000 が10件(どれも新しい) */
function mixedRows() {
  const rows = [paidRow('￥10,000', 0, T)];
  for (let i = 1; i <= 10; i += 1) rows.push(paidRow('₩20,000', i, T + i * 60_000));
  return rows;
}

describe('違う通貨の応援を円のめやすで並べる', () => {
  it('チャット欄の書き方のまま読むと ¥ と ₩ の数になる(前提)', () => {
    expect(parsePurchaseAmount('￥10,000')).toEqual({ amount: 10_000, currency: 'JPY' });
    expect(parsePurchaseAmount('₩20,000')).toEqual({ amount: 20_000, currency: 'KRW' });
  });

  it('応援が届いた瞬間: ¥10,000 は畳まれず、上の10件に入る', () => {
    const rows = mixedRows();
    const analysis = analyzeSupportArrivals({ platformId: 'youtube', comments: rows, startedAtMs: T });
    const yen = analysis?.rows.find((r) => r.who === '@supporter_0');
    const won = analysis?.rows.find((r) => r.who === '@supporter_1');
    expect(yen && won && yen.amountValue > won.amountValue).toBe(true);
    // 表示の金額はそのまま(円に直した数は出さない)
    // 2026-12-29: 書き方はほかの章と同じ「数 単位」(platform/supportArrivalCurrencyUnit.test.js)
    expect(yen?.amountText).toBe('10,000円');
    expect(won?.amountText).toBe('20,000 KRW');

    const html = sectionSupportArrivalHtml({ platformId: 'youtube', comments: rows, startedAtMs: T });
    const foldAt = html.indexOf('<details class="mkt-arrival-more">');
    expect(foldAt).toBeGreaterThan(0);
    const head = html.slice(0, foldAt);
    const folded = html.slice(foldAt);
    expect(head).toContain('10,000円');
    expect(folded).not.toContain('10,000円');
    expect(folded).toContain('20,000 KRW');
  });

  it('Bits のように円レートの無い単位は数のまま比べる', () => {
    const comments = [
      { capturedAt: T, ytKind: 'superchat', ytAmount: 1000, ytCurrency: 'BITS', nickname: 'a' },
      { capturedAt: T + 1000, ytKind: 'superchat', ytAmount: 100, ytCurrency: 'BITS', nickname: 'b' },
    ];
    const out = analyzeSupportArrivals({ platformId: 'twitch', comments, startedAtMs: T });
    expect(out?.rows.map((r) => r.amountValue)).toEqual([1000, 100]);
  });

  it('声をかけてくれた人: 8人の枠から ¥10,000 の人を外さず、先頭に置く', () => {
    const rows = mixedRows();
    const model = buildOperatorReportModel({ liveId: 'yt-sc-rank', platformId: 'youtube', contentKind: 'live', comments: rows });
    const thanks = model.sections.find((s) => s.key === 'thanks');
    const gifts = (thanks?.data?.items || []).filter((x) => x.kind === 'gift');
    expect(gifts).toHaveLength(8);
    expect(gifts[0].uid).toBe(rows[0].userId);
  });
});
