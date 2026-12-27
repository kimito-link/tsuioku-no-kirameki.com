// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { applyVideoComposeLimit, applyVideoComposeMark, VIDEO_COMPOSE_ATTR } from './videoPanelCompose.js';

it('公式にコメント欄がある動画だけ、横の欄の発言欄を出す', () => {
  const shown = ['youtube', 'niconico', 'tiktok', 'instagram', 'twitch', 'kick', 'abema', ''].filter((service) => {
    applyVideoComposeMark(document, service);
    return document.documentElement.hasAttribute(VIDEO_COMPOSE_ATTR);
  });
  expect(shown).toEqual(['youtube', 'niconico', 'tiktok', 'instagram']);
});

it('75文字までなのはニコニコ動画だけ。ライブへ戻ると元の上限に戻る', () => {
  const input = document.createElement('textarea');
  input.maxLength = 75;
  applyVideoComposeLimit(input, 'instagram');
  expect(input.hasAttribute('maxlength')).toBe(false);
  applyVideoComposeLimit(input, 'niconico');
  expect(input.maxLength).toBe(75);
  applyVideoComposeLimit(input, 'youtube');
  applyVideoComposeLimit(input, '');
  expect(input.maxLength).toBe(75);
  expect(input.getAttribute('aria-label')).toBe('コメント本文（75文字まで）');
});
