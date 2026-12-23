import { describe, expect, it } from 'vitest';
import { excludeBroadcasterFromCommentEntries } from './excludeBroadcasterFromCommentEntries.js';
import { stripViewerAvatarContamination } from './viewerAvatarContaminationStrip.js';

const ME = 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/404/4046119.jpg';
const snap = { viewerUserId: '4046119', viewerAvatarUrl: ME, broadcasterUserId: '999' };
const notOwn = () => false;

describe('stripViewerAvatarContamination', () => {
  it('ページの欄から送った自分のコメント(送信記録なし)の ID とサムネを残す', () => {
    const rows = [{ id: 'a', userId: '4046119', avatarUrl: ME, text: '確かに' }];
    const { next, patched } = stripViewerAvatarContamination(rows, snap, notOwn);
    expect(patched).toBe(0);
    expect(next[0]).toBe(rows[0]);
  });

  it('他人の行に付いた自分のサムネだけを外す', () => {
    const rows = [{ id: 'b', userId: '123456', avatarUrl: ME }];
    const { next, patched } = stripViewerAvatarContamination(rows, snap, notOwn);
    expect(patched).toBe(1);
    expect(next[0].userId).toBe('123456');
    expect(next[0].avatarUrl).toBeUndefined();
  });

  it('配信者として見ているときは、自分のサムネ付きの自分の ID を従来どおり外す', () => {
    const bSnap = { viewerUserId: '4046119', viewerAvatarUrl: ME, broadcasterUserId: '4046119' };
    const rows = [
      { id: 'c', userId: '4046119', avatarUrl: ME },
      { id: 'd', userId: '4046119' }
    ];
    const { next } = stripViewerAvatarContamination(rows, bSnap, notOwn);
    expect(next[0].userId).toBeUndefined();
    expect(next[1].userId).toBe('4046119');
  });

  it('送信記録と結びついた行は配信者として見ていても残す', () => {
    const bSnap = { viewerUserId: '4046119', viewerAvatarUrl: ME, broadcasterUserId: '4046119' };
    const rows = [{ id: 'e', userId: '4046119', avatarUrl: ME }];
    const { patched } = stripViewerAvatarContamination(rows, bSnap, () => true);
    expect(patched).toBe(0);
  });

  it('他人の配信で、配信者の行の ID を残し、一覧から ID で外せる', () => {
    const rows = [{ id: 'f', userId: '999' }, { id: 'g', userId: '123456' }];
    const { next, patched } = stripViewerAvatarContamination(rows, snap, notOwn);
    expect(patched).toBe(0);
    expect(excludeBroadcasterFromCommentEntries(next, '999')).toEqual([rows[1]]);
  });
});
