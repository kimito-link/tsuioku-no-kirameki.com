/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { parseTwChatLine } from '../twitch/twIrcParse.js';
import { exportCommentFromStoredRow } from '../youtube/exportStoredComments.js';
import { buildYtGiftBags } from '../../../extension-youtube/src/ytGiftToNico.js';
import { buildGiftHistoryNorthStarViewModel, giftSenderNote } from '../giftHistoryViewModel.js';
import { renderTopSupportRankStripInto } from '../paintTopSupportRankStyleIntoElement.js';
import { giftUnitForLane, ytGiftUnitWording } from '../youtube/ytWording.js';
import { STREAM_PLATFORMS } from './streamPlatform.js';
import { marketingViewFor } from './marketingPlatformPlan.js';
import { SR_CURRENCY } from '../showroom/srParse.js';
import { TT_CURRENCY } from '../tiktok/ttParse.js';
import { TC_CURRENCY } from '../twitcasting/tcParse.js';

// 横の欄「この番組へのギフト履歴」の額の単位。
//   ニコ生版の popup-entry.js はこの欄を「累計pt順」「300pt」で描き、YouTube 版の ytNicoShim.js が欄の中の文字を
//   ytGiftUnitWording(文字, サービスの giftUnit) でそのサービスの単位に直す。giftUnit が TikTok・ツイキャスにしか無く、
//   Twitch の Cheer 300 Bits が「300pt」と出ていた(記録の point は ytGiftToNico.js が Bits の数のまま入れる)。
//   行は本物の形(Twitch は IRC の行を parseTwChatLine で読む)から buildYtGiftBags で保存の形
//   (nls_gift_subapp_history_<lv>)にし、popup と同じ buildGiftHistoryNorthStarViewModel → renderTopSupportRankStripInto で描く。

const NOW = Date.parse('2026-12-22T14:00:00.000Z');
const MIN = 60_000;
const START = NOW - 60 * MIN;

/** @param {string} id @param {number} bits @param {string} login @param {string} uid */
const cheer = (id, bits, login, uid) =>
  `@bits=${bits};display-name=${login};id=${id};login=${login};tmi-sent-ts=1;user-id=${uid} :${login}!${login}@${login}.tmi.twitch.tv PRIVMSG #c :Cheer${bits} がんばって`;

/**
 * 記録の行 → 保存の形 → 欄の描画 → shim の直し。欄の数の文字と説明の文を返す。
 * @param {any[]} rows @param {string | undefined} giftUnit
 */
function laneText(rows, giftUnit) {
  const lv = 'lv900000000201';
  const { subApp } = buildYtGiftBags(rows, lv, { startedAt: START, now: NOW });
  const vm = buildGiftHistoryNorthStarViewModel(subApp, { maxRooms: 10, maxThrows: 20 });
  if (!vm) throw new Error('no rooms');
  document.body.innerHTML = '<section data-lane="giftHistory"><div id="northStarLaneBody-giftHistory"></div></section>';
  const body = /** @type {HTMLElement} */ (document.getElementById('northStarLaneBody-giftHistory'));
  renderTopSupportRankStripInto(
    body,
    vm.rooms.map((r) => ({ userKey: String(r.userKey || ''), nickname: String(r.nickname || ''), count: Number(r.count) || 0, avatarUrl: '' })),
    {
      // popup-entry.js(computeGiftHistoryNorthStarRoomsContext)と同じ単位と文
      noteText: giftSenderNote(vm.senderCount, vm.throwCount),
      unitSuffix: 'pt',
      ariaLabel: 'koken 公式ギフト履歴の送り主別集計',
      isNorthStarBody: true,
      defaultThumbSrc: '',
      anonymousFallbackThumbSrc: '',
    },
  );
  // ytNicoShim.js の欄の文字の直し(data-lane="giftHistory" の中の文字ごと)
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) n.nodeValue = ytGiftUnitWording(String(n.nodeValue), /** @type {string} */ (giftUnit));
  return {
    counts: [...body.querySelectorAll('.nl-top-support-rank__count')].map((e) => e.textContent),
    note: body.querySelector('.nl-top-support-rank__note')?.textContent || '',
  };
}

/** @param {string} platform @param {string} currency */
const paidRows = (platform, currency) =>
  [300, 100].map((amount, i) => ({
    id: `${platform}${i}`, userId: `${platform}:u${i}`, nickname: `fan${i}`, capturedAt: START + (i + 1) * MIN,
    ytKind: 'superchat', ytPlatform: platform, ytAmount: amount, ytCurrency: currency, ytGiftName: 'ギフト',
  }));

describe('ギフト履歴の欄の額: そのサービスの単位で書く', () => {
  it('Twitch: Cheer の Bits は「Bits」と書き、「pt」と書かない', () => {
    const rows = [cheer('c1', 300, 'alice', '11'), cheer('c2', 100, 'bob', '12')].map((line, i) => {
      const item = parseTwChatLine(line);
      if (!item) throw new Error('parse failed');
      return exportCommentFromStoredRow({ ...item, recordedAt: START + (i + 1) * MIN, platform: 'twitch' }, i, 'tw-lane', {});
    });
    // 前提: Twitch の Cheer は Bits の数を金額の欄に持つ
    expect(rows[0]).toMatchObject({ ytKind: 'superchat', ytAmount: 300, ytCurrency: 'BITS', ytPlatform: 'twitch' });
    const lane = laneText(rows, STREAM_PLATFORMS.twitch.giftUnit);
    expect(lane.counts).toEqual(['300 Bits', '100 Bits']);
    expect(lane.note).toBe('送った人ごとの合計（多い順）。2人・2件。');
  });

  it.each([
    ['kick', 'KICKS', 'KICKs'],
    ['tiktok', TT_CURRENCY, 'コイン'],
    ['twitcasting', TC_CURRENCY, 'スコア'],
    ['mixch', 'MXCOIN', 'コイン'],
    ['whowatch', 'WWPT', '点'],
  ])('%s: 記録の単位(%s)で「300 %s」と書く', (platform, currency, unit) => {
    const p = STREAM_PLATFORMS[/** @type {keyof typeof STREAM_PLATFORMS} */ (platform)];
    expect(p.paidCurrency).toBe(currency);
    expect(laneText(paidRows(platform, currency), p.giftUnit).counts).toEqual([`300 ${unit}`, `100 ${unit}`]);
  });

  it('YouTube のスーパーチャットは円で書く', () => {
    expect(laneText(paidRows('youtube', 'JPY'), '円').counts).toEqual(['300円', '100円']);
  });

  it('SHOWROOM のギフトはもともと pt なので今までどおり「300pt」', () => {
    expect(laneText(paidRows('showroom', SR_CURRENCY), STREAM_PLATFORMS.showroom.giftUnit).counts).toEqual(['300pt', '100pt']);
  });

  it('欄の単位はマーケの章(marketingViewFor の pointUnit)と同じ決まり', () => {
    for (const p of Object.values(STREAM_PLATFORMS)) {
      if (p.id === 'abema') continue;
      expect(p.giftUnit, p.id).toBe(marketingViewFor(p.id)?.pointUnit);
    }
    // ABEMA はギフトを出さない=直さない
    expect(STREAM_PLATFORMS.abema.giftUnit).toBe('');
  });
});

describe('横の欄の段ごとの単位', () => {
  it('合計順の段は、公式の順位表が無いとき投げ一覧と同じ単位にする', () => {
    for (const p of Object.values(STREAM_PLATFORMS)) {
      expect(giftUnitForLane('contributionRanking', p, false), p.id).toBe(giftUnitForLane('giftHistory', p, false));
    }
    expect(ytGiftUnitWording('1,200 pt', giftUnitForLane('contributionRanking', STREAM_PLATFORMS.twitch, false))).toBe('1,200 Bits');
  });
  it('公式の順位表を出している合計順の段は、順位表の単位のまま触らない', () => {
    expect(giftUnitForLane('contributionRanking', STREAM_PLATFORMS.mixch, true)).toBe('');
    expect(giftUnitForLane('giftHistory', STREAM_PLATFORMS.mixch, true)).toBe(STREAM_PLATFORMS.mixch.giftUnit);
  });
  it('YouTube はどちらの段も円。ほかの段は触らない', () => {
    expect(giftUnitForLane('contributionRanking', null, true)).toBe('円');
    expect(giftUnitForLane('giftHistory', null)).toBe('円');
    expect(giftUnitForLane('adRanking', STREAM_PLATFORMS.twitch)).toBe('');
    expect(giftUnitForLane('', null)).toBe('');
  });
});
