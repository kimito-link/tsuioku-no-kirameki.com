// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { findLatestChatItemByAuthor, openChatItemMenuForAuthor } from './ytChatModerationMenu.js';

const item = (id, name) => `<yt-live-chat-text-message-renderer id="${id}"><span id="author-name">${name}</span><yt-icon-button id="menu-button"><button></button></yt-icon-button></yt-live-chat-text-message-renderer>`;

describe('ytChatModerationMenu', () => {
  it('その名前のいちばん新しいコメントを選ぶ(@ と大文字小文字はそろえる)', () => {
    document.body.innerHTML = item('a', '@Bad') + item('b', '@good') + item('c', '@bad');
    expect(findLatestChatItemByAuthor(document, 'bad')?.id).toBe('c');
    expect(findLatestChatItemByAuthor(document, '@nobody')).toBe(null);
  });

  it('上の固定表示の同じ人ではなく、流れている一覧の方を選ぶ', () => {
    document.body.innerHTML = `<yt-live-chat-item-list-renderer><div id="items">${item('a', '@bad')}</div></yt-live-chat-item-list-renderer><div id="pinned">${item('p', '@bad')}</div>`;
    expect(findLatestChatItemByAuthor(document, '@bad')?.id).toBe('a');
  });

  it('見つからなければ理由を返し、何も押さない', async () => {
    document.body.innerHTML = item('a', '@good');
    const r = await openChatItemMenuForAuthor(document, '@bad', async () => {});
    expect(r).toEqual({ ok: false, reason: 'no-message' });
  });

  it('︙ を押す。メニューが出なければ no-menu', async () => {
    document.body.innerHTML = item('a', '@bad');
    let clicked = 0;
    document.querySelector('#menu-button button').addEventListener('click', () => { clicked += 1; });
    Element.prototype.scrollIntoView = () => {};
    const r = await openChatItemMenuForAuthor(document, '@bad', async () => {});
    expect(clicked).toBe(1);
    expect(r).toEqual({ ok: false, reason: 'no-menu' });
  });
});
