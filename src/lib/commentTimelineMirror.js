// @ts-nocheck — 任意のコメント配列を歩く動的整形
/**
 * コメントタイムラインの「鏡」スナップショット純関数（council/liveview-wholesale-root-SYNTHESIS.md 第2段）。
 *
 * 狙い = 純Web応援ライブビューで「コメントが進む動き」を見せる。これまで純Webに送る鏡(laneMirror/
 *   statCardsMirror/northStarMirror)はコメントの流れを一切含まず、純Webでは応援タイムラインが常に
 *   「0コメント・まだ応援コメントがないのだ…」のまま=構造上コメントが進まなかった。
 *   → popup が既に手元に持つコメント配列(displayEntries)から【最新N件・最小フィールド】に間引いた
 *     スナップショットを鏡として publish→status が jsonBlob に相乗り→純Web が貼って「流れ」を出す。
 *
 * ★過去の重さ却下(丸ごとDOM鏡 v0.1.948)との違い= ここは「既に手元にある配列を最新N件に slice して
 *   最小フィールドだけ取る」純データ整形=毎paintで全DOM sanitize するような重い同期処理ではない。
 * ★最小フィールド = 表示に要る分だけ(時刻順表示+名前+本文+顔)。個人を新たに名寄せしない(既にある値のみ)。
 *
 * @typedef {{ at: number, name: string, text: string, avatarUrl: string, userId: string, kind: string, no?: string }} TimelineMirrorRow
 * @typedef {{ liveId: string, capturedAt: number, rows: TimelineMirrorRow[], totalSeen: number }} CommentTimelineMirrorSnapshot
 *
 * @module commentTimelineMirror
 */
import { anonymousIdenticonDataUrl } from './anonymousIdenticon.js';
import { isBackfilledComment } from './commentBeforeOpen.js';
import { createAppendOnlyRowsFold } from './appendOnlyRowsFold.js';
import { safeSlice } from './htmlText.js';
import { vposToWallMs } from './vposBase.js';

/** 鏡に載せる最新件数の上限(純Webで「流れ」を見せるのに十分・容量を抑える)。 */
export const TIMELINE_MIRROR_CAP = 60;
/** 1スナップショットの容量上限(超えたら cap を半減して作り直す=status/送信を重くしない)。 */
const TIMELINE_MIRROR_MAX_JSON_BYTES = 256 * 1024;
/** 本文の最大長(長文コメントで容量が膨らむのを防ぐ)。 */
const TIMELINE_TEXT_MAX = 120;
/** String.prototype.trim と同じ空白の定義(WhiteSpace+LineTerminator)で「空白以外が1文字でもあるか」。 */
const NON_SPACE_RE = /\S/;

function s(v) {
  return String(v == null ? '' : v).trim();
}

/**
 * コメント・ギフトの行の実時刻(epoch ms)。at → date → capturedAt の順に、正の数の最初の値。
 *   vpos は「基準からの 1/100 秒」で時刻ではない(通信の行は vpos=60000 のような小さな数を持つ)。
 *   時刻の欄が無いときだけ、基準が分かれば vposToWallMs で直す。基準が無ければ使わない。取れなければ 0。
 * @param {unknown} row
 * @param {unknown} [vposBaseMs] vpos の基準(epoch ms)
 * @returns {number}
 */
export function pickRowWallMs(row, vposBaseMs) {
  if (!row || typeof row !== 'object') return 0;
  // 記録の全行に毎回かかる。3つを配列に入れて回すと、2万行の YouTube で20秒に576MBのごみが出た(2026-12-24 計測)。
  return positiveMs(row.at) || positiveMs(row.date) || positiveMs(row.capturedAt) || (vposToWallMs(row.vpos, vposBaseMs) ?? 0);
}

/** 正の有限な数ならその値、それ以外は 0。 */
function positiveMs(v) {
  if (v == null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * 時刻の新しい行を cap 件だけ覚える(同じ時刻は後ろの行が新しい)。
 * @param {number} cap
 */
function createNewestRows(cap) {
  /** @type {{ row: any, at: number, index: number }[]} */
  let kept = [];
  let floor = -1;
  const trim = () => {
    kept.sort((x, y) => x.at - y.at || x.index - y.index);
    kept = kept.slice(-cap);
    if (kept.length === cap) floor = kept[0].at;
  };
  return {
    add(/** @type {any} */ row, /** @type {number} */ at, /** @type {number} */ index) {
      if (at < floor) return;
      kept.push({ row, at, index });
      if (kept.length >= cap * 4) trim();
    },
    /** 新しい cap 件(記録の並び順) */
    list() {
      trim();
      return [...kept].sort((x, y) => x.index - y.index);
    }
  };
}

/**
 * 大きな記録の「全行に本文があるか・時刻順に並んでいるか・最後の時刻」。3秒ごとに10万行を頭から見ていたので、増えた行だけ見る(2026-12-27)。
 * 時刻順でない記録(過去のコメントを後ろから読んだニコ生)は、新しい方の TIMELINE_MIRROR_CAP 件も一緒に控える。
 * 本文の無い行は名前と顔の解決で載るかどうかが変わるので、1行でもあれば使わない(allText=false)。
 */
const textRowsFold = createAppendOnlyRowsFold({
  init: () => ({ allText: true, sorted: true, lastAt: 0, newest: createNewestRows(TIMELINE_MIRROR_CAP) }),
  step: (st, row, index) => {
    if (!st.allText) return;
    if (!row || typeof row !== 'object' || !NON_SPACE_RE.test(String(row.text == null ? '' : row.text))) {
      st.allText = false;
      return;
    }
    const at = pickRowWallMs(row);
    if (st.lastAt > at) st.sorted = false;
    st.lastAt = at;
    st.newest.add(row, at, index);
  },
  minRows: 5000,
  slots: 1
});

/** コメント1件 → 鏡 row(最小フィールド)。表示名/本文/顔/時刻のみ。null は捨てる。 */
function toTimelineRow(item, resolveName, resolveAvatar, asGift = false) {
  const it = item && typeof item === 'object' ? item : null;
  if (!it) return null;
  // v0.1.1736: 保存されたギフト(nls_gift_events_<lv>・giftEventStore.normalizeGiftEvent)は at ではなく capturedAt を持つ。
  // 通信(NDGR)の行の vpos は時刻ではない(以前は vpos を時刻にして「2万日前」・並びの先頭へ落ちていた)。
  const at = pickRowWallMs(it);
  const text = safeSlice(s(it.text), TIMELINE_TEXT_MAX);
  const userId = s(it.userId);
  // name/avatar は「既に手元で解決済みの値」を呼び出し側から渡す(新たな名寄せ・fetch はしない)。
  const name = typeof resolveName === 'function' ? s(resolveName(it)) : s(it.nickname);
  const avatarUrl = typeof resolveAvatar === 'function' ? s(resolveAvatar(it)) : s(it.avatarUrl);
  // v0.1.1736: ギフト配列から来た行は必ずギフト扱い(保存されたギフトは kind も isGift も持たない=
  //   従来はコメント扱いになり、品名と pt が落ちて時刻 0 の行になっていた)。
  const kind = s(it.kind) || (asGift || it.isGift ? 'gift' : 'comment');
  // 本文も名前も顔も無い行は鏡に載せても無意味=捨てる。
  if (!text && !name && !avatarUrl) return null;
  // v0.1.1717: userId から決定的に作れる匿名 identicon(data: SVG・約2KB)は鏡に載せない(消費側が userId から同じ絵を作る)。
  //   実測: 1回144KBのうち137KB(95%)がこれで、全拡張画面へ全文配信されていた。一致するときだけ省く=別の絵(合成した顔など)は残す。
  const avatarSlim = userId && avatarUrl.startsWith('data:image/svg+xml') && avatarUrl === anonymousIdenticonDataUrl(userId) ? '' : avatarUrl;
  const row = {
    at,
    name,
    text,
    avatarUrl: avatarSlim,
    userId,
    kind
  };
  // ③応援タイムライン丸写し(第1号): ギフト行は itemName/point を保持=③でも「誰が何を(何pt)」を出す。
  //   コメント行には付けない(容量ムダ)。値が無ければフィールドごと省く(鏡を膨らませない)。
  // v0.1.1735: コメント番号(放送内で一意・増える)を載せる=スマホが「新しく来た1件」を確実に見分けられる
  //   (読み上げ・効果音で同じコメントを2度扱わない)。番号が無い行には付けない(偽番号を作らない)。
  const no = s(it.commentNo ?? it.no);
  if (kind !== 'gift' && /^\d{1,10}$/.test(no)) row.no = no;
  // さかのぼって読み足した過去分の印。落とすと、スマホへ送る声が過去のコメントを新着として読む。
  if (kind !== 'gift' && isBackfilledComment(it)) row.skipVoice = true;
  if (kind === 'gift') {
    const itemName = safeSlice(s(it.itemName ?? it.giftName ?? it.name), TIMELINE_TEXT_MAX);
    const point = Math.max(0, Math.floor(Number(it.point ?? it.contribution) || 0));
    if (itemName) row.itemName = itemName;
    if (point > 0) row.point = point;
  }
  return row;
}

/**
 * コメント配列(+任意のギフト配列)から最新N件のタイムライン鏡を組む純関数。
 * @param {object} args
 * @param {string} args.liveId
 * @param {any[]} args.comments       popup が手元に持つコメント配列(displayEntries 等)
 * @param {any[]} [args.giftEvents]   ギフトイベント配列(任意・コメントと時刻順に統合)
 * @param {number} args.capturedAt    epoch ms(producer 側で渡す=テスト容易)
 * @param {(c:any)=>string} [args.resolveName]   既解決の表示名を返す(新規名寄せはしない)
 * @param {(c:any)=>string} [args.resolveAvatar] 既解決の顔URLを返す
 * @param {number} [args.cap]
 * @returns {CommentTimelineMirrorSnapshot|null}
 */
export function buildCommentTimelineMirrorSnapshot(args) {
  const a = args && typeof args === 'object' ? args : {};
  const liveId = s(a.liveId).toLowerCase();
  const comments = Array.isArray(a.comments) ? a.comments : [];
  const gifts = Array.isArray(a.giftEvents) ? a.giftEvents : [];
  const capturedAt = Number(a.capturedAt) || 0;
  if (!comments.length && !gifts.length) return null;

  // ★v0.1.1981: 全行を鏡の形に直してから最新 cap 件を取っていた(8万行の配信で、顔と名前の解決を8万回・3秒ごと)。
  //   載るのは最新 cap 件だけなので、先に「載る行か」と時刻だけを軽く見て並べ、鏡の形に直すのは最新 cap 件だけにする。
  //   結果(rows・totalSeen)は前と同じ(commentTimelineMirror.test.js の同値テスト)。
  // ★2026-12-06: 載る行かどうかの判定で本文を切り詰めた写しを作らず(空白以外が1文字でもあるかだけ見る=trim の空白と同じ定義)、
  //   行ごとの包み({it,gift,at})も作らない。時刻順に並んでいれば(ふつうそう)並べ替えもしない(安定ソートしても同じ並び)。
  //   4万行・3秒ごとに、4万個の包みと切り詰めた本文を作って並べ替えていた(遅い PC の計測)。結果は前と同じ。
  // ★2026-12-06(続き): 時刻順に並んでいるとき(ふつう)は、載る行の数と並びだけ先に数え、行そのものは
  //   うしろから cap 件だけ拾う(4万行ぶんの控えの配列を3本作らない・遅い PC でごみ集めが重かった)。
  //   並んでいないときだけ今までどおり全部控えて並べ替える。結果(rows・totalSeen)は同じ。
  /** 載る行なら時刻(0 以上)、載らない行なら -1。toTimelineRow と同じ判定。 */
  const keepAt = (it, gift) => {
    const o = it && typeof it === 'object' ? it : null;
    if (!o) return -1;
    // 本文がある行は必ず載る。本文が無い行だけ、名前と顔まで見て決める。
    if (!NON_SPACE_RE.test(String(o.text == null ? '' : o.text)) && !toTimelineRow(o, a.resolveName, a.resolveAvatar, gift)) return -1;
    return pickRowWallMs(o);
  };
  let totalSeen = 0;
  let sorted = true;
  let lastAt = 0;
  const countPass = (arr, gift) => {
    for (let i = 0; i < arr.length; i += 1) {
      const at = keepAt(arr[i], gift);
      if (at < 0) continue;
      if (sorted && totalSeen && lastAt > at) sorted = false;
      lastAt = at;
      totalSeen += 1;
    }
  };
  const known = textRowsFold.fold(comments);
  if (comments.length && known.allText) {
    totalSeen = comments.length;
    sorted = known.sorted;
    lastAt = known.lastAt;
  } else {
    countPass(comments, false);
  }
  countPass(gifts, true);
  if (!totalSeen) return null;

  let cap = Number.isFinite(a.cap) && a.cap > 0 ? Math.floor(a.cap) : TIMELINE_MIRROR_CAP;

  /** 末尾から数えて最新の行(古→新)。tailIt[j] は全体の位置 totalSeen - tailIt.length + j。 */
  /** @type {any[]} */
  let tailIt = [];
  /** @type {boolean[]} */
  let tailGift = [];
  if (sorted) {
    const want = Math.min(totalSeen, cap);
    const pickBack = (arr, gift) => {
      for (let i = arr.length - 1; i >= 0 && tailIt.length < want; i -= 1) {
        if (keepAt(arr[i], gift) < 0) continue;
        tailIt.push(arr[i]);
        tailGift.push(gift);
      }
    };
    pickBack(gifts, true);
    pickBack(comments, false);
    tailIt.reverse();
    tailGift.reverse();
  } else {
    // 新しい順の控えがあれば、10万行をもう一度集めない(同じ結果)
    const newest = known.allText && comments.length && cap <= TIMELINE_MIRROR_CAP ? known.newest.list() : null;
    // 並んでいない: 全部控えて時刻順(同時刻は元の順)に並べ替え、最新 cap 件を取る。
    /** @type {any[]} */
    const keptIt = [];
    /** @type {boolean[]} */
    const keptGift = [];
    /** @type {number[]} */
    const keptAt = [];
    const collect = (arr, gift) => {
      for (let i = 0; i < arr.length; i += 1) {
        const at = keepAt(arr[i], gift);
        if (at < 0) continue;
        keptIt.push(arr[i]);
        keptGift.push(gift);
        keptAt.push(at);
      }
    };
    if (newest) {
      for (const r of newest) {
        keptIt.push(r.row);
        keptGift.push(false);
        keptAt.push(r.at);
      }
    } else {
      collect(comments, false);
    }
    collect(gifts, true);
    const order = keptAt.map((_, i) => i);
    order.sort((x, y) => keptAt[x] - keptAt[y]);
    const take = order.slice(-Math.min(totalSeen, cap));
    tailIt = take.map((k) => keptIt[k]);
    tailGift = take.map((k) => keptGift[k]);
  }
  /** @type {Map<number, any>} 末尾から数えた位置 → 鏡の行(同じ行を2度直さない) */
  const built = new Map();
  const tailBase = totalSeen - tailIt.length;
  const merged = {
    /** @param {number} negCap slice(-cap) と同じ(cap は最初の cap 以下) */
    slice(negCap) {
      const n = Math.min(tailIt.length, Math.max(0, -negCap));
      const out = [];
      for (let i = totalSeen - n; i < totalSeen; i += 1) {
        let row = built.get(i);
        if (!row) {
          const j = i - tailBase;
          row = toTimelineRow(tailIt[j], a.resolveName, a.resolveAvatar, tailGift[j]);
          built.set(i, row);
        }
        out.push(row);
      }
      return out;
    }
  };

  let rows = merged.slice(-cap);
  let snap = { liveId, capturedAt, rows, totalSeen };
  // 容量二段ガード: 超えたら cap を半減して作り直す(status/送信を重くしない)。
  for (let guard = 0; guard < 4; guard += 1) {
    let bytes = 0;
    try { bytes = JSON.stringify(snap).length; } catch { bytes = 0; }
    if (bytes <= TIMELINE_MIRROR_MAX_JSON_BYTES || rows.length <= 8) break;
    cap = Math.max(8, Math.floor(cap / 2));
    rows = merged.slice(-cap);
    snap = { liveId, capturedAt, rows, totalSeen };
  }
  return snap;
}

/**
 * 鏡 row が「流れ」描画に使える最小要件を満たすか(純Web/status が描く前のガード)。
 * @param {any} row
 * @returns {boolean}
 */
export function isTimelineMirrorRowRenderable(row) {
  const r = row && typeof row === 'object' ? row : null;
  if (!r) return false;
  return Boolean(s(r.text) || s(r.name) || s(r.avatarUrl));
}

/**
 * 鏡スナップショットから描画用の row 配列を復元する(古→新の順を保証・空行を除去)。
 * @param {CommentTimelineMirrorSnapshot|null|undefined} snap
 * @returns {TimelineMirrorRow[]}
 */
export function restoreCommentTimelineRows(snap) {
  const rows = snap && Array.isArray(snap.rows) ? snap.rows : [];
  return rows.filter(isTimelineMirrorRowRenderable);
}

/**
 * ③WEB応援タイムライン丸写し(第1号・reference_web_mirror_parity_SYNTHESIS.md A-4)。
 *   鏡 row {at, name, text, avatarUrl, userId, kind} を、①拡張の応援タイムライン描画
 *   (supportTimelineHtml.js の buildSupportTimelineBodyHtml)が食う TimelineItem 形へ変換する純関数。
 *
 * ★なぜアダプタが要るか: 鏡は最小フィールド(name)だが TimelineItem は nickname/commentNo/selfPosted/key を要求。
 *   ①の buildSupportActivityTimeline は storage 生データ入力で③には無い。鏡は既に jsonBlob に載っている
 *   ため、生データ全送(却下済みDOMシリアライズ)でなく「鏡→TimelineItem 変換」で丸写しを成立させる。
 * ★並び: restore は古→新だが、①の refreshSupportActivityTimeline は order:'desc'(新しい順)。
 *   丸写しの並びを揃えるため desc で返す。
 * ★key: React風の一意キー。${kind}:${userId||'anon'}:${at}:${index} で全件一意を保証。
 *
 * @param {import('./commentTimelineMirror.js').CommentTimelineMirrorSnapshot|null|undefined} snap
 * @returns {import('./supportActivityTimeline.js').TimelineItem[]} 新しい順(desc)
 */
export function restoreTimelineItemsForHtml(snap) {
  const rows = restoreCommentTimelineRows(snap); // 描画可能(空行除去)・古→新
  const items = rows.map((r, index) => {
    const at = Number.isFinite(Number(r.at)) && Number(r.at) > 0 ? Number(r.at) : 0;
    const userId = s(r.userId);
    const nickname = s(r.name);
    const avatarUrl = s(r.avatarUrl);
    const text = s(r.text);
    const key = `${s(r.kind) || 'comment'}:${userId || 'anon'}:${at}:${index}`;
    if (s(r.kind) === 'gift') {
      return {
        kind: 'gift',
        at,
        key,
        userId,
        nickname,
        // 鏡が itemName を持てば透過、無ければ本文(text)をギフト名にフォールバック。
        itemName: s(r.itemName) || text,
        point: Math.max(0, Math.floor(Number(r.point) || 0)),
        message: '',
        avatarUrl
      };
    }
    return {
      kind: 'comment',
      at,
      key,
      userId,
      nickname,
      text,
      commentNo: s(r.no), // v0.1.1735: 鏡が番号を持てば透過(無ければ空=偽番号を作らない)
      avatarUrl,
      selfPosted: false // ③は視聴専用=自分の投稿という概念が無い
    };
  });
  // 新しい順(desc)。at 同値は元の古→新順を保つ安定ソートの逆=index で決定的に。
  items.reverse();
  return /** @type {any} */ (items);
}

/**
 * v0.1.1753: 保存済みの鏡のほうが新しければ、書こうとしている鏡で上書きしない(古い中身の巻き戻し防止)。
 *   ★なぜ: この鏡は content(視聴タブの手元の最新N件)と popup(鏡バンドルの flush)の2か所が同じキーに書く。
 *   popup の合流バッファは鏡が変わらなくても15秒ごとに書き直すため、popup 側が配信の最初の頃(1件・no 75)で
 *   止まっていると、content が書いた新しい鏡(30件・no 509→523)を交互に古い物へ戻していた
 *   (2026-10-22 実機: スマホ会場の席が約2分半0になった。サーバーの中身を10秒ごとに見て、2種類が交互に入るのを確認)。
 *   同じ配信で保存済みの capturedAt が新しいときだけ書かない。配信が違う・形が読めないときは従来どおり書く。
 * @param {unknown} stored 今 storage にある鏡
 * @param {unknown} next 書こうとしている鏡
 * @returns {boolean} true=書かない
 */
export function isStoredTimelineMirrorNewer(stored, next) {
  if (!stored || typeof stored !== 'object' || !next || typeof next !== 'object') return false;
  const s = /** @type {Record<string, unknown>} */ (stored);
  const n = /** @type {Record<string, unknown>} */ (next);
  const sLive = String(s.liveId || '').trim().toLowerCase();
  if (!sLive || sLive !== String(n.liveId || '').trim().toLowerCase()) return false;
  const sAt = Number(s.capturedAt) || 0;
  const nAt = Number(n.capturedAt) || 0;
  return sAt > 0 && nAt > 0 && sAt > nAt;
}
