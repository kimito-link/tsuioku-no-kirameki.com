import { videoRecordedCardKey } from './videoRecordedCard.js';
/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】動画・録画のページで読んだコメントを、マーケHTML のために「記録の箱」(ライブと同じ IndexedDB・yt_kirameki_db)へ
 *   控えるときの決まり: 控えの鍵・控えの行の形・上限と古いものから捨てる順・書き出しで今までの行と合わせること
 * 【この箱に入らないもの】IndexedDB / storage / fetch / DOM / chrome.* / 新しい Observer / タイマー(書くのは ytVideoCommentArchive.js)
 * 【書けるstorageキー】なし(chrome.storage には書かない。控えは記録の箱の中だけ)
 * 【正本宣言】動画・録画のコメントをマーケHTML に全部渡す控えの決まりはこのファイルだけ。
 *
 * v0.1.2310(りんく 11-30「動画を見たときに全ての情報が網羅できないと意味がない」・案A):
 *   動画のカード(chrome.storage)には描く分の 200 行しか置かない(書く回数と大きさを抑えるため)。そのためマーケHTML も 200 行で止まっていた。
 *   全部の行は、ライブのコメントと同じ記録の箱に、動画ごとの鍵 `vc:<マーケHTML を開く ID>` で控える。
 *   ライブの記録の鍵(YouTube の動画 ID・tw: などの印)と混ざらない。ライブの読み口はこの鍵を読まない。
 *   控え全体で 20,000 件(約 8MB)まで。超えたら、いちばん前に控えた動画から消して 18,000 件まで戻す(いま書いた動画は最後)。
 *
 * v0.1.2320: カードの behavior.rows も、人数ぶん全部(本文つき)を chrome.storage に書かない。
 *   カードには件数(記録 = readComments)・見出し・先頭 80 人(本文なし)だけを残す。名簿と本文の正本は控え(この記録の箱)。
 *   横の欄を描くとき、控えを読んで人数を戻す。詳細の本文も控えから足す。決まりの実装は videoWatchCardStorage.js。
 */

import { computePseudoLvForVideoId, isYtPseudoLvShape } from '../youtube/ytPseudoLv.js';
import { videoCardMarketingId } from './videoCardMarketingSource.js';
import { safeSlice } from '../htmlText.js';

/** 控えの鍵の頭。ライブの記録の鍵(11 文字の動画 ID・tw:/kk:/tc: などの印)と重ならない */
export const VIDEO_ARCHIVE_KEY_PREFIX = 'vc:';
/** 控え全体(全部の動画の合計)の上限。1 件おおよそ 400 バイトで約 8MB */
export const VIDEO_ARCHIVE_CAP = 20000;
/** 上限を超えたら、ここまで減らす(毎回消し直さないよう 1 割あける) */
export const VIDEO_ARCHIVE_PRUNE_TO = 18000;

const NICO_VIDEO_ID_RE = /^(sm|so|nm)\d{1,15}$/;

/**
 * マーケHTML を開く ID(ニコ動の sm…・録画/動画の仮の lv)から控えの鍵。形が違えば ''。
 * @param {string} liveId
 */
export function videoArchiveKey(liveId) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!lid) return '';
  if (!NICO_VIDEO_ID_RE.test(lid) && !isYtPseudoLvShape(lid)) return '';
  return `${VIDEO_ARCHIVE_KEY_PREFIX}${lid}`;
}

/** YouTube の動画 ID(11 文字)から控えの鍵(マーケHTML は同じ仮の lv で開く) @param {string} videoId */
export function videoArchiveKeyForYoutubeVideo(videoId) {
  const vid = String(videoId || '').trim();
  if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) return '';
  return videoArchiveKey(computePseudoLvForVideoId(vid));
}

/**
 * 保存したカード(と包み)から控えの鍵を探す。マーケHTML の ID が取れればそれ、YouTube なら動画 ID から。
 * @param {any} card
 * @param {any} [wrap]
 */
export function videoWatchCardArchiveKey(card, wrap) {
  const recorded = videoRecordedCardKey(wrap || { videoId: card?.videoId, card });
  if (recorded && card?.recordKey === recorded) return recorded;
  const mid = videoCardMarketingId(wrap || (card ? { card, host: card.platform } : null));
  const fromMid = mid ? videoArchiveKey(mid) : '';
  if (fromMid) return fromMid;
  const vid = String((card && card.videoId) || (wrap && wrap.videoId) || '').trim();
  return vid ? videoArchiveKeyForYoutubeVideo(vid) : '';
}

/** @param {unknown} key */
export function isVideoArchiveKey(key) {
  return typeof key === 'string' && key.startsWith(VIDEO_ARCHIVE_KEY_PREFIX) && key.length > VIDEO_ARCHIVE_KEY_PREFIX.length;
}

/**
 * 本文と書いた人から作る印(コメントの番号が読めないサービスの行を、読み直しても同じ行として数えるため)。
 * @param {string} s
 */
function contentHash(s) {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x85ebca77) >>> 0;
  }
  return `h:${h1.toString(36)}${h2.toString(36)}`;
}

/**
 * 記録の行の形(videoCommentRows.js の videoCommentRowsForStore)から、控えの行を作る。
 *   コメントの番号があればそれ(commentId)、無ければ書いた人+本文の印。id は `vc:` を付ける
 *   (ライブの記録の「同じ番号は別の配信に入れない」索引と決して重ならない)。
 * @param {readonly any[] | null | undefined} rows
 * @param {{ nowMs?: number, cap?: number }} [opts]
 * @returns {any[]} 古い順・最大 cap 件(多ければ新しい分を残す)
 */
export function videoArchiveRowsFromRecordRows(rows, opts = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const now = Number(opts.nowMs) > 0 ? Math.floor(Number(opts.nowMs)) : 0;
  const cap = Number(opts.cap) > 0 ? Math.floor(Number(opts.cap)) : VIDEO_ARCHIVE_CAP;
  /** @type {any[]} */
  const out = [];
  const seen = new Set();
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    const text = String(r.text || '').trim();
    if (!text) continue;
    const rawId = String(r.id || '').trim();
    // videoCommentRowsForStore は番号が無いとき id = pk(`vid:<鍵>:<並び>`)。並びは読み直すと変わるので使わない
    const stable = rawId && rawId !== String(r.pk || '') ? rawId : '';
    const who = String(r.channelId || r.handle || r.name || '').trim();
    const commentId = stable || contentHash(`${who}\u0000${text}`);
    if (seen.has(commentId)) continue;
    seen.add(commentId);
    // pk・videoId は記録の箱が控えの鍵で付け直す(prepareYtCommentsForIdb)
    const rest = { ...r };
    delete rest.pk;
    delete rest.videoId;
    out.push({ ...rest, id: `${VIDEO_ARCHIVE_KEY_PREFIX}${commentId}`, commentId, ...(now ? { archivedAt: now } : {}) });
  }
  out.sort((a, b) => (Number(a.recordedAt) || 0) - (Number(b.recordedAt) || 0));
  return out.length > cap ? out.slice(out.length - cap) : out;
}

/**
 * ニコ動の動画のカード(人ごとに本文が付く形・behavior.rows)から、記録の行の形を作る。匿名のまとめは本文が無いので作らない。
 *   番号の形は videoCardMarketingSource.js の videoCardExportComments と同じ `vid:<動画>:<番号>`(書き出しで重ならない)。
 * @param {any} card
 * @param {string} vid
 * @param {number} now
 */
function nicoPeopleRecordRows(card, vid, now) {
  const people = Array.isArray(card?.behavior?.rows) ? card.behavior.rows : [];
  /** @type {any[]} */
  const out = [];
  let seq = 0;
  for (const p of people) {
    if (!p || typeof p !== 'object' || p.isAnonymous === true) continue;
    const userId = String(p.id || '').trim();
    if (!userId || !Array.isArray(p.comments)) continue;
    for (const c of p.comments) {
      const text = String(c?.text || '').trim();
      if (!text) continue;
      seq += 1;
      const cid = String(c?.id || '').trim();
      const at = Number(c?.at) > 0 ? Math.floor(Number(c.at)) : Number(p.pageAt) > 0 ? Math.floor(Number(p.pageAt)) : now;
      out.push({
        ...(cid ? { id: `vid:${vid}:${cid}` } : {}),
        pk: '',
        text: safeSlice(text, 600),
        name: String(p.name || '').trim().slice(0, 80),
        channelId: userId,
        iconUrl: /^https:\/\//i.test(String(p.avatarUrl || '')) ? String(p.avatarUrl) : '',
        recordedAt: Math.max(0, at - seq),
        postedAtMs: Math.max(0, at - seq),
        kind: 'text',
        skipVoice: true,
        videoComment: true,
        platform: 'niconico',
      });
    }
  }
  return out;
}

/**
 * 保存された動画のカード(録画・ニコ動など)から、控えの鍵と行。控えられないなら null。
 *   YouTube の動画はここでは扱わない(background が全部の行を直接控える・カードは 200 行しかない)。
 * @param {any} wrap 置き場の値({ videoId, at, card })
 * @param {{ nowMs?: number }} [opts]
 * @returns {{ key: string, rows: any[] } | null}
 */
export function videoArchiveFromCardWrap(wrap, opts = {}) {
  const card = wrap && typeof wrap === 'object' && wrap.card && typeof wrap.card === 'object' ? wrap.card : null;
  if (!card) return null;
  // YouTube の動画のカードは控えない(background が全部の行を直接控える)。v0.1.2309 で YouTube のカードにもマーケHTML の ID が付くので明示して外す
  const plat = String(card.platform || '').trim();
  if (plat === 'youtube' || (!plat && card.kind === 'video')) return null;
  const key = videoArchiveKey(videoCardMarketingId(wrap));
  if (!key) return null;
  const now = Number(opts.nowMs) > 0 ? Math.floor(Number(opts.nowMs)) : 0;
  const source = Array.isArray(card.videoRows) && card.videoRows.length
    ? card.videoRows
    : nicoPeopleRecordRows(card, key.slice(VIDEO_ARCHIVE_KEY_PREFIX.length), now || Number(wrap.at) || 0);
  const rows = videoArchiveRowsFromRecordRows(source, { nowMs: now });
  return rows.length ? { key, rows } : null;
}

/**
 * storage に残ったカードを控えへ書き直すときの仕事。記録の鍵が付いたカードは null
 * (全部の行は vrec: にあり、カードの直近だけを vc: へコピーしない)。
 * YouTube のカードは videoArchiveFromCardWrap が外す。
 * @param {any} wrap
 * @param {{ nowMs?: number }} [opts]
 * @returns {{ key: string, rows: any[] } | null}
 */
export function archiveJobForStoredVideoCard(wrap, opts = {}) {
  if (!wrap || typeof wrap !== 'object') return null;
  if (wrap.card && typeof wrap.card === 'object' && wrap.card.recordKey) return null;
  // 記録を OFF にしていた間に出したカードからは書き直さない(OFF の間のコメントを、戻したあとに記録しない)
  if (wrap.recordingPaused === true) return null;
  return videoArchiveFromCardWrap(wrap, opts);
}

/**
 * 控えが上限を超えたときに消すもの。いちばん前に控えた動画から丸ごと消し、target まで戻す。
 *   いま書いた動画(keepKey)は最後まで残し、それだけで target を超えるときは、その動画の古いコメントから trimKeep 件消す。
 * @param {{ counts: Record<string, number>, lastAt?: Record<string, number>, keepKey?: string, cap?: number, target?: number }} input
 * @returns {{ total: number, dropKeys: string[], trimKeep: number }}
 */
export function planVideoArchivePrune(input) {
  const counts = input && typeof input.counts === 'object' && input.counts ? input.counts : {};
  const lastAt = input && typeof input.lastAt === 'object' && input.lastAt ? input.lastAt : {};
  const cap = Number(input?.cap) > 0 ? Math.floor(Number(input.cap)) : VIDEO_ARCHIVE_CAP;
  const target = Math.min(cap, Number(input?.target) > 0 ? Math.floor(Number(input.target)) : VIDEO_ARCHIVE_PRUNE_TO);
  const keepKey = String(input?.keepKey || '');
  let total = 0;
  for (const n of Object.values(counts)) total += Math.max(0, Number(n) || 0);
  if (total <= cap) return { total, dropKeys: [], trimKeep: 0 };
  const order = Object.keys(counts)
    .filter((k) => k !== keepKey && (Number(counts[k]) || 0) > 0)
    .sort((a, b) => (Number(lastAt[a]) || 0) - (Number(lastAt[b]) || 0) || (a < b ? -1 : a > b ? 1 : 0));
  /** @type {string[]} */
  const dropKeys = [];
  let remaining = total;
  for (const k of order) {
    if (remaining <= target) break;
    dropKeys.push(k);
    remaining -= Math.max(0, Number(counts[k]) || 0);
  }
  const trimKeep = remaining > target && keepKey && (Number(counts[keepKey]) || 0) > 0
    ? Math.min(Number(counts[keepKey]) || 0, remaining - target)
    : 0;
  return { total, dropKeys, trimKeep };
}

/**
 * 書き出しのコメント列に、控えから作った列を合わせる。控えが空なら今までの列のまま。
 *   同じ番号を優先し、番号のない写しだけ投稿者と本文で1対1に重ねる。並びは時刻の古い順。
 * @param {readonly any[] | null | undefined} primary 今までの列(記録・カードの行・書き出しの形)
 * @param {readonly any[] | null | undefined} archived 控えの列(書き出しの形)
 * @returns {any[]}
 */
export function mergeArchivedExportComments(primary, archived) {
  const base = Array.isArray(primary) ? primary : [];
  const arch = Array.isArray(archived) ? archived.filter((c) => c && typeof c === 'object') : [];
  if (!arch.length) return [...base];
  // 2026-12-17: 控えの行に名前が無いとき(ニコニコ動画は控えの名前が空)、カードの同じコメントの名前・数字の ID を使う
  const baseById = new Map();
  for (const c of base) {
    if (!c || typeof c !== 'object') continue;
    const id = String(c.commentId || c.id || '');
    if (id && !baseById.has(id)) baseById.set(id, c);
  }
  const out = arch.map((c) => {
    if (String(c.nickname || c.name || '').trim()) return c;
    const b = baseById.get(String(c.commentId || c.id || ''));
    if (!b || !String(b.nickname || b.name || '').trim()) {
      return /^nvc:/.test(String(c.channelId || c.userId || '')) ? { ...c, nickname: '名無しさん', name: '名無しさん' } : c;
    }
    const name = String(b.nickname || b.name).trim();
    const bid = String(b.userId || '').trim();
    return { ...c, nickname: name, name, ...(/^\d{1,18}$/.test(bid) ? { userId: bid, channelId: bid } : {}) };
  });
  // 両方に番号があるときは番号だけで照合する。番号のない写しは同じ人・本文の1件とだけ組む。
  const signature = (/** @type {any} */ c) => JSON.stringify([c.userId || '', c.text || '']);
  // 並びの番号は 5 桁まで。TikTok・Instagram などの投稿番号(長い数字)は番号として照合する。
  const fallback = (/** @type {string} */ id) => !id || /^(?:h:|stored_\d+$|vid:(?!s[mo]\d+:|nm\d+:).*:\d{1,5}$)/.test(id);
  /** @type {Map<string, number[]>} */
  const unnumbered = new Map();
  /** @type {Map<string, number>} */
  const available = new Map();
  const ids = new Set();
  for (const [i, c] of out.entries()) {
    const id = String(c.commentId || c.id || '');
    const sig = signature(c);
    if (fallback(id)) {
      const indices = unnumbered.get(sig) || [];
      indices.push(i);
      unnumbered.set(sig, indices);
    } else {
      ids.add(id);
      if (baseById.has(id)) continue;
    }
    available.set(sig, (available.get(sig) || 0) + 1);
  }
  const loose = [];
  for (const c of base) {
    if (!c || typeof c !== 'object') continue;
    const id = String(c.commentId || c.id || '');
    if (fallback(id)) { loose.push(c); continue; }
    if (ids.has(id)) continue;
    ids.add(id);
    const sig = signature(c);
    const i = unnumbered.get(sig)?.pop();
    if (i == null) out.push(c);
    else {
      out[i] = { ...out[i], id, commentId: id };
      available.set(sig, (available.get(sig) || 0) - 1);
    }
  }
  for (const c of loose) {
    const sig = signature(c);
    const n = available.get(sig) || 0;
    if (n) available.set(sig, n - 1);
    else out.push(c);
  }
  return out
    .map((c, i) => ({ c, i }))
    .sort((a, b) => (Number(a.c.capturedAt) || 0) - (Number(b.c.capturedAt) || 0) || a.i - b.i)
    .map((x) => x.c);
}
