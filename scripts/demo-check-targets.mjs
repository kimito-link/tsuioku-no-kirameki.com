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
 *   fromLive + listFromLive … 先に選んだライブ(id)のチャンネルから一覧 URL を作り、linkPattern で録画を1本拾う
 *   venue / marketing … false なら「このページには無い」として — にする
 *   poison            … 前の版の「ライブの形」の古い記録を入れてから開く(古い記録の列。YouTube 動画)
 *   holdVideo         … 開いたら動画を止める(短い動画が終わって次の動画へ自動で移らないように)
 *   caster            … false なら配信者カードを — にする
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

/** Kick: ページが使う配信一覧の口。形は決め打ちしない(slug らしい値を深く探す・AGENTS.md §3.6) */
async function pickKick() {
  const api = 'https://web.kick.com/api/v1/livestreams?limit=24&sort=viewer_count_desc&language=ja';
  try {
    const res = await fetch(api, { headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; tsuioku-check/1.0)' } });
    if (!res.ok) return { url: null, how: `Kick の配信一覧が開けない(${res.status})` };
    const slug = firstSlug(await res.json());
    return slug ? { url: `https://kick.com/${slug}`, how: 'Kick の配信一覧から自動' } : { url: null, how: 'Kick の配信一覧に slug が無い(形が変わった?)' };
  } catch (e) {
    return { url: null, how: `Kick の配信一覧: ${String(e.message || e).slice(0, 60)}` };
  }
}

/** JSON の中で最初に見つかったチャンネルの slug(キー名 slug・Kick のチャンネル名の形のものだけ) @param {unknown} v */
export function firstSlug(v, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 6) return '';
  if (Array.isArray(v)) {
    for (const x of v) { const s = firstSlug(x, depth + 1); if (s) return s; }
    return '';
  }
  // 配信の入れ物(channel)の slug を先に見る(カテゴリの slug を拾わない)
  const ch = /** @type {any} */ (v).channel;
  if (ch && typeof ch === 'object' && typeof ch.slug === 'string' && /^[a-z0-9_-]{3,30}$/.test(ch.slug)) return ch.slug;
  for (const [k, x] of Object.entries(v)) {
    if (k === 'category' || k === 'categories' || k === 'tags') continue;
    const s = firstSlug(x, depth + 1);
    if (s) return s;
  }
  return '';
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
  { id: 'youtube-video', label: 'YouTube(動画)', url: 'https://www.youtube.com/watch?v=jNQXAC9IVRw', quietOk: true, poison: true, holdVideo: true },
  {
    id: 'twitch-live', label: 'Twitch',
    // 2026-12-05 PC: 日本語タグの一覧から拾えた(directory/all だと海外の配信になりやすい)
    listUrl: 'https://www.twitch.tv/directory/all/tags/%E6%97%A5%E6%9C%AC%E8%AA%9E?sort=VIEWER_COUNT',
    linkPattern: '^https://www\\.twitch\\.tv/[a-z0-9_]{3,25}$',
    linkExclude: '/(directory|downloads|jobs|p|search|settings|turbo|videos|subscriptions|inventory|drops|wallet)$',
  },
  // 2026-12-05 PC: kick.com/browse は中身が出ず、リンクの形だけで拾うと kick.com/cookie-policy を選んでいた。
  //   ページが使っている配信一覧の口(ログイン不要)から、視聴者の多い日本語の配信を選ぶ。
  {
    id: 'kick-live', label: 'Kick', pick: pickKick,
    // トップから移る確認だけで使う(open-speed-check.mjs --from-top)
    topUrl: 'https://kick.com/',
    linkPattern: '^https://kick\\.com/[a-z0-9_-]+$',
    linkExclude: '/(browse|following|clips|categories|dashboard|search|about|careers|[a-z]+-(policy|guidelines|service|notice)|terms.*|privacy.*|community.*)$',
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
  // 録画(AGENTS.md「ライブと動画すべて」): 上で選んだライブのチャンネルの録画一覧から1本(2026-12-05 PC で拾えた一覧)。
  {
    id: 'twitch-video', label: 'Twitch(録画)', quietOk: true, fromLive: 'twitch-live',
    listFromLive: (u) => `${u.replace(/\/$/, '')}/videos?filter=archives&sort=time`,
    linkPattern: '^https://www\\.twitch\\.tv/videos/\\d+',
  },
  {
    id: 'kick-video', label: 'Kick(録画)', quietOk: true, fromLive: 'kick-live',
    listFromLive: (u) => `${u.replace(/\/$/, '')}/videos`,
    linkPattern: '^https://kick\\.com/[a-z0-9_-]+/videos/[a-z0-9-]{5,80}$',
  },
  {
    id: 'twitcasting-video', label: 'ツイキャス(録画)', quietOk: true, fromLive: 'twitcasting-live',
    listFromLive: (u) => `${u.replace(/(\/movie\/\d+)?\/?$/, '')}/archive?watchable=1`,
    linkPattern: '^https://twitcasting\\.tv/[A-Za-z0-9_:.-]+/movie/\\d+$',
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
  {
    id: 'abema-live', label: 'ABEMA', url: 'https://abema.tv/now-on-air/abema-news',
    topUrl: 'https://abema.tv/', linkPattern: '^https://abema\\.tv/now-on-air/[a-z0-9-]+$',
  },
  // 動画・過去の配信(2026-12-29 PC で形を確かめた)。ふわっちは一覧ページにリンクが無いので、残っている1本を決めて開く
  { id: 'mixch-video', label: 'ミクチャ(動画)', quietOk: true, listUrl: 'https://mixch.tv/movies/recommended', linkPattern: '^https://mixch\\.tv/m/[A-Za-z0-9_-]+$' },
  { id: 'whowatch-video', label: 'ふわっち(過去の配信)', quietOk: true, url: 'https://whowatch.tv/archives/77835643' },
  { id: 'abema-video', label: 'ABEMA(動画)', quietOk: true, listUrl: 'https://abema.tv/', linkPattern: '^https://abema\\.tv/video/episode/[\\w-]+$' },
];
