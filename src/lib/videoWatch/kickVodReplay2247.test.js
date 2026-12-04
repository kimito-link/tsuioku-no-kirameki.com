// v0.1.2247: Kick 録画の「Chat Replay」の投稿者を読む(実機 sirgime/01a20e11-… で alnasty・BotRix を確認)。
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { readVodWatchDom } from './vodCommentsFromDom.js';

const row = (i, name, color = 'rgb(222, 178, 255)') =>
  `<div data-index="${i}" class="absolute inset-x-0 top-0"><div class="group relative px-2"><div class="w-full min-w-0 shrink-0"><div class="inline-flex max-w-full flex-nowrap">` +
  `<span class="text-xs">00:1${i}</span><div class="inline-flex min-w-0 flex-nowrap items-baseline"><div class="flex items-center gap-1 self-center pr-1"><div data-state="closed"><img alt="KICK Founder 22" src="https://ext.cdn.kick.com/chat/badges/x.png"></div></div>` +
  `<button class="inline font-bold truncate" title="${name}" data-prevent-expand="true" style="color: ${color};">${name}</button></div><span>: hello</span></div></div></div></div>`;

describe('Kick 録画の Chat Replay (0.1.2247)', () => {
  it('#chatroom-messages の行から投稿者を読み、ライブと同じ kk:@slug で区別する', () => {
    const win = new Window({ url: 'https://kick.com/sirgime/videos/01a20e11-4ea8-7eba-b3ef-a132654bb4bf' });
    win.document.body.innerHTML = `<div id="chatroom-messages" data-testid="chatroom-messages"><div class="no-scrollbar relative">${row(0, 'alnasty')}${row(1, 'BotRix')}${row(2, 'alnasty')}</div></div>`;
    const r = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'kick' });
    expect(r.authors.map((a) => a.id).sort()).toEqual(['kk:@alnasty', 'kk:@botrix']);
    expect(r.authors.find((a) => a.id === 'kk:@alnasty')?.commentCount).toBe(2);
    expect(r.commentsFound).toBe(true);
    win.close();
  });

  it('Chat Replay が無いページ(年齢確認の壁だけ等)は 0 人のまま', () => {
    const win = new Window({ url: 'https://kick.com/sirgime/videos/x' });
    win.document.body.innerHTML = '<div>This content is for mature viewers only.</div>';
    const r = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'kick' });
    expect(r.authors).toEqual([]);
    expect(r.commentsFound).toBe(false);
    win.close();
  });
});

describe('v0.1.2375: Kick 録画の種(5 秒の窓ずつ読んだコメント)を DOM と重ねずに足す', () => {
  const line = (i, name, time, body) =>
    `<div data-index="${i}"><div class="inline-flex"><span class="whitespace-nowrap">${time}</span>` +
    `<button class="inline font-bold truncate" title="${name}" data-prevent-expand="true">${name}</button><span class="font-normal">${body}</span></div></div>`;
  const seedRow = (id, slug, sec, text) => ({ commentId: id, slug, name: slug, avatarUrl: '', text, offsetSec: sec, createdAtMs: 0 });
  it('同じ人・同じ本文・2 秒以内は 1 件。DOM にだけある行と種にだけある人は足す。種の行は DOM の時刻の文字で id を固定する', async () => {
    const { mergeKickVodSeedRows } = await import('./vodCommentsFromDom.js');
    const win = new Window({ url: 'https://kick.com/sirgime/videos/01a20e11-4ea8-7eba-b3ef-a132654bb4bf' });
    win.document.body.innerHTML = `<div id="chatroom-messages">${line(0, 'alnasty', '00:10', 'hello')}${line(1, 'BotRix', '00:20', 'gg')}</div>`;
    const seed = [seedRow('a', 'alnasty', 11, 'hello'), seedRow('b', 'early-bird', 2, 'first'), seedRow('c', 'alnasty', 90, 'again')];
    const r = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'kick' }, { kkSeedRows: seed });
    const ids = r.authors.map((a) => a.id).sort();
    expect(ids).toEqual(['kk:@alnasty', 'kk:@botrix', 'kk:@early-bird']);
    expect(r.authors.find((a) => a.id === 'kk:@alnasty')?.commentCount).toBe(2); // hello(重なり)+ again
    expect(seed[0].timeText).toBe('00:10');
    // DOM が流れて消えたあとも、同じコメントの id は変わらない
    const before = r.authors.find((a) => a.id === 'kk:@alnasty')?.comments?.map((c) => c.id).sort();
    win.document.body.innerHTML = '<div id="chatroom-messages"></div>';
    const r2 = readVodWatchDom(/** @type {any} */ (win.document), { platform: 'kick' }, { kkSeedRows: seed });
    expect(r2.authors.find((a) => a.id === 'kk:@alnasty')?.comments?.map((c) => c.id).sort()).toEqual(before);
    // 種が無ければ今までどおり DOM だけ
    expect(mergeKickVodSeedRows([], undefined)).toEqual([]);
    win.close();
  });
});
