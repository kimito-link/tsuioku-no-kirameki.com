import { describe, expect, it } from 'vitest';
import { anonymousIdenticonDataUrl } from '../anonymousIdenticon.js';
import { videoAuthorFaceInitial, videoAuthorLineHtml } from './videoReplyAuthor.js';
import { nicoVideoVenueInnerHtml } from '../niconico/nicoVideoVenueHtml.js';
import { classifyCommentEmotion } from '../commentEmotionHeatmap.js';

/** 片方だけのサロゲート(画面では「�」や □ に化ける)が混ざっているか */
const hasLoneSurrogate = (/** @type {string} */ s) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

/** 顔の <img> の絵(文字のまま) */
const faceSvg = (/** @type {string} */ html, /** @type {string} */ cls) => decodeURIComponent(html.match(new RegExp(`<img class="${cls}" src="([^"]*)"`))?.[1] || '');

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

  it('返信した人の1行: 顔の絵が無い「🍓いちご」さんの丸は「い」(「�」にならない)', () => {
    const html = videoAuthorLineHtml({ id: 'UCichigoAAAAAAAAAAAAAAAA', name: '🍓いちご', text: 'わかる', kind: 'viewer' }, 'youtube');
    expect(faceSvg(html, 'nl-reply-author__face')).toContain('>い</text>');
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
    expect(faceSvg(html, 'nl-reply-author__face')).toContain('>い</text>');
    expect(faceSvg(html, 'nlsb-nvv__face')).toContain('>さ</text>');
    expect(hasLoneSurrogate(html)).toBe(false);
  });

  it('返信した人の顔は、席・コメビュと同じ人の鍵で決まる', () => {
    const id = 'UCkanakoAAAAAAAAAAAAAAAA';
    const html = videoAuthorLineHtml({ id, name: 'かなこ' }, 'youtube');
    expect(html).toContain(anonymousIdenticonDataUrl(id).replace(/'/g, '&#39;'));
    expect(videoAuthorLineHtml({ id, name: 'かなこ', avatarUrl: 'https://yt3.ggpht.com/a' }, 'youtube')).toMatch(/data-face-on-error="\d+:か"/);
  });
});
