import { describe, it, expect, vi } from 'vitest';
import { Window } from 'happy-dom';
import { videoRecordedCommentId, mergeVideoRecordedRows, accumulatedVideoCard, createVideoRecordedCardStore, videoRecordedCardKey } from './videoRecordedCard.js';
import { createVideoBoardArchiveHydrator } from './videoBoardArchiveHydrate.js';
import { buildVideoVenueGridModel } from '../videoVenueGrid.js';
import { readVodWatchDom } from './vodCommentsFromDom.js';
import { videoTopStatsModel } from './videoTopStats.js';
import { vodCommentsInPageOrder } from './videoWatchCard.js';
const wrap = (videoId = 'twvod:2942148710', platform = 'twitch') => ({ videoId, card: { videoId, kind: 'video', platform } });
const rows = (start, end) => Array.from({ length: end - start }, (_, i) => {
  const n = start + i, text = `synthetic ${n}`;
  return { id: videoRecordedCommentId({ officialId: `fixture:${n}` }), channelId: `person${n}`, name: `person${n}`, text, recordedAt: n + 1 };
});
describe('動画共通の累積記録', () => {
  it('55→33→60 のDOM観測でも、固有の記録は55→55→60', () => {
    let all = [];
    const counts = [];
    for (const incoming of [rows(0,55),rows(22,55),rows(0,60),[],rows(0,60)]) {
      all = mergeVideoRecordedRows(all,incoming); counts.push(all.length);
    }
    expect(counts).toEqual([55,55,60,60,60]);
  });
  it('同じ本文でも公式IDが違えば別、再読み取りは同じ', () => {
    const a = { ...rows(0,1)[0], text:'same' }, b = { ...rows(1,2)[0], text:'same' };
    expect(mergeVideoRecordedRows([a],[a,b,b])).toHaveLength(2);
  });
  it('時刻が違う連投は別・同文同時刻の識別不能な観測は二重にしない', () => {
    const a=videoRecordedCommentId({author:'a',time:'1:00',text:'same'});
    expect(a).toBe(videoRecordedCommentId({author:'a',time:'1:00',text:'same'}));
    expect(a).not.toBe(videoRecordedCommentId({author:'a',time:'1:01',text:'same'}));
  });
  it('Twitch DOMの位置が変わっても同じコメントID・同じ人の9件目以降も保存の材料', async () => {
    const w = new Window();
    const render = (start) => { w.document.body.innerHTML = Array.from({length:55-start},(_,i)=>{const n=start+i;return `<div class="vod-message"><span class="vod-message__header">0:${String(n).padStart(2,'0')}</span><span class="chat-author__display-name" data-a-user="fixture">fixture</span><span class="video-chat__message">synthetic ${n}</span></div>`;}).join('');return vodCommentsInPageOrder(readVodWatchDom(w.document,{platform:'twitch'}).authors); };
    const first=render(0), second=render(22);
    expect(first).toHaveLength(55); expect(second).toHaveLength(33);
    const ids=new Set(first.map(r=>r.commentId));
    expect(second.every(r=>ids.has(r.commentId))).toBe(true);
    await w.happyDOM.close();
  });
  it.each([['twitch','twvod:2942148710'],['kick','kkvod:example:12345'],['twitcasting','tcvod:12345'],['niconico','sm9'],['youtube','abcdefghijk']])('%sでも共通の保存・表示モデル', (platform, videoId) => {
    const w=wrap(videoId,platform); const card=accumulatedVideoCard(null,w.card,rows(0,120),videoRecordedCardKey(w));
    expect(card.readComments).toBe(120);expect(videoTopStatsModel(card).recorded).toBe(120);
    expect(card.behavior.rows).toHaveLength(80);expect(card.rosterCount).toBe(120);
  });
  it('会場は80人・従来の200行を超えて全員を復元する（#798）', async () => {
    const all=rows(0,250);const w=wrap();w.card=accumulatedVideoCard(null,w.card,all,videoRecordedCardKey(w));
    const hydrate=createVideoBoardArchiveHydrator({readArchive:async()=>all});
    const board=await hydrate(w,c=>c.behavior);
    expect(board.rows).toHaveLength(250);expect(board.commentsTotal).toBe(250);
    expect(buildVideoVenueGridModel(board).bands.flatMap(b=>b.seats)).toHaveLength(120); // #798 の初回描画ぶん
    expect(buildVideoVenueGridModel(board, { maxSeats: 250 }).bands.flatMap(b=>b.seats)).toHaveLength(250); // スクロールで全員へ進める
  });
  it('旧版のDOM位置IDの控えを新しい身元へ引き継ぎ、同じ本文を重複させない', () => {
    const a=rows(0,1)[0];const legacy={...a,id:'old-seq-30'};
    const all=mergeVideoRecordedRows([legacy,{...legacy,id:'old-seq-2'}],[a]);
    expect(all).toHaveLength(1);expect(all[0].id).toBe(a.id);
  });
  it('前の版の Kick 録画の [emote:…] 入りの控えは、読み直した行と1件にまとまる', () => {
    const row = (text) => ({ id: videoRecordedCommentId({ author: 'kk:@a', time: '00:12', text }), channelId: 'kk:@a', replayTimeText: '00:12', text });
    const all = mergeVideoRecordedRows([row('[emote:37226:KEKW] わこつ')], [row('KEKW わこつ')]);
    expect(all.map((r) => r.text)).toEqual(['KEKW わこつ']);
  });
  it('既存の題・未取得の公式値を空にしない', () => {
    const w=wrap();const c=accumulatedVideoCard({...w.card,title:'known',viewCount:12,facts:{commentTotal:4}}, {...w.card,title:'',viewCount:null,facts:{commentTotal:null}},[],videoRecordedCardKey(w));
    expect(c.title).toBe('known');expect(c.viewCount).toBe(12);expect(c.facts.commentTotal).toBe(4);
  });
  it('遅い書込み・重複要求を直列化し、保存が失敗したら公開せず次回復旧', async () => {
    const db=new Map(), publish=vi.fn();let fail=true;
    const deps={load:async k=>db.get(k)||{rows:[]},save:async(k,v)=>{await Promise.resolve();if(fail){fail=false;throw new Error('quota');}db.set(k,v);},publish};
    const store=createVideoRecordedCardStore(deps);const w=wrap();
    await expect(store(w,rows(0,55))).rejects.toThrow('quota');expect(publish).not.toHaveBeenCalled();
    const counts=await Promise.all([store(w,rows(0,55)),store(w,rows(22,55)),store(w,rows(0,60))]);
    expect(counts.map(c=>c.count)).toEqual([55,55,60]);
    const restarted=createVideoRecordedCardStore(deps);expect((await restarted(w,rows(0,30))).count).toBe(60);
    expect((await restarted(wrap('twvod:2946030685'),rows(0,2))).count).toBe(2);
  });
  it('前の記録を読めなかった回の行も、次に保存するときに足す', async () => {
    let fail = true;
    const save = vi.fn(async () => {});
    const store = createVideoRecordedCardStore({
      load: async () => { if (fail) { fail = false; throw new Error('blocked'); } return { rows: [] }; },
      save, publish: async () => {},
    });
    await expect(store(wrap(), rows(0, 5))).rejects.toThrow('blocked');
    expect(save).not.toHaveBeenCalled();
    expect((await store(wrap(), rows(5, 8))).count).toBe(8);
  });
});
