/**
 * ニコニコ生放送 URL / パスから lv ID を取り出す（純関数・DOM非依存）
 */

/** 生放送の watch / embed パスに現れる `lv123` / `ch456`（チャンネル枠） */
const BROADCAST_ID_RE = /\b(lv|ch)\d+/i;

/**
 * @param {string | null | undefined} url
 * @returns {string | null}
 */
export function extractLiveIdFromUrl(url) {
  const s = String(url || '').trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    const m = u.pathname.match(BROADCAST_ID_RE) || u.href.match(BROADCAST_ID_RE);
    return m ? m[0].toLowerCase() : null;
  } catch {
    const m = s.match(BROADCAST_ID_RE);
    return m ? m[0].toLowerCase() : null;
  }
}

/** 正規化済みの放送 ID 1 個ぶん（`lv123` / `ch456`）。前後の余計な文字は許さない。 */
const BROADCAST_ID_EXACT_RE = /^(lv|ch)\d{1,15}$/;

/**
 * 値が放送 ID（`lv…` または `ch…`（チャンネル枠））そのものか。
 * `extractLiveIdFromUrl` は ch も返すので、自タブ ID を受け渡す箇所で lv だけを
 * 通すと、チャンネル放送のタブだけ自分の ID を失って別タブの放送を拾ってしまう。
 * @param {unknown} id
 * @returns {boolean}
 */
export function isBroadcastId(id) {
  return BROADCAST_ID_EXACT_RE.test(String(id ?? '').trim().toLowerCase());
}

/**
 * 拡張内ページの URL 検索部（`?lv=lv123` / `?lv=ch456`）から放送 ID を 1 つ取り出す。
 * 応援ライブビュー(live-view.html)は `?lv=` で配信を受けるが、チャンネル放送は ch… で
 * 保存されるので、lv だけに絞ると ch の配信で「配信が指定されていません」になる。
 * @param {unknown} search `location.search`（`?` 付き/無しどちらも可）
 * @param {string} [key] 読むクエリ名（既定 `lv`）
 * @returns {string} 正規化した放送 ID（小文字）。無い/不正なら空文字。
 */
export function readBroadcastIdParam(search, key = 'lv') {
  try {
    const raw = String(new URLSearchParams(String(search ?? '')).get(key) || '')
      .trim()
      .toLowerCase();
    return isBroadcastId(raw) ? raw : '';
  } catch {
    return '';
  }
}

/**
 * 放送 ID から watch URL を組み立てる。不正な ID は空文字。
 * @param {unknown} id
 * @returns {string}
 */
export function buildWatchUrlFromBroadcastId(id) {
  const norm = String(id ?? '').trim().toLowerCase();
  return BROADCAST_ID_EXACT_RE.test(norm) ? `https://live.nicovideo.jp/watch/${norm}` : '';
}

/**
 * Playwright 用ローカルモック（127.0.0.1:3456 のみ）。本番ホストは従来どおり。
 */
/**
 * @param {URL} u
 */
function isLocalE2EWatchHost(u) {
  const host = u.hostname.toLowerCase();
  const port = u.port || (u.protocol === 'https:' ? '443' : '80');
  return (
    u.protocol === 'http:' &&
    (host === '127.0.0.1' || host === 'localhost') &&
    port === '3456'
  );
}

/**
 * @param {string | null | undefined} url
 * @returns {boolean}
 */
export function isNicoLiveWatchUrl(url) {
  try {
    const u = new URL(String(url || ''));
    const host = u.hostname.toLowerCase();
    const hasWatchOrEmbed =
      /\/watch\//.test(u.pathname) || /\/embed\//.test(u.pathname);
    if (isLocalE2EWatchHost(u)) return hasWatchOrEmbed;
    if (host !== 'nicovideo.jp' && !host.endsWith('.nicovideo.jp')) return false;
    if (host === 'live.nicovideo.jp' || host === 'sp.live.nicovideo.jp') {
      return hasWatchOrEmbed;
    }
    return /\/watch\/(lv|ch)\d+/i.test(u.pathname);
  } catch {
    return false;
  }
}

/**
 * 拡張がニコニコ系ページとみなすホスト（サブドメイン含む）。about:blank 等は false。
 * @param {string | null | undefined} url
 * @returns {boolean}
 */
export function isNicoVideoJpHost(url) {
  try {
    const h = new URL(String(url || '')).hostname.toLowerCase();
    return h === 'nicovideo.jp' || h.endsWith('.nicovideo.jp');
  } catch {
    return false;
  }
}

/**
 * URL に lv が無い場合（SPA iframe / about:blank 等）に DOM から推定
 * @param {Document} doc
 * @returns {string|null}
 */
export function extractLiveIdFromDom(doc) {
  if (!doc) return null;
  const tryHref = (/** @type {string|null|undefined} */ raw) =>
    extractLiveIdFromUrl(String(raw || ''));

  for (const a of doc.querySelectorAll(
    [
      'a[href*="/watch/lv"]',
      'a[href*="watch/lv"]',
      'a[href*="/embed/lv"]',
      'a[href*="embed/lv"]',
      'a[href*="/watch/ch"]',
      'a[href*="watch/ch"]',
      'a[href*="/embed/ch"]',
      'a[href*="embed/ch"]'
    ].join(', ')
  )) {
    const id = tryHref(a.getAttribute('href'));
    if (id) return id;
  }
  for (const sel of [
    'meta[property="og:url"]',
    'meta[name="og:url"]',
    'link[rel="canonical"]'
  ]) {
    const el = doc.querySelector(sel);
    const raw =
      el?.getAttribute('content') || el?.getAttribute('href') || '';
    const id = tryHref(raw);
    if (id) return id;
  }
  return null;
}

/**
 * スナップショット取得・コメント送信など「同じ watch 放送か」の緩い一致。
 * クエリ・ハッシュの差でタブ URL と storage の URL がずれても lv が同じなら true。
 * @param {string | null | undefined} a
 * @param {string | null | undefined} b
 */
export function watchPageUrlsMatchForSnapshot(a, b) {
  const la = extractLiveIdFromUrl(a);
  const lb = extractLiveIdFromUrl(b);
  if (la && lb) return la === lb;
  try {
    const ua = new URL(String(a || ''));
    const ub = new URL(String(b || ''));
    if (ua.origin !== ub.origin) return false;
    const pa = ua.pathname.replace(/\/$/, '');
    const pb = ub.pathname.replace(/\/$/, '');
    return pa === pb;
  } catch {
    return String(a || '').trim() === String(b || '').trim();
  }
}

/**
 * 開いているタブ URL が「解決済み watch URL」と同一放送か。
 * lv が両方から取れるときは ID のみで一致判定し、その後に
 * `watchPageUrlsMatchForSnapshot`（ch 形式など lv 無し）へフォールバック。
 *
 * @param {string | null | undefined} tabUrl
 * @param {string | null | undefined} resolvedWatchUrl storage / pick の解決結果
 * @returns {boolean}
 */
export function openWatchTabMatchesResolvedBroadcast(
  tabUrl,
  resolvedWatchUrl
) {
  const u = String(tabUrl || '').trim();
  const w = String(resolvedWatchUrl || '').trim();
  if (!isNicoLiveWatchUrl(u) || !isNicoLiveWatchUrl(w)) return false;
  const lw = extractLiveIdFromUrl(w);
  if (lw) {
    const lu = extractLiveIdFromUrl(u);
    if (lu && lu === lw) return true;
  }
  return watchPageUrlsMatchForSnapshot(u, w);
}

/**
 * 表示・診断コピー・保存 HTML 向け: query / hash を落とした watch URL。
 * storage の正本キーは変更しない（あくまで出力・表示のサニタイズ）。
 *
 * @param {string | null | undefined} raw
 * @returns {string}
 */
export function canonicalWatchUrlForDisplay(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    const q = s.split('?')[0];
    return q.split('#')[0];
  }
}

/*
 * ───── チャンネル放送(ch…)→ 今の番組(lv…)の対応(2026-12-14・PR A: 土台だけ・読む側はまだ使わない) ─────
 * `watch/ch…` は毎回そのチャンネルの【今の】番組を出すので、同じ ch… が毎週別の番組(lv…)を指す。
 * content は ch のタブで埋め込みデータから今の番組の lv を(socialGroup が同じチャンネルかを確かめて)決め、
 * `nls_ch_program_alias_v1` = `{ [ch]: { lv, beginAtMs, at } }` に残す(書く側は chProgramAlias.js)。
 * 読む側は下の canonicalBroadcastId 1 つで ch… → lv… に引き直す(次の段階で全部の読み手をそろえて切り替える)。
 */

/** 対応を「今の番組」と信じてよい時間(書いた時刻 at から)。ch のタブを開いている間は content が 6 時間ごとに書き直す。 */
export const CH_PROGRAM_ALIAS_FRESH_MS = 12 * 60 * 60 * 1000;
/** 時計のずれの許し(at / beginAtMs が今より少し未来でも壊れた値とみなさない)。 */
export const CH_PROGRAM_ALIAS_CLOCK_SKEW_MS = 10 * 60 * 1000;
/** 開始がこれより前の番組は「今の番組」ではない(長時間放送も 3 日まで)。 */
export const CH_PROGRAM_ALIAS_PROGRAM_MAX_AGE_MS = 72 * 60 * 60 * 1000;
/** 開始がこれより先の番組(予約枠)は「今の番組」とみなさない。 */
export const CH_PROGRAM_ALIAS_PROGRAM_MAX_LEAD_MS = 24 * 60 * 60 * 1000;

/**
 * 対応 1 件(`{ lv, beginAtMs, at }`)が今も使えるか。
 * - lv が番組 ID(lv…)であること(ch… や壊れた値は不可)
 * - at が数値で、今から 12 時間以内(未来すぎる値も不可)
 * - beginAtMs は無くてよい(null/undefined)。あるなら数値で、開始が 3 日以内前〜24 時間以内先
 * @param {unknown} entry
 * @param {number} nowMs
 * @returns {boolean}
 */
export function isFreshChProgramAlias(entry, nowMs) {
  if (!Number.isFinite(nowMs)) return false;
  if (!entry || typeof entry !== 'object') return false;
  const e = /** @type {{ lv?: unknown, at?: unknown, beginAtMs?: unknown }} */ (entry);
  const lv = String(e.lv ?? '').trim().toLowerCase();
  if (!isBroadcastId(lv) || lv.startsWith('ch')) return false;
  const at = e.at;
  if (typeof at !== 'number' || !Number.isFinite(at) || at <= 0) return false;
  if (at - nowMs > CH_PROGRAM_ALIAS_CLOCK_SKEW_MS) return false;
  if (nowMs - at > CH_PROGRAM_ALIAS_FRESH_MS) return false;
  const b = e.beginAtMs;
  if (b != null) {
    if (typeof b !== 'number' || !Number.isFinite(b) || b <= 0) return false;
    if (nowMs - b > CH_PROGRAM_ALIAS_PROGRAM_MAX_AGE_MS) return false;
    if (b - nowMs > CH_PROGRAM_ALIAS_PROGRAM_MAX_LEAD_MS) return false;
  }
  return true;
}

/**
 * 保存・集計に使う放送 ID の正本(共通部品)。
 * - ch… で、対応(aliasBag[ch])が新しい(isFreshChProgramAlias)ときだけ、その番組の lv… を返す
 * - それ以外(対応が無い・古い・壊れている・lv…)は ID をそのまま(小文字)返す
 * - 放送 ID でない値は前後の空白だけ落として返す(null/undefined は空文字)
 * ★タブの照合(この URL のタブはどれか)には使わない。URL 同士は従来どおり extractLiveIdFromUrl で比べる。
 * @param {unknown} id 放送 ID(`lv…` / `ch…`)
 * @param {unknown} aliasBag `nls_ch_program_alias_v1` の値(`{ [ch]: { lv, beginAtMs, at } }`)
 * @param {number} nowMs
 * @returns {string}
 */
export function canonicalBroadcastId(id, aliasBag, nowMs) {
  const raw = String(id ?? '').trim();
  const norm = raw.toLowerCase();
  if (!isBroadcastId(norm)) return raw;
  if (!norm.startsWith('ch')) return norm;
  if (!aliasBag || typeof aliasBag !== 'object' || Array.isArray(aliasBag)) return norm;
  if (!Object.prototype.hasOwnProperty.call(aliasBag, norm)) return norm;
  const entry = /** @type {Record<string, unknown>} */ (aliasBag)[norm];
  if (!isFreshChProgramAlias(entry, nowMs)) return norm;
  return String(/** @type {{ lv: unknown }} */ (entry).lv).trim().toLowerCase();
}

/*
 * ───── 照合(どの ID とどの ID が同じ配信か)・2026-12-14 PR B1 ─────
 * ★照合は「片側だけ」引き直してはいけない(応答の lv… と URL の ch… を比べると全部「別の配信」になる)。
 *   下の 2 つは「そのまま一致」か「両辺を canonicalBroadcastId に通して一致」のどちらかで同じとみなす。
 *   対応が無い・古いときは従来どおり「そのまま一致」だけ(=今の動きと同じ)。
 */

/**
 * 2 つの放送 ID が同じ配信か(そのまま一致、または両辺を引き直して一致)。どちらかが放送 ID でなければ false。
 * @param {unknown} a
 * @param {unknown} b
 * @param {unknown} [aliasBag] `nls_ch_program_alias_v1` の値
 * @param {number} [nowMs]
 * @returns {boolean}
 */
export function sameBroadcastAcrossChAlias(a, b, aliasBag, nowMs) {
  const x = String(a ?? '').trim().toLowerCase();
  const y = String(b ?? '').trim().toLowerCase();
  if (!isBroadcastId(x) || !isBroadcastId(y)) return false;
  if (x === y) return true;
  if (!aliasBag || typeof nowMs !== 'number') return false;
  return canonicalBroadcastId(x, aliasBag, nowMs) === canonicalBroadcastId(y, aliasBag, nowMs);
}

/**
 * タブの照合: URL(watch/lv… / watch/ch…)の ID が、その放送 ID と同じ配信か。
 *   URL の ID は【そのまま】取り、比べるときだけ両辺を引き直す(sameBroadcastAcrossChAlias)。
 * @param {unknown} url
 * @param {unknown} id
 * @param {unknown} [aliasBag]
 * @param {number} [nowMs]
 * @returns {boolean}
 */
export function watchUrlMatchesBroadcastId(url, id, aliasBag, nowMs) {
  const fromUrl = extractLiveIdFromUrl(String(url ?? ''));
  if (!fromUrl) return false;
  return sameBroadcastAcrossChAlias(fromUrl, id, aliasBag, nowMs);
}

