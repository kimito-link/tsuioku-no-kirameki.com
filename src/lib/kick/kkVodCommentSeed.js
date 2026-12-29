/**
 * 【層】L1 小さな状態(通信は渡された関数だけ・DOM / storage / タイマー / Observer は持たない)
 * 【この箱に入るもの】Kick 録画のコメントを、ページ自身の再生チャットと同じ口から 5 秒の窓ずつ読み足す
 * 【この箱に入らないもの】DOM の読み取り(vodCommentsFromDom.js)・保存(入口の refresh)・外部 AI
 * 【書けるstorageキー】なし
 *
 * v0.1.2375(りんく「動画の会場も横の欄も、スクロールするほど人数もコメント数も増え続けて」・Twitch 録画と同じ形に):
 *   Kick 録画の再生チャットは、再生位置の分しか描かないので、会場・横の欄はいつまでも数人のままだった。
 *   2026-12-04 実ページで測った口: GET https://web.kick.com/api/v1/chat/<id>/history?start_time=<ISO8601>
 *   (accept: application/json・kick.com のページの中から credentials:'omit' で 200。ブラウザの外の curl は 403)。
 *   ★独自のヘッダー(x-app-platform)を付けない。付けると窓ごとに事前確認(OPTIONS)が 1 回増え、200ms おきの 42 回目で 429 になった。
 *     外すと同じ応答が返り、約 90 回まで続けて読めた。それでも 429 は来るので、間をあけた読み直しとセットで最後まで読める(2026-12-24 実ページで実測)。
 *   1 回の応答は start_time から 5 秒の窓の分(プレイヤーも再生の 5 秒ごとに同じ口を呼ぶ)。start_time があると cursor は無視される。
 *   ここでは「続きを読んで」の合図 1 回につき、続く 5 秒の窓を 24 個(2 分ぶん)順番に読む(最初の 1 回分は 200ms、そのあとは 1 秒ずつあける)。
 *   録画の終わり・行の上限(20,000)で止める。別の録画へ移ったら読みかけを捨てる(メモリを増やし続けない)。
 *   ★<id> はチャンネルの id(2026-12-04 実測: adinross はチャンネル 875396・chatroom 875062 で、再生チャットは chat/875396/history を呼んだ。
 *     xqc は両方 668 で区別できなかった)。ライブの過去ログ(kickApi.js kickChatHistoryUrl)もチャンネルの id。
 *     候補はチャンネルの id → chatroom の id の順に試し、最初に通った方を使い続ける。
 *   ★録画の開始時刻・長さ: kick.com/api/v1/video/<uuid> は GET が 405(2026-12-04 実測「Supported methods: DELETE」)。
 *     ページ自身が呼ぶ web.kick.com/api/v1/channels/<チャンネルの id>/videos(資格情報なしで 200)の data[] から同じ id の 1 件を使う。
 */
import { parseKickTime, isKickSlug, safeKickImageUrl, stripKickEmotes, kickEmotesOfMessage } from './kickChatParse.js';
import { safeSlice } from '../htmlText.js';
import { kkVodPause } from './kkVodPause.js';

/** 1 回の応答の窓(秒) */
export const KK_VOD_WINDOW_SEC = 5;
/** 合図 1 回で読む窓の数(24 × 5 秒 = 2 分ぶん) */
export const KK_VOD_WINDOWS_PER_MORE = 24;
/** 最初の 1 回分で窓ごとにあける間(ミリ秒)。開いてすぐ席を出すため、ここだけ速い */
export const KK_VOD_GAP_MS = 200;
/**
 * 2 回目からの間。Kick は同じ人の取得をまとめて数えるので、200ms で読み続けると約 25 秒で 429 になり、
 * ページ自身の Chat Replay まで約 30 秒止まった(2026-12-24 実ページで実測)。プレイヤーの分を残す速さにする。
 */
export const KK_VOD_STEADY_GAP_MS = 1000;
/** 1 本の録画で持つ行の上限(重くならない上限) */
export const KK_VOD_MAX_ROWS = 20_000;
/** 長さが分からない録画で、空の回がこれだけ続いたら終わりとみなす */
export const KK_VOD_MAX_EMPTY_BATCHES = 5;
/** 準備(録画の情報)の読み損ねのあと、次に試してよいまでの間(タイマーではなく次の合図の時刻で見る) */
export const KK_VOD_RETRY_GAP_MS = 10_000;
/**
 * 最初の回の途中(1 窓は読めた後)で読み損ねたとき、自分から続きを読み直す回数の上限。
 * 2026-12-05 PC 実測: 2 回目の窓が 1 回失敗しただけで「1 件 読み込み済み/続きを読めませんでした」のまま、
 * 「もう一度読む」を押すまで止まっていた(ensure が cursorSec>0 で戻るため)。押せば読めるので、間をあけて数回だけ自分で続ける。
 */
export const KK_VOD_AUTO_RETRY_MAX = 3;
/** 読み直しまでの間。読みすぎで断られると 30 秒後もまだ断られ、60 秒後に読めた(2026-12-24 実測)ので、だんだん長く待つ */
const KK_VOD_AUTO_RETRY_GAPS_MS = [KK_VOD_RETRY_GAP_MS, 30_000, 60_000];
/** @param {number} tries 済んだ読み直しの回数 */
export function kkVodRetryGapMs(tries) {
  return KK_VOD_AUTO_RETRY_GAPS_MS[Math.min(tries, KK_VOD_AUTO_RETRY_GAPS_MS.length - 1)];
}

/** @param {unknown} v */
function obj(v) {
  return v && typeof v === 'object' ? /** @type {Record<string, any>} */ (v) : null;
}

/**
 * 録画の窓 1 つ分の URL。id が数字でない・時刻が無いなら ''。
 * @param {string | number} chatId @param {number} startMs
 */
export function kickVodHistoryUrl(chatId, startMs) {
  const id = String(chatId ?? '').trim();
  const t = Number(startMs);
  if (!/^\d{1,20}$/.test(id) || !Number.isFinite(t) || t <= 0) return '';
  return `https://web.kick.com/api/v1/chat/${id}/history?start_time=${encodeURIComponent(new Date(t).toISOString())}`;
}

/**
 * チャンネルの録画一覧の URL(2026-12-04 実測: GET・accept: application/json・x-app-platform: web・資格情報なしで 200)。
 *   data[] の 1 件 = { id(uuid), start_time("2026-12-03T22:00:46Z"), duration(秒), end_time, channel: { id, slug } }。
 *   ページ送りの引数(page / cursor / limit)は効かず、毎回同じ一覧(adinross 11 件・3 か月ぶん)が返った。
 * @param {string | number} channelId
 */
export function kickChannelVideosUrl(channelId) {
  const id = String(channelId ?? '').trim();
  return /^\d{1,20}$/.test(id) ? `https://web.kick.com/api/v1/channels/${id}/videos` : '';
}

/**
 * チャンネルの録画一覧 → 指定の録画 1 件の情報(parseKickVideo の形)。見つからない・形が違えば null。
 * @param {unknown} json @param {string} videoId
 */
export function parseKickChannelVideo(json, videoId) {
  const want = String(videoId || '').trim().toLowerCase();
  const list = obj(json)?.data;
  if (!want || !Array.isArray(list)) return null;
  const hit = list.find((v) => String(obj(v)?.id ?? '').trim().toLowerCase() === want);
  return hit ? parseKickVideo(hit) : null;
}

/**
 * Kick の録画 1 件の情報 → 開始時刻・長さ・チャンネル。形が違えば null。
 *   実測の形はチャンネルの録画一覧の 1 件(start_time ISO・duration 秒・channel.id)。
 *   古い形(livestream.start_time "YYYY-MM-DD HH:MM:SS"・duration ミリ秒)も読める。
 * @param {unknown} json
 * @returns {{ startMs: number, durationSec: number, channelSlug: string, channelId: string, chatroomId: string, views?: number } | null}
 */
export function parseKickVideo(json) {
  const o = obj(json);
  if (!o) return null;
  const ls = obj(o.livestream) || o;
  const startMs = parseKickTime(ls.start_time || ls.created_at || o.start_time || o.created_at);
  if (!(startMs > 0)) return null;
  const rawDur = Number(ls.duration ?? o.duration);
  // 長さはミリ秒で来る(数時間で数百万)。小さい値は秒とみなす
  const durationSec = Number.isFinite(rawDur) && rawDur > 0 ? Math.floor(rawDur > 200_000 ? rawDur / 1000 : rawDur) : 0;
  const ch = obj(ls.channel) || obj(o.channel);
  const slug = String(ch?.slug || '').trim().toLowerCase();
  const channelId = String(ch?.id ?? ls.channel_id ?? '').trim();
  const chatroomId = String(obj(ch?.chatroom)?.id ?? ch?.chatroom_id ?? '').trim();
  return {
    startMs,
    durationSec,
    channelSlug: isKickSlug(slug) ? slug : '',
    channelId: /^\d{1,20}$/.test(channelId) ? channelId : '',
    chatroomId: /^\d{1,20}$/.test(chatroomId) ? chatroomId : '',
    // 録画の一覧の viewer_count は、画面の「○ 回視聴」と同じ値(2026-12-29 実測)
    ...(Number.isInteger(o.viewer_count) && o.viewer_count >= 0 ? { views: o.viewer_count } : {}),
  };
}

/**
 * @typedef {{ commentId: string, userId?: string, slug: string, name: string, avatarUrl: string, text: string, offsetSec: number, createdAtMs: number, timeText?: string, emotes?: { name: string, url: string }[] }} KkVodSeedRow
 */

/**
 * 窓 1 つ分の応答 → コメントの行(録画の頭からの秒つき)。形が違う 1 件は捨てる。
 * @param {unknown} json @param {number} vodStartMs
 * @returns {KkVodSeedRow[]}
 */
export function kickVodRowsFromHistory(json, vodStartMs) {
  const o = obj(json);
  const d = obj(o?.data) || o;
  const list = Array.isArray(d?.messages) ? d.messages : [];
  /** @type {KkVodSeedRow[]} */
  const out = [];
  for (const m0 of list.slice(0, 500)) {
    const m = obj(m0);
    if (!m) continue;
    const id = String(m.id ?? '').trim();
    const sender = obj(m.sender);
    const text = stripKickEmotes(m.content).replace(/\s+/g, ' ').trim();
    if (!id || !sender || !text) continue;
    if (m.type != null && m.type !== 'message' && m.type !== 'reply') continue;
    const slug = String(sender.slug || '').trim().toLowerCase().replace(/_/g, '-');
    const name = String(sender.username || slug).trim();
    if (!isKickSlug(slug) || !name) continue;
    const createdAtMs = parseKickTime(m.created_at);
    if (!(createdAtMs > 0)) continue;
    const rawUid = String(sender.id ?? '').trim();
    const userId = /^\d{1,20}$/.test(rawUid) ? rawUid : '';
    out.push({
      commentId: id.slice(0, 80),
      ...(userId ? { userId } : {}),
      slug,
      name: name.slice(0, 80),
      avatarUrl: safeKickImageUrl(sender.profile_pic ?? sender.profilepic),
      text: safeSlice(text, 600),
      offsetSec: Math.max(0, Math.floor((createdAtMs - vodStartMs) / 1000)),
      createdAtMs,
      ...kickEmotesOfMessage(m.content, m),
    });
  }
  return out;
}

/** kick.com のページの中から、資格情報なしで読む @param {string} url @param {Record<string, string>} [headers] 独自のヘッダーは事前確認が増えるので、続けて読む口には付けない */
export async function kickVodFetchJson(url, headers = {}) {
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(10_000) : undefined;
  const askedAt = Date.now();
  const res = await fetch(url, { credentials: 'omit', headers: { accept: 'application/json', ...headers }, ...(signal ? { signal } : {}) });
  if (res.status === 429) kkVodPause.limited(askedAt, Date.now());
  if (!res.ok) throw new Error(`kk_vod_${res.status}`);
  return await res.json();
}

/**
 * kick.com のページの中から録画・チャンネルの情報を読む(ライブの入口と同じ形・同じ origin)。
 *   入口(vod-video-watch-entry.js)は通信を直接書かない決まりなので、ここに置く。
 * @param {string} url
 * @returns {Promise<any>}
 */
export async function kickPageJson(url) {
  const askedAt = Date.now();
  const res = await fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } });
  if (res.status === 429) kkVodPause.limited(askedAt, Date.now());
  if (!res.ok) throw new Error(`kk_${res.status}`);
  return await res.json();
}

/**
 * @typedef {{ startMs: number, durationSec: number, chatIds: string[], counts?: { views: number | null, followers: number | null } }} KkVodMeta counts: 録画の再生数と配信者のフォロワー数
 * @typedef {{
 *   resolve: (videoId: string, channelSlug: string) => Promise<KkVodMeta | null>,
 *   fetchJson?: (url: string) => Promise<unknown>,
 *   sleep?: (ms: number) => Promise<void>,
 *   now?: () => number,
 *   later?: (fn: () => void, ms: number) => void,
 *   gapMs?: number,
 *   windowsPerMore?: number,
 *   maxRows?: number,
 *   onLoaded?: (videoId: string) => void,
 *   onState?: (videoId: string) => void,
 *   onEmotes?: (emotes: { name: string, url: string }[]) => void,
 * }} KkVodSeedDeps
 */

/** @param {KkVodSeedDeps} deps */
export function createKkVodCommentSeed(deps) {
  const fetchJson = deps.fetchJson || kickVodFetchJson;
  const sleep = deps.sleep || ((/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)));
  const now = typeof deps.now === 'function' ? deps.now : () => Date.now();
  // 読み損ねのあとの読み直しの合図。ページ側の合図(クリック・横の欄の見回り)が来ないと会場だけ開いている間は止まったままなので、
  //   読み損ねたときだけ 1 回分の合図を自分で置く(続けて回るタイマーではない・上限 KK_VOD_AUTO_RETRY_MAX 回)。
  const later = typeof deps.later === 'function' ? deps.later : (/** @type {() => void} */ fn, /** @type {number} */ ms) => { setTimeout(fn, ms); };
  const gapMs = Math.max(KK_VOD_GAP_MS, Number(deps.gapMs) || 0);
  const perMore = Number(deps.windowsPerMore) > 0 ? Math.floor(Number(deps.windowsPerMore)) : KK_VOD_WINDOWS_PER_MORE;
  const maxRows = Number(deps.maxRows) > 0 ? Math.floor(Number(deps.maxRows)) : KK_VOD_MAX_ROWS;
  /**
   * @typedef {{ meta: KkVodMeta | null, metaFailedAt: number, metaInFlight: boolean, chatIdx: number, chatFixed: boolean,
   *   cursorSec: number, rows: KkVodSeedRow[], ids: Set<string>, inFlight: boolean, exhausted: boolean, moreError: boolean, failedAt: number, emptyBatches: number, autoRetries: number }} KkSlot
   */
  /** @type {Map<string, KkSlot>} */
  const byVideo = new Map();

  /** @param {string} id */
  const slotOf = (id) => {
    let st = byVideo.get(id);
    if (!st) {
      byVideo.clear(); // 別の録画へ移ったら前の録画の行は捨てる(読みかけもここで止まる)
      st = { meta: null, metaFailedAt: 0, metaInFlight: false, chatIdx: 0, chatFixed: false, cursorSec: 0, rows: [], ids: new Set(), inFlight: false, exhausted: false, moreError: false, failedAt: 0, emptyBatches: 0, autoRetries: 0 };
      byVideo.set(id, st);
    }
    return st;
  };
  /** @param {((id: string) => void) | undefined} cb @param {string} id */
  const tell = (cb, id) => { try { cb?.(id); } catch { /* 知らせの失敗で行は捨てない */ } };

  /** @param {string} id @param {KkSlot} st */
  const ensureMeta = async (id, st, /** @type {string} */ channelSlug) => {
    if (st.meta || st.metaInFlight) return !!st.meta;
    if (st.metaFailedAt && now() - st.metaFailedAt < KK_VOD_RETRY_GAP_MS) return false;
    st.metaInFlight = true;
    try {
      const meta = await deps.resolve(id, channelSlug);
      const chatIds = Array.isArray(meta?.chatIds) ? [...new Set(meta.chatIds.filter((x) => /^\d{1,20}$/.test(String(x))).map(String))] : [];
      if (meta && meta.startMs > 0 && chatIds.length) { st.meta = { startMs: meta.startMs, durationSec: Math.max(0, Number(meta.durationSec) || 0), chatIds, counts: meta.counts }; st.metaFailedAt = 0; }
      else st.metaFailedAt = now();
    } catch {
      st.metaFailedAt = now();
    } finally {
      st.metaInFlight = false;
    }
    return !!st.meta;
  };

  /**
   * 続く窓を最大 perMore 個読む。読んでいる最中・終わり・上限・別の録画へ移ったときは止める。
   * @param {string} id @param {KkSlot} st
   * @returns {Promise<number>} 足せた行の数
   */
  const readBatch = async (id, st) => {
    const meta = st.meta;
    if (!meta || st.inFlight || st.exhausted) return 0;
    st.inFlight = true;
    st.moreError = false;
    tell(deps.onState, id);
    let added = 0;
    try {
      for (let w = 0; w < perMore; w += 1) {
        if (byVideo.get(id) !== st) return added; // 別の録画へ移った
        if (meta.durationSec > 0 && st.cursorSec >= meta.durationSec) { st.exhausted = true; break; }
        if (st.rows.length >= maxRows) { st.exhausted = true; break; }
        const url = kickVodHistoryUrl(meta.chatIds[st.chatIdx], meta.startMs + st.cursorSec * 1000);
        if (!url) { st.exhausted = true; break; }
        let json;
        try {
          json = await fetchJson(url);
        } catch (e) {
          // まだ 1 回も通っていない id なら、次の候補で同じ窓を読み直す
          if (!st.chatFixed && st.chatIdx + 1 < meta.chatIds.length) { st.chatIdx += 1; w -= 1; continue; }
          throw e;
        }
        if (byVideo.get(id) !== st) return added;
        const root = obj(json);
        if (!Array.isArray((obj(root?.data) || root)?.messages)) throw new Error('kk_vod_messages_shape');
        st.chatFixed = true;
        for (const { emotes, ...r } of kickVodRowsFromHistory(json, meta.startMs)) {
          if (emotes) deps.onEmotes?.(emotes);
          if (st.ids.has(r.commentId)) continue;
          if (st.rows.length >= maxRows) break;
          st.ids.add(r.commentId);
          st.rows.push(r);
          added += 1;
        }
        st.cursorSec += KK_VOD_WINDOW_SEC;
        if (w + 1 < perMore) await sleep(st.cursorSec < perMore * KK_VOD_WINDOW_SEC ? gapMs : Math.max(gapMs, KK_VOD_STEADY_GAP_MS));
      }
      st.autoRetries = 0; // 1 回分を読み切れたら、次に読み損ねたときの回数は数え直す(コメントの無い区間が続いても止まらない)
      if (added === 0 && !(meta.durationSec > 0)) {
        st.emptyBatches += 1;
        if (st.emptyBatches >= KK_VOD_MAX_EMPTY_BATCHES) st.exhausted = true;
      } else if (added > 0) st.emptyBatches = 0;
      if (meta.durationSec > 0 && st.cursorSec >= meta.durationSec) st.exhausted = true;
      if (st.rows.length >= maxRows) st.exhausted = true;
    } catch {
      st.moreError = true; // 同じ窓から、次の合図で読み直す
      st.failedAt = now();
    } finally {
      st.inFlight = false;
    }
    if (byVideo.get(id) === st) {
      if (added > 0) tell(deps.onLoaded, id);
      tell(deps.onState, id);
    }
    return added;
  };

  /** @type {any} */
  let api = null;
  /** 読み損ねたあと、間をあけて 1 回だけ ensure を呼ぶ(上限まで) @param {string} id @param {KkSlot} st */
  const retryLater = (id, st) => {
    if (st.autoRetries >= KK_VOD_AUTO_RETRY_MAX) return;
    try { later(() => { if (byVideo.get(id) === st) void api?.ensure(id); }, kkVodRetryGapMs(st.autoRetries)); } catch { /* 合図が置けなければ「もう一度読む」で */ }
  };

  api = {
    /**
     * 録画の情報を読み、最初の 1 回分(2 分ぶん)を読む。読み終えた・読んでいる最中・失敗の直後は何もしない。
     * @param {string} videoId @param {string} [channelSlug]
     */
    async ensure(videoId, channelSlug = '') {
      const id = String(videoId || '').trim();
      if (!id) return;
      const st = slotOf(id);
      if (st.inFlight || st.exhausted) return;
      if (st.cursorSec > 0) {
        // 途中で読み損ねた: 間をあけて、上限の回数だけ続き(失敗した窓)から自分で読み直す
        if (!st.moreError || st.autoRetries >= KK_VOD_AUTO_RETRY_MAX || now() - st.failedAt < kkVodRetryGapMs(st.autoRetries)) return;
        st.autoRetries += 1;
        await readBatch(id, st);
        if (st.moreError) retryLater(id, st);
        return;
      }
      if (st.moreError && now() - st.failedAt < KK_VOD_RETRY_GAP_MS) return; // 開いた直後の読み損ねは 10 秒あけてから
      if (!(await ensureMeta(id, st, String(channelSlug || '')))) return;
      if (byVideo.get(id) !== st || st.cursorSec > 0) return;
      // コメントを待たずに、再生数とフォロワー数を先に出す
      if (st.meta?.counts) tell(deps.onLoaded, id);
      if (byVideo.get(id) !== st || st.inFlight || st.cursorSec > 0) return;
      await readBatch(id, st);
      if (st.moreError && st.cursorSec > 0) retryLater(id, st);
    },
    /**
     * 会場・横の欄を下まで送ったとき、次の 1 回分を足す。
     * @param {string} videoId
     * @returns {Promise<boolean>} 新しい行が足されたか
     */
    async more(videoId) {
      const id = String(videoId || '').trim();
      const st = byVideo.get(id);
      if (!st || !st.meta) return false;
      const added = await readBatch(id, st);
      if (st.moreError) retryLater(id, st);
      return added > 0;
    },
    /** 会場・横の欄の「続きを読む」に渡す状態(Twitch 録画と同じ形) @param {string} videoId */
    feedState(videoId) {
      const st = byVideo.get(String(videoId || '').trim());
      if (!st) return { loaded: 0, loading: false, hasMore: true };
      return {
        loaded: st.rows.length,
        loading: st.inFlight || st.metaInFlight,
        hasMore: !st.exhausted,
        done: st.exhausted,
        full: st.rows.length >= maxRows,
        ...(st.moreError || (!st.meta && st.metaFailedAt) ? { error: 'failed' } : {}),
        // 続きを読み損ねただけなら、間をあけて自分で読み直す(止まったのではない)
        ...(st.moreError && st.cursorSec > 0 && st.autoRetries < KK_VOD_AUTO_RETRY_MAX ? { retrying: true } : {}),
      };
    },
    /** 再生数とフォロワー数(読めるまでは null) @param {string} videoId */
    counts(videoId) {
      return byVideo.get(String(videoId || '').trim())?.meta?.counts || null;
    },
    /** @param {string} videoId @returns {KkVodSeedRow[]} */
    rows(videoId) {
      return byVideo.get(String(videoId || '').trim())?.rows || [];
    },
  };
  return api;
}
