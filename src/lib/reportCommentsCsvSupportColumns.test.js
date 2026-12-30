/**
 * レポートのコメント記録の「CSV をダウンロード」に、応援の 種類・金額・単位 を末尾の3列で足す(2026-12-29)。
 *
 * 前: Twitch の 100 Bits のチアは本文「がんばれ」だけ、SHOWROOM の 花火 500pt は本文「花火」だけで、
 *     CSV からは応援だったことも額も分からなかった(列が #〜capturedAtIso の9列だけ)。
 * 後: 末尾に「種類,金額,単位」。今までの9列の名前・順はそのまま(後ろに足すだけ)。ニコ生の普通のコメントは3列とも空。
 *
 * 行の通り道は本物と同じ: Twitch は IRC の行を parseTwChatLine、SHOWROOM はソケットの t=2 を parseSrGift、
 * YouTube は「￥1,000」を parsePurchaseAmount で読み、レポートに渡る形(ytRecordToNicoEntry)に直す。
 * ニコ生は保存の形(createCommentEntry)。
 */
import { describe, it, expect } from 'vitest';
import { buildReportCommentsCsv } from './reportCommentsCsv.js';
import { parseTwChatLine } from './twitch/twIrcParse.js';
import { parseSrGift, parseSrGiftList } from './showroom/srParse.js';
import { parsePurchaseAmount } from './youtube/ytChatParse.js';
import { createCommentEntry } from './commentRecord.js';
import { ytRecordToNicoEntry } from '../../extension-youtube/src/ytNicoShim.js';

const LV = 'lv912345678929';
const NOW = Date.parse('2026-12-29T03:00:00Z');
const OLD_HEADER = '#,commentNo,userId,nickname,text,vpos,is184,selfPosted,capturedAtIso';

/** @param {any[]} records */
const toEntries = (records) => records.map((r, i) => ytRecordToNicoEntry({ ...r, recordedAt: NOW + i * 1000 }, i, LV, undefined, i));

/** CSV を行ごと・列ごとに(引用符の無い単純な行だけ使う) @param {string} csv */
const table = (csv) => csv.split('\r\n').filter(Boolean).map((line) => line.split(','));

const cheerLine = '@bits=100;display-name=alice;id=c1;login=alice;tmi-sent-ts=1766977200000;user-id=11 :alice!alice@alice.tmi.twitch.tv PRIVMSG #streamer :Cheer100 がんばれ';
const SR_GIFTS = parseSrGiftList({ normal: [{ gift_id: 3001, gift_name: '花火', point: 500, free: false, image: '' }] });

describe('レポートのコメント CSV: 応援の種類・金額・単位を末尾の列に書く', () => {
  it('見出しは今までの9列のあとに 種類,金額,単位(名前と順は変えない)', () => {
    const header = buildReportCommentsCsv([]).split('\r\n')[0];
    expect(header).toBe(`${OLD_HEADER},種類,金額,単位`);
    expect(header.startsWith(`${OLD_HEADER},`)).toBe(true);
  });

  it('Twitch の 100 Bits のチア: 本文「がんばれ」の行に Bits・100・Bits', () => {
    const tw = parseTwChatLine(cheerLine);
    if (!tw) throw new Error('parse failed');
    const [row] = toEntries([tw]);
    // 前提: 本文は Cheer の印を外した一言だけ(額は本文に無い)
    expect(row).toMatchObject({ ytKind: 'superchat', ytAmount: 100, ytCurrency: 'BITS', ytPlatform: 'twitch' });
    const [, line] = table(buildReportCommentsCsv([row]));
    expect(line[4]).toBe(row.text);
    expect(line.slice(9)).toEqual(['Bits', '100', 'Bits']);
  });

  it('SHOWROOM の 花火 500pt: 本文「花火」の行に ギフト・500・pt', () => {
    const sr = parseSrGift({ t: 2, u: 8, ac: 'B', g: 3001, n: 1, av: 1, created_at: 1766977200 }, { roomId: '99', gifts: SR_GIFTS });
    if (!sr) throw new Error('parse failed');
    const [row] = toEntries([sr]);
    expect(row).toMatchObject({ text: '花火', ytKind: 'superchat', ytAmount: 500, ytCurrency: 'SRPT', ytPlatform: 'showroom' });
    const [, line] = table(buildReportCommentsCsv([row]));
    expect(line[4]).toBe('花火');
    expect(line.slice(9)).toEqual(['ギフト', '500', 'pt']);
  });

  it.each([
    ['showroom', 'ギフト'], ['tiktok', 'ギフト'], ['mixch', 'アイテム'], ['whowatch', 'アイテム']
  ])('%s の金額不明のギフトは種類だけを残す', (ytPlatform, label) => {
    const row = { ytPlatform, ytKind: 'text', text: '花', ytGiftName: '花' };
    const lines = table(buildReportCommentsCsv([row, { ...row, ytGiftName: '' }]));
    expect(lines[1].slice(9)).toEqual([label, '', '']);
    expect(lines[2].slice(9)).toEqual(['', '', '']);
  });

  it('YouTube の ￥1,000 のスーパーチャット: スーパーチャット・1000・JPY(額は桁区切りなしの数)', () => {
    const paid = parsePurchaseAmount('￥1,000');
    const [row] = toEntries([{ id: 'yt1', channelId: 'UCabcdefghijklmnopqrstuv', name: 'Y', text: 'おめでとう', kind: 'superchat', ...paid }]);
    // 前提: YouTube の行はサービス名(ytPlatform)を持たない
    expect(row.ytPlatform).toBeUndefined();
    const [, line] = table(buildReportCommentsCsv([row]));
    expect(line.slice(9)).toEqual(['スーパーチャット', '1000', 'JPY']);
  });

  it('ニコ生の普通のコメント(数値 ID・184)は3列とも空・今までの9列は前と同じ', () => {
    const plain = createCommentEntry({ liveId: LV, commentNo: '12', text: '草', userId: '12345678', nickname: 'taro', vpos: 1200, capturedAt: NOW });
    const anon = createCommentEntry({ liveId: LV, commentNo: '13', text: 'わこつ', userId: 'a:AbCdEf', vpos: 1300, capturedAt: NOW + 1000 });
    const rows = table(buildReportCommentsCsv([plain, anon]));
    expect(rows[1]).toEqual(['1', '12', '12345678', 'taro', '草', '1200', 'false', 'false', '2026-12-29T12:00:00.000+09:00', '', '', '']);
    expect(rows[2].slice(0, 9)).toEqual(['2', '13', 'a:AbCdEf', String(anon.nickname || ''), 'わこつ', '1300', 'true', 'false', '2026-12-29T12:00:01.000+09:00']);
    expect(rows[2].slice(9)).toEqual(['', '', '']);
  });

  it('Twitch のギフトサブ ×5 は 件、レイド 30人 は 人、額の無いサブスクは額と単位が空', () => {
    const rows = toEntries([
      { id: 'g1', channelId: 'tw:11', name: 'a', text: '5 件のギフトサブ', kind: 'membership_gift', giftCount: 5 },
      { id: 'r1', channelId: 'tw:12', name: 'b', text: 'レイド', kind: 'tw_raid', amount: 30 },
      { id: 's1', channelId: 'tw:13', name: 'c', text: 'サブスク', kind: 'membership', subEvent: 'sub' },
    ]);
    const lines = table(buildReportCommentsCsv(rows)).slice(1).map((l) => l.slice(9));
    expect(lines).toEqual([
      ['ギフトサブ', '5', '件'],
      ['レイド', '30', '人'],
      ['サブスク', '', ''],
    ]);
  });

  it('応援の行の種類にも式よけが効く・本文が頭 = でも今までどおり', () => {
    const [row] = toEntries([{ id: 'yt2', channelId: 'UCabcdefghijklmnopqrstuv', name: 'Y', text: '=1+1', kind: 'superchat', amount: 4.99, currency: 'USD' }]);
    const csv = buildReportCommentsCsv([row]);
    expect(csv).toContain(`"'=1+1"`);
    expect(csv.split('\r\n')[1].endsWith(',スーパーチャット,4.99,USD')).toBe(true);
  });
});
