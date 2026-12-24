// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import {
  describeCaptureDrop,
  describeOrderMatch,
  buildPageCaptureGauge,
  pageCaptureGaugeInnerHtml,
  collectPageCaptureGaugeInput,
  countYtCommentPageSignals,
  normalizeAuthorKey,
  hasGiftAmountText,
  selectPageCaptureCard,
  pageCaptureSubject,
  pageCaptureSubjectKey,
  authorOrderId,
  watchIdsMatch,
} from './pageCaptureGauge.js';
import { computePseudoLvForVideoId } from './youtube/ytPseudoLv.js';

describe('describeCaptureDrop', () => {
  it('画面にあるのに取れていなければ警告', () => {
    const d = describeCaptureDrop('本文', 12, 0, 0);
    expect(d.tone).toBe('warn');
    expect(d.drop).toContain('まだ取れていない');
  });
  it('取れたのに出ていなければ、本文/顔は会場に出していないと書く', () => {
    const d = describeCaptureDrop('顔', 29, 29, 0);
    expect(d.tone).toBe('warn');
    expect(d.drop).toContain('本文がまだ無く、会場に出していない');
  });
  it('このサービスに無いときは警告にしない', () => {
    const d = describeCaptureDrop('返信先', 0, 0, 0, { missingConcept: true, missingHint: 'このサービスのコメントに返信は無い' });
    expect(d.tone).toBe('');
    expect(d.drop).toContain('返信は無い');
  });
  it('画面で0件と分かっているときは「このページでは0件」', () => {
    const d = describeCaptureDrop('ギフト', 0, 0, 0);
    expect(d.drop).toBe('このページでは0件');
    expect(d.tone).toBe('');
  });
  it('取れていないこととサービスに無いことを混ぜない(未取得)', () => {
    const d = describeCaptureDrop('ギフト', null, 0, 0);
    expect(d.drop).toBe('未取得');
  });
  it('数えていないときは未計測', () => {
    const d = describeCaptureDrop('顔', null, null, null);
    expect(d.drop).toBe('未計測');
  });

  it('このサービスに無いときは、件数が0でも「このページでは0件」と書かない', () => {
    const d = describeCaptureDrop('本文', 0, 0, 0, { missingConcept: true });
    expect(d).toEqual({ drop: 'このサービスには無い', tone: '' });
    expect(d.drop).not.toContain('0件');
    expect(d.drop).not.toBe('未取得');
  });
  it('無いときの説明文は、渡しがあればそれを使う', () => {
    expect(describeCaptureDrop('顔', 5, 5, 5, {
      missingConcept: true,
      missingHint: 'このサービスには顔は無い',
    })).toEqual({ drop: 'このサービスには顔は無い', tone: '' });
  });
  it('画面が0件で、取れた/出ているが空でも「このページでは0件」', () => {
    expect(describeCaptureDrop('顔', 0, null, undefined)).toEqual({ drop: 'このページでは0件', tone: '' });
  });
  it('全部空(undefined)も未計測', () => {
    expect(describeCaptureDrop('顔', undefined, undefined, undefined)).toEqual({ drop: '未計測', tone: '' });
  });
  it('画面にあるのに取れていない(取れたが空)も警告', () => {
    expect(describeCaptureDrop('その他', 3, null, null)).toEqual({
      drop: '画面にはあるが、まだ取れていない',
      tone: 'warn',
    });
  });
  it('本文は取れたが出ていないときは、会場に出していないと書く', () => {
    expect(describeCaptureDrop('本文', 4, 4, null)).toEqual({
      drop: '本文がまだ無く、会場に出していない',
      tone: 'warn',
    });
  });
  it('本文や顔以外は、取れたが出ていなければ「画面には出していない」', () => {
    expect(describeCaptureDrop('名前', 4, 4, 0)).toEqual({
      drop: '取れたが、画面には出していない',
      tone: 'warn',
    });
  });
  it('取れた件数が画面より少なければ、足りない件数を書く', () => {
    expect(describeCaptureDrop('本文', 10, 7, 7)).toEqual({ drop: '3件は取れていない', tone: 'warn' });
  });
  it('出ている件数が取れたより少なければ、まとめた旨を書く(警告にしない)', () => {
    const d = describeCaptureDrop('本文', 5, 5, 3);
    expect(d.tone).toBe('ok');
    expect(d.drop).toBe('2件は同じ人にまとめたか、席の上限で出していない');
  });
  it('件数が揃っていればそろっている', () => {
    expect(describeCaptureDrop('本文', 5, 5, 5)).toEqual({ drop: 'そろっている', tone: 'ok' });
  });
  it('出ている方が少ないときの説明文は、渡しがあればそれを使う', () => {
    expect(describeCaptureDrop('顔', 5, 5, 3, { okHint: 'まとめて表示中' })).toEqual({
      drop: 'まとめて表示中',
      tone: 'ok',
    });
  });
  it('そろっているときの説明文は、渡しがあればそれを使う', () => {
    expect(describeCaptureDrop('顔', 2, 2, 2, { okHint: '完了' })).toEqual({ drop: '完了', tone: 'ok' });
  });
  it('足りない件数は日本語の桁区切りで書く', () => {
    expect(describeCaptureDrop('本文', 1234, 234, 234)).toEqual({
      drop: '1,000件は取れていない',
      tone: 'warn',
    });
  });
  it('数値でない入力は未計測として扱い、投げない', () => {
    expect(() => describeCaptureDrop('本文', NaN, '', '12')).not.toThrow();
    expect(() => describeCaptureDrop('本文', -1, {}, [])).not.toThrow();
    expect(() => describeCaptureDrop()).not.toThrow();
    expect(() => describeCaptureDrop('顔', null, null, null, null)).not.toThrow();
    expect(describeCaptureDrop('本文', NaN, '', '12')).toEqual({ drop: '未計測', tone: '' });
    expect(describeCaptureDrop('本文', -1, 0, 0)).toEqual({ drop: '未取得', tone: '' });
    expect(describeCaptureDrop('本文', '12', 0, 0)).toEqual({ drop: '未取得', tone: '' });
  });
  it('このサービスに無いことは、画面に件数があっても最優先', () => {
    expect(describeCaptureDrop('本文', 12, 0, 0, { missingConcept: true })).toEqual({
      drop: 'このサービスには無い',
      tone: '',
    });
  });
});

describe('describeOrderMatch', () => {
  it('同じ順なら同じ', () => {
    const d = describeOrderMatch({ page: ['a', 'b', 'c'], shown: ['a', 'b', 'c'] });
    expect(d).toMatchObject({ label: '同じ', tone: 'ok' });
  });
  it('新しい順に並べ替えていても警告にしない', () => {
    const d = describeOrderMatch({ page: ['old', 'mid', 'new'], shown: ['new', 'mid', 'old'] });
    expect(d).toMatchObject({ label: '新しい順', tone: '' });
    expect(d.drop).toContain('コメント欄の順とは違います');
  });
  it('@ の有無と大文字小文字が違っても同じ並びなら同じ', () => {
    expect(normalizeAuthorKey('@Mimi-mc3re')).toBe('mimi-mc3re');
    const d = describeOrderMatch({ page: ['h:mimi-mc3re', 'h:myura2022-'], shown: ['h:mimi-mc3re', 'h:myura2022-'] });
    expect(d).toMatchObject({ label: '同じ', tone: 'ok' });
  });
  it('片方だけ UC id でもう片方は表示名/handle のときは未計測', () => {
    const d = describeOrderMatch({ page: ['h:mimi-mc3re', 'h:myura2022-'], shown: ['uc:UCaaaaaaaaaaaaaaaaaaaaaa', 'uc:UCbbbbbbbbbbbbbbbbbbbbbb'] });
    expect(d.label).toBe('未計測');
    expect(d.drop).toContain('同じ種類');
  });
});

describe('buildPageCaptureGauge / HTML', () => {
  it('NTE 型: 顔は取れたが本文ゼロ・会場0人なら警告の結論文', () => {
    const g = buildPageCaptureGauge({
      platform: 'youtube',
      contentKind: 'video',
      faces: { page: 29, captured: 29, shown: 0 },
      text: { page: 0, captured: 0, shown: 0 },
      reply: { page: 0, captured: 0, shown: 0 },
      likes: { page: 0, captured: 0, shown: 0 },
      gifts: { page: 0, captured: 0, shown: 0 },
      orderKeys: { page: ['a', 'b'], shown: ['b', 'a'] },
      headerCount: 0,
      capturedAuthors: 29,
    });
    expect(g.verdict).toContain('本文が取れていないので、会場に誰も出ていません');
    expect(g.verdictTone).toBe('warn');
    expect(g.headcount.tone).toBe('warn');
    expect(g.headcount.drop).toContain('29人差');
    expect(g.order.label).toBe('新しい順');
    const html = pageCaptureGaugeInnerHtml(g);
    expect(html).toContain('このページの取り込み');
    expect(html).toContain('YouTube・通常動画');
    expect(html).toContain('このPCの中だけの数字です');
    expect(html).not.toMatch(/@|UCaaaa|花子/);
  });

  it('そろっている動画は成功の結論文', () => {
    const g = buildPageCaptureGauge({
      platform: 'youtube',
      contentKind: 'video',
      faces: { page: 11, captured: 11, shown: 11 },
      text: { page: 12, captured: 12, shown: 11 },
      reply: { page: 0, captured: 0, shown: 0 },
      likes: { page: 10, captured: 10, shown: 9 },
      gifts: { page: 0, captured: 0, shown: 0 },
      orderKeys: { page: ['a', 'b'], shown: ['a', 'b'] },
      sentiment: { positive: 2, negative: 2, neutral: 7 },
      headerCount: 11,
      capturedAuthors: 11,
    });
    expect(g.verdictTone).toBe('ok');
    expect(g.verdict).toContain('そろっています');
    expect(g.sentiment.drop).toContain('前向き 2');
  });
});

describe('collectPageCaptureGaugeInput', () => {
  it('動画カードの行から本文・👍・返信を数え、名前は入力に残さない', () => {
    const cardWrap = {
      card: {
        kind: 'video',
        behavior: {
          platform: 'youtube',
          contentKind: 'video',
          rows: [
            { id: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: '花子', comments: [{ text: '最高', likes: '3', likeCount: 3 }] },
            { id: 'UCbbbbbbbbbbbbbbbbbbbbbb', name: '次郎', comments: [{ text: '', likeCount: 1 }] },
            { id: 'UCcccccccccccccccccccccc', name: 'reply-user', comments: [{ text: '同意', replyToName: '花子' }] },
          ],
        },
      },
      pageSignals: { faces: 3, texts: 2, replies: 1, likes: 2, gifts: 0, authorIds: [
        { kind: 'uc', value: 'UCaaaaaaaaaaaaaaaaaaaaaa' },
        { kind: 'uc', value: 'UCbbbbbbbbbbbbbbbbbbbbbb' },
        { kind: 'uc', value: 'UCcccccccccccccccccccccc' },
      ] },
    };
    const input = collectPageCaptureGaugeInput({ shownSeatCount: 2, shownSentiments: { positive: 1, negative: 0, neutral: 1 } }, cardWrap);
    // 本文の無い人は会場の席に出さないので、取れた投稿者にも入れない
    expect(input.faces).toEqual({ page: 3, captured: 2, shown: 2 });
    expect(input.text.captured).toBe(2);
    expect(input.reply.captured).toBe(1);
    expect(input.likes.captured).toBe(2);
    const blob = JSON.stringify(input);
    expect(blob).not.toContain('花子');
    expect(blob).not.toContain('次郎');
  });

  it('ライブの顔は保存コメント数を使わず、出ている席が無ければ未計測', () => {
    const input = collectPageCaptureGaugeInput({
      platform: 'twitch',
      liveId: 'tw.x.1',
      storageCount: 40,
      displayCount: 20,
      snapshot: { platform: 'twitch', contentKind: 'live' },
    });
    expect(input.contentKind).toBe('live');
    expect(input.faces.captured).toBe(null);
    expect(input.faces.shown).toBe(null);
    expect(input.text.captured).toBe(40);
    expect(input.text.shown).toBe(20);
  });

  it('ページとカードが同じ UC id の並びなら同じ。気持ちと見出しは描いた席の数を使う', () => {
    const wrap = {
      card: {
        kind: 'video',
        videoId: 'CKcv9q8A30A',
        behavior: {
          platform: 'youtube',
          contentKind: 'video',
          rows: [
            { id: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: '@Mimi-mc3re', comments: [{ text: '最高' }] },
            { id: 'UCbbbbbbbbbbbbbbbbbbbbbb', name: '@myura2022-', comments: [{ text: 'やる' }] },
          ],
        },
      },
      videoId: 'CKcv9q8A30A',
      pageSignals: { faces: 2, texts: 2, replies: 0, likes: 0, gifts: 0, authorIds: [
        { kind: 'uc', value: 'UCaaaaaaaaaaaaaaaaaaaaaa' },
        { kind: 'uc', value: 'UCbbbbbbbbbbbbbbbbbbbbbb' },
      ] },
    };
    const input = collectPageCaptureGaugeInput({
      shownSeatCount: 2,
      headerCount: 2,
      shownSentiments: { positive: 1, negative: 0, neutral: 1 },
    }, wrap);
    const g = buildPageCaptureGauge(input);
    expect(g.order.label).toBe('同じ');
    expect(g.sentiment.drop).toMatch(/前向き 1/);
    expect(g.headcount.header).toBe(2);
    expect(g.headcount.tone).toBe('ok');
    expect(g.gifts.drop).toContain('このページでは0件');
    const blob = JSON.stringify(input);
    expect(blob).not.toContain('Mimi');
    expect(blob).not.toContain('myura');
    expect(blob).not.toContain('最高');
    expect(g.gifts.captured).toBe(0);
  });

  it('カードのコメントを見たとき、ギフト0件の取れた列は未計測にしない', () => {
    const wrap = {
      card: {
        kind: 'video',
        videoId: 'CKcv9q8A30A',
        behavior: {
          platform: 'youtube',
          contentKind: 'video',
          rows: [
            { id: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: '@a', comments: [{ text: '最高' }] },
          ],
        },
      },
      pageSignals: { faces: 1, texts: 1, replies: 0, likes: 0, gifts: 0 },
    };
    const g = buildPageCaptureGauge(collectPageCaptureGaugeInput({}, wrap));
    expect(g.gifts.page).toBe(0);
    expect(g.gifts.captured).toBe(0);
    expect(g.gifts.shown).toBe(0);
    expect(g.gifts.drop).toContain('このページでは0件');
  });

  it('気持ちの行に会場の空気の一言と色の帯を載せる', () => {
    const g = buildPageCaptureGauge({
      platform: 'youtube',
      contentKind: 'video',
      faces: { page: 2, captured: 2, shown: 2 },
      text: { page: 2, captured: 2, shown: 2 },
      reply: { page: 0, captured: 0, shown: 0 },
      likes: { page: 0, captured: 0, shown: 0 },
      gifts: { page: 0, captured: 0, shown: 0 },
      sentiment: { positive: 1, negative: 0, neutral: 1, summaryLabel: '暖色が多い', colors: ['#e53935', '#f3efe6'] },
      headerCount: 2,
      capturedAuthors: 2,
    });
    expect(g.sentiment.drop).toContain('暖色が多い');
    expect(g.sentiment.colors).toEqual(['#e53935', '#f3efe6']);
    const html = pageCaptureGaugeInnerHtml(g);
    expect(html).toContain('nl-page-gauge__mood');
    expect(html).toContain('#e53935');
    expect(html).not.toContain('javascript:');
  });

  it('ページが handle でカードが UC id+表示名のときは並び未計測(取り違えない)', () => {
    expect(authorOrderId({ id: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: '花子' })).toEqual({ kind: 'uc', value: 'UCaaaaaaaaaaaaaaaaaaaaaa' });
    const wrap = {
      card: {
        kind: 'video',
        behavior: {
          platform: 'youtube',
          contentKind: 'video',
          rows: [
            { id: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: '花子', comments: [{ text: '最高' }] },
            { id: 'UCbbbbbbbbbbbbbbbbbbbbbb', name: '次郎', comments: [{ text: 'やる' }] },
          ],
        },
      },
      pageSignals: { faces: 2, texts: 2, authorKeys: ['mimi-mc3re', 'myura2022-'] },
    };
    const g = buildPageCaptureGauge(collectPageCaptureGaugeInput({}, wrap));
    expect(g.order.label).toBe('未計測');
    const blob = JSON.stringify(collectPageCaptureGaugeInput({}, wrap));
    expect(blob).not.toContain('花子');
  });

  it('ライブは会場に出ている席と保存本文を使い、取れていない項目は未取得/未計測と書く', () => {
    const input = collectPageCaptureGaugeInput({
      platform: 'twitch',
      liveId: 'tw.x.1',
      storageCount: 370,
      displayCount: 96,
      snapshot: { platform: 'twitch', contentKind: 'live', liveId: 'tw.x.1' },
      venueSeatsDiag: { liveId: 'tw.x.1', contentKind: 'live', platform: 'twitch', participantCount: 16, seatsShown: 16 },
    });
    const g = buildPageCaptureGauge(input);
    expect(g.text.captured).toBe(370);
    expect(g.text.shown).toBe(96);
    expect(g.faces.shown).toBe(16);
    expect(g.headcount.header).toBe(16);
    expect(g.headcount.capturedAuthors).toBe(null);
    expect(g.headcount.drop).toBe('片方だけの数字');
    expect(g.order.drop).toBe('並びを比べる id が足りない');
    expect(g.order.label).toBe('未計測');
    expect(g.gifts.drop).toBe('未取得');
    expect(g.sentiment.drop).toBe('未計測');
    expect(g.reply.drop).toContain('返信は無い');
  });

  it('Twitch の録画はいいねが無く、ギフトと返信は取れた数を出す', () => {
    const wrap = {
      card: {
        kind: 'video',
        videoId: 'twvod:2940252213',
        behavior: {
          platform: 'twitch',
          contentKind: 'video',
          rows: [
            { id: 'tw:minto_vtuber', name: 'みんみん', comments: [
              { text: 'is gifting 10', paid: true, giftName: 'サブスクギフト', amount: 10 },
              { text: 'thanks', replyToName: 'alice' },
            ] },
          ],
        },
      },
      pageSignals: { faces: 1, texts: 2, replies: 1, likes: 0, gifts: 1, authorIds: [{ kind: 'h', value: 'tw:minto_vtuber' }] },
    };
    const g = buildPageCaptureGauge(collectPageCaptureGaugeInput({ shownSeatCount: 1 }, wrap));
    expect(g.likes.drop).toBe('このサービスのコメントに👍は無い');
    expect(g.gifts.captured).toBe(1);
    expect(g.gifts.page).toBe(1);
    expect(g.reply.captured).toBe(1);
    expect(g.faces.captured).toBe(1);
  });

  it('横の欄が YouTube 既定でも、twvod の鍵があれば Twitch の録画カードを使う', () => {
    const wrap = {
      card: {
        kind: 'video',
        videoId: 'twvod:2940252213',
        behavior: {
          platform: 'twitch',
          contentKind: 'video',
          rows: [
            { id: 'tw:minto_vtuber', name: 'みんみん', comments: [
              { text: 'is gifting 10', paid: true, giftName: 'サブスクギフト', amount: 10 },
            ] },
          ],
        },
      },
      pageSignals: { faces: 1, texts: 1, replies: 0, likes: 0, gifts: 1, authorIds: [{ kind: 'h', value: 'tw:minto_vtuber' }] },
    };
    const p = {
      platform: 'youtube',
      liveId: 'twvod:2940252213',
      snapshot: { platform: 'youtube', contentKind: 'video', videoId: 'CKcv9q8A30A' },
    };
    expect(pageCaptureSubject(p)).toMatchObject({ platform: 'twitch', contentKind: 'video', id: 'twvod:2940252213' });
    expect(selectPageCaptureCard({ vod: wrap, youtube: { card: { kind: 'video', videoId: 'CKcv9q8A30A' } } }, p)).toBe(wrap);
    const g = buildPageCaptureGauge(collectPageCaptureGaugeInput({ ...p, shownSeatCount: 1 }, wrap));
    expect(g.platform).toBe('twitch');
    expect(g.contentKind).toBe('video');
    expect(pageCaptureGaugeInnerHtml(g)).toContain('Twitch・通常動画');
    expect(g.likes.drop).toBe('このサービスのコメントに👍は無い');
    expect(g.gifts.page).toBe(1);
    expect(g.gifts.captured).toBe(1);
  });

  it('動画の取れた投稿者は、会場の席と同じく本文のある人だけを数える', () => {
    const wrap = {
      card: {
        kind: 'video',
        videoId: 'twvod:2940252213',
        behavior: {
          platform: 'twitch',
          contentKind: 'video',
          rows: [
            { id: 'tw:minto_vtuber', name: 'みんみん', comments: [{ text: 'is gifting 10', paid: true }] },
            { id: 'tw:empty1', name: '本文なし1' },
            { id: 'tw:empty2', name: '本文なし2', comments: [] },
            { id: 'tw:empty3', name: '本文なし3', comments: [{ text: '  ' }] },
            { isAnonymous: true, name: '匿名', comments: [{ text: 'hi' }] },
          ],
        },
      },
    };
    const g = buildPageCaptureGauge(collectPageCaptureGaugeInput({
      liveId: 'twvod:2940252213',
      shownSeatCount: 1,
      headerCount: 1,
    }, wrap));
    expect(g.faces.captured).toBe(1);
    expect(g.headcount.header).toBe(1);
    expect(g.headcount.capturedAuthors).toBe(1);
    expect(g.headcount.drop).toBe('一致');
  });

  it('動画の席診断が遅れても、見出しは取れた投稿者と同じ人数にする', () => {
    const wrap = {
      card: {
        kind: 'video',
        videoId: 'twvod:2940252213',
        behavior: {
          platform: 'twitch',
          contentKind: 'video',
          rows: [
            { id: 'tw:a', name: 'A', comments: [{ text: 'hi' }] },
            { id: 'tw:b', name: 'B', comments: [{ text: 'yo' }] },
            { id: 'tw:c', name: 'C', comments: [{ text: 'ok' }] },
            { id: 'tw:d', name: 'D', comments: [{ text: 'hey' }] },
          ],
        },
      },
    };
    const g = buildPageCaptureGauge(collectPageCaptureGaugeInput({
      liveId: 'twvod:2940252213',
      shownSeatCount: 1,
      headerCount: 1,
      venueSeatsDiag: { liveId: 'twvod:2940252213', contentKind: 'video', participantCount: 1, seatsShown: 1 },
    }, wrap));
    expect(g.faces.captured).toBe(4);
    expect(g.headcount.header).toBe(4);
    expect(g.headcount.capturedAuthors).toBe(4);
    expect(g.headcount.drop).toBe('一致');
  });

  it('別配信の会場診断は使わず、顔の出ているは未計測', () => {
    const input = collectPageCaptureGaugeInput({
      platform: 'twitch',
      liveId: 'tw.now',
      snapshot: { platform: 'twitch', contentKind: 'live' },
      venueSeatsDiag: { liveId: 'tw.old', contentKind: 'live', participantCount: 96, seatsShown: 96 },
    });
    expect(input.faces.shown).toBe(null);
    expect(input.headerCount).toBe(null);
  });
});

describe('countYtCommentPageSignals', () => {
  it('本文が空のスレッドと入ったスレッドを区別する', () => {
    document.body.innerHTML = `
      <ytd-comment-thread-renderer>
        <ytd-comment-view-model>
          <yt-formatted-string id="author-text">@alpha</yt-formatted-string>
          <yt-attributed-string id="content-text"></yt-attributed-string>
          <span id="vote-count-middle"></span>
        </ytd-comment-view-model>
      </ytd-comment-thread-renderer>
      <ytd-comment-thread-renderer>
        <ytd-comment-view-model>
          <yt-formatted-string id="author-text">@beta</yt-formatted-string>
          <yt-attributed-string id="content-text">最高でした</yt-attributed-string>
          <span id="vote-count-middle">12</span>
        </ytd-comment-view-model>
      </ytd-comment-thread-renderer>`;
    const s = countYtCommentPageSignals(document);
    expect(s.faces).toBe(2);
    expect(s.texts).toBe(1);
    expect(s.likes).toBe(1);
    expect(s.authorKeys).toEqual(['alpha', 'beta']);
  });

  it('金額の無いギフトのプレースホルダは数えない', () => {
    expect(hasGiftAmountText('')).toBe(false);
    expect(hasGiftAmountText('¥0')).toBe(false);
    expect(hasGiftAmountText('￥1,200')).toBe(true);
    document.body.innerHTML = `
      <ytd-comment-thread-renderer>
        <ytd-comment-view-model>
          <yt-formatted-string id="author-text">@alpha</yt-formatted-string>
          <yt-attributed-string id="content-text">普通のコメント</yt-attributed-string>
          <span id="comment-chip-price"></span>
          <span id="paid-comment-chip" hidden>￥500</span>
        </ytd-comment-view-model>
      </ytd-comment-thread-renderer>
      <ytd-comment-thread-renderer>
        <ytd-comment-view-model>
          <yt-formatted-string id="author-text">@beta</yt-formatted-string>
          <yt-attributed-string id="content-text">スパチャです</yt-attributed-string>
          <span id="paid-comment-chip" aria-label="スーパーチャット ￥1,200">￥1,200</span>
        </ytd-comment-view-model>
      </ytd-comment-thread-renderer>`;
    const s = countYtCommentPageSignals(document);
    expect(s.gifts).toBe(1);
  });

  it('#paid-comment-chip の中の #comment-chip-price はコメント1件として数える', () => {
    document.body.innerHTML = `
      <ytd-comment-thread-renderer>
        <ytd-comment-view-model>
          <a id="author-text" href="/channel/UCaaaaaaaaaaaaaaaaaaaaaa">花子</a>
          <yt-attributed-string id="content-text">スパチャです</yt-attributed-string>
          <div id="paid-comment-chip" aria-label="スーパーチャット ￥1,200">
            <span id="comment-chip-price">￥1,200</span>
          </div>
        </ytd-comment-view-model>
      </ytd-comment-thread-renderer>`;
    const s = countYtCommentPageSignals(document);
    expect(s.gifts).toBe(1);
    expect(s.authorIds).toEqual([{ kind: 'uc', value: 'UCaaaaaaaaaaaaaaaaaaaaaa' }]);
  });
});


  it('liveId だけでも、同じ動画のカードがあれば通常動画として扱う(ライブと決めない)', () => {
    const wrap = {
      videoId: 'CKcv9q8A30A',
      card: {
        kind: 'video',
        behavior: {
          platform: 'youtube',
          contentKind: 'video',
          rows: [
            { id: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: '@a', comments: [{ text: '最高', likeCount: 3 }] },
          ],
        },
      },
      pageSignals: { faces: 1, texts: 1, replies: 0, likes: 1, gifts: 0, authorIds: [{ kind: 'uc', value: 'UCaaaaaaaaaaaaaaaaaaaaaa' }] },
    };
    const input = collectPageCaptureGaugeInput({
      liveId: 'CKcv9q8A30A',
      shownSeatCount: 1,
      headerCount: 1,
      shownSentiments: { positive: 1, negative: 0, neutral: 0 },
    }, wrap);
    expect(input.contentKind).toBe('video');
    const g = buildPageCaptureGauge(input);
    expect(g.verdict).toMatch(/通常動画|そろっています/);
    expect(g.reply.drop).not.toContain('このサービスのコメントに返信は無い');
    expect(g.likes.drop).not.toContain('👍は無い');
    expect(g.order.label).toBe('同じ');
  });

describe('selectPageCaptureCard / sig', () => {
  const yt = { videoId: 'CKcv9q8A30A', card: { kind: 'video', videoId: 'CKcv9q8A30A', behavior: { platform: 'youtube', contentKind: 'video' } } };
  const nico = { videoId: 'sm1', card: { kind: 'video', behavior: { platform: 'niconico', contentKind: 'video' } } };

  it('今のサービス・動画と違うカードは使わない。ライブでは動画カードを使わない', () => {
    expect(selectPageCaptureCard({ youtube: yt, niconico: nico }, { snapshot: { platform: 'twitch', contentKind: 'live', liveId: 'tw.x' } })).toBeNull();
    expect(selectPageCaptureCard({ youtube: yt }, { snapshot: { platform: 'youtube', contentKind: 'video', videoId: 'otherVid999' } })).toBeNull();
    expect(selectPageCaptureCard({ youtube: yt }, { liveId: 'CKcv9q8A30A', snapshot: { platform: 'youtube', contentKind: 'video' } })).toBe(yt);
    expect(selectPageCaptureCard({ youtube: yt }, { liveId: 'CKcv9q8A30A' })).toBe(yt);
    const pseudo = computePseudoLvForVideoId('CKcv9q8A30A');
    expect(watchIdsMatch(pseudo, 'CKcv9q8A30A')).toBe(true);
    expect(selectPageCaptureCard({ youtube: yt }, { liveId: pseudo, snapshot: { platform: 'youtube' } })).toBe(yt);

    expect(selectPageCaptureCard({ youtube: yt }, { liveId: 'CKcv9q8A30A', snapshot: { platform: 'youtube', contentKind: 'live', liveId: 'CKcv9q8A30A' } })).toBe(yt);
    expect(selectPageCaptureCard({ youtube: yt }, { liveId: 'CKcv9q8A30A', snapshot: { platform: 'youtube', contentKind: 'live' } }, { liveId: 'CKcv9q8A30A', contentKind: 'live' })).toBeNull();
    expect(pageCaptureSubjectKey({ snapshot: { platform: 'youtube', contentKind: 'video', videoId: 'CKcv9q8A30A' } })).toBe('youtube|video|CKcv9q8A30A');
  });

  it('表示するすべての欄が sig に入る(内訳の文言だけ変わっても描き直す)', () => {
    const base = {
      platform: 'youtube', contentKind: 'video',
      faces: { page: 2, captured: 2, shown: 2 },
      text: { page: 2, captured: 2, shown: 2 },
      reply: { page: 0, captured: 0, shown: 0 },
      likes: { page: 0, captured: 0, shown: 0 },
      gifts: { page: 0, captured: 0, shown: 0 },
      orderKeys: { page: ['uc:a', 'uc:b'], shown: ['uc:a', 'uc:b'] },
      sentiment: { positive: 1, negative: 0, neutral: 1 },
      headerCount: 2, capturedAuthors: 2,
    };
    const a = buildPageCaptureGauge(base);
    const b = buildPageCaptureGauge({ ...base, sentiment: { positive: 2, negative: 0, neutral: 0 } });
    expect(a.sig).not.toBe(b.sig);
    expect(a.sentiment.drop).toContain('前向き 1');
    expect(b.sentiment.drop).toContain('前向き 2');
  });
});

describe('公式指標の行', () => {
  it('ニコ動の動画は高評価とマイリストを出し、ハイプポイントは無いと書く。ライブには出さない', () => {
    const nico = collectPageCaptureGaugeInput({
      snapshot: { platform: 'niconico', contentKind: 'video', videoId: 'sm9' },
    }, {
      videoId: 'sm9',
      card: {
        kind: 'video',
        platform: 'niconico',
        videoId: 'sm9',
        viewCount: 23142299,
        facts: { likes: 46515, bookmarks: 183280, commentTotal: 5704936 },
        behavior: { platform: 'niconico', contentKind: 'video' },
      },
    });
    const g = buildPageCaptureGauge(nico);
    expect(g.officialLikes.page).toBe(46515);
    expect(g.officialBookmarks.page).toBe(183280);
    expect(g.officialHype.drop).toContain('このサービスにハイプポイントは無い');
    const html = pageCaptureGaugeInnerHtml(g);
    expect(html).toContain('高評価');
    expect(html).toContain('46515');
    expect(html).toContain('マイリスト');
    expect(html).toContain('183280');
    const live = buildPageCaptureGauge(collectPageCaptureGaugeInput({
      snapshot: { platform: 'niconico', contentKind: 'live', liveId: 'lv1' },
    }));
    expect(live.officialLikes).toBeUndefined();
    expect(live.officialBookmarks).toBeUndefined();
    expect(live.officialHype).toBeUndefined();
  });
});


it('公式のいいねの行は、ページと同じ呼び方にする', () => {
  const html = (/** @type {string} */ platform) => pageCaptureGaugeInnerHtml(buildPageCaptureGauge({ platform, contentKind: 'video', officialLikes: { page: 12, captured: 12, shown: 12 } }));
  expect(html('instagram')).toContain('<td>いいね</td>');
  expect(html('youtube')).toContain('<td>高評価</td>');
});
