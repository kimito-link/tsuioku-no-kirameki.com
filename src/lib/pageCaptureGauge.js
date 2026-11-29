/**
 * このページの取り込み計器(v0.1.2275)。
 * 画面にある → 取れた → 出ている の件数と、途中で落ちたところを、詳しい状況の中に出す。
 * 件数と短い理由だけ(名前は出さない)。新しい通信・タイマー・監視・許可は使わない。
 */

import { escapeHtml } from './htmlEscape.js';
import { computePseudoLvForVideoId, isYtPseudoLvShape } from './youtube/ytPseudoLv.js';
import { vodIdentityFromPageKey } from './videoWatch/vodWatchUrl.js';
import { videoSeatEligibleAuthorCount } from './videoVenueGrid.js';
import { officialMetricsFromFacts, officialMetricValue } from './videoWatch/videoOfficialMetrics.js';
import { OFFICIAL_METRIC_LABELS } from './videoWatch/videoOfficialMetrics.js';

/** @typedef {{ page: number|null, captured: number|null, shown: number|null, drop: string, tone: 'ok'|'warn'|'' }} PageCaptureStage */
/** @typedef {{
 *   platform: string,
 *   contentKind: string,
 *   verdict: string,
 *   verdictTone: 'ok'|'warn'|'',
 *   faces: PageCaptureStage,
 *   order: { label: string, tone: 'ok'|'warn'|'', drop: string },
 *   text: PageCaptureStage,
 *   reply: PageCaptureStage,
 *   likes: PageCaptureStage,
 *   gifts: PageCaptureStage,
 *   sentiment: { label: string, tone: 'ok'|'warn'|'', drop: string, colors?: string[], summaryLabel?: string },
 *   headcount: { header: number|null, capturedAuthors: number|null, drop: string, tone: 'ok'|'warn'|'' },
 *   officialLikes?: PageCaptureStage,
 *   officialHype?: PageCaptureStage,
 *   officialBookmarks?: PageCaptureStage,
 *   officialGifts?: PageCaptureStage,
 *   sig: string,
 *   empty: boolean,
 * }} PageCaptureGauge */

/**
 * 横の欄の liveId や録画の鍵を、古い snapshot の videoId より先に使う。
 * @param {unknown[]} candidates
 * @returns {string}
 */
function firstWatchId(candidates) {
  let first = '';
  for (let i = 0; i < candidates.length; i += 1) {
    const s = String(candidates[i] || '').trim();
    if (!s) continue;
    if (vodIdentityFromPageKey(s)) return s;
    if (!first) first = s;
  }
  return first;
}

/** @param {unknown} x @returns {number|null} */
function numOrNull(x) {
  if (x == null || x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

/** @param {unknown} x @returns {number} */
function num0(x) {
  const n = numOrNull(x);
  return n == null ? 0 : n;
}

/**
 * 画面→取れた→出ている の落ち方を、短い日本語にする。
 * @param {string} label
 * @param {number|null} page
 * @param {number|null} captured
 * @param {number|null} shown
 * @param {{ missingConcept?: boolean, missingHint?: string, okHint?: string }} [opts]
 * @returns {{ drop: string, tone: 'ok'|'warn'|'' }}
 */
export function describeCaptureDrop(label, page, captured, shown, opts = {}) {
  try {
    const o = opts && typeof opts === 'object' ? opts : {};
    // このサービスにその項目が無いときは、0件や未取得と書かない
    if (o.missingConcept === true) {
      return { drop: o.missingHint || 'このサービスには無い', tone: '' };
    }
    const p = captureDropCount(page);
    const c = captureDropCount(captured);
    const s = captureDropCount(shown);
    if (p === null && c === null && s === null) return { drop: '未計測', tone: '' };
    if (p === 0 && (c === 0 || c === null) && (s === 0 || s === null)) {
      return { drop: 'このページでは0件', tone: '' };
    }
    if (p === null && (c === 0 || c === null) && (s === 0 || s === null)) {
      return { drop: '未取得', tone: '' };
    }
    if (p !== null && p > 0 && (c === null || c === 0)) {
      return { drop: '画面にはあるが、まだ取れていない', tone: 'warn' };
    }
    if (c !== null && c > 0 && (s === null || s === 0)) {
      if (label === '本文' || label === '顔') return { drop: '本文がまだ無く、会場に出していない', tone: 'warn' };
      return { drop: '取れたが、画面には出していない', tone: 'warn' };
    }
    if (p !== null && c !== null && c < p) {
      return { drop: `${(p - c).toLocaleString('ja-JP')}件は取れていない`, tone: 'warn' };
    }
    if (c !== null && s !== null && s < c) {
      return { drop: o.okHint || `${(c - s).toLocaleString('ja-JP')}件は同じ人にまとめたか、席の上限で出していない`, tone: 'ok' };
    }
    return { drop: o.okHint || 'そろっている', tone: 'ok' };
  } catch {
    return { drop: '未計測', tone: '' };
  }
}

/** @param {unknown} value @returns {number|null} 計器の件数。数値で 0 以上のときだけ数え、それ以外は未計測(null)。 */
function captureDropCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * @param {{ page?: string[], captured?: string[], shown?: string[] }} keys
 * @returns {{ label: string, tone: 'ok'|'warn'|'', drop: string }}
 */
/**
 * 顔の照合キー(@ の有無・大文字小文字・前後の空白を揃える)。
 * ページの authorKeys(表示名)とカードの row.id(UC…)を同じ土俵に乗せるため、呼び出し側も同じ関数を使う。
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeAuthorKey(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/^@/, '');
}

/** 並び比較用の短い印。名前そのものは計器の入力に残さない。
 * @param {unknown} value
 * @param {string} [kind]
 * @returns {string}
 */
function orderToken(value, kind) {
  const raw = String(value || '');
  let k = raw;
  let prefix = kind || '';
  const split = raw.indexOf(':');
  if (!prefix && (raw.startsWith('uc:') || raw.startsWith('h:'))) {
    prefix = raw.slice(0, split);
    k = raw.slice(split + 1);
  }
  k = normalizeAuthorKey(k);
  if (!k) return '';
  let h = 2166136261;
  for (let i = 0; i < k.length; i += 1) h = Math.imul(h ^ k.charCodeAt(i), 16777619);
  const tok = (h >>> 0).toString(16);
  return prefix ? `${prefix}:${tok}` : tok;
}


/**
 * @param {{ page?: string[], captured?: string[], shown?: string[] }} keys
 * @returns {{ label: string, tone: 'ok'|'warn'|'', drop: string }}
 */
export function describeOrderMatch(keys) {
  const page = Array.isArray(keys?.page) ? keys.page.map(String).filter(Boolean) : [];
  const shownRaw = Array.isArray(keys?.shown) && keys.shown.length ? keys.shown : (Array.isArray(keys?.captured) ? keys.captured : []);
  const shown = shownRaw.map(String).filter(Boolean);
  if (!page.length || !shown.length) return { label: '未計測', tone: '', drop: '並びを比べる id が足りない' };
  const kindOf = (/** @type {string} */ tok) => (tok.includes(':') ? tok.slice(0, tok.indexOf(':')) : 'h');
  const pageKinds = new Set(page.map(kindOf));
  const shownKinds = new Set(shown.map(kindOf));
  const common = ['uc', 'h'].filter((k) => pageKinds.has(k) && shownKinds.has(k));
  if (!common.length) return { label: '未計測', tone: '', drop: '同じ種類の投稿者 id が無いので、まだ比べられない' };
  const kind = common[0];
  const pageIds = page.filter((tok) => kindOf(tok) === kind);
  const shownIds = shown.filter((tok) => kindOf(tok) === kind);
  if (!pageIds.length || !shownIds.length) return { label: '未計測', tone: '', drop: '同じ種類の投稿者 id が無いので、まだ比べられない' };
  const n = Math.min(pageIds.length, shownIds.length, 20);
  let same = 0;
  for (let i = 0; i < n; i += 1) if (pageIds[i] === shownIds[i]) same += 1;
  if (same === n) return { label: '同じ', tone: 'ok', drop: 'コメント欄と同じ' };
  return { label: '違う', tone: 'warn', drop: '新しい順などに並べ替えたため、コメント欄と違う' };
}

/**
 * 動画の公式指標(高評価・ハイプ等)。画面=取れた=出ている(新しい通信はせず、ページの公式の数を読む)。
 * @param {string} label
 * @param {any} metric
 * @param {string} missingHint
 * @returns {PageCaptureStage}
 */
function officialStage(label, metric, missingHint) {
  if (!metric || metric.state === 'missingConcept') {
    return { page: 0, captured: 0, shown: 0, ...describeCaptureDrop(label, 0, 0, 0, { missingConcept: true, missingHint }) };
  }
  const n = officialMetricValue(metric);
  if (n == null) return { page: null, captured: null, shown: null, ...describeCaptureDrop(label, null, null, null) };
  return { page: n, captured: n, shown: n, ...describeCaptureDrop(label, n, n, n) };
}

/**
 * @param {any} input
 * @returns {PageCaptureGauge}
 */
export function buildPageCaptureGauge(input) {
  const src = input && typeof input === 'object' ? input : {};
  const platform = String(src.platform || '').trim() || '';
  const contentKind = String(src.contentKind || '').trim() || '';
  const concepts = src.concepts && typeof src.concepts === 'object' ? src.concepts : {};
  const facesIn = src.faces || {};
  const textIn = src.text || {};
  const replyIn = src.reply || {};
  const likesIn = src.likes || {};
  const giftsIn = src.gifts || {};
  const facesDrop = describeCaptureDrop('顔', numOrNull(facesIn.page), numOrNull(facesIn.captured), numOrNull(facesIn.shown), { okHint: src.facesOkHint });
  const textDrop = describeCaptureDrop('本文', numOrNull(textIn.page), numOrNull(textIn.captured), numOrNull(textIn.shown));
  const replyDrop = describeCaptureDrop('返信先', numOrNull(replyIn.page), numOrNull(replyIn.captured), numOrNull(replyIn.shown), {
    missingConcept: concepts.reply === false,
    missingHint: 'このサービスのコメントに返信は無い',
  });
  const likesDrop = describeCaptureDrop('👍', numOrNull(likesIn.page), numOrNull(likesIn.captured), numOrNull(likesIn.shown), {
    missingConcept: concepts.likes === false,
    missingHint: 'このサービスのコメントに👍は無い',
  });
  const giftsDrop = describeCaptureDrop('ギフト', numOrNull(giftsIn.page), numOrNull(giftsIn.captured), numOrNull(giftsIn.shown), {
    missingConcept: concepts.gifts === false,
    missingHint: 'このサービスには無い',
  });
  /** @type {{ label: string, tone: 'ok'|'warn'|'', drop: string }} */
  const order = concepts.order === false
    ? { label: '—', tone: '', drop: 'このサービスには無い' }
    : describeOrderMatch(src.orderKeys || {});
  const sent = src.sentiment && typeof src.sentiment === 'object' ? src.sentiment : {};
  const pos = num0(sent.positive);
  const neg = num0(sent.negative);
  const neu = num0(sent.neutral);
  const sentShown = pos + neg + neu;
  const sentColors = Array.isArray(sent.colors)
    ? sent.colors.filter((/** @type {unknown} */ c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 120)
    : [];
  const sentLabel = String(sent.summaryLabel || '').trim().slice(0, 40);
  /** @type {{ label: string, tone: ''|'ok'|'warn', drop: string, colors: string[], summaryLabel: string }} */
  let sentiment;
  if (concepts.sentiment === false) sentiment = { label: '—', tone: '', drop: 'このサービスには無い', colors: [], summaryLabel: '' };
  else if (sentShown <= 0) sentiment = { label: '未計測', tone: '', drop: num0(textIn.captured) <= 0 ? '未取得' : '未計測', colors: [], summaryLabel: '' };
  else {
    const base = `前向き ${pos} / 気になる ${neg} / ふつう ${neu}`;
    sentiment = {
      label: String(sentShown),
      tone: 'ok',
      drop: sentLabel ? `${base}（${sentLabel}）` : base,
      colors: sentColors,
      summaryLabel: sentLabel,
    };
  }

  const header = numOrNull(src.headerCount);
  const capturedAuthors = numOrNull(src.capturedAuthors ?? facesIn.captured);
  /** @type {{ header: number|null, capturedAuthors: number|null, drop: string, tone: ''|'ok'|'warn' }} */
  let head;
  if (header == null && capturedAuthors == null) head = { header: null, capturedAuthors: null, drop: '未計測', tone: '' };
  else if (header != null && capturedAuthors != null && header !== capturedAuthors) {
    const d = Math.abs(capturedAuthors - header);
    head = { header, capturedAuthors, drop: `${d.toLocaleString('ja-JP')}人差。見出しと取れた投稿者が違う`, tone: 'warn' };
  } else if (header != null && capturedAuthors != null) head = { header, capturedAuthors, drop: '一致', tone: 'ok' };
  else head = { header, capturedAuthors, drop: '片方だけの数字', tone: '' };

  const faces = { page: numOrNull(facesIn.page), captured: numOrNull(facesIn.captured), shown: numOrNull(facesIn.shown), ...facesDrop };
  const text = { page: numOrNull(textIn.page), captured: numOrNull(textIn.captured), shown: numOrNull(textIn.shown), ...textDrop };
  const reply = { page: numOrNull(replyIn.page), captured: numOrNull(replyIn.captured), shown: numOrNull(replyIn.shown), ...replyDrop };
  const likes = { page: numOrNull(likesIn.page), captured: numOrNull(likesIn.captured), shown: numOrNull(likesIn.shown), ...likesDrop };
  const gifts = { page: numOrNull(giftsIn.page), captured: numOrNull(giftsIn.captured), shown: numOrNull(giftsIn.shown), ...giftsDrop };
  const officialLikes = contentKind === 'video' ? officialStage(OFFICIAL_METRIC_LABELS.likes, src.officialLikes, 'このサービスに動画の高評価は無い') : undefined;
  const officialHype = contentKind === 'video' ? officialStage(OFFICIAL_METRIC_LABELS.hype, src.officialHype, 'このサービスにハイプポイントは無い') : undefined;
  const officialBookmarks = contentKind === 'video' ? officialStage(OFFICIAL_METRIC_LABELS.bookmarks, src.officialBookmarks, 'このサービスに動画のマイリストは無い') : undefined;
  const officialGifts = contentKind === 'video' ? officialStage(OFFICIAL_METRIC_LABELS.gifts, src.officialGifts, 'このサービスに動画の公式ギフト数は無い') : undefined;

  const empty = [faces.page, faces.captured, faces.shown, text.page, text.captured, text.shown, header, capturedAuthors].every((n) => n == null || n === 0);

  let verdict = 'このページの取り込みを数えています。';
  let verdictTone = /** @type {'ok'|'warn'|''} */ ('');
  if (num0(faces.captured) > 0 && (faces.shown === 0 || faces.shown == null) && num0(text.captured) === 0 && num0(text.shown) === 0) {
    verdict = '⚠️ 本文が取れていないので、会場に誰も出ていません。';
    verdictTone = 'warn';
  } else if (order.tone === 'warn' || head.tone === 'warn' || faces.tone === 'warn' || text.tone === 'warn') {
    verdict = '⚠️ 途中で落ちている項目があります。下の表の「途中で落ちたところ」を見てください。';
    verdictTone = 'warn';
  } else if (!empty && (order.tone === 'ok' || contentKind !== 'video') && (head.tone === 'ok' || head.tone === '')) {
    verdict = contentKind === 'video'
      ? '✅ コメント欄と同じ並びで、顔・本文・人数がそろっています。'
      : '✅ 顔・本文・人数がそろっています。';
    verdictTone = 'ok';
  } else if (empty) {
    verdict = 'まだこのページからコメントを取れていません。';
    verdictTone = '';
  }

  const sig = [
    platform, contentKind, verdict, verdictTone,
    faces.page, faces.captured, faces.shown, faces.drop, faces.tone,
    text.page, text.captured, text.shown, text.drop, text.tone,
    reply.page, reply.captured, reply.shown, reply.drop, reply.tone,
    likes.page, likes.captured, likes.shown, likes.drop, likes.tone,
    gifts.page, gifts.captured, gifts.shown, gifts.drop, gifts.tone,
    order.label, order.drop, order.tone,
    sentiment.label, sentiment.drop, sentiment.tone, (sentiment.colors || []).join(','), sentiment.summaryLabel,
    header, capturedAuthors, head.drop, head.tone,
    officialLikes && officialLikes.page, officialLikes && officialLikes.drop,
    officialHype && officialHype.page, officialHype && officialHype.drop,
    officialBookmarks && officialBookmarks.page, officialBookmarks && officialBookmarks.drop,
    officialGifts && officialGifts.page, officialGifts && officialGifts.drop,
  ].join('|');

  return {
    platform, contentKind, verdict, verdictTone,
    faces, order, text, reply, likes, gifts, sentiment, headcount: head,
    ...(officialLikes ? { officialLikes } : {}),
    ...(officialHype ? { officialHype } : {}),
    ...(officialBookmarks ? { officialBookmarks } : {}),
    ...(officialGifts ? { officialGifts } : {}),
    sig, empty,
  };
}

/** @param {number|null} n */
function cellNum(n) {
  return n == null ? '未計測' : String(n);
}

/**
 * 詳しい状況の中に入れる計器の中身(外側の #pageCaptureGauge は呼び出し側)。
 * @param {PageCaptureGauge|null|undefined} gauge
 * @returns {string}
 */
export function pageCaptureGaugeInnerHtml(gauge) {
  if (!gauge) return '';
  const where = [kindLabel(gauge.platform, gauge.contentKind)].filter(Boolean).join('・');
  const vCls = gauge.verdictTone === 'warn' ? ' nl-page-gauge__verdict--warn' : gauge.verdictTone === 'ok' ? ' nl-page-gauge__verdict--ok' : '';
  /** @param {string} name @param {PageCaptureStage} st */
  const row = (name, st) =>
    `<tr><td>${escapeHtml(name)}</td><td class="num">${escapeHtml(cellNum(st.page))}</td><td class="arrow">→</td><td class="num">${escapeHtml(cellNum(st.captured))}</td><td class="arrow">→</td><td class="num">${escapeHtml(cellNum(st.shown))}</td><td class="${st.tone === 'warn' ? 'drop' : st.tone === 'ok' ? 'ok' : 'muted'}">${escapeHtml(st.drop)}</td></tr>`;
  const orderRow =
    `<tr><td>並び</td><td class="num muted">—</td><td class="arrow">→</td><td class="num muted">—</td><td class="arrow">→</td><td class="num">${escapeHtml(gauge.order.label)}</td><td class="${gauge.order.tone === 'warn' ? 'drop' : gauge.order.tone === 'ok' ? 'ok' : 'muted'}">${escapeHtml(gauge.order.drop)}</td></tr>`;
  const sentColors = Array.isArray(gauge.sentiment.colors) ? gauge.sentiment.colors : [];
  const sentStrip = sentColors.length
    ? `<div class="nl-page-gauge__mood" aria-hidden="true">${sentColors.map((/** @type {string} */ c) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? `<span style="background:${c}"></span>` : '')).join('')}</div>`
    : '';
  const sentRow =
    `<tr><td>気持ち</td><td class="num muted">—</td><td class="arrow">→</td><td class="num muted">—</td><td class="arrow">→</td><td class="num">${escapeHtml(gauge.sentiment.label)}</td><td class="${gauge.sentiment.tone === 'warn' ? 'drop' : gauge.sentiment.tone === 'ok' ? 'ok' : 'muted'}">${escapeHtml(gauge.sentiment.drop)}${sentStrip}</td></tr>`;
  const h = gauge.headcount;
  const headLabel = `見出し ${h.header == null ? '—' : `${h.header}人`} / 取れた投稿者 ${h.capturedAuthors == null ? '—' : `${h.capturedAuthors}人`}`;
  const headRow =
    `<tr><td>人数</td><td class="num" colspan="5" style="text-align:left">${escapeHtml(headLabel)}</td><td class="${h.tone === 'warn' ? 'drop' : h.tone === 'ok' ? 'ok' : 'muted'}">${escapeHtml(h.drop)}</td></tr>`;
  return (
    `<div class="nl-page-gauge__head"><p class="nl-page-gauge__title">このページの取り込み</p>` +
    (where ? `<span class="nl-page-gauge__where">${escapeHtml(where)}</span>` : '') +
    `</div>` +
    `<p class="nl-page-gauge__verdict${vCls}">${escapeHtml(gauge.verdict)}</p>` +
    `<table><thead><tr><th>項目</th><th class="num">画面</th><th class="arrow"></th><th class="num">取れた</th><th class="arrow"></th><th class="num">出ている</th><th>途中で落ちたところ</th></tr></thead><tbody>` +
    row('顔', gauge.faces) + orderRow + row('本文', gauge.text) + row('返信先', gauge.reply) +
    row('👍', gauge.likes) + row('ギフト', gauge.gifts) + sentRow + headRow +
    (gauge.officialLikes ? row(OFFICIAL_METRIC_LABELS.likes, gauge.officialLikes) : '') +
    (gauge.officialHype ? row(OFFICIAL_METRIC_LABELS.hype, gauge.officialHype) : '') +
    (gauge.officialBookmarks ? row(OFFICIAL_METRIC_LABELS.bookmarks, gauge.officialBookmarks) : '') +
    (gauge.officialGifts ? row(OFFICIAL_METRIC_LABELS.gifts, gauge.officialGifts) : '') +
    `</tbody></table>` +
    `<p class="nl-page-gauge__foot">このPCの中だけの数字です。新しい通信はしません。人数に名前は出しません。</p>`
  );
}

/** @param {string} platform @param {string} kind */
function kindLabel(platform, kind) {
  const p = ({
    youtube: 'YouTube', niconico: 'ニコニコ', twitch: 'Twitch', kick: 'Kick',
    twitcasting: 'ツイキャス', showroom: 'SHOWROOM', mixch: 'ミクチャ',
    tiktok: 'TikTok', abema: 'ABEMA', whowatch: 'ふわっち',
  })[platform] || platform;
  const k = kind === 'video' ? '通常動画' : kind === 'live_replay' ? 'アーカイブ' : kind === 'live' ? 'ライブ' : kind;
  return [p, k].filter(Boolean).join('・');
}

/**
 * 並び比べ用の投稿者 id。両方に同じ種類(UC… または handle)があるときだけ使う。表示名だけでは使わない。
 * @param {any} row
 * @returns {{ kind: 'uc'|'h'|'', value: string }}
 */
export function authorOrderId(row) {
  const ucCand = [row?.channelId, row?.id, row?.userId, row?.ytChannelId];
  for (let i = 0; i < ucCand.length; i += 1) {
    const v = String(ucCand[i] || '').trim();
    if (/^UC[A-Za-z0-9_-]{22}$/.test(v)) return { kind: 'uc', value: v };
  }
  const handleCand = [row?.handle, /^@/.test(String(row?.id || '').trim()) ? row.id : '', /^@/.test(String(row?.name || '').trim()) ? row.name : ''];
  for (let i = 0; i < handleCand.length; i += 1) {
    const v = normalizeAuthorKey(handleCand[i]);
    if (v) return { kind: 'h', value: v };
  }
  return { kind: '', value: '' };
}

/** @param {any} row @returns {string} */
function rowOrderKey(row) {
  const id = authorOrderId(row);
  return id.value ? `${id.kind}:${id.value}` : '';
}

/** @param {string} text */
export function hasGiftAmountText(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return false;
  const m = t.match(/(?:¥|￥|\$|€|£)\s*([\d,.]+)|([\d,.]+)\s*(?:円|pt|Pts|ビット|Bits?|Kicks?|コイン)/i);
  if (m) {
    const n = Number(String(m[1] || m[2] || '').replace(/,/g, ''));
    return Number.isFinite(n) && n > 0;
  }
  return /スーパーチャット|Super Chat|Super Thanks|スーパーサンクス/i.test(t) && /[1-9]/.test(t);
}

/** 画面上のギフト印として数えてよいか(空のプレースホルダや hidden は数えない)。
 * @param {any} el
 * @returns {boolean}
 */
export function isRealGiftChip(el) {
  if (!el) return false;
  if (el.hidden === true || (typeof el.hasAttribute === 'function' && el.hasAttribute('hidden'))) return false;
  if (typeof el.getAttribute === 'function' && el.getAttribute('aria-hidden') === 'true') return false;
  if (typeof el.closest === 'function' && el.closest('[hidden]')) return false;
  try {
    const view = el.ownerDocument?.defaultView;
    if (view && typeof view.getComputedStyle === 'function') {
      const cs = view.getComputedStyle(el);
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
    }
  } catch { /* happy-dom などで取れなければ本文で判断 */ }
  const text = String(el.textContent || (typeof el.getAttribute === 'function' ? el.getAttribute('aria-label') : '') || '').replace(/\s+/g, ' ').trim();
  return hasGiftAmountText(text);
}

/**
 * 動画カードや popup の集計から、計器の入力を作る(名前は残さない)。
 * @param {any} p renderDevMonitorPanel に渡しているもの
 * @param {any} [cardWrap] yt/nico/vod の既存カード
 * @returns {any}
 */
export function collectPageCaptureGaugeInput(p, cardWrap) {
  const src = p && typeof p === 'object' ? p : {};
  const snap = src.snapshot && typeof src.snapshot === 'object' ? src.snapshot : {};
  const wrap = cardWrap && typeof cardWrap === 'object' ? cardWrap : null;
  const card = wrap?.card && typeof wrap.card === 'object' ? wrap.card : wrap;
  const behavior = card?.behavior && typeof card.behavior === 'object' ? card.behavior : null;
  const liveBoard = src.liveBoard && typeof src.liveBoard === 'object'
    ? (src.liveBoard.board && typeof src.liveBoard.board === 'object' ? src.liveBoard.board : src.liveBoard)
    : null;
  const liveRows = Array.isArray(liveBoard?.rows) ? liveBoard.rows : [];
  const cardRows = Array.isArray(behavior?.rows) ? behavior.rows : [];
  const rows = cardRows.length ? cardRows : liveRows;
  const named = rows.filter((/** @type {any} */ r) => r && !r.isAnonymous);
  const comments = named.flatMap((/** @type {any} */ r) => (Array.isArray(r.comments) ? r.comments : []));
  const withText = comments.filter((/** @type {any} */ c) => String(c?.text || '').trim());
  const withReply = comments.filter((/** @type {any} */ c) => String(c?.replyToName || c?.replyTo || c?.parentId || '').trim());
  const withLikes = comments.filter((/** @type {any} */ c) => c?.likeCount != null || (c?.likes && /\d/.test(String(c.likes))));
  const withGifts = comments.filter((/** @type {any} */ c) => c?.paid || c?.giftName || Number(c?.amount) > 0);
  const rowGiftCount = named.reduce((/** @type {number} */ n, /** @type {any} */ r) => n + (Number(r?.giftCount) > 0 ? Number(r.giftCount) : 0), 0);
  // v0.1.2280: 録画(ツイキャス・Kick)のカードは card.pageSignals に入る
  const pageSignals = wrap?.pageSignals && typeof wrap.pageSignals === 'object' ? wrap.pageSignals : (card?.pageSignals && typeof card.pageSignals === 'object' ? card.pageSignals : (src.pageSignals || snap.pageSignals || null));

  const watchId = firstWatchId([src.liveId, src.videoId, snap.liveId, snap.videoId, behavior?.videoId, card?.videoId]);
  const vodId = vodIdentityFromPageKey(watchId);
  // 横の欄が YouTube 既定でも、twvod: などの録画の鍵があればそのサービス・通常動画にする
  const platform = String((vodId && vodId.platform) || behavior?.platform || liveBoard?.platform || snap.platform || src.platform || '').trim();
  // liveId は YouTube の通常動画でも付くので、それだけでライブと決めない
  let contentKind = String((vodId && 'video') || behavior?.contentKind || liveBoard?.contentKind || snap.contentKind || card?.kind || src.contentKind || '').trim();
  const hasRowSource = cardRows.length > 0 || liveRows.length > 0 || (Array.isArray(card?.videoAuthors) && card.videoAuthors.length > 0);
  let capturedFaces = hasRowSource
    ? (named.length || (Array.isArray(card?.videoAuthors) ? card.videoAuthors.length : 0))
    : null;

  const seatsDiagRaw = src.venueSeatsDiag && typeof src.venueSeatsDiag === 'object' ? src.venueSeatsDiag : null;
  const seatsDiag = seatsDiagMatches(seatsDiagRaw, { ...src, contentKind: contentKind || seatsDiagRaw?.contentKind }) ? seatsDiagRaw : null;
  if (!contentKind && seatsDiag && seatsDiag.contentKind) contentKind = String(seatsDiag.contentKind);
  const isVideo = contentKind === 'video';
  const isLive = contentKind === 'live' || contentKind === 'live_replay';
  // 動画・録画の「取れた投稿者」は、会場の席と同じく本文のある人だけ(本文の無い行を人数差にしない)
  if (isVideo && hasRowSource) capturedFaces = videoSeatEligibleAuthorCount(rows);
  // v0.1.2280: ニコ動の動画は会場を横の欄のカードの中に描く(card.venue)。会場の計器が無いときは、そのカードが描いた席を「出ている数」に
  const cardVenue = !seatsDiag && isVideo && card?.venue && typeof card.venue === 'object' ? card.venue : null;
  const shownFaces = numOrNull(src.shownSeatCount) ?? (seatsDiag ? numOrNull(seatsDiag.seatsShown) : (cardVenue ? numOrNull(cardVenue.seatCount) : null));
  let headerCount = numOrNull(src.headerCount);
  if (headerCount == null && seatsDiag) headerCount = numOrNull(seatsDiag.participantCount);
  // 見出しも同じ数え方。席診断が数秒遅れても「取れた投稿者」とずらさない
  if (isVideo && hasRowSource) headerCount = capturedFaces;

  const orderKeys = {
    page: tokensFromPageAuthors(pageSignals, card),
    shown: named.map((/** @type {any} */ r) => orderToken(rowOrderKey(r))).filter(Boolean),
  };

  // 出ている色は、実際に描いた席の件数だけを使う。保存コメントからの見積もりはしない。
  const shownSentIn = src.shownSentiments && typeof src.shownSentiments === 'object'
    ? src.shownSentiments
    : (seatsDiag && seatsDiag.videoSentiments && typeof seatsDiag.videoSentiments === 'object'
      ? seatsDiag.videoSentiments
      : (cardVenue?.sentiments && typeof cardVenue.sentiments === 'object' ? cardVenue.sentiments : null));
  const sentiments = {
    positive: 0,
    negative: 0,
    neutral: 0,
    summaryLabel: '',
    colors: /** @type {string[]} */ ([]),
  };
  if (shownSentIn) {
    sentiments.positive = num0(shownSentIn.positive);
    sentiments.negative = num0(shownSentIn.negative);
    sentiments.neutral = num0(shownSentIn.neutral);
    sentiments.summaryLabel = String(shownSentIn.summaryLabel || '').trim().slice(0, 40);
    if (Array.isArray(shownSentIn.colors)) {
      sentiments.colors = shownSentIn.colors
        .filter((/** @type {unknown} */ c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
        .slice(0, 120)
        .map((/** @type {string} */ c) => c.toLowerCase());
    }
  }

  const storageComments = numOrNull(src.storageCount);
  const displayComments = numOrNull(src.displayCount);
  const textCaptured = withText.length > 0 ? withText.length : (!isVideo ? storageComments : (withText.length || null));
  const textShown = withText.length > 0 ? withText.length : (!isVideo ? (displayComments ?? storageComments) : (withText.length || null));

  // 件数 0 を null に落とさない(0 || null だと「このページでは0件」なのに取れた列が未計測になる)
  const giftCaptured = rows.length > 0
    ? (withGifts.length || rowGiftCount || 0)
    : (numOrNull(src.giftCount) ?? numOrNull(snap.giftCount));
  const giftShown = rows.length > 0
    ? (withGifts.length || rowGiftCount || 0)
    : (numOrNull(src.giftCount) ?? numOrNull(snap.giftCount) ?? 0);

  /** @type {Record<string, boolean|undefined>} */
  const concepts = {
    reply: isLive ? false : undefined,
    // Twitch の再生チャットに、コメントへのいいねは無い
    likes: isLive || (platform === 'twitch' && isVideo) ? false : undefined,
  };
  // v0.1.2280: カードが持つ「このサービスには無い」(ツイキャスの返信・👍、Kick の👍)。動画のときだけ
  const cardConcepts = isVideo && card?.captureConcepts && typeof card.captureConcepts === 'object' ? card.captureConcepts : null;
  if (cardConcepts) for (const k of ['reply', 'likes', 'gifts']) if (cardConcepts[k] === false) concepts[k] = false;

  return {
    platform,
    contentKind,
    faces: {
      page: numOrNull(pageSignals?.faces) ?? (orderKeys.page.length || null),
      captured: capturedFaces,
      shown: shownFaces,
    },
    text: {
      page: numOrNull(pageSignals?.texts),
      captured: textCaptured,
      shown: textShown,
    },
    reply: {
      page: isLive ? null : numOrNull(pageSignals?.replies),
      captured: isLive ? null : withReply.length,
      shown: isLive ? null : withReply.length,
    },
    likes: {
      page: isLive || (platform === 'twitch' && isVideo) ? null : numOrNull(pageSignals?.likes),
      captured: isLive || (platform === 'twitch' && isVideo) ? null : withLikes.length,
      shown: isLive || (platform === 'twitch' && isVideo) ? null : withLikes.length,
    },
    gifts: {
      page: numOrNull(pageSignals?.gifts),
      captured: giftCaptured,
      shown: giftShown,
    },
    orderKeys,
    sentiment: sentiments,
    headerCount,
    capturedAuthors: capturedFaces,
    concepts,
    ...(() => {
      if (!isVideo) return {};
      const official = officialMetricsFromFacts({
        ...(card?.facts && typeof card.facts === 'object' ? card.facts : {}),
        platform,
        contentKind: 'video',
        viewCount: card?.viewCount,
        likeCount: card?.facts?.likes,
        hypeCount: card?.facts?.hype,
        bookmarkCount: card?.facts?.bookmarks,
        commentTotal: card?.facts?.commentTotal,
      }, { platform, contentKind: 'video' });
      return { officialLikes: official.likes, officialHype: official.hype, officialBookmarks: official.bookmarks, officialGifts: official.gifts };
    })(),
  };
}

/**
 * @param {any} pageSignals
 * @param {any} card
 * @returns {string[]}
 */
function tokensFromPageAuthors(pageSignals, card) {
  if (Array.isArray(pageSignals?.authorIds) && pageSignals.authorIds.length) {
    return pageSignals.authorIds.map((/** @type {any} */ id) => (
      id && typeof id === 'object' ? orderToken(id.value, id.kind) : orderToken(id)
    )).filter(Boolean);
  }
  if (Array.isArray(pageSignals?.authorKeys) && pageSignals.authorKeys.length) {
    return pageSignals.authorKeys.map((/** @type {any} */ k) => orderToken(k, 'h')).filter(Boolean);
  }
  if (Array.isArray(card?.videoAuthors)) {
    return card.videoAuthors.map((/** @type {any} */ a) => orderToken(rowOrderKey(a))).filter(Boolean);
  }
  return [];
}

/**
 * YouTube のコメント欄から、画面に出ている件数だけを数える(既存の読み取りの中で使う。新しい監視はしない)。
 * @param {any} doc
 */
export function countYtCommentPageSignals(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') {
    return { faces: 0, texts: 0, replies: 0, likes: 0, gifts: 0, authorKeys: /** @type {string[]} */ ([]), authorIds: /** @type {{ kind: string, value: string }[]} */ ([]) };
  }
  const threads = doc.querySelectorAll('ytd-comment-thread-renderer');
  /** @type {string[]} */
  const keys = [];
  /** @type {{ kind: string, value: string }[]} */
  const authorIds = [];
  const seen = new Set();
  for (let i = 0; i < threads.length; i += 1) {
    const id = pageAuthorOrderId(threads[i]);
    if (id.value) authorIds.push(id);
    if (id.kind === 'h' && id.value && !seen.has(id.value)) {
      seen.add(id.value);
      keys.push(id.value);
    } else if (id.kind !== 'h') {
      const t = threads[i].querySelector('#author-text');
      const k = normalizeAuthorKey(t?.textContent || '');
      if (k && !seen.has(k) && String(t?.textContent || '').trim().startsWith('@')) {
        seen.add(k);
        keys.push(k);
      }
    }
  }
  const texts = doc.querySelectorAll('#content-text');
  let textN = 0;
  for (let i = 0; i < texts.length; i += 1) if (String(texts[i].textContent || '').trim()) textN += 1;
  const likeEls = doc.querySelectorAll('#vote-count-middle');
  let likeN = 0;
  for (let i = 0; i < likeEls.length; i += 1) if (/\d/.test(String(likeEls[i].textContent || ''))) likeN += 1;
  const replyEls = doc.querySelectorAll('ytd-comment-thread-renderer ytd-comment-replies-renderer ytd-comment-view-model, ytd-comment-thread-renderer #replies ytd-comment-view-model');
  // ギフトはコメント(スレッド)ごとに1回。#paid-comment-chip の中の #comment-chip-price を二重に数えない。
  let giftN = 0;
  for (let i = 0; i < threads.length; i += 1) {
    const chips = threads[i].querySelectorAll('#paid-comment-chip, #comment-chip-price');
    let hit = false;
    for (let j = 0; j < chips.length; j += 1) {
      if (isRealGiftChip(chips[j])) { hit = true; break; }
    }
    if (hit) giftN += 1;
  }
  return {
    faces: authorIds.length || threads.length,
    texts: textN,
    replies: replyEls.length,
    likes: likeN,
    gifts: giftN,
    authorKeys: keys,
    authorIds,
  };
}

/**
 * スレッドから、並び比べ用の投稿者 id(UC… を優先。次に /@handle。表示名だけでは使わない)。
 * @param {any} thread
 * @returns {{ kind: 'uc'|'h'|'', value: string }}
 */
export function pageAuthorOrderId(thread) {
  if (!thread || typeof thread.querySelectorAll !== 'function') return { kind: '', value: '' };
  const links = thread.querySelectorAll('a[href]');
  for (let i = 0; i < links.length; i += 1) {
    const href = String(links[i].getAttribute('href') || '');
    const uc = href.match(/\/channel\/(UC[A-Za-z0-9_-]{22})/);
    if (uc) return { kind: 'uc', value: uc[1] };
  }
  for (let i = 0; i < links.length; i += 1) {
    const href = String(links[i].getAttribute('href') || '');
    const h = href.match(/\/(@[^/?#]+)/);
    if (h) {
      try { return { kind: 'h', value: normalizeAuthorKey(decodeURIComponent(h[1])) }; } catch { return { kind: 'h', value: normalizeAuthorKey(h[1]) }; }
    }
  }
  const t = thread.querySelector('#author-text');
  const name = String(t?.textContent || '').trim();
  if (name.startsWith('@')) return { kind: 'h', value: normalizeAuthorKey(name) };
  return { kind: '', value: '' };
}

/**
 * @param {any} p
 * @returns {{ platform: string, contentKind: string, id: string }}
 */
export function pageCaptureSubject(p) {
  const src = p && typeof p === 'object' ? p : {};
  const snap = src.snapshot && typeof src.snapshot === 'object' ? src.snapshot : {};
  const id = firstWatchId([src.liveId, src.videoId, snap.liveId, snap.videoId]);
  const vod = vodIdentityFromPageKey(id);
  return {
    platform: String((vod && vod.platform) || src.platform || snap.platform || '').trim(),
    contentKind: String((vod && 'video') || src.contentKind || snap.contentKind || '').trim(),
    id,
  };
}

/** @param {any} p @returns {string} */
export function pageCaptureSubjectKey(p) {
  const s = pageCaptureSubject(p);
  return `${s.platform}|${s.contentKind}|${s.id}`;
}

/** @param {unknown} a @param {unknown} b @returns {boolean} */
export function watchIdsMatch(a, b) {
  const x = String(a || '').trim();
  const y = String(b || '').trim();
  if (!x || !y) return false;
  if (x === y) return true;
  const nx = x.replace(/^(yt|youtube|nico|niconico|twitch|tw)\./i, '');
  const ny = y.replace(/^(yt|youtube|nico|niconico|twitch|tw)\./i, '');
  if (nx === ny || (nx.length >= 6 && ny.endsWith(nx)) || (ny.length >= 6 && nx.endsWith(ny))) return true;
  // YouTube の popup liveId は疑似 lv(lv9+11桁)。カードの videoId と突き合わせる
  if (isYtPseudoLvShape(x) && !isYtPseudoLvShape(y) && computePseudoLvForVideoId(y) === x) return true;
  if (isYtPseudoLvShape(y) && !isYtPseudoLvShape(x) && computePseudoLvForVideoId(x) === y) return true;
  return false;
}

/**
 * いま見ているサービス・動画・種類に合うカードだけを使う。ライブでは動画カードを使わない。
 * @param {{ youtube?: any, niconico?: any, vod?: any }|any[]} wraps
 * @param {any} p
 * @param {any} [seatsDiag]
 * @returns {any|null}
 */
export function selectPageCaptureCard(wraps, p, seatsDiag) {
  const sub = pageCaptureSubject(p);
  const diag = seatsDiag && seatsDiagMatches(seatsDiag, { ...p, contentKind: sub.contentKind || seatsDiag.contentKind }) ? seatsDiag : null;
  const confirmedKind = String(diag?.contentKind || '');
  /** @type {any[]} */
  const list = Array.isArray(wraps)
    ? wraps
    : [wraps?.youtube, wraps?.niconico, wraps?.vod];
  for (let i = 0; i < list.length; i += 1) {
    const wrap = list[i];
    if (!wrap || typeof wrap !== 'object') continue;
    const card = wrap.card && typeof wrap.card === 'object' ? wrap.card : wrap;
    const behavior = card.behavior && typeof card.behavior === 'object' ? card.behavior : null;
    const wVid = String(wrap.videoId || card.videoId || behavior?.videoId || '');
    const wPlat = String(behavior?.platform || wrap.platform || card.platform || '');
    const wKind = String(card.kind || behavior?.contentKind || wrap.contentKind || '');
    if (wKind && wKind !== 'video') continue;
    if (sub.platform && wPlat && wPlat !== sub.platform) continue;
    if (sub.id && wVid && !watchIdsMatch(sub.id, wVid)) continue;
    if (sub.id && wVid && watchIdsMatch(sub.id, wVid)) {
      // snapshot が誤って live でも、会場がライブと確認できていなければ同じ動画のカードを使う
      if (confirmedKind === 'live' || confirmedKind === 'live_replay') return null;
      return wrap;
    }
    if (!sub.id && (confirmedKind === 'live' || confirmedKind === 'live_replay' || (sub.contentKind && sub.contentKind !== 'video'))) continue;
    if (!sub.id && sub.platform && wPlat === sub.platform) return wrap;
  }
  return null;
}

/**
 * @param {any} diag
 * @param {any} p
 * @returns {boolean}
 */
export function seatsDiagMatches(diag, p) {
  if (!diag || typeof diag !== 'object') return false;
  const sub = pageCaptureSubject(p);
  const dId = String(diag.liveId || diag.videoId || '');
  const dKind = String(diag.contentKind || '');
  const dPlat = String(diag.platform || '');
  if (sub.contentKind && dKind && dKind !== sub.contentKind) return false;
  if (sub.platform && dPlat && dPlat !== sub.platform) return false;
  if (sub.id && dId && !watchIdsMatch(sub.id, dId)) return false;
  if (sub.id && dId) return true;
  // id が片方に無いときは、種類が矛盾しなければ使わない(取り違え防止)
  return false;
}
