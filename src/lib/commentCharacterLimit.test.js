// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  paintCommentCharacterCounter,
  readOfficialCommentMaxLength,
  resolveCommentCharacterLimit,
} from './commentCharacterLimit.js';

describe('comment character limits', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('official comment maxlength takes precedence over the platform fallback', () => {
    document.body.innerHTML = '<textarea placeholder="コメントを入力" maxlength="69"></textarea>';
    expect(resolveCommentCharacterLimit(document, 'youtube')).toBe(69);
  });

  it('reads named service limits from data attributes and contenteditable fields', () => {
    document.body.innerHTML = '<div role="textbox" aria-label="Live chat message" data-max-length="123" contenteditable="true"></div>';
    expect(readOfficialCommentMaxLength(document)).toBe(123);
  });

  it('uses only established platform defaults and does not infer a cap from unrelated fields', () => {
    document.body.innerHTML = '<input name="search" maxlength="16">';
    expect(resolveCommentCharacterLimit(document, 'niconico')).toBe(75);
    expect(resolveCommentCharacterLimit(document, 'twitcasting')).toBe(140);
    expect(resolveCommentCharacterLimit(document, 'youtube')).toBe(200);
    expect(resolveCommentCharacterLimit(document, 'twitch')).toBe(500);
    expect(resolveCommentCharacterLimit(document, 'unknown')).toBeNull();
    expect(resolveCommentCharacterLimit(document, 'kick')).toBeNull();
  });

  it('uses the official maxlength for all supported platforms when the field exposes it', () => {
    const platforms = ['niconico', 'youtube', 'twitch', 'kick', 'twitcasting', 'whowatch', 'showroom', 'mixch', 'tiktok', 'abema'];
    for (const platform of platforms) {
      document.body.innerHTML = '<textarea name="chat-message" maxlength="87"></textarea>';
      expect(resolveCommentCharacterLimit(document, platform), platform).toBe(87);
    }
  });

  it('updates and hides the remaining-character display without inventing a limit', () => {
    const input = document.createElement('textarea');
    input.maxLength = 75;
    const counter = document.createElement('output');
    paintCommentCharacterCounter(input, counter);
    expect(counter.textContent).toBe('残り 75');
    input.value = 'hello';
    paintCommentCharacterCounter(input, counter);
    expect(counter.textContent).toBe('残り 70');
    input.value = 'helloo';
    paintCommentCharacterCounter(input, counter);
    expect(counter.textContent).toBe('残り 69');
    paintCommentCharacterCounter(input, counter, null);
    expect(counter.hidden).toBe(true);
    expect(counter.textContent).toBe('');
  });
});
