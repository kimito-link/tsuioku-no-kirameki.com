/**
 * このページの取り込み計器(v0.1.2274)。
 * 画面にある → 取れた → 出ている の件数と、途中で落ちたところを、詳しい状況の中に出す。
 * 件数と短い理由だけ(名前は出さない)。新しい通信・タイマー・監視・許可は使わない。
 */

import { escapeHtml } from './htmlEscape.js';
import { commentSentiment } from './commentSentiment.js';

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
 *   sentiment: { label: string, tone: 'ok'|'warn'|'', drop: string },
 *   headcount: { header: number|null, capturedAuthors: number|null, drop: string, tone: 'ok'|'warn'|'' },
 *   sig: string,
 *   empty: boolean,
 * }} PageCaptureGauge */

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
  if (opts.missingConcept) return { drop: opts.missingHint || 'このサービスには無い', tone: '' };
  const p = page;
  const c = captured;
  const s = shown;
  if (p == null && c == null && s == null) return { drop: 'この経路では、まだ数えていない', tone: '' };
  if ((p === 0 || p == null) && (c === 0 || c == null) && (s === 0 || s == null)) {
    return { drop: 'このページには無い', tone: '' };
  }
  if (p != null && p > 0 && (c == null || c === 0)) {
    return { drop: '画面にはあるが、まだ取れていない', tone: 'warn' };
  }
  if ((c != null && c > 0) && (s == null || s === 0)) {
    if (label === '本文' || label === '顔') return { drop: '本文がまだ無く、会場に出していない', tone: 'warn' };
    return { drop: '取れたが、画面には出していない', tone: 'warn' };
  }
  if (p != null && c != null && c < p) {
    const d = p - c;
    return { drop: `${d.toLocaleString('ja-JP')}件は取れていない`, tone: 'warn' };
  }
  if (c != null && s != null && s < c) {
    const d = c - s;
    return { drop: opts.okHint || `${d.toLocaleString('ja-JP')}件は同じ人にまとめたか、席の上限で出していない`, tone: 'ok' };
  }
  return { drop: opts.okHint || 'そろっている', tone: 'ok' };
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
 * @returns {string}
 */
function orderToken(value) {
  const k = normalizeAuthorKey(value);
  if (!k) return '';
  let h = 2166136261;
  for (let i = 0; i < k.length; i += 1) h = Math.imul(h ^ k.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16);
}


/**
 * @param {{ page?: string[], captured?: string[], shown?: string[] }} keys
 * @returns {{ label: string, tone: 'ok'|'warn'|'', drop: string }}
 */
export function describeOrderMatch(keys) {
  const page = Array.isArray(keys?.page) ? keys.page.map(normalizeAuthorKey).filter(Boolean) : [];
  const shownRaw = Array.isArray(keys?.shown) && keys.shown.length ? keys.shown : (Array.isArray(keys?.captured) ? keys.captured : []);
  const shown = shownRaw.map(normalizeAuthorKey).filter(Boolean);
  if (!page.length || !shown.length) return { label: '—', tone: '', drop: '並びを比べる件数が足りない' };
  const n = Math.min(page.length, shown.length, 20);
  let same = 0;
  for (let i = 0; i < n; i += 1) if (page[i] === shown[i]) same += 1;
  if (same === n) return { label: '同じ', tone: 'ok', drop: 'コメント欄と同じ' };
  return { label: '違う', tone: 'warn', drop: '新しい順などに並べ替えたため、コメント欄と違う' };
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
  /** @type {{ label: string, tone: ''|'ok'|'warn', drop: string }} */
  let sentiment;
  if (concepts.sentiment === false) sentiment = { label: '—', tone: '', drop: 'このサービスには無い' };
  else if (sentShown <= 0) sentiment = { label: '0', tone: textDrop.tone === 'warn' ? 'warn' : '', drop: num0(textIn.captured) <= 0 ? '本文が無いので色を付けられない' : 'まだ色を付けていない' };
  else sentiment = { label: String(sentShown), tone: 'ok', drop: `前向き ${pos} / 気になる ${neg} / ふつう ${neu}` };

  const header = numOrNull(src.headerCount);
  const capturedAuthors = numOrNull(src.capturedAuthors ?? facesIn.captured);
  /** @type {{ header: number|null, capturedAuthors: number|null, drop: string, tone: ''|'ok'|'warn' }} */
  let head;
  if (header == null && capturedAuthors == null) head = { header: null, capturedAuthors: null, drop: 'この経路では、まだ数えていない', tone: '' };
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
    platform, contentKind, verdictTone,
    faces.page, faces.captured, faces.shown,
    text.page, text.captured, text.shown,
    reply.captured, likes.captured, gifts.captured,
    order.label, sentShown, header, capturedAuthors,
  ].join('|');

  return {
    platform, contentKind, verdict, verdictTone,
    faces, order, text, reply, likes, gifts, sentiment, headcount: head, sig, empty,
  };
}

/** @param {number|null} n */
function cellNum(n) {
  return n == null ? '—' : String(n);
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
  const sentRow =
    `<tr><td>気持ち</td><td class="num muted">—</td><td class="arrow">→</td><td class="num muted">—</td><td class="arrow">→</td><td class="num">${escapeHtml(gauge.sentiment.label)}</td><td class="${gauge.sentiment.tone === 'warn' ? 'drop' : gauge.sentiment.tone === 'ok' ? 'ok' : 'muted'}">${escapeHtml(gauge.sentiment.drop)}</td></tr>`;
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

/** ページのコメント欄と同じ照合キー(表示名・handle を優先。UC… だけだと authorKeys と食い違う)。
 * @param {any} row
 * @returns {string}
 */
function rowOrderKey(row) {
  const handle = normalizeAuthorKey(row?.handle || row?.name);
  if (handle) return handle;
  return normalizeAuthorKey(row?.id || row?.channelId || row?.userId);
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
  const pageSignals = wrap?.pageSignals && typeof wrap.pageSignals === 'object' ? wrap.pageSignals : (src.pageSignals || snap.pageSignals || null);

  const platform = String(behavior?.platform || liveBoard?.platform || snap.platform || src.platform || '').trim();
  const contentKind = String(behavior?.contentKind || liveBoard?.contentKind || snap.contentKind || card?.kind || src.contentKind || '').trim()
    || (src.liveId ? 'live' : '');
  const isVideo = contentKind === 'video';
  const capturedFaces = named.length || (Array.isArray(card?.videoAuthors) ? card.videoAuthors.length : 0);
  const shownFaces = isVideo
    ? named.filter((/** @type {any} */ r) => (Array.isArray(r.comments) ? r.comments : []).some((/** @type {any} */ c) => String(c?.text || '').trim())).length
    : (numOrNull(src.displayCount) ?? (named.length || null));

  const orderKeys = {
    page: Array.isArray(pageSignals?.authorKeys)
      ? pageSignals.authorKeys.map(orderToken).filter(Boolean)
      : (Array.isArray(card?.videoAuthors) ? card.videoAuthors.map((/** @type {any} */ a) => orderToken(rowOrderKey(a))).filter(Boolean) : []),
    shown: named.map((/** @type {any} */ r) => orderToken(rowOrderKey(r))).filter(Boolean),
  };

  // 席の色と同じ commentSentiment(本文) で数える(カードに sentiment 欄が無くても欠かさない)
  const sentiments = { positive: 0, negative: 0, neutral: 0 };
  for (const c of withText) {
    const stored = String(c?.sentiment || '').trim();
    const s = (stored === 'positive' || stored === 'negative' || stored === 'neutral')
      ? stored
      : commentSentiment(String(c?.text || ''));
    if (s === 'positive' || s === 'negative' || s === 'neutral') sentiments[s] += 1;
  }

  const seatsDiag = src.venueSeatsDiag && typeof src.venueSeatsDiag === 'object' ? src.venueSeatsDiag : null;
  const shownForTitle = isVideo ? shownFaces : numOrNull(seatsDiag?.participantCount);
  let headerCount = numOrNull(src.headerCount ?? snap.venueParticipantCount ?? wrap?.headerCount);
  if (headerCount == null) headerCount = isVideo ? numOrNull(shownForTitle) : (numOrNull(seatsDiag?.participantCount) ?? null);

  const storageComments = numOrNull(src.storageCount);
  const displayComments = numOrNull(src.displayCount);
  const textCaptured = withText.length > 0 ? withText.length : (!isVideo ? storageComments : (withText.length || null));
  const textShown = withText.length > 0 ? withText.length : (!isVideo ? (displayComments ?? storageComments) : (withText.length || null));

  const giftCaptured = withGifts.length || rowGiftCount || numOrNull(src.giftCount) || numOrNull(snap.giftCount);
  const giftShown = withGifts.length || (rowGiftCount ? rowGiftCount : 0);
  const hasGiftSource = pageSignals != null || withGifts.length > 0 || rowGiftCount > 0 || src.giftCount != null || snap.giftCount != null;
  const sentShown = sentiments.positive + sentiments.negative + sentiments.neutral;

  /** @type {Record<string, boolean|undefined>} */
  const concepts = {
    reply: platform === 'niconico' && isVideo ? false : (!isVideo && withReply.length === 0 && (pageSignals == null || numOrNull(pageSignals?.replies) == null) ? false : undefined),
    likes: !isVideo && withLikes.length === 0 && (pageSignals == null || numOrNull(pageSignals?.likes) == null) ? false : undefined,
    gifts: hasGiftSource ? undefined : false,
    sentiment: sentShown > 0 || withText.length > 0 ? undefined : false,
    order: orderKeys.page.length > 0 ? undefined : false,
  };

  return {
    platform,
    contentKind,
    faces: {
      page: numOrNull(pageSignals?.faces) ?? (orderKeys.page.length || null),
      captured: capturedFaces || numOrNull(src.storageCount),
      shown: shownFaces,
    },
    text: {
      page: numOrNull(pageSignals?.texts),
      captured: textCaptured,
      shown: textShown,
    },
    reply: {
      page: numOrNull(pageSignals?.replies),
      captured: withReply.length,
      shown: withReply.length,
    },
    likes: {
      page: numOrNull(pageSignals?.likes),
      captured: withLikes.length,
      shown: withLikes.length,
    },
    gifts: {
      page: numOrNull(pageSignals?.gifts),
      captured: giftCaptured,
      shown: giftShown,
    },
    orderKeys,
    sentiment: sentiments,
    headerCount,
    capturedAuthors: isVideo
      ? (capturedFaces || numOrNull(src.storagePeople) || null)
      : (numOrNull(seatsDiag?.seatsShown) ?? numOrNull(seatsDiag?.participantCount) ?? capturedFaces ?? null),
    concepts,
  };
}

/**
 * YouTube のコメント欄から、画面に出ている件数だけを数える(既存の読み取りの中で使う。新しい監視はしない)。
 * @param {any} doc
 */
export function countYtCommentPageSignals(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') {
    return { faces: 0, texts: 0, replies: 0, likes: 0, gifts: 0, authorKeys: /** @type {string[]} */ ([]) };
  }
  const threads = doc.querySelectorAll('ytd-comment-thread-renderer');
  const authors = doc.querySelectorAll('ytd-comment-thread-renderer ytd-comment-view-model #author-text, ytd-comment-thread-renderer #author-text');
  const keys = [];
  const seen = new Set();
  for (let i = 0; i < authors.length; i += 1) {
    const k = String(authors[i].textContent || '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/^@/, '');
    if (!k || seen.has(k)) continue;
    seen.add(k);
    keys.push(k);
  }
  const texts = doc.querySelectorAll('#content-text');
  let textN = 0;
  for (let i = 0; i < texts.length; i += 1) if (String(texts[i].textContent || '').trim()) textN += 1;
  const likeEls = doc.querySelectorAll('#vote-count-middle');
  let likeN = 0;
  for (let i = 0; i < likeEls.length; i += 1) if (/\d/.test(String(likeEls[i].textContent || ''))) likeN += 1;
  const replyEls = doc.querySelectorAll('ytd-comment-thread-renderer ytd-comment-replies-renderer ytd-comment-view-model, ytd-comment-thread-renderer #replies ytd-comment-view-model');
  const giftEls = doc.querySelectorAll('#paid-comment-chip, #comment-chip-price');
  let giftN = 0;
  for (let i = 0; i < giftEls.length; i += 1) if (isRealGiftChip(giftEls[i])) giftN += 1;
  return {
    faces: keys.length || threads.length,
    texts: textN,
    replies: replyEls.length,
    likes: likeN,
    gifts: giftN,
    authorKeys: keys,
  };
}
