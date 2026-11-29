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
} from './pageCaptureGauge.js';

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
});

describe('describeOrderMatch', () => {
  it('同じ順なら同じ', () => {
    const d = describeOrderMatch({ page: ['a', 'b', 'c'], shown: ['a', 'b', 'c'] });
    expect(d).toMatchObject({ label: '同じ', tone: 'ok' });
  });
  it('新しい順に並べ替えていたら違う', () => {
    const d = describeOrderMatch({ page: ['old', 'mid', 'new'], shown: ['new', 'mid', 'old'] });
    expect(d).toMatchObject({ label: '違う', tone: 'warn' });
    expect(d.drop).toContain('コメント欄と違う');
  });
  it('@ の有無と大文字小文字が違っても同じ並びなら同じ', () => {
    expect(normalizeAuthorKey('@Mimi-mc3re')).toBe('mimi-mc3re');
    const d = describeOrderMatch({ page: ['@Mimi-mc3re', 'Myura2022-'], shown: ['mimi-mc3re', 'myura2022-'] });
    expect(d).toMatchObject({ label: '同じ', tone: 'ok' });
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
    expect(g.order.label).toBe('違う');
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
    expect(g.verdict).toContain('コメント欄と同じ並び');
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
      pageSignals: { faces: 3, texts: 2, replies: 1, likes: 2, gifts: 0, authorKeys: ['aaaaaaaaaaaaaaaaaaaaaa', 'bbbbbbbbbbbbbbbbbbbbbb', 'cccccccccccccccccccccc'] },
    };
    const input = collectPageCaptureGaugeInput({}, cardWrap);
    expect(input.faces).toEqual({ page: 3, captured: 3, shown: 2 });
    expect(input.text.captured).toBe(2);
    expect(input.reply.captured).toBe(1);
    expect(input.likes.captured).toBe(2);
    const blob = JSON.stringify(input);
    expect(blob).not.toContain('花子');
    expect(blob).not.toContain('次郎');
  });

  it('ライブは保存件数と一覧件数を顔の取れた/出ているに使う', () => {
    const input = collectPageCaptureGaugeInput({
      platform: 'twitch',
      liveId: 'tw.x.1',
      storageCount: 40,
      displayCount: 20,
      snapshot: { platform: 'twitch', contentKind: 'live' },
    });
    expect(input.contentKind).toBe('live');
    expect(input.faces.captured).toBe(40);
    expect(input.faces.shown).toBe(20);
  });

  it('ページの handle とカードの UC id+表示名が同じ並びなら、並びは同じ・気持ちと見出し人数も出る', () => {
    const wrap = {
      card: {
        kind: 'video',
        behavior: {
          platform: 'youtube',
          contentKind: 'video',
          rows: [
            { id: 'UCaaaaaaaaaaaaaaaaaaaaaa', name: '@Mimi-mc3re', comments: [{ text: '最高' }] },
            { id: 'UCbbbbbbbbbbbbbbbbbbbbbb', name: '@myura2022-', comments: [{ text: 'やる' }] },
          ],
        },
      },
      pageSignals: { faces: 2, texts: 2, replies: 0, likes: 0, gifts: 0, authorKeys: ['mimi-mc3re', 'myura2022-'] },
    };
    const input = collectPageCaptureGaugeInput({}, wrap);
    const g = buildPageCaptureGauge(input);
    expect(g.order.label).toBe('同じ');
    expect(g.sentiment.drop).toMatch(/前向き/);
    expect(g.headcount.header).toBe(2);
    expect(g.headcount.tone).toBe('ok');
    expect(g.gifts.drop).toContain('このページには無い');
    const blob = JSON.stringify(input);
    expect(blob).not.toContain('Mimi');
    expect(blob).not.toContain('myura');
    expect(blob).not.toContain('最高');
  });

  it('ライブは既存の保存件数・会場見出しを使い、比べられない並びは「このサービスには無い」', () => {
    const input = collectPageCaptureGaugeInput({
      platform: 'twitch',
      liveId: 'tw.x.1',
      storageCount: 370,
      displayCount: 96,
      snapshot: { platform: 'twitch', contentKind: 'live' },
      venueSeatsDiag: { participantCount: 96, seatsShown: 96 },
    });
    const g = buildPageCaptureGauge(input);
    expect(g.text.captured).toBe(370);
    expect(g.text.shown).toBe(96);
    expect(g.headcount.header).toBe(96);
    expect(g.headcount.tone).toBe('ok');
    expect(g.order.drop).toBe('このサービスには無い');
    expect(g.gifts.drop).toBe('このサービスには無い');
    expect(g.sentiment.drop).toBe('このサービスには無い');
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
});
