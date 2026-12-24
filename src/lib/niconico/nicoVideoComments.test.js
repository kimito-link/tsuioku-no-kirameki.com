import { describe, it, expect } from 'vitest';
import {
  nicoVposLabel,
  nicoReplyToNo,
  nicoVideoCommentRowsFromNvcommentJson,
  packNicoVideoCommentRows,
  unpackNicoVideoCommentRows,
  nicoVideoGiftsFromEffectsJson,
  nicoVideoSupportersFromPickupJson,
  nicoVideoTotalGiftPoint,
  mergeNicoVideoSupportAttr,
  unpackNicoVideoSupport,
  nicoVideoPeopleAndComments,
  NICO_VIDEO_ANON_NAME,
} from './nicoVideoComments.js';
import { buildNicoVideoWatchCardModel, nicoVideoWatchCardInnerHtml } from './nicoVideoWatchCard.js';
import { buildPageCaptureGauge, collectPageCaptureGaugeInput } from '../pageCaptureGauge.js';

// sm9 実ページ(2026-11-29)の nvcomment 応答と同じ形(本文・番号は変えてある)
const NV = {
  data: {
    threads: [
      { fork: 'owner', comments: [{ no: 1, userId: 'owner1', body: '投稿者コメ', vposMs: 0, postedAt: '2013-01-01T00:00:00+09:00' }] },
      {
        fork: 'main',
        comments: [
          { id: 'a', no: 100, vposMs: 361140, body: '混ぜるな危険ｗｗｗ', userId: 'Yg_6QWiiS_T2mq3WJuzUcp41MvQ', postedAt: '2013-02-17T21:16:30+09:00', nicoruCount: 160 },
          { id: 'b', no: 101, vposMs: 5000, body: '>>100 わかる', userId: 'ya3-UdkIck-TxjThz28pPd0fuTU', postedAt: '2013-02-18T21:16:30+09:00', nicoruCount: 0 },
          { id: 'c', no: 102, vposMs: 7000, body: 'すごい！最高', userId: 'Yg_6QWiiS_T2mq3WJuzUcp41MvQ', postedAt: '2013-02-19T21:16:30+09:00', nicoruCount: 3 },
        ],
      },
      { fork: 'easy', comments: [{ no: 5, vposMs: 225540, body: 'www', userId: 'nvc:7IQ7usukwXFUdTCHsFYTXgolZe4', postedAt: '2025-01-12T01:00:22+09:00', nicoruCount: 21 }] },
    ],
  },
};

describe('nicoVideoComments(ニコ動のコメント・ギフト・ニコニ広告)', () => {
  it('再生位置と >>番号を読む', () => {
    expect(nicoVposLabel(361140)).toBe('6:01');
    expect(nicoVposLabel(3723000)).toBe('1:02:03');
    expect(nicoVposLabel(null)).toBe('0:00');
    expect(nicoVposLabel(-1)).toBe('');
    expect(nicoReplyToNo('>>100 わかる')).toBe('100');
    expect(nicoReplyToNo('＞＞１２')).toBe('12');
    expect(nicoReplyToNo('ふつう')).toBe('');
  });

  it('投稿者コメントを除き、新しい順に本文・ニコる・再生位置を持つ', () => {
    const rows = nicoVideoCommentRowsFromNvcommentJson(NV);
    expect(rows.map((r) => r.no)).toEqual([5, 102, 101, 100]);
    expect(rows.find((r) => r.no === 100)).toMatchObject({ nicoru: 160, vposMs: 361140, text: '混ぜるな危険ｗｗｗ', fork: 'main' });
    expect(rows[0].fork).toBe('easy');
  });

  it('属性に詰めて戻すと同じ', () => {
    const rows = nicoVideoCommentRowsFromNvcommentJson(NV);
    expect(unpackNicoVideoCommentRows(packNicoVideoCommentRows(rows))).toEqual(rows);
    expect(unpackNicoVideoCommentRows('')).toEqual([]);
    expect(unpackNicoVideoCommentRows('{壊れ')).toEqual([]);
  });

  it('ページがすでに受け取ったコメントは 240 件で切らず、2000 件まで残す', () => {
    const comments = [];
    for (let i = 1; i <= 300; i += 1) {
      comments.push({ no: i, userId: `u${i}`, body: `本文${i}`, vposMs: i * 100, postedAt: `2026-01-01T00:00:00+09:00`, nicoruCount: 0 });
    }
    const rows = nicoVideoCommentRowsFromNvcommentJson({ data: { threads: [{ fork: 'main', comments }] } });
    expect(rows).toHaveLength(300);
    const many = [];
    for (let i = 1; i <= 2500; i += 1) {
      many.push({ no: i, userId: `u${i}`, body: `本文${i}`, vposMs: 0, postedAt: `2026-01-01T00:00:00+09:00`, nicoruCount: 0 });
    }
    const capped = nicoVideoCommentRowsFromNvcommentJson({ data: { threads: [{ fork: 'main', comments: many }] } });
    expect(capped).toHaveLength(2000);
    expect(capped[0].no).toBe(2500); // 新しい順
  });

  it('ギフト・ニコニ広告・合計を、ページが読んだ応答の形から読む', () => {
    const gifts = nicoVideoGiftsFromEffectsJson({ data: { effects: [
      { itemName: 'ニコ動アワード無料投票ギフト', supporterName: '7728F', supporterThumbnailUrl: 'https://img.nicoprofile.nimg.jp/usericon/14372/143729831.jpg?1778998628?updatedAt=1', point: 0 },
      { itemName: 'マカロン', supporterName: 'だれか', supporterThumbnailUrl: '', point: 300 },
    ] } });
    expect(gifts[0]).toMatchObject({ userId: '143729831', name: '7728F', point: 0 });
    expect(gifts[1]).toMatchObject({ userId: '', name: 'だれか', point: 300 });
    const sup = nicoVideoSupportersFromPickupJson({ data: { supporters: { adTopSupporter: { userId: 36715409, supporterName: '深海' }, giftRecentSupporter: { userId: 143729831, supporterName: '7728F' } } } });
    expect(sup.map((s) => s.role)).toEqual(['adTop', 'giftRecent']);
    expect(nicoVideoTotalGiftPoint({ data: { totalPoint: 38200 } })).toBe(38200);
    let attr = mergeNicoVideoSupportAttr('', { gifts });
    attr = mergeNicoVideoSupportAttr(attr, { supporters: sup });
    attr = mergeNicoVideoSupportAttr(attr, { totalGiftPoint: 38200 });
    const back = unpackNicoVideoSupport(attr);
    expect(back.gifts).toHaveLength(2);
    expect(back.supporters).toHaveLength(2);
    expect(back.totalGiftPoint).toBe(38200);
  });

  it('人とコメント1件(YouTube 動画と同じ形)にする。ハッシュ id は名前に出さない', () => {
    const rows = nicoVideoCommentRowsFromNvcommentJson(NV);
    const support = unpackNicoVideoSupport(mergeNicoVideoSupportAttr('', {
      gifts: [{ userId: '143729831', name: '7728F', avatarUrl: '', itemName: 'マカロン', point: 300 }],
      supporters: [{ userId: '36715409', name: '深海', role: 'adTop' }],
    }));
    const out = nicoVideoPeopleAndComments({ rows, support });
    const anon = out.authors.find((a) => a.userId === 'Yg_6QWiiS_T2mq3WJuzUcp41MvQ');
    expect(anon).toMatchObject({ name: NICO_VIDEO_ANON_NAME, commentCount: 2 });
    expect(out.authors.find((a) => a.userId === '143729831')).toMatchObject({ name: '7728F', giftCount: 1 });
    expect(out.replyCount).toBe(1);
    expect(out.nicoruCount).toBe(3);
    expect(out.giftCount).toBe(1);
    expect(out.adCount).toBe(1);
    const reply = out.comments.find((c) => c.commentId === 'no101');
    expect(reply).toMatchObject({ replyTo: '>>100', timeText: '0:05' });
    expect(out.comments.find((c) => c.commentId === 'no100')).toMatchObject({ likeCount: 160, timeText: '6:01' });
  });

  it('1件ごとの行にも、分かっている名前を付ける(付けないと会場の席に内部の番号が名前として出る)', () => {
    const r = nicoVideoPeopleAndComments({
      rows: [{ no: 1, text: 'わこつ', userId: 'nvc:abc', nicoru: 0, vposMs: 0, postedAtMs: 1, fork: 'main' }],
      support: { gifts: [{ userId: '', name: 'ななみ', avatarUrl: '', itemName: 'あじさい', point: 0 }], supporters: [{ role: 'adTop', userId: '11215673', name: '奴隷獣タカ' }], totalGiftPoint: null },
      nowMs: 1,
    });
    expect(r.comments.map((c) => c.name)).toEqual(['名無しさん', 'ななみ', '奴隷獣タカ']);
  });

  it('カード: 本文・👍・>>番号・ギフトが横の欄の人に付き、会場の席と空気の帯が出る。計器も本文・返信・👍・ギフト・席を数える', () => {
    const rows = nicoVideoCommentRowsFromNvcommentJson(NV);
    const support = unpackNicoVideoSupport(mergeNicoVideoSupportAttr('', { gifts: [{ userId: '143729831', name: '7728F', avatarUrl: '', itemName: 'マカロン', point: 300 }], totalGiftPoint: 38200 }));
    const pc = nicoVideoPeopleAndComments({ rows, support, nowMs: Date.parse('2026-11-29T00:00:00Z') });
    const card = buildNicoVideoWatchCardModel({ videoId: 'sm9', viewCount: 100, videoAuthors: pc.authors, videoComments: pc.comments, totalGiftPoint: support.totalGiftPoint, nowMs: Date.parse('2026-11-29T00:00:00Z') });
    const named = card.behavior.rows.filter((r) => !r.isAnonymous);
    // ギフトの人はページにいま出ている貢献なので先頭(上限で切られない)。時刻は作らない
    expect(named[0].name).toBe('7728F');
    expect(named.length).toBeGreaterThanOrEqual(4);
    const texts = named.flatMap((r) => r.comments.map((c) => c.text));
    expect(texts).toContain('>>100 わかる');
    expect(texts).toContain('🎁 マカロン');
    expect(card.venue?.seatCount).toBeGreaterThanOrEqual(4);
    expect(card.venue?.moodColors.length).toBe(card.venue?.seatCount);
    const html = nicoVideoWatchCardInnerHtml(card);
    expect(html).toContain('会場の空気');
    expect(html).toContain('↩ &gt;&gt;100');
    expect(html).toContain('👍3');
    expect(html).toContain('38,200pt');
    expect(html).not.toContain('Yg_6QWiiS');
    const gauge = buildPageCaptureGauge(collectPageCaptureGaugeInput({ platform: 'niconico', contentKind: 'video', videoId: 'sm9' }, { videoId: 'sm9', card }));
    const input = collectPageCaptureGaugeInput({ platform: 'niconico', contentKind: 'video', videoId: 'sm9' }, { videoId: 'sm9', card });
    expect(input.text.captured).toBeGreaterThanOrEqual(5);
    expect(input.reply.captured).toBe(1);
    expect(input.likes.captured).toBeGreaterThanOrEqual(3);
    expect(input.gifts.captured).toBeGreaterThanOrEqual(1);
    expect(input.faces.shown).toBe(card.venue?.seatCount);
    expect(input.sentiment.colors.length).toBe(card.venue?.seatCount);
    expect(gauge).toBeTruthy();
  });
});
