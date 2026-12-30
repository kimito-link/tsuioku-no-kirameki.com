/**
 * NDGR ギフト protobuf から拾いがちな「内部用ラベル」を表示名から除外する。
 * 実例: nicolive_audition_lightgreen 等（本家の表示名ではない）
 */

import { supportGridStrongNickname } from './supportGridDisplayTier.js';
import { isNiconicoAnonymousUserId } from './nicoAnonymousDisplay.js';
import { isForeignPseudoUid } from './influentialViewer.js';

/**
 * v0.1.361: ギフト送り主名 / メッセージが「人間が読めるテキスト」として妥当かを
 * 判定する純関数。妥当でなければ false。
 *
 * 経緯（実機 2026-05-25）: ギフト履歴の「投げ回数」フォールバックに `▨▨ơ?▨` の
 * ような文字化け名が表示された。NDGR(protobuf) の decodeGift / decodeNxGiftEvent は
 * 送り主名を TextDecoder(fatal:false) でデコードするが、ギフト field 番号の揺れ
 * （atoms.proto 差し替え）でネスト message のバイト列等を名前として読むことがあり、
 * replacement char (U+FFFD) や制御文字だらけの文字列になって通っていた。第1弾
 * （v0.1.359 の isPlausibleEventTitleText）と同型のガードをギフト表示名にも展開する。
 *
 * 判定: replacement(U+FFFD) / C0(タブ・改行・復帰を除く) / C1 制御文字を 1 つでも
 * 含む、または可読文字（空白以外）が無い文字列を弾く。日本語/英数/絵文字/記号など
 * 正規の名前は通す。「名無し」「匿名」も当然通る。giftEventStore / giftRecord の
 * 両保存経路で共有して使う（文字化けガードの実装分散を避ける）。
 *
 * @param {unknown} s
 * @returns {boolean}
 */
export function isPlausibleGiftDisplayText(s) {
  if (typeof s !== 'string') return false;
  const str = s.trim();
  if (!str) return false;
  let printable = 0;
  for (const ch of str) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp === 0xfffd) return false;
    const isC0 = cp < 0x20 && cp !== 9 && cp !== 10 && cp !== 13;
    const isC1 = cp >= 0x7f && cp <= 0x9f;
    if (isC0 || isC1) return false;
    if (!/\s/.test(ch)) printable += 1;
  }
  return printable >= 1;
}

/**
 * @param {unknown} s
 * @returns {boolean}
 */
export function isLikelyInternalNdgGiftOrCampaignLabel(s) {
  const t = String(s || '').trim();
  if (!t) return false;
  if (/^nicolive_/i.test(t)) return true;
  // ニコ生クライアントがコメント／ギフト行に載せる内部系プレフィックス（本家プロフィール名ではない）
  if (/^stamp_[a-z0-9_]{2,}$/i.test(t)) return true;
  // 長い ASCII のみ snake_case（人間のニックに稀なパターン）
  // v0.1.1605: 配列を作らず判定(コードポイント>127 の有無と同値: サロゲートもコード単位は >127)。
  //   ★正規表現 /[-￿]/ にしない: esbuild が U+FFFF(非文字)を【生のまま】バンドルへ出力し、
  //   Chrome が content script を「UTF-8 でない」と判定して拡張ごと読み込まなくなった(実測 2026-10-13)。
  let hasNonAscii = false;
  for (let i = 0; i < t.length; i += 1) {
    if (t.charCodeAt(i) > 127) {
      hasNonAscii = true;
      break;
    }
  }
  // v0.1.1929: 26字以上だけ。Twitch・Kick のログイン名は英数字と _ で最大25字(実例 luna_umbra_the_hellhound=24字が
  //   Twitch 公式 Bits ランキングの1位で「名無し」になった・2026-11-08 PC 実測)。人の名前を内部ラベル扱いしない。
  if (/^[a-z][a-z0-9_]{25,}$/i.test(t) && !hasNonAscii) return true;
  // 「unei_niconico」を含む = niconico 運営内部ラベル確定（めがくろ誤表示 fix）
  if (/unei_niconico/i.test(t)) return true;
  // 数字プレフィックス + snake_case ASCII（YYYYMMDD_xxx_NN 風）
  // 例: 202408unei_niconico_27 / 20240801_test_label
  if (/^\d{4,}[_a-z][a-z0-9_]{8,}$/i.test(t) && !hasNonAscii) return true;
  return false;
}

/**
 * C0 制御文字のうち TAB・LF・CR 以外を除去（旧 `\u0000-\u001F` 由来のゴミ対策）。
 * `no-control-regex` を踏ませないため正規表現ではなくコードポイントで判定する。
 *
 * @param {string} s
 * @returns {string}
 */
function stripNicknameC0ControlsExceptTabLfCr(s) {
  let out = '';
  for (const ch of s) {
    const cp = /** @type {number} */ (ch.codePointAt(0));
    if (cp <= 31 && cp !== 9 && cp !== 10 && cp !== 13) continue;
    out += ch;
  }
  return out;
}

/** ほかのサービスの人の ID か。内部ラベルが届くのはニコ生だけで、YouTube には英数字だけの長い名前の人がいる。 */
const isOtherServicePerson = (/** @type {unknown} */ userId) => isForeignPseudoUid(userId) || /^(?:UC[\w-]{22}$|[a-z]{2}:)/.test(String(userId ?? ''));

/**
 * NDGR / ギフト履歴ランキング向けに nickname を軽く正規化し、文字化け・プレースホルダのみを除外する。
 * 空を返した場合は下流が `formatNicknameWithUidFallback` で `u/<uid>` へ落ちる。
 *
 * @param {unknown} raw
 * @param {unknown} [userId]
 * @returns {string}
 */
export function scrubGiftRankingNickname(raw, userId = '') {
  const trimmed = stripNicknameC0ControlsExceptTabLfCr(String(raw ?? ''))
    .replace(/\u200B|\uFEFF/g, '')
    .trim();
  if (!trimmed) return '';
  if (!isOtherServicePerson(userId) && isLikelyInternalNdgGiftOrCampaignLabel(trimmed)) return '';
  // ドット／中黒のみ等の欠損テキスト
  if (/^[.\u2026\u2022\u22EF\u30FB\u3000⋯‥・\s]{1,32}$/u.test(trimmed)) {
    return '';
  }
  const fffdMatches = trimmed.match(/\uFFFD/gu);
  const ffdc = fffdMatches ? fffdMatches.length : 0;
  if (ffdc > 0 && ffdc / trimmed.length > 0.2) return '';
  let bad = 0;
  for (const ch of trimmed) {
    const cp = /** @type {number} */ (ch.codePointAt(0));
    if (cp === 0xfffd || cp < 0x20 || (cp >= 0xd800 && cp <= 0xdfff)) bad += 1;
    else if (cp >= 0xe000 && cp <= 0xf8ff) bad += 1;
  }
  if (bad / trimmed.length > 0.35) return '';
  return trimmed;
}

/**
 * 応援グリッド用途で「本家 UI に近い表示名」として信頼できるか
 * （{@link supportGridStrongNickname} かつ内部ラベルではない）
 * @param {string} nick
 * @param {string} userId
 * @returns {boolean}
 */
export function isTrustworthySupportGridDisplayNickname(nick, userId) {
  const uid = String(userId || '').trim();
  const n = String(nick || '').trim();
  if (!n) return false;
  if (isLikelyInternalNdgGiftOrCampaignLabel(n)) return false;
  return supportGridStrongNickname(n, uid);
}

/**
 * ストレージ上のニックを、より信頼できる新ニックで置き換えるか
 * @param {string} prev
 * @param {string} next
 * @param {string} userId
 */
export function nicknameShouldReplaceExisting(prev, next, userId) {
  const p = String(prev || '').trim();
  const n = String(next || '').trim();
  const uid = String(userId || '').trim();
  if (!n) return false;
  if (!p) return !isLikelyInternalNdgGiftOrCampaignLabel(n) || isTrustworthySupportGridDisplayNickname(n, uid);
  if (isLikelyInternalNdgGiftOrCampaignLabel(p) && !isLikelyInternalNdgGiftOrCampaignLabel(n)) {
    return true;
  }
  if (
    isTrustworthySupportGridDisplayNickname(n, uid) &&
    !isTrustworthySupportGridDisplayNickname(p, uid)
  ) {
    return true;
  }
  return false;
}

/**
 * ニコ公式プロフィール風の表示（和文・全角＠等）か。
 * 英字のみの長いハンドルより優先したいときに使う。
 * @param {string} s
 */
function containsJapaneseScriptOrFullwidthDisplayChars(s) {
  return /[\u3040-\u30FF\u4E00-\u9FFF\u3000-\u303F\uFF00-\uFFEF]/.test(String(s || ''));
}

/**
 * コメント欄・ギフト由来の英字ハンドルっぽい文字列（正式プロフィール名より短く紛れやすい）
 * @param {string} s
 */
function isLikelyPlainAsciiHandleNickname(s) {
  const t = String(s || '').trim();
  if (t.length < 8) return false;
  return /^[a-z0-9_]+$/i.test(t);
}

/**
 * アンダースコア付きの長い ASCII（ギフト等で紛れやすい内部ハンドル）
 * @param {string} s
 */
function isLikelySnakeCaseAsciiHandleNickname(s) {
  const t = String(s || '').trim();
  if (t.length < 8) return false;
  if (!t.includes('_')) return false;
  return /^[a-z0-9_]+$/i.test(t);
}

/**
 * 短い英字のみのコメント表示（プロフィールの短い固有名など）
 * @param {string} s
 */
function isShortLatinLettersOnlyNickname(s) {
  const t = String(s || '').trim();
  if (t.length < 2 || t.length > 20) return false;
  return /^[A-Za-z]+$/.test(t);
}

/**
 * content script の `interceptedNicknames` 等で、同一 userId に複数ソースから
 * 名前が届くときのマージ（盲 `Map.set` による短い／古い表示への退行を防ぐ）。
 * {@link mergeIntoMap}（プロフィールキャッシュ）と同優先度。
 *
 * @param {string} userId
 * @param {string} prevNick 既存（空可）
 * @param {string} incomingNick 新規
 * @returns {string}
 */
export function pickBetterInterceptNickname(userId, prevNick, incomingNick) {
  const uid = String(userId || '').trim();
  const prev = String(prevNick || '').trim();
  const next = String(incomingNick || '').trim();
  if (!next) return prev;
  if (!prev) return next;
  // v0.1.1605: 同じ名前なら結果は常にその名前(以降の6判定は同じ文字列を2回調べるだけ)。毎描画・全員分の呼び出しを素通しにする。
  if (prev === next) return prev;

  const prevInternal = isLikelyInternalNdgGiftOrCampaignLabel(prev);
  const nextInternal = isLikelyInternalNdgGiftOrCampaignLabel(next);
  const prevTrust = isTrustworthySupportGridDisplayNickname(prev, uid);
  const nextTrust = isTrustworthySupportGridDisplayNickname(next, uid);

  /** @type {boolean} */
  let preferNext = false;
  if (prevInternal && !nextInternal) preferNext = true;
  else if (!prevInternal && nextInternal) preferNext = false;
  else if (prevTrust && !nextTrust) preferNext = false;
  else if (!prevTrust && nextTrust) preferNext = true;
  else if (
    !prevInternal &&
    !nextInternal &&
    prevTrust &&
    nextTrust &&
    containsJapaneseScriptOrFullwidthDisplayChars(next) &&
    isLikelyPlainAsciiHandleNickname(prev)
  ) {
    preferNext = true;
  } else if (
    !prevInternal &&
    !nextInternal &&
    prevTrust &&
    nextTrust &&
    containsJapaneseScriptOrFullwidthDisplayChars(prev) &&
    isLikelyPlainAsciiHandleNickname(next)
  ) {
    preferNext = false;
  } else if (
    !prevInternal &&
    !nextInternal &&
    prevTrust &&
    nextTrust &&
    isShortLatinLettersOnlyNickname(next) &&
    isLikelySnakeCaseAsciiHandleNickname(prev)
  ) {
    preferNext = true;
  } else if (
    !prevInternal &&
    !nextInternal &&
    prevTrust &&
    nextTrust &&
    isShortLatinLettersOnlyNickname(prev) &&
    isLikelySnakeCaseAsciiHandleNickname(next)
  ) {
    preferNext = false;
  } else if (next.length > prev.length) preferNext = true;

  return preferNext ? next : prev;
}

/**
 * ギフト帯・応援ランク用の最終表示名（ストレージ優先だが内部ラベルはコメント側へ譲る）
 * @param {string} userId
 * @param {string} storedNick
 * @param {string} commentCachedNick
 * @param {string} [interceptNick] 視聴ページ intercept で観測した表示名（本家コメ UI 由来）
 * @returns {string}
 */
export function pickGiftRankDisplayNickname(
  userId,
  storedNick,
  commentCachedNick,
  interceptNick = ''
) {
  const uid = String(userId || '').trim();
  let n = String(storedNick || '').trim();
  const b = String(commentCachedNick || '').trim();
  const c = String(interceptNick || '').trim();
  n = pickBetterInterceptNickname(uid, n, b);
  n = pickBetterInterceptNickname(uid, n, c);
  return n;
}

/**
 * 0.1.182: pickGiftRankDisplayNickname の戻り値で nickname が空のときに
 * `formatNicknameWithUidFallback` を適用するラッパ。「サムネあり匿名」事象の
 * 表示側対処。各 UI 表示箇所で順次切り替えていく予定。
 *
 * 既存の pickGiftRankDisplayNickname は変えない（戻り値が「空文字 = 匿名」を
 * 期待する呼び出し側を壊さないため）。fallback が要る箇所だけこの関数を使う。
 *
 * @param {string} userId
 * @param {string} storedNick
 * @param {string} commentCachedNick
 * @param {string} [interceptNick]
 * @returns {string}
 */
export function pickGiftRankDisplayNicknameWithUidFallback(
  userId,
  storedNick,
  commentCachedNick,
  interceptNick = ''
) {
  const resolved = pickGiftRankDisplayNickname(
    userId,
    storedNick,
    commentCachedNick,
    interceptNick
  );
  return formatNicknameWithUidFallback(userId, resolved);
}

/**
 * ギフト系 UI 用の表示名解決ラッパ。
 * popup 側のクイック一覧・ストリップ・レポートで同じコール形に寄せる。
 *
 * @param {unknown} userId
 * @param {unknown} storedNick
 * @param {{
 *   rememberedNicknameForUserId?: (uid: string) => unknown,
 *   interceptNicknameForUserId?: (uid: string) => unknown
 * }} [opts]
 * @returns {string}
 */
export function resolveGiftRankDisplayNickname(userId, storedNick, opts = {}) {
  const uid = String(userId || '').trim();
  const remembered =
    uid && typeof opts?.rememberedNicknameForUserId === 'function'
      ? opts.rememberedNicknameForUserId(uid)
      : '';
  const intercept =
    uid && typeof opts?.interceptNicknameForUserId === 'function'
      ? opts.interceptNicknameForUserId(uid)
      : '';
  return pickGiftRankDisplayNickname(
    uid,
    String(storedNick ?? ''),
    String(remembered ?? ''),
    String(intercept ?? '')
  );
}

/**
 * 0.1.181: nickname が空の uid に対して、匿名表示ではなく **uid フォールバック表示**を返す。
 *
 * 真因（v0.1.180 診断 JSON で確定）：
 * - niconico の NDGR chat row は「uid あり / nickname 空」で来るケースが多い
 *   （ユーザーが nickname を設定していない、184 でない通常コメントの一部 等）
 * - avatar URL は `nicoaccount/usericon/s/<head4>/<uid>.jpg` 形式で uid から
 *   自動合成可能なため avatar map には保存される
 * - 結果：「サムネあり / nickname 空 / popup で『匿名』表示」になっていた
 *
 * 解決：nickname が空でも、uid そのものを `u/<uid>` 形式で表示することで「匿名」表示を回避。
 * 外部 fetch なしで完結する。元の nickname 解決が成功する経路があれば、それが優先される
 * （`pickGiftRankDisplayNickname` の戻り値が空のときだけこのフォールバックを使う）。
 *
 * @param {string} userId
 * @param {string} resolvedNickname pickGiftRankDisplayNickname / resolveGiftRankDisplayNickname の戻り値
 * @returns {string} resolved があればそのまま、なければ `u/<uid>` 形式
 */
export function formatNicknameWithUidFallback(userId, resolvedNickname) {
  const nick = String(resolvedNickname || '').trim();
  if (nick) return nick;
  const uid = String(userId || '').trim();
  if (!uid) return '';
  // 匿名（a:xxx と、タイムシフトの a: 無し hashed 形）は空を返して既存の匿名表示経路へ
  //   （v0.1.1558: 判定は正本 isNiconicoAnonymousUserId。a: 直書きだと hashed が u/<生ID> で画面に漏れる）
  if (isNiconicoAnonymousUserId(uid)) return '';
  // 名前だけで届いた動画のギフト・広告の人(gift:ななみ)は、番号ではなく名前を返す
  if (/^(gift|sup):/.test(uid)) return uid.replace(/^\w+:/, '');
  // 数値 uid なら `u/4814023` 形式（ニコ生の URL 形式に合わせる）
  if (/^\d+$/.test(uid)) return `u/${uid}`;
  // それ以外（予期しない形式）は uid をそのまま slice
  return `u/${uid.slice(0, 20)}`;
}

/**
 * NDGR ギフト着信行の nickname を、intercept マップで上書きできるなら上書きする（merge 直前）。
 * @param {{ userId?: unknown, nickname?: unknown }[]} incoming
 * @param {(uid: string) => string} getInterceptNick
 * @returns {{ userId?: unknown, nickname?: unknown }[]}
 */
export function enrichIncomingGiftThrowUsersWithInterceptNicknames(incoming, getInterceptNick) {
  if (!Array.isArray(incoming) || !incoming.length) return incoming;
  const get = typeof getInterceptNick === 'function' ? getInterceptNick : () => '';
  return incoming.map((u) => {
    const uid = String(u?.userId ?? '').trim();
    if (!uid) return u;
    const ndgr = String(u?.nickname ?? '').trim();
    const intercept = String(get(uid) || '').trim();
    if (!intercept) return u;
    const merged = pickBetterInterceptNickname(uid, ndgr, intercept);
    if (merged !== ndgr) return { ...u, nickname: merged };
    return u;
  });
}

/**
 * ストレージ済みギフト行の nickname を intercept で後追い補正する。
 * @param {Array<Record<string, unknown>>} rows
 * @param {(uid: string) => string} getInterceptNick
 * @returns {{ next: Array<Record<string, unknown>>, storageTouched: boolean }}
 */
export function upgradeGiftUserRowsWithInterceptNicknames(rows, getInterceptNick) {
  if (!Array.isArray(rows) || !rows.length) {
    return { next: Array.isArray(rows) ? rows : [], storageTouched: false };
  }
  const get = typeof getInterceptNick === 'function' ? getInterceptNick : () => '';
  let storageTouched = false;
  const next = rows.map((row) => {
    const uid = String(row?.userId ?? '').trim();
    if (!uid) return row;
    const nick = String(row?.nickname ?? '').trim();
    const intercept = String(get(uid) || '').trim();
    if (intercept) {
      const merged = pickBetterInterceptNickname(uid, nick, intercept);
      if (merged !== nick) {
        storageTouched = true;
        return { ...row, nickname: merged };
      }
    }
    return row;
  });
  return { next, storageTouched };
}
