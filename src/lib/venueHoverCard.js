// @ts-nocheck — DOM 専用; 会場側のホバーカードは venueBar.js からの緩い注入で使う
/**
 * venueHoverCard.js — 会場アイコンのホバープレビューカード(純ロジック+DOMビルダー)。
 *
 * 背景(wayfinder→to-spec方式・venue-avatar-hover-preview-DESIGN系・2026-07-30):
 *   会場モードの参加者タイルは既にブラウザ標準の title 属性でツールチップ(表示名+UID)を
 *   出しているが(personTileDom.js)、情報量が1行の固定文字列に限られ、サムネイルが
 *   実物か・identicon代替か・読み込み失敗(白丸)かを目視で確認する手段が無かった。
 *
 *   本モジュールは buildPersonTileEl(3箇所=popup応援レーン/会場席/会場トップバーで共有される
 *   「1バイトも変えない」退化ガード対象)には一切手を入れず、venueBar.js側だけでホバー時に
 *   別要素(シングルトンカード)を被せる設計(「タイル本体は共通・演出は呼び出し側が被せる」
 *   という既存の設計思想[personTileDom.js]に従う)。
 *
 *   サムネ状態は事前スコア(profileTier/thumbScore)を使わず、ホバー時点の実DOM(img.complete/
 *   naturalWidth)を観測して判定する。理由: 鏡供給モードのアイテム(LaneMirrorCell)は
 *   displaySrc/title/idLine/nameLine/userIdの5フィールドのみでprofileTier/thumbScoreを
 *   持たないため、事前スコアに頼るとモード(mirror/fallback)間でカードの中身が変わる
 *   =新しいdriftの温床になる。実DOMは常にモード非依存で取得できる「唯一の真実」。
 *
 * @module venueHoverCard
 */

import { isNiconicoAnonymousUserId } from './nicoAnonymousDisplay.js';
import { isNumericNicoUserId } from '../domain/user/identity.js';
import { showFaceOnError } from './faceOnError.js';
import { isInternalMarketingId, operatorDisplayName } from './marketingOperatorReport.js';
import { RECENT_TEXT_KEEP, formatRecentTexts } from './recentTextRing.js';
import { buildVenuePresenceNote } from './venuePresenceNote.js';
import { SPEECH_EVIDENCE_GATE_ENABLED, hasSpeech, speechEvidence } from './speechEvidence.js';
// ★匿名NNN の採番は nicoUserPage.js が正本（席タイル venueBar.js:5715 と同じ関数）。
import { anonymousDisplayLabel, isNicoAnonymousScreen } from './nicoUserPage.js';
import { resolvePersonDisplay } from './personDisplayResolver.js';
import { safeSlice } from './htmlText.js';
import { isNegativeHidden, withoutHiddenNegative } from './negativeVisibility.js';
import { isDrawnFaceSrc } from './smallFace.js';

/**
 * @typedef {{ src: string, kind: 'real-http'|'identicon'|'tv-fallback'|'none',
 *             load: 'ok'|'loading'|'failed' }} VenueTileThumbState
 */

/**
 * タイル実DOM(.nl-story-userlane-cell)からサムネ状態を読む(観測のみ・1ノードも変更しない)。
 * @param {HTMLElement|null|undefined} cellEl
 * @returns {VenueTileThumbState}
 */
export function readVenueTileThumbState(cellEl) {
  const img =
    cellEl && typeof cellEl.querySelector === 'function'
      ? cellEl.querySelector('.nl-story-userlane-avatar')
      : null;
  if (!img) return { src: '', kind: 'none', load: 'loading' };

  const src = String(img.src || '');
  let kind = /** @type {VenueTileThumbState['kind']} */ ('none');
  if (img.classList && img.classList.contains('nl-avatar--tv-fallback')) {
    kind = 'tv-fallback';
  } else if (isDrawnFaceSrc(src)) {
    kind = 'identicon';
  } else if (/^https?:/i.test(src)) {
    kind = 'real-http';
  }

  let load = /** @type {VenueTileThumbState['load']} */ ('ok');
  if (!img.complete) {
    load = 'loading';
  } else if (Number(img.naturalWidth) === 0) {
    load = 'failed';
  }

  return { src, kind, load };
}

/**
 * @typedef {{
 *   displayName: string,
 *   idLine: string,
 *   idKind: 'registered'|'anonymous'|'public'|'none',
 *   avatarSrc: string,
 *   statLine: string,
 *   lastText: string,
 *   recentTexts: string[],
 *   thumbStatusLabel: string,
 *   thumbKind: VenueTileThumbState['kind'],
 *   thumbLoad: VenueTileThumbState['load']
 * }} VenueHoverCardModel
 */

/**
 * 2026-07-30(council-fable設計・venue-hover-card-content-DESIGN.md MVP-2): 「最後に
 * コメントした時刻」を相対時刻の粗い粒度で返す純関数。参加者データに既在のlastAt(epoch ms)
 * から算出し、新規API取得は行わない。nowMsは呼び出し側(openHoverCardFor)が注入する
 * (純関数内でDate.now()を呼ばない・地雷G-1)。
 *
 * @param {unknown} lastAt 最終発言時刻(epoch ms)
 * @param {unknown} nowMs カードを開いた瞬間のDate.now()
 * @returns {string} 空文字=出さない(データ不足・クロック異常時のfail-closed)
 */
export function formatVenueHoverRelativeTime(lastAt, nowMs) {
  const a = Number(lastAt);
  const n = Number(nowMs);
  if (!Number.isFinite(a) || a <= 0 || !Number.isFinite(n) || n <= 0) return '';
  const d = n - a;
  if (d < 60_000) return 'たった今'; // 負値(時計ズレ)もここに丸める。
  if (d < 3_600_000) return `${Math.floor(d / 60_000)}分前`;
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)}時間前`;
  if (d < 30 * 86_400_000) return `${Math.floor(d / 86_400_000)}日前`;
  // 30日超は単位/クロック異常とみなし出さない(v1044「56年前」事故の再発防止・fail-closed)。
  return '';
}

/** @param {VenueTileThumbState['kind']} kind @param {VenueTileThumbState['load']} load @returns {string} */
function resolveThumbStatusLabel(kind, load) {
  if (load === 'loading') return '読み込み中';
  if (load === 'failed') return '読み込み失敗(白丸)';
  if (kind === 'identicon') return '代替顔(identicon)';
  if (kind === 'tv-fallback') return '公式デフォルト';
  if (kind === 'real-http') return '実サムネ';
  return '不明';
}

/**
 * ホバーカードに出す直前発言の最大文字数。これを超えたら末尾を「…」で畳む。
 * カードは会場の上に重なるので、長文コメントで縦に伸びると席を覆ってしまう。
 */
export const HOVER_LAST_TEXT_MAX = 60;

/**
 * カード表示モデルを組み立てる純関数。ホバー時点で手元にあるデータのみ(新規取得ゼロ)。
 * @param {{
 *   uid?: unknown, displayName?: unknown, count?: unknown, hasGift?: unknown,
 *   giftCount?: unknown, venueRank?: unknown, thumb?: Partial<VenueTileThumbState>,
 *   lastAt?: unknown, nowMs?: unknown, diagMode?: unknown, tier?: unknown,
 *   lastText?: unknown, recentTexts?: unknown,
 *   speech?: import('./speechEvidence.js').SpeechEvidence
 * }} input
 * @returns {VenueHoverCardModel}
 */

/**
 * v0.1.2265: 会場の名前。内部の写し ID(YouTube の 8 で始まる10桁など)は名前にしない。
 * @param {unknown} name
 * @param {unknown} uid
 * @param {unknown} platformId
 * @returns {string}
 */
export function venueParticipantDisplayName(name, uid, platformId) {
  const plat = String(platformId || '').trim();
  const n = String(name || '').trim();
  if (n && !isInternalMarketingId(n, plat)) return n;
  if (isNiconicoAnonymousUserId(uid)) return anonymousDisplayLabel(uid); // ニコ生の匿名は席と同じ「匿名N」
  if (!plat && isNicoAnonymousScreen() && isNumericNicoUserId(uid)) return anonymousDisplayLabel(uid); // 登録ユーザーは席と同じ「ID 123456」
  return operatorDisplayName({ name: n, uid }, { platformId: plat });
}

/** @ を外したハンドル・ログイン名を @ つきに。チャンネル ID(UC…)や番号だけのもの・内部の鍵(tw:… など)は人に見せないので ''。 */
function publicHandleLabel(/** @type {string} */ uid) {
  if (/^UC[\w-]{22}$/.test(uid) || /^\d+$/.test(uid)) return '';
  return /^@?[\p{L}\p{M}\p{N}._-]+$/u.test(uid) ? `@${uid.replace(/^@/, '')}` : '';
}

export function buildVenueHoverCardModel(input) {
  const i = input && typeof input === 'object' ? input : {};
  const uid = String(i.uid || '').trim();
  const platformId = String(i.platformId || '').trim();
  // v0.1.2268: ニコ生以外の内部ID(8+9桁)の人。名前に内部の数字が混ざっていたら取り除き、出してよい公開ID(publicId)があれば ID 行に出す。
  //   登録された決め手が無い(ニコ生・テスト)ときは今までどおり(publicId の明示指定だけが効く)。
  const internalForeign = platformId !== '' && platformId !== 'niconico' && /^8\d{9}$/.test(uid);
  const fd = internalForeign ? resolvePersonDisplay(uid, { title: String(i.displayName || ''), idLine: uid, nameLine: '' }) : null;
  const displayName = fd ? fd.title : venueParticipantDisplayName(i.displayName, uid, platformId);
  const publicId = typeof i.publicId === 'string' && i.publicId.trim() ? i.publicId.trim() : fd ? fd.idLine : '';
  /*
   * ★count/giftCount は number|null（2026-08-29）。
   *   null は「在席名簿に居らず、数が分からない」。★ここで 0 に丸めないこと。
   *   丸めると下の statLine が「発言 0」と断言し、さらに上流の下駄
   *   (venueLaneMirrorSupply.js の Math.max(1,...)) と合わさって「発言 1」の嘘になる。
   *   ＝実機で「同じ人が発言1と発言70で揺れる」と言われた症状そのもの。
   */
  const knowsCount = i.count !== null && i.count !== undefined;
  const count = knowsCount ? Math.max(0, Math.floor(Number(i.count) || 0)) : null;
  const hasGift = i.hasGift === true;
  const knowsGift = i.giftCount !== null && i.giftCount !== undefined;
  const giftCount = knowsGift ? Math.max(0, Math.floor(Number(i.giftCount) || 0)) : null;
  const venueRank = Math.max(0, Math.floor(Number(i.venueRank) || 0));
  const thumb = i.thumb && typeof i.thumb === 'object' ? i.thumb : {};
  const thumbSrc = String(thumb.src || '');
  const thumbKind = /** @type {VenueTileThumbState['kind']} */ (thumb.kind || 'none');
  const thumbLoad = /** @type {VenueTileThumbState['load']} */ (thumb.load || 'loading');
  // 2026-07-30(council-fable設計・venue-hover-card-content-DESIGN.md MVP-1): 診断情報
  // (サムネ状態ラベル)は🩺状態パネル開時のみ表示する(diagMode===trueのときだけ)。
  // thumbKind/thumbLoadはdiagModeに関わらず常に返す(dataset刻印=機械層はモード非依存)。
  const diagMode = i.diagMode === true;

  // ID種別判定はisNumericNicoUserId一択(唯一の判定基準・新しい判定ロジックを作らない)。
  let idKind = /** @type {VenueHoverCardModel['idKind']} */ ('none');
  let idLine = '';
  if (uid) {
    if (isNumericNicoUserId(uid) && (!platformId || platformId === 'niconico')) {
      idKind = 'registered';
      idLine = `ID:${uid}(本登録)`;
    } else if (platformId && platformId !== 'niconico' && /^8\d{9}$/.test(uid)) {
      // v0.1.2265: YouTube 系の写し ID は本登録にも匿名番号にもしない
      idKind = publicId ? 'public' : 'none';
      idLine = publicId ? `ID:${publicId}` : '';
    } else if (platformId ? platformId !== 'niconico' : !isNicoAnonymousScreen()) {
      // ニコ生以外の人に「匿名N」は付けない。動画の席の uid は @ を外したハンドルなので、名前と違うときだけ ID 行に出す
      const handle = publicId || publicHandleLabel(uid);
      const sameAsName = handle.replace(/^@/, '') === displayName.replace(/^@/, '');
      idKind = handle ? 'public' : 'none';
      idLine = handle && !sameAsName ? `ID:${handle}` : '';
    } else if (isNiconicoAnonymousUserId(uid)) {
      idKind = 'anonymous';
      /*
       * ★席タイルと同じ「匿名NNN」で出す（2026-08-30）。
       *   以前は生の `匿名(a:xxxx)` を出しており、同じ人なのに
       *   席は「匿名938」・カードは「匿名(a:xxxx)」と★二通りに見えていた。
       *   AGENTS.md §3.5「匿名は安定番号『匿名NNN』で識別できる形で出す
       *   （一律グレー化は禁止）」の直接の実装。
       *   ★採番は席タイル(venueBar.js:5715)と同じ関数を呼ぶ＝決して食い違わない。
       */
      idLine = anonymousDisplayLabel(uid);
    }
  }

  // 失敗した実サムネURLはカードへ再セットしない(既存のnegative-cache/バックオフを迂回する
  // 野良再プローブを作らない・venueAvatarLoadGuardの流儀を尊重)。identicon/tv-fallbackは
  // ローカル生成物であり再取得ではないため、load状態に関わらずそのまま出す。
  const avatarSrc =
    thumbKind === 'real-http' && thumbLoad !== 'ok' ? '' : thumbSrc;

  // 2026-07-30(MVP-2): lastAt/nowMsが両方有効なら「発言N(3分前)」のように括弧で埋め込む。
  // 専用行・専用DOM・タイマー更新は追加しない(カード寿命は数秒なのでtick更新は不要)。
  /*
   * ★2026-10-16(発言の証拠・v2): speech(行が持つ『実際に発言したか』の証拠)があれば、発言の文言は【証拠だけ】から作る。
   *   段名(広告/ギフト)で『発言』を抑える例外処理をやめ、証拠が無ければ段名に関わらず『発言』『たった今』『いま喋っている』『セリフ』を出さない。
   *   count(preCount の下駄=最低1)・lastAt(鏡の発行時刻になりうる)は発言の根拠にしない。
   *   speech が無い旧呼び出し・フラグ off は従来のロジックのまま(バイト同一)。設計: docs/handoff/person-evidence-SPEC-2026-10-16.md
   */
  const sp = SPEECH_EVIDENCE_GATE_ENABLED && i.speech && typeof i.speech === 'object' ? speechEvidence(i.speech) : null;
  const spoke = sp ? hasSpeech(sp) : false;
  const relTime = formatVenueHoverRelativeTime(sp ? sp.lastAt : i.lastAt, i.nowMs);
  const statParts = [];
  // 2026-07-31(ユーザー指摘): 広告段・ギフト段の人は「発言」していない。その段に載る条件は
  //   投擲(広告/ギフト)であって発言ではないため、「発言N」と出すのは意味が合わない。
  //   lastAt の実体は capturedAt(その行を記録した時刻・venueSeats.js:138)なので、
  //   投擲で載った人にとっては実質「最後に投げたタイミング」を指す。ラベルだけを段に
  //   合わせて出し分ける(データも集計も変えない)。
  //   (v2・2026-10-16: speech(発言の証拠)がある入力は下の sp 分岐で段名に頼らず証拠だけから作る。以下は speech が無い旧呼び出し用の従来ロジック。)
  //   ★count は preCount の最低1仕様(venueLaneMirrorSupply.js:100)で、発言0でも1になる。
  //     投擲段では件数を出すとその1が「発言1」の嘘になるので、件数ごと出さず時刻だけ出す。
  const tier = String(i.tier || '').trim();
  if (sp) {
    if (spoke) {
      const n = sp.comments;
      statParts.push(n !== null && n > 0 ? (relTime ? `発言 ${n}(${relTime})` : `発言 ${n}`) : relTime ? `発言あり(${relTime})` : '発言あり');
    } else {
      // 証拠が無い人: 段名は『発言が無いときの呼び名』にだけ使う。時刻・件数は言わない。
      statParts.push(tier === 'ad' ? '広告' : tier === 'gift' ? 'ギフト' : '会場に居る');
    }
  } else if (tier === 'ad') {
    statParts.push(relTime ? `広告(${relTime})` : '広告');
  } else if (tier === 'gift') {
    statParts.push(relTime ? `ギフト(${relTime})` : 'ギフト');
  } else if (count === null) {
    /*
     * ★数が分からないとき（2026-08-29）。
     *   ★数を言わない。ただし★居ることは必ず言う（AGENTS.md §3.5「応援者は主役」・
     *   情報が少ない人を二級市民にしない）。
     *   これは既にこのリポにある流儀の適用範囲を広げたもので、新しい機構ではない
     *   ＝上の tier==='ad'/'gift' が「件数ごと出さず時刻だけ出す」のと同じ形。
     */
    statParts.push(relTime ? `会場に居る(${relTime})` : '会場に居る');
  } else {
    statParts.push(relTime ? `発言 ${count}(${relTime})` : `発言 ${count}`);
  }
  // ★giftCount が null(=知らない)のときは🎁の数を出さない。0件と断言しないため。
  if (hasGift && giftCount !== null && giftCount > 0) statParts.push(`🎁${giftCount}`);
  else if (hasGift && giftCount === null) statParts.push('🎁');
  if (venueRank === 1) statParts.push('🥇1位');
  else if (venueRank === 2) statParts.push('🥈2位');
  else if (venueRank === 3) statParts.push('🥉3位');

  // 2026-07-31(ユーザー要望): 「この人が直前に何を言ったか」をカードで読めるようにする。
  //   participant.lastText(既存データ・新規取得ゼロ)をそのまま出す。長文はカードが伸びて
  //   会場を覆うので上限で切る(切ったことが分かるよう省略記号を付ける)。
  //   投擲段(広告/ギフト)は発言由来ではないので出さない=「発言していないのに本文が出る」嘘を作らない。
  // 証拠があるとき(sp)は段名で本文を隠さない(2026-10-16・ユーザー確認済み: 広告/ギフト段の人でも発言の証拠があれば本文を出す)。
  const isThrowTier = !sp && (tier === 'ad' || tier === 'gift');
  const saidLast = sp ? (withoutHiddenNegative(sp.texts, (t) => t)[0] || '') : (i.lastText || '');
  const rawLastText = isNegativeHidden(saidLast) ? '' : String(saidLast).replace(/\s+/g, ' ').trim();
  const lastText =
    isThrowTier || !rawLastText
      ? ''
      : rawLastText.length > HOVER_LAST_TEXT_MAX
        ? `${safeSlice(rawLastText, HOVER_LAST_TEXT_MAX)}…`
        : rawLastText;

  return {
    displayName,
    idLine,
    idKind,
    avatarSrc,
    statLine: statParts.join(' ・ '),
    /*
     * ★「この人はここでどうしていたか」の一言（2026-08-29）。
     *   statLine が数字の羅列(発言42 ・ 🎁3 ・ 🥇1位)なのに対し、
     *   こちらは読んだままで分かる文にする。
     *   ★判定は venuePresenceNote.js が正本。ここは渡すだけ。
     *   ★追加の storage 読みはゼロ（既に手元にある値だけで作る）。
     */
    presenceNote: buildVenuePresenceNote({
      // 証拠が無い人は数を『知らない(null)』・時刻なしで渡す=『いま喋っている』『ここでN回』を言わず、居ることだけ言う。
      count: sp ? (spoke ? sp.comments : null) : count,
      giftCount,
      venueRank,
      lastAt: sp ? (spoke ? sp.lastAt : 0) : i.lastAt,
      nowMs: i.nowMs
    }),
    lastText,
    // v0.1.1218(ユーザー要望): ホバーだけでその人の発言を数件読めるようにする。
    //   既存データ(在席の記録)から来るので storage の追加読みはゼロ。
    //   投擲段(広告/ギフト)は発言由来ではないので出さない=lastText と同じ扱い。
    recentTexts: isThrowTier ? [] : formatRecentTexts(withoutHiddenNegative(sp ? sp.texts : (Array.isArray(i.recentTexts) ? i.recentTexts : []), (t) => t), { max: RECENT_TEXT_KEEP, maxChars: HOVER_LAST_TEXT_MAX }),
    thumbStatusLabel: diagMode ? resolveThumbStatusLabel(thumbKind, thumbLoad) : '',
    thumbKind,
    thumbLoad
  };
}

/**
 * シングルトンカード要素を生成する(会場stage初期化時に1回だけ呼ぶ)。
 * @param {Document} doc
 * @returns {HTMLElement}
 */
export function createVenueHoverCardEl(doc) {
  const card = doc.createElement('div');
  card.className = 'nlsb-hover-card';
  card.setAttribute('aria-hidden', 'true');

  const avatarBox = doc.createElement('div');
  avatarBox.className = 'nlsb-hover-card__avatar-box';
  const avatarImg = doc.createElement('img');
  avatarImg.className = 'nlsb-hover-card__avatar';
  avatarImg.alt = '';
  avatarImg.decoding = 'async';
  showFaceOnError(avatarImg);
  avatarBox.appendChild(avatarImg);

  const body = doc.createElement('div');
  body.className = 'nlsb-hover-card__body';
  const nameEl = doc.createElement('div');
  nameEl.className = 'nlsb-hover-card__name';
  const idEl = doc.createElement('div');
  idEl.className = 'nlsb-hover-card__id';
  const statsEl = doc.createElement('div');
  statsEl.className = 'nlsb-hover-card__stats';
  /*
   * ★2026-08-29: 「この人はここでどうしていたか」の一言。
   *   statsEl(発言42 ・ 🎁3 ・ 🥇1位)は数字の羅列で、読み解く手間が要る。
   *   ここはそれを日本語1行にして、統計の【直後】に置く。
   *   ★参考にした X スペースは同じことを Grok に36秒かけて推測させていたが、
   *     この拡張は事実を手元に持っているので待たせない。
   */
  const presenceEl = doc.createElement('div');
  presenceEl.className = 'nlsb-hover-card__presence';
  const thumbStatusEl = doc.createElement('div');
  thumbStatusEl.className = 'nlsb-hover-card__thumb-status';
  // 2026-07-31(ユーザー要望): 直前の発言内容。「この人が何を言ったか」が分からないと
  //   名前と件数だけでは誰なのか思い出せない、という指摘への回答。
  const lastTextEl = doc.createElement('div');
  lastTextEl.className = 'nlsb-hover-card__last-text';
  // 2026-07-30(council-fable設計・venue-hover-card-content-DESIGN.md 必答1): 「名前→活動→
  // (補足として)ID」の情報序列を構造でも表現する。IDは文言そのまま・体裁だけ格下げ(CSS側で
  // font-size縮小)。ロジック変更ゼロ・isNumericNicoUserId判定基準は不変。
  //   発言本文は「活動」の直後=名前の次に読みたい情報なので stats の後ろに置く。
  body.append(nameEl, statsEl, presenceEl, lastTextEl, idEl, thumbStatusEl);

  card.append(avatarBox, body);
  return card;
}

/**
 * モデルをカードへ反映する(ノードは再生成せず、既存ノードの中身だけ差し替える)。
 * @param {HTMLElement} cardEl createVenueHoverCardElで作った要素
 * @param {VenueHoverCardModel} model
 */
export function renderVenueHoverCard(cardEl, model) {
  if (!cardEl || typeof cardEl.querySelector !== 'function') return;
  const m = model && typeof model === 'object' ? model : {};

  const avatarImg = cardEl.querySelector('.nlsb-hover-card__avatar');
  if (avatarImg) {
    const src = String(m.avatarSrc || '');
    avatarImg.hidden = !src;
    if (src) avatarImg.src = src;
  }

  const nameEl = cardEl.querySelector('.nlsb-hover-card__name');
  if (nameEl) nameEl.textContent = String(m.displayName || '');

  const idEl = cardEl.querySelector('.nlsb-hover-card__id');
  if (idEl) idEl.textContent = String(m.idLine || '');

  const statsEl = cardEl.querySelector('.nlsb-hover-card__stats');
  if (statsEl) statsEl.textContent = String(m.statLine || '');
  /*
   * ★「この人はここでどうしていたか」の一言。
   *   ★空のときだけ行を隠す（＝そもそも人として成立していない場合のみ）。
   *     判定側は「発言1回」でも必ず何か返すので、通常この行は消えない
   *     ＝情報が少ない人を二級市民にしない（AGENTS.md §3.5）。
   */
  const presenceEl = cardEl.querySelector('.nlsb-hover-card__presence');
  if (presenceEl) {
    const note = String(m.presenceNote || '');
    presenceEl.textContent = note;
    presenceEl.hidden = !note;
  }

  // 2026-07-31: 発言内容。無い(未発言/投擲段/データ未到達)ときは行ごと消して隙間を作らない。
  // v0.1.1218(ユーザー要望): 直近1件だけでなく数件を出す。クリックしなくても
  //   「この人が何を言っていたか」を追える。件数は会場の席を覆わない範囲に絞る。
  const lastTextEl = cardEl.querySelector('.nlsb-hover-card__last-text');
  if (lastTextEl) {
    const list = Array.isArray(m.recentTexts) ? m.recentTexts.filter(Boolean) : [];
    // 後方互換: recentTexts が空でも lastText があればそれ1件を出す。
    const rows = list.length ? list : [String(m.lastText || '')].filter(Boolean);
    lastTextEl.textContent = '';
    for (const t of rows) {
      const line = cardEl.ownerDocument.createElement('div');
      line.className = 'nlsb-hover-card__speech';
      line.textContent = `「${t}」`;
      lastTextEl.appendChild(line);
    }
    lastTextEl.hidden = rows.length === 0;
  }

  const thumbStatusEl = cardEl.querySelector('.nlsb-hover-card__thumb-status');
  if (thumbStatusEl) {
    const label = String(m.thumbStatusLabel || '');
    thumbStatusEl.textContent = label;
    // 2026-07-30(MVP-1): 診断行は空(diagMode:false)のとき隙間を残さずhiddenにする。
    thumbStatusEl.hidden = !label;
  }

  // 将来の census/実機確認用フック(data属性)。挙動には使わない(印字専用)。
  cardEl.dataset.thumbKind = String(m.thumbKind || '');
  cardEl.dataset.thumbLoad = String(m.thumbLoad || '');
}

/** カード位置計算のデフォルト値。 */
const VENUE_HOVER_CARD_MARGIN = 8;
const VENUE_HOVER_CARD_GAP = 6;

/**
 * カードの表示位置を計算する純関数。上配置優先・入らなければ下へフリップ・左右クランプ。
 * @param {{
 *   anchor?: { left?: number, top?: number, width?: number, height?: number },
 *   card?: { width?: number, height?: number },
 *   viewport?: { width?: number, height?: number },
 *   margin?: number, gap?: number
 * }} a
 * @returns {{ left: number, top: number, placement: 'above'|'below' }}
 */
export function resolveVenueHoverCardPlacement(a) {
  const input = a && typeof a === 'object' ? a : {};
  const anchor = input.anchor && typeof input.anchor === 'object' ? input.anchor : {};
  const card = input.card && typeof input.card === 'object' ? input.card : {};
  const viewport = input.viewport && typeof input.viewport === 'object' ? input.viewport : {};

  const anchorLeft = Number.isFinite(Number(anchor.left)) ? Number(anchor.left) : 0;
  const anchorTop = Number.isFinite(Number(anchor.top)) ? Number(anchor.top) : 0;
  const anchorWidth = Number.isFinite(Number(anchor.width)) ? Number(anchor.width) : 0;
  const anchorHeight = Number.isFinite(Number(anchor.height)) ? Number(anchor.height) : 0;
  const cardWidth = Number.isFinite(Number(card.width)) ? Number(card.width) : 0;
  const cardHeight = Number.isFinite(Number(card.height)) ? Number(card.height) : 0;
  const viewportWidth = Number.isFinite(Number(viewport.width)) && Number(viewport.width) > 0 ? Number(viewport.width) : 1280;
  const viewportHeight = Number.isFinite(Number(viewport.height)) && Number(viewport.height) > 0 ? Number(viewport.height) : 800;
  const margin = Number.isFinite(Number(input.margin)) ? Number(input.margin) : VENUE_HOVER_CARD_MARGIN;
  const gap = Number.isFinite(Number(input.gap)) ? Number(input.gap) : VENUE_HOVER_CARD_GAP;

  const anchorCenterX = anchorLeft + anchorWidth / 2;
  let left = anchorCenterX - cardWidth / 2;
  left = Math.max(margin, Math.min(left, viewportWidth - cardWidth - margin));

  const spaceAbove = anchorTop - gap;
  const fitsAbove = spaceAbove >= cardHeight + margin;

  let top;
  let placement;
  if (fitsAbove) {
    placement = 'above';
    top = anchorTop - gap - cardHeight;
  } else {
    placement = 'below';
    top = anchorTop + anchorHeight + gap;
  }
  top = Math.max(margin, Math.min(top, viewportHeight - cardHeight - margin));

  return { left, top, placement };
}
