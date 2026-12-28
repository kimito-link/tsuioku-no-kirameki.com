// 「レポート」ボタンで開く分析レポートの単位の言葉を、サービスごとに確かめる。
//   ★2026-12-29: ツイキャスの「応援が届いた瞬間」が 🍡スコア を「30pt」と書き(ほかの章は「30スコア」)、
//   受取（推定）の注記が、ミクチャ・TikTok・ツイキャス・ふわっちでも「件数と pt だけ数えています」と書いていた。
//   単位は nativeCurrencyUnits.js(ほかの章も使う正本)から引く。ニコ生・SHOWROOM(本当に pt)は1文字も変えない。
//   行は本物の形(各サービスのパーサの出力)を保存の形(exportCommentFromStoredRow)に直して、レポートと同じ関数に通す。
import { describe, expect, it } from 'vitest';
import { analyzeSupportArrivals } from './supportArrival.js';
import { panelExtraChips, tallySupportItems } from './platformMetrics.js';
import { formatStreamerTakeHomeDisplay, estimateStreamerTakeHomeFromComments } from '../estimatedViewerSpend.js';
import { exportCommentFromStoredRow } from '../youtube/exportStoredComments.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { parseTcEvent } from '../twitcasting/tcParse.js';
import { parseMxItems, parseMxMessage } from '../mixch/mxParse.js';
import { ttGiftRow } from '../tiktok/ttParse.js';
import { parseWwComment } from '../whowatch/wwParse.js';
import { parseSrGift, parseSrGiftList } from '../showroom/srParse.js';

const START = Date.parse('2026-12-20T11:00:00.000Z');
const MIN = 60_000;
const OLD_TAKE_HOME_NOTE = 'このサービスは配信者の取り分（率・単価）を公式に公開していないので、金額は出していません。件数と pt だけ数えています。';

/** @param {string} platform @param {any[]} parsed */
function storedRows(platform, parsed) {
  return parsed.map((row, i) => exportCommentFromStoredRow({ ...row, postedAtMs: START + (i + 1) * MIN, recordedAt: START + (i + 1) * MIN, platform }, i, `${platform}-1`, {}));
}

/** @param {string} platform */
function rowsOf(platform) {
  if (platform === 'twitcasting') {
    const gift = {
      type: 'gift',
      id: 'g1',
      message: 'がんばれ +🍡30',
      plainMessage: 'がんばれ',
      isPaidGift: false,
      score_items: [{ title: '🍡', text: '30' }],
      item: { name: 'お茶ｘ10', image: '', showsSenderInfo: true },
      sender: { id: 'c:v2', name: '視聴者2', screenName: 'c:v2', profileImage: '' },
      createdAt: START + MIN,
    };
    const comment = { type: 'comment', id: 'c1', message: 'こんばんは', author: { id: 'c:v3', name: '視聴者3', screenName: 'c:v3', profileImage: '' }, createdAt: START + 30_000 };
    return storedRows('twitcasting', [parseTcEvent(comment, { user: 'host' }), parseTcEvent(gift, { user: 'host' })]);
  }
  if (platform === 'mixch') {
    const items = parseMxItems({ items: [{ id: 501, price: 100, resource_id: 376 }] });
    return storedRows('mixch', [parseMxMessage({ kind: 42, message_id: 'g-1', user_id: 13, name: 'X', item_id: 501, count: 3 }, { userId: '5', items })]);
  }
  if (platform === 'tiktok') {
    const user = { userId: '7000000000000000002', uniqueId: 'fan', nickname: 'ファン', iconUrl: '' };
    return storedRows('tiktok', [ttGiftRow(/** @type {any} */ ({ user, giftId: '5655', groupId: '0', count: 30, diamond: 1, name: 'バラ', imageUrl: '', postedAtMs: START + MIN }), 'host')]);
  }
  if (platform === 'whowatch') {
    const c = { id: 3, comment_type: 'BY_PLAYITEM', user: { id: 9, name: 'ファンC' }, message: 'ハートを3個プレゼントしました (75点)', item_count: 3, play_item_pattern: { id: 5, name: 'ハート', image_url: '', quantity: 1 } };
    return storedRows('whowatch', [parseWwComment(c, { liveId: '1' })]);
  }
  if (platform === 'showroom') {
    const gifts = parseSrGiftList({ normal: [{ gift_id: 1601, gift_name: 'ハート', point: 10, free: false, image: '' }] });
    return storedRows('showroom', [parseSrGift({ t: 2, u: 8, ac: 'B', g: 1601, n: 3, av: 1, created_at: 1700000002 }, { roomId: '99', gifts })]);
  }
  throw new Error(platform);
}

/** @param {string} platform */
function reportHtml(platform) {
  const comments = rowsOf(platform);
  return buildMarketingDashboardHtml(aggregateMarketingReport(comments, `${platform}-1`), { platform, commentsForAnalytics: comments });
}

/** @param {string} html */
function arrivalSection(html) {
  const at = html.indexOf('id="mkt-support-arrival"');
  return at < 0 ? '' : html.slice(at, html.indexOf('</section>', at));
}

describe('レポートの単位の言葉(サービスごと)', () => {
  it('前提: 行は本物のパーサの形からレポートの形になっている', () => {
    expect(rowsOf('twitcasting').at(-1)).toMatchObject({ ytKind: 'superchat', ytAmount: 30, ytCurrency: 'TCSCORE', ytPlatform: 'twitcasting' });
    expect(rowsOf('mixch')[0]).toMatchObject({ ytKind: 'superchat', ytCurrency: 'MXCOIN', ytPlatform: 'mixch' });
    expect(rowsOf('tiktok')[0]).toMatchObject({ ytKind: 'superchat', ytCurrency: 'TTCOIN', ytPlatform: 'tiktok' });
    expect(rowsOf('whowatch')[0]).toMatchObject({ ytKind: 'superchat', ytAmount: 75, ytCurrency: 'WWPT', ytPlatform: 'whowatch' });
    expect(rowsOf('showroom')[0]).toMatchObject({ ytKind: 'superchat', ytAmount: 30, ytCurrency: 'SRPT', ytPlatform: 'showroom' });
  });

  it('ツイキャスの「応援が届いた瞬間」は 🍡 を「30スコア」と書く(ほかの章と同じ)', () => {
    const rows = analyzeSupportArrivals({ platformId: 'twitcasting', comments: rowsOf('twitcasting') })?.rows || [];
    expect(rows.map((r) => r.amountText)).toEqual(['30スコア']);
    const section = arrivalSection(reportHtml('twitcasting'));
    expect(section).toContain('30スコア');
    expect(section).not.toContain('30pt');
  });

  it('pt が本当の単位のサービス(ニコ生・SHOWROOM)は今までどおり pt', () => {
    expect(analyzeSupportArrivals({ platformId: 'showroom', comments: rowsOf('showroom') })?.rows[0].amountText).toBe('30pt');
    const nico = analyzeSupportArrivals({
      platformId: 'niconico',
      comments: [],
      giftEvents: [{ capturedAt: START + MIN, nickname: '投', itemName: '花束', point: 300, userId: '1' }],
      startedAtMs: START,
    });
    expect(nico?.rows[0].amountText).toBe('300pt');
  });

  it.each([
    ['twitcasting', '件数とスコアだけ数えています。'],
    ['mixch', '件数とコインだけ数えています。'],
    ['tiktok', '件数とコインだけ数えています。'],
    ['whowatch', '件数と点だけ数えています。'],
  ])('%s の受取（推定）の注記は、そのサービスの単位で書く(レポートと横欄のチップ)', (platform, tail) => {
    const d = formatStreamerTakeHomeDisplay(platform, estimateStreamerTakeHomeFromComments(platform, rowsOf(platform)));
    expect(d.note.endsWith(tail)).toBe(true);
    expect(d.note).not.toContain('pt');
    expect(d.title).toBe(d.note);
    // レポートの受取の注記(見える文)
    const html = reportHtml(platform);
    expect(html).toContain(tail);
    expect(html).not.toContain('件数と pt だけ');
    // 横欄・会場のチップの説明(同じ関数)
    const chip = panelExtraChips(platform, { support: tallySupportItems(rowsOf(platform)) }).find((c) => c.key === 'estimatedStreamerTakeHome');
    expect(chip?.title.endsWith(tail)).toBe(true);
  });

  it('ニコ生・SHOWROOM の受取の注記は1文字も変えない', () => {
    expect(formatStreamerTakeHomeDisplay('niconico', null).note).toBe(OLD_TAKE_HOME_NOTE);
    expect(formatStreamerTakeHomeDisplay('showroom', null).note).toBe(OLD_TAKE_HOME_NOTE);
    expect(reportHtml('showroom')).toContain(OLD_TAKE_HOME_NOTE);
  });
});
