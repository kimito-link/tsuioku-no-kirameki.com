import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { videoRecordedCommentId } from './videoRecordedCard.js';
import { vodWatchPageFromUrl } from './vodWatchUrl.js';
const bag = {};
let failPublish = false;
beforeEach(() => {
  vi.resetModules(); globalThis.indexedDB = new IDBFactory(); globalThis.IDBKeyRange = IDBKeyRange;
  for (const k of Object.keys(bag)) delete bag[k]; failPublish = false;
  globalThis.chrome = { storage: { local: {
    get: async k => ({ [k]: bag[k] }),
    set: async v => { if (failPublish) { failPublish=false;throw new Error('storage failure'); } Object.assign(bag,v); },
  } } };
});
const rows = (a,b) => Array.from({length:b-a},(_,i)=>({id:videoRecordedCommentId({officialId:`fixture:${a+i}`}),channelId:`p${a+i}`,name:`p${a+i}`,text:`synthetic ${a+i}`,recordedAt:a+i+1}));
async function input(url, list) {
  const p=vodWatchPageFromUrl(url);const {storeVideoRecordedCard}=await import('../../../extension-youtube/src/videoRecordedCardStore.js');
  const result=await storeVideoRecordedCard({wrap:{videoId:p.pageKey,card:{videoId:p.pageKey,platform:p.platform,kind:'video'}},rows:list},{url});
  return {result,card:bag.nls_vod_video_watch_card_v1.card};
}
describe('動画共通の永続書込み（実IDBアダプタ）',()=>{
  const url='https://www.twitch.tv/videos/2942148710';
  it('55→33と再起動で55を維持し、次の5件だけ足す',async()=>{
    expect((await input(url,rows(0,55))).result.count).toBe(55);
    expect((await input(url,rows(22,55))).result.count).toBe(55);
    vi.resetModules();
    expect((await input(url,rows(22,60))).result.count).toBe(60);
    const {readVideoCommentArchive}=await import('../../../extension-youtube/src/ytVideoCommentArchive.js');
    const card=bag.nls_vod_video_watch_card_v1.card;
    expect(await readVideoCommentArchive(card.recordKey)).toHaveLength(60);
    expect(await readVideoCommentArchive(card.recordKey.replace(/^vrec:/,'vc:'))).toHaveLength(60);
  }, 15000); // 初回の動的importとIDB再起動も含むI/O試験の上限
  it('公開が失敗してもIDBは失われず、次回に正しい件数を公開',async()=>{
    failPublish=true;
    await expect(input(url,rows(0,55))).rejects.toThrow('storage failure');
    expect(bag.nls_vod_video_watch_card_v1).toBeUndefined();
    vi.resetModules();
    expect((await input(url,rows(22,55))).card.readComments).toBe(55);
  });
  it('Twitchとツイキャスで同じ保存口を使い、別動画の件数を混ぜない',async()=>{
    await input(url,rows(0,55));
    expect((await input('https://twitcasting.tv/fixture/movie/843232645',rows(0,3))).result.count).toBe(3);
    expect((await input(url,rows(0,2))).result.count).toBe(55);
  });
  it('上限付き控えの削減は累積記録を消さない',async()=>{
    const {card}=await input(url,rows(0,55));
    const arc=await import('../../../extension-youtube/src/ytVideoCommentArchive.js');
    await arc.queueVideoCommentArchive('vc:sm1',rows(0,5).map(r=>({...r,commentId:r.id})),{cap:3,target:2});
    expect(await arc.readVideoCommentArchive(card.recordKey)).toHaveLength(55);
  });
  it('同じ動画の同時要求を保存後に公開し、会場へ250人全員を戻す',async()=>{
    const {store}=await import('../../../extension-youtube/src/videoRecordedCardStore.js');
    const p=vodWatchPageFromUrl(url);const w={videoId:p.pageKey,card:{videoId:p.pageKey,kind:'video',platform:p.platform}};
    expect((await Promise.all([store(w,rows(0,250)),store(w,rows(50,100))])).map(x=>x.count)).toEqual([250,250]);
    const card=bag.nls_vod_video_watch_card_v1.card;
    expect(card.behavior.rows).toHaveLength(80);expect(card.readComments).toBe(250);
    const {createVideoBoardArchiveHydrator}=await import('./videoBoardArchiveHydrate.js');
    const {readVideoCommentArchive}=await import('../../../extension-youtube/src/ytVideoCommentArchive.js');
    const hydrate=createVideoBoardArchiveHydrator({readArchive:readVideoCommentArchive});
    const board=await hydrate({card},c=>c.behavior);
    expect(board.rows).toHaveLength(250);
  });
  it('旧版の同じ投稿者・本文の控えを引き継ぎ、再起動後に復活・二重化させない',async()=>{
    const idb=await import('../../../extension-youtube/src/ytIdbStore.js');
    const arc=await import('./videoCommentArchive.js');
    const p=vodWatchPageFromUrl(url);const w={videoId:p.pageKey,card:{videoId:p.pageKey,kind:'video',platform:p.platform}};
    const old=rows(0,2).map((r,i)=>({...r,id:`old:${i}`}));
    await idb.appendYtStreamCommentsIdb(arc.videoWatchCardArchiveKey(w.card,w),old);
    expect((await input(url,rows(0,1))).result.count).toBe(2);
    vi.resetModules();
    expect((await input(url,rows(0,2))).result.count).toBe(2);
    vi.resetModules();
    expect((await input(url,rows(0,2))).result.count).toBe(2);
  });
  it('IDBとカードを消した後、メモリから削除済みの記録を復活させない',async()=>{
    await input(url,rows(0,55));
    const {openYtCommentsDb}=await import('../../../extension-youtube/src/ytIdbStore.js');
    const db=await openYtCommentsDb();
    await new Promise((resolve,reject)=>{const tx=db.transaction('comments','readwrite');tx.objectStore('comments').clear();tx.oncomplete=resolve;tx.onerror=reject;});
    for(const k of Object.keys(bag))delete bag[k];
    expect((await input(url,rows(0,2))).result.count).toBe(2);
  });
  it('別動画へ遷移した後の公開を見送り、保存された動画の記録は読み戻せる',async()=>{
    let calls=0;
    chrome.tabs={get:async()=>({url:++calls===1?url:'https://www.twitch.tv/videos/2946030685'})};
    const {storeVideoRecordedCard,readVideoRecordedCard}=await import('../../../extension-youtube/src/videoRecordedCardStore.js');
    const p=vodWatchPageFromUrl(url);const w={videoId:p.pageKey,card:{videoId:p.pageKey,platform:p.platform,kind:'video'}};
    await storeVideoRecordedCard({wrap:w,rows:rows(0,55)},{url,tab:{id:1}});
    expect(bag.nls_vod_video_watch_card_v1).toBeUndefined();
    const {videoRecordedCardKey}=await import('./videoRecordedCard.js');
    expect((await readVideoRecordedCard(videoRecordedCardKey(w))).card.readComments).toBe(55);
  });

  it('v0.1.2375: 174人まで戻した後、次の版の読みが失敗/空でも会場は174人のまま。別の動画では捨てる',async()=>{
    const {store}=await import('../../../extension-youtube/src/videoRecordedCardStore.js');
    const p=vodWatchPageFromUrl(url);const w={videoId:p.pageKey,card:{videoId:p.pageKey,kind:'video',platform:p.platform}};
    await store(w,rows(0,174));
    const card=bag.nls_vod_video_watch_card_v1.card;
    expect(card.behavior.rows).toHaveLength(80);
    const {createVideoBoardArchiveHydrator}=await import('./videoBoardArchiveHydrate.js');
    const {readVideoCommentArchive}=await import('../../../extension-youtube/src/ytVideoCommentArchive.js');
    /** @type {'ok'|'fail'|'null'|'few'} */ let mode='ok';
    const readArchive=async(/** @type {string} */ k)=>{
      if(mode==='fail')throw new Error('read failed');
      if(mode==='null')return null;
      const all=await readVideoCommentArchive(k);
      return mode==='few'?(all||[]).slice(0,30):all;
    };
    const hydrate=createVideoBoardArchiveHydrator({readArchive});
    expect((await hydrate({card},c=>c.behavior)).rows).toHaveLength(174);
    let rev=Number(card.recordRevision)||0;
    for(const m of /** @type {const} */(['fail','null','few'])){
      mode=m;rev+=1;
      const next={...card,recordRevision:rev};
      expect((await hydrate({card:next},c=>c.behavior)).rows).toHaveLength(174);
    }
    // 別の動画(記録の鍵が違う)では前の動画の名簿を持ち越さない
    mode='null';
    const other={...card,videoId:'other',recordKey:'vrec:other',recordRevision:rev+1};
    expect((await hydrate({card:other},c=>c.behavior)).rows).toHaveLength(80);
  });
});
