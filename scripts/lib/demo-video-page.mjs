// 見本の名前・本文・顔だけで作った動画ページ。LP とストアの画像を撮るスクリプトが使う。本物の YouTube にはつながない。
// コメントの DOM は fixtures の写しの名前・本文・顔を作り物に差し替える。
import fs from 'node:fs';

export const VID = 'kKl0E22tU78';
const tpl = fs.readFileSync('src/lib/youtube/fixtures/real-dom/kKl0E22tU78-thread-pinned-hikakin.slim.html', 'utf8');
const people = [['sora_iro','いつも楽しみにしてます！',120,true],['mochimochi','編集すごく見やすい',48,true],['hoshizora','2回目見に来ました',33,false],['yukidaruma','ここの所もっと聞きたい',21,false],['nekomaru','初見です、登録しました',15,false],['takenoko','BGM何ですか？',9,false],['mikan_x','おつかれさまです',4,false]];
const replies = [3,1,0,0,0,0,0];
const threads = people.map(([h,t,likes,heart], i) => {
  let s = tpl.split('HikakinTV').join(h).split('200万再生ありがとう').join(t).split('4597').join(String(likes));
  s = s.replace(/https:\/\/yt3\.ggpht\.com\/[^"\s]*/g, `https://yt3.ggpht.com/demo-${i}`);
  s = s.split('Ugw27FMYslim-puwlZl4AaABAg').join('UgwDemo' + i + 'AaABAg').split('54 件の返信').join(replies[i] + ' 件の返信');
  s = s.replace(/pinned-comment-badge/g, 'x-pin');
  if (!heart) s = s.replace(/creator-heart/g, 'x-heart');
  return s;
});
const player = { videoDetails: { videoId: VID, isLive: false, isLiveContent: false, viewCount: '12000', lengthSeconds: '754' }, microformat: { playerMicroformatRenderer: { likeCount: '345', publishDate: '2026-12-13T05:00:00-08:00' } } };
export const demoVideoPageHtml = (extra) => `<!doctype html><html><head><meta charset="utf-8"><link rel="canonical" href="https://www.youtube.com/watch?v=${VID}"><title>デモ動画 - YouTube</title></head><body>${extra}<ytd-watch-flexy video-id="${VID}"></ytd-watch-flexy><script>var ytInitialData = ${JSON.stringify({ currentVideoEndpoint: { watchEndpoint: { videoId: VID } } })}; var ytInitialPlayerResponse = ${JSON.stringify(player)};</script><div id="comments"></div><script>for (const h of ${JSON.stringify(threads).replace(/</g, "\\u003c")}) { const t = document.createElement("template"); t.innerHTML = h; document.getElementById("comments").append(t.content); }</script></body></html>`;
/** 見本の動画ページを ctx に用意する。extra はページの頭に置く HTML。 */
export const routeDemoVideo = (ctx, extra = '<h1>デモ動画</h1>') => ctx.route(/^https?:\/\//, async (r) => {
  const u = r.request().url();
  if (/^https:\/\/www\.youtube\.com\//.test(u) && r.request().resourceType() === 'document') return r.fulfill({ status:200, contentType:'text/html; charset=utf-8', body: demoVideoPageHtml(extra) });
  if (/^https:\/\/www\.youtube\.com\//.test(u)) return r.fulfill({ status:204, body:'' });
  const m = /yt3\.ggpht\.com\/demo-(\d+)/.exec(u);
  if (m) { const i = Number(m[1]); const colors = ['#e07a5f','#3d85c6','#81b29a','#f2a541','#9c6ade','#e56b9f','#5aa9a0']; const letter = people[i][0][0].toUpperCase(); return r.fulfill({ contentType:'image/svg+xml', body:`<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88"><rect width="88" height="88" fill="${colors[i % colors.length]}"/><text x="44" y="58" font-size="40" font-family="sans-serif" fill="#fff" text-anchor="middle">${letter}</text></svg>` }); }
  return r.abort();
});
