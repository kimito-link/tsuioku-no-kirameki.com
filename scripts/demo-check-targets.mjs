/**
 * demo-check-targets.mjs — record-demo-check.mjs が順に開く対象(全サービスのライブと動画)。
 *
 * AGENTS.md「指示は全プラットフォームのライブと動画すべてに当てはめる」に合わせ、対応している全部を並べる。
 * 配信は毎回変わるので、ライブは「一覧ページから配信中のリンクを1つ拾う」。拾えないときは
 * `--url <id>=<URL>` で差し替える(拾い方が古くなったらここの linkPattern を直す)。
 *
 * 項目:
 *   id / label        … 表と動画に出る名前
 *   url               … 固定で開くページ(動画など)
 *   listUrl + linkPattern(+ linkExclude) … 一覧ページの a[href] から正規表現で最初に当たったもの
 *   pick()            … 独自の選び方(ニコ生は公式ランキングから・scripts/pick-live-for-check.mjs と同じ)
 *   quietOk           … コメント0件を × にしない(動画など、待つ間に増えないもの)
 *   venue / marketing … false なら「このページには無い」として — にする
 */
import {
  NICOLIVE_RANKING_URL,
  extractEmbeddedData,
  listRankingPrograms,
  pickProgramForCheck,
  watchUrlFor,
} from '../src/lib/nicoliveRankingPick.js';

async function pickNicolive() {
  try {
    const res = await fetch(NICOLIVE_RANKING_URL, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; tsuioku-check/1.0)' } });
    if (!res.ok) return { url: null, how: `ニコ生ランキングが開けない(${res.status})` };
    const data = extractEmbeddedData(await res.text());
    const r = pickProgramForCheck(listRankingPrograms(data || {}), { minComments: 100 });
    return r.program ? { url: watchUrlFor(r.program.lv), how: 'ニコ生ランキングから自動' } : { url: null, how: 'ランキングに使える配信が無い' };
  } catch (e) {
    return { url: null, how: `ニコ生ランキング: ${String(e.message || e).slice(0, 60)}` };
  }
}

export const TARGETS = [
  { id: 'niconico-live', label: 'ニコ生(ライブ)', pick: pickNicolive },
  { id: 'niconico-video', label: 'ニコニコ動画', url: 'https://www.nicovideo.jp/watch/sm9', quietOk: true },
  {
    id: 'youtube-live', label: 'YouTube(ライブ)',
    // 「ライブ」で絞った検索(sp=EgJAAQ%3D%3D)
    listUrl: 'https://www.youtube.com/results?search_query=%E3%83%A9%E3%82%A4%E3%83%96%E9%85%8D%E4%BF%A1&sp=EgJAAQ%253D%253D',
    linkPattern: '^https://www\\.youtube\\.com/watch\\?v=[\\w-]{11}',
  },
  { id: 'youtube-video', label: 'YouTube(動画)', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw', quietOk: true },
  {
    id: 'twitch-live', label: 'Twitch',
    listUrl: 'https://www.twitch.tv/directory/all?sort=VIEWER_COUNT',
    linkPattern: '^https://www\\.twitch\\.tv/[a-z0-9_]{3,25}$',
    linkExclude: '/(directory|downloads|jobs|p|search|settings|turbo|videos|subscriptions|inventory|drops|wallet)$',
  },
  {
    id: 'kick-live', label: 'Kick',
    listUrl: 'https://kick.com/browse',
    linkPattern: '^https://kick\\.com/[a-z0-9_-]{3,30}$',
    linkExclude: '/(browse|categories|following|search|dashboard|terms-of-service|privacy-policy|community-guidelines)$',
  },
  {
    id: 'twitcasting-live', label: 'ツイキャス',
    // 2026-12-05 PC: indexrecommend.php は 404 になった。トップのおすすめから拾う
    listUrl: 'https://twitcasting.tv/',
    // トップのリンクは /<ユーザー>/movie/<番号>(配信中の枠)の形
    linkPattern: '^https://twitcasting\\.tv/[A-Za-z0-9_:.-]+(/movie/\\d+)?/?$',
    linkExclude: '/(index\\w*\\.php|help|privacy|terms|[a-z]+\\.php)',
    listWaitMs: 4000,
  },
  {
    id: 'whowatch-live', label: 'ふわっち',
    listUrl: 'https://whowatch.tv/',
    linkPattern: '^https://whowatch\\.tv/viewer/\\d+',
  },
  {
    id: 'showroom-live', label: 'SHOWROOM',
    listUrl: 'https://www.showroom-live.com/onlive',
    linkPattern: '^https://www\\.showroom-live\\.com/r/[\\w-]+',
  },
  {
    id: 'mixch-live', label: 'ミクチャ',
    listUrl: 'https://mixch.tv/',
    linkPattern: '^https://mixch\\.tv/u/\\d+/live',
  },
  {
    id: 'tiktok-live', label: 'TikTok',
    listUrl: 'https://www.tiktok.com/live',
    linkPattern: '^https://www\\.tiktok\\.com/@[\\w.]+/live',
    listWaitMs: 8000,
  },
  { id: 'abema-live', label: 'ABEMA', url: 'https://abema.tv/now-on-air/abema-news' },
];
