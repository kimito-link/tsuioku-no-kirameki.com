import { describe, expect, it } from 'vitest';
import { videoAuthorFaceInitial, videoAuthorLineHtml } from './videoReplyAuthor.js';
import { nicoVideoVenueInnerHtml } from '../niconico/nicoVideoVenueHtml.js';
import { classifyCommentEmotion } from '../commentEmotionHeatmap.js';

/** 片方だけのサロゲート(画面では「�」や □ に化ける)が混ざっているか */
const hasLoneSurrogate = (/** @type {string} */ s) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

describe('顔の絵が無いときの頭文字は、絵文字で始まる名前でも化けない', () => {
  it('頭文字: 絵文字・国旗・@ハンドル・空', () => {
    expect(videoAuthorFaceInitial('🍓いちご')).toBe('🍓');
    expect(videoAuthorFaceInitial('🇯🇵にっぽん')).toBe('🇯🇵');
    expect(videoAuthorFaceInitial('@𠮷野家すき')).toBe('𠮷');
    expect(videoAuthorFaceInitial('@romi_hoshino')).toBe('r');
    expect(videoAuthorFaceInitial('かなこ')).toBe('か');
    expect(videoAuthorFaceInitial('')).toBe('?');
    expect(videoAuthorFaceInitial('@')).toBe('?');
    expect(videoAuthorFaceInitial(undefined)).toBe('?');
  });

  it('返信した人の1行: 顔の絵が無い「🍓いちご」さんの丸は 🍓(「�」にならない)', () => {
    const html = videoAuthorLineHtml({ id: 'UCichigoAAAAAAAAAAAAAAAA', name: '🍓いちご', text: 'わかる', kind: 'viewer' }, 'youtube');
    const face = html.match(/<span class="nl-reply-author__face" aria-hidden="true">([^<]*)<\/span>/);
    expect(face?.[1]).toBe('🍓');
    expect(hasLoneSurrogate(html)).toBe(false);
  });

  it('横の欄の会場: 席の吹き出しの下の返信に顔の絵が無くても、頭文字が化けない', () => {
    const text = 'ここ好き';
    const venue = {
      seats: [{
        userId: 'UCseatAAAAAAAAAAAAAAAAAA', name: '🌸さくら', avatarUrl: '', text, timeLabel: '1時間前',
        emotion: classifyCommentEmotion(text), sentiment: 'positive',
        replies: [{ id: 'UCichigoAAAAAAAAAAAAAAAA', name: '🍓いちご', text: 'わかる', kind: 'viewer' }], replyCount: 1,
      }],
      seatCount: 1, hiddenCount: 0, mood: { summaryLabel: '' }, moodColors: [], topicsHtml: '',
    };
    const html = nicoVideoVenueInnerHtml(/** @type {any} */ (venue), 'youtube');
    expect(html).toContain('<span class="nl-reply-author__face" aria-hidden="true">🍓</span>');
    expect(hasLoneSurrogate(html)).toBe(false);
  });
});
