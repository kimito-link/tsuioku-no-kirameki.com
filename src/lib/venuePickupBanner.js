/**
 * 会場モードの「ピックアップ枠」(BSP風・v0.1.1230)。
 *
 * 【なぜ会場に出すか】
 * v0.1.1226〜1228 でピックアップ選定は動くようになった(実測 scored>0)。しかし出し先が
 * ①POP の `nl-comment-ticker`(「応援 N コメント」の右)で、**会場モードを見ている間は
 * スクロールの外にあって目に入らない**。ユーザー報告「見ため変わってないかも」の正体。
 * 「埋もれるコメントを拾う」のが目的なのに、拾った先がまた埋もれていた。
 *
 * 参照した実物: ニコ生のBSP(バックステージパス)の特別コメント枠
 *   = 画面下に色付きの帯で、流れずに「留まる」1枠。
 *
 * 【設計】
 * - 会場ヘッダーの直下に**常設の1枠**を置く。DOM は一度作ったら remove しない
 *   (churn 地雷対策の流儀に倣う)。中身の差し替えだけで進行する。
 * - **高さを先に確保**する(min-height)。出たり消えたりで下の段が動かない。
 * - 空のときも枠は残し、案内文を出す(死に画面にしない)。
 *
 * @module venuePickupBanner
 */

/** 枠のCSSクラス。見た目は VENUE_PICKUP_CSS(会場の CSS へ差し込む)。 */
export const VENUE_PICKUP_CLASS = 'nlsb-pickup';

/** 吹き出しの上限・下限。親要素の幅ではなく窓(vw)で決める。ニコ生・YouTube・ABEMA で同じ。 */
export const VENUE_PICKUP_MAX_PX = 860;
export const VENUE_PICKUP_MIN_PX = 320;
export const VENUE_PICKUP_VW_GUTTER = 32;
/**
 * これより細い video はコメント欄や小さい要素。幅も位置もそれに合わせない。
 * ニコ生・YouTube の本編映像（おおよそ 600px 以上）だけ、映像の幅に合わせる。
 */
import { applyEmotionTone, EMOTION_TONE_CSS } from './commentEmotionHeatmap.js';
import { faceSrcFor, noteFaceFailed, noteFaceLoaded } from './faceImg.js';
import { coveredBubbleIndexes } from './bubblePlacement.js';
import { isHttpOrHttpsUrl } from './supportGrowthTileSrc.js';

export const VENUE_PICKUP_MAIN_VIDEO_MIN_PX = 480;

/**
 * 本文の段に残す幅(本文の文字の em)。これより狭くなるくらいなら段を折り返す。
 * 日本語の本文が1行に数文字しか入らない縦長の列にならない幅。
 * 8 だと窓の幅 400〜440・520〜600 で、本文の段が顔の横や大きさボタンの横に残ったまま 1行 8〜11文字ぶんまで細くなり、
 * ボタンが下の段へ下りる 480 や、本文の段が顔の下へ回る 360 より本文が細くなっていた（headless 実測）。
 * 15 にすると、本文の段が細くなる前にボタンが下の段へ下り、顔の横に入らないときは顔の下へ回って吹き出しの幅いっぱいを使う。
 */
export const PICKUP_BODY_LINE_EM = 15;

/**
 * 本文を、行をまたいで割ってはいけないまとまり（文節）に分ける。
 * Intl.Segmenter の語は助詞・送り仮名まで分かれるので、行頭に来られない語は前の語へつなぐ。
 * 返す文字列をつなぐと元の本文と同じ（見えない連結文字は除く）。
 */
const PICKUP_GLUE = new Set('は が を に へ と で も の や か ね よ な わ ぞ ぜ さ ば て た だ し ん から まで より ほど など って ても では には とは ので のに けど けれど です ます ない ぬ う よう たい れる られる せる させる らしい みたい そう さん ちゃん くん 様 氏 でき ある いる なる する くれ くる いく おく しまう ちゃ じゃ たら なら れば だけ しか こそ でも かも かな よね とも とか ながら っぽい ぽい じゃん っす っ 個 人 件 回 円 本 枚 歳 時 分 秒 年 月 日 目 たち ら 等 した ました'.split(/\s+/));
const PICKUP_NO_START = /^[んンぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶー〜～、。，．,.！？!?)\]｝」』】〕〉》…]/;
const PICKUP_KANJI_END = /[\u4E00-\u9FFF々]$/;
const PICKUP_BREAK_AFTER = new Set(['は', 'が', 'を', 'で', 'から', 'まで', 'より', 'ので', 'のに', 'けど', 'けれど', '、', '。']);
const PICKUP_COMPOUND_PARTICLE = new Set(['は', 'も', 'の', 'に', 'へ', 'こそ', 'だけ', 'しか', 'でも', 'さえ', 'まで', 'から']);
const PICKUP_TRAIL_PARTICLE = new Set(['って', 'ね', 'よ', 'な', 'わ', 'か']);

/** @param {string} text @returns {string[]} */
export function splitPickupPhrases(text) {
  const raw = String(text || '').replace(/\u2060/g, '');
  if (!raw) return [];
  let segs;
  try {
    const S = typeof Intl !== 'undefined' ? Intl.Segmenter : undefined;
    segs = typeof S === 'function' ? [...new S('ja', { granularity: 'word' }).segment(raw)].map((x) => x.segment) : [raw];
  } catch {
    segs = [raw];
  }
  /** @type {string[]} */
  const out = [];
  // URL は途中で割らない。区切りの記号（: / - など）で語が分かれるので、URL の文字が続く間は1つにまとめる。
  const merged = [];
  let inUrl = false;
  for (const part of segs) {
    if (/^https?$/i.test(part)) inUrl = true;
    else if (inUrl && !/^[A-Za-z0-9._~:/?#[\]@!$&'()*+,;=%-]+$/.test(part)) inUrl = false;
    if (inUrl && merged.length && merged[merged.length - 1].url) merged[merged.length - 1].s += part;
    else merged.push({ s: part, url: inUrl });
  }
  let prevPart = '';
  for (let i = 0; i < merged.length; i += 1) {
    const part = merged[i].s;
    const next = i + 1 < merged.length ? merged[i + 1].s : '';
    const prev = out.length ? out[out.length - 1] : undefined;
    const afterBreak = PICKUP_BREAK_AFTER.has(prevPart);
    const isRealDouble = afterBreak && (PICKUP_COMPOUND_PARTICLE.has(part) || (PICKUP_TRAIL_PARTICLE.has(part) && !/^[ぁ-ゖ]/.test(next)));
    const glue = prev !== undefined && !/^\s+$/.test(prev) && (
      PICKUP_NO_START.test(part)
      || /^\s+$/.test(part)
      || (afterBreak ? isRealDouble : (
        PICKUP_GLUE.has(part)
        || /[っッ]$/.test(prev)
        || /^[ぁ-ゖ]/.test(part)
        || (PICKUP_KANJI_END.test(prev) && /^[一-鿿々]/.test(part))
        || (/\d$/.test(prev) && /^[個本件回円枚歳時分秒年月日人目]/.test(part))
      ))
    );
    if (glue) out[out.length - 1] = prev + part;
    else out.push(part);
    prevPart = part;
  }
  return out;
}


/**
 * 1行より長い文節を、中で折ってよいまとまりに分けるときの「前のまとまりへつなぐ語」か。
 *   助詞・助動詞・送り仮名は前へつなぐ。ひらがなだけの語でも「よろしく」「お願い」のように
 *   自分で意味を持つ長い語の前では折ってよい（全部つなぐと文節が1つのかたまりになり、
 *   どこでも折れる扱いに落ちて「…お願いし / ます」のように語尾だけが次の行へ落ちていた）。
 * @param {string} prevText 直前までのまとまり @param {string} word 次の語 @returns {boolean}
 */
const PICKUP_INNER_TAIL = /^(しょう|しよう|ました|ません|でした|だろう)$/;
export function pickupJoinsPreviousChunk(/** @type {string} */ prevText, /** @type {string} */ word) {
  const prev = String(prevText || '');
  const head = String(word || '');
  if (!prev || !head) return false;
  if (PICKUP_NO_START.test(head) || PICKUP_GLUE.has(head)) return true;
  if (/^\s+$/.test(head) || /^\s+$/.test(prev) || /[っッ]$/.test(prev)) return true;
  if (PICKUP_KANJI_END.test(prev) && /^[ぁ-ゖ一-鿿々]/.test(head)) return true;
  if (/^[ぁ-ゖ]+$/.test(head) && Array.from(head).length <= 2) return true;
  return PICKUP_INNER_TAIL.test(head);
}

/**
 * 会場 CSS に差し込む PICK UP の見た目。ニコ生も他の配信もこの1つ。
 * 幅は窓（100vw）。親の 100% だと細い枠で calc(100% - 180px) が約250pxになり、本文が2行になる。
 * 広い窓では上限 860px で、ニコ生の本編映像に合わせたときと同じ大きさ。
 */
export const VENUE_PICKUP_CSS = `
  html .nlsb-root .nlsb-pickup {
    position: absolute;
    top: 20px;
    left: 50%;
    z-index: 5;
    transform: translateX(-50%) !important;
    zoom: 1 !important;
    box-sizing: border-box;
    flex-shrink: 0 !important;
    width: min(calc(${VENUE_PICKUP_MAX_PX}px * var(--nlsb-pickup-s, 1)), calc(100vw - ${VENUE_PICKUP_VW_GUTTER}px)) !important;
    min-width: min(${VENUE_PICKUP_MIN_PX}px, calc(100vw - ${VENUE_PICKUP_VW_GUTTER}px)) !important;
    max-width: calc(100vw - ${VENUE_PICKUP_VW_GUTTER}px) !important;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: calc(12px * min(var(--nlsb-pickup-s, 1), 1.5));
    min-height: calc(64px * min(var(--nlsb-pickup-s, 1), 1.5));
    padding: calc(10px * min(var(--nlsb-pickup-s, 1), 1.5)) calc(22px * min(var(--nlsb-pickup-s, 1), 1.5));
    border-radius: calc(28px * min(var(--nlsb-pickup-s, 1), 1.5));
    border: 2px solid rgba(255, 176, 62, 0.9);
    background: #fffdf8;
    color: #1f2328;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
    font-size: calc(18px * var(--nlsb-pickup-s, 1));
    line-height: 1.4;
    pointer-events: auto;
  }
  .nlsb-pickup::before, .nlsb-pickup::after { content: ''; position: absolute; left: 48px; width: 0; height: 0; border-style: solid; }
  .nlsb-pickup::before { bottom: -20px; border-width: 20px 14px 0 0; border-color: rgba(255, 176, 62, 0.9) transparent transparent transparent; }
  .nlsb-pickup::after { bottom: -15px; left: 50px; border-width: 16px 11px 0 0; border-color: #fffdf8 transparent transparent transparent; }
  html .nlsb-root .nlsb-pickup[data-empty='1'] { display: none; }
  .nlsb-pickup__badge {
    flex: 0 0 auto;
    font-size: calc(10px * min(var(--nlsb-pickup-s, 1), 2));
    font-weight: 700;
    letter-spacing: 0.04em;
    padding: 2px 6px;
    border-radius: 999px;
    background: rgba(255, 152, 0, 0.9);
    color: #fff;
    white-space: nowrap;
  }
  .nlsb-pickup__face {
    flex: 0 0 auto;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    object-fit: cover;
    background: rgba(0, 0, 0, 0.06);
    box-shadow: 0 0 0 2px rgba(255, 176, 62, 0.7);
  }
  .nlsb-pickup__face[hidden] { display: none; }
  .nlsb-pickup__main {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__main,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__body,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__meta,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__badge,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__face {
    zoom: 1 !important;
    transform: none !important;
    word-break: normal !important;
  }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__main,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__body,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__meta,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__badge {
    width: auto !important;
    max-width: none !important;
    min-width: 0 !important;
  }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__face {
    width: calc(44px * min(var(--nlsb-pickup-s, 1), 2.5)) !important;
    height: calc(44px * min(var(--nlsb-pickup-s, 1), 2.5)) !important;
    max-width: calc(44px * min(var(--nlsb-pickup-s, 1), 2.5)) !important;
  }
  /* どの窓の幅・どの大きさでも同じ決まり:
     本文の段(名前+本文)には、本文の文字で PICKUP_BODY_LINE_EM 文字ぶんの幅を必ず残す。
     残りが足りなければ、本文の段が次の段へ折り返して吹き出しの幅いっぱいを使う(ボタンや顔に幅を取られない)。
     大きさのボタンとつまみは、入らなければ自分の段へ下りる。本文の上に重ねない。 */
  html .nlsb-root .nlsb-pickup .nlsb-pickup__main {
    flex: 1 1 ${PICKUP_BODY_LINE_EM}em !important;
    min-width: min(100%, ${PICKUP_BODY_LINE_EM}em) !important;
    line-height: calc(16px * min(var(--nlsb-pickup-s, 1), 3));
  }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__body {
    white-space: normal !important;
    overflow-wrap: normal;
    /* 折り返すとき、最後の行に1〜2文字だけ落ちないように行の長さをそろえる(狭い窓の最大で「値段は可愛くな / いよ」になっていた)。 */
    /* balance は行の長さをそろえるために早い位置で折り、狭い窓の最大で「シヴァ負ける / なwwwwww」のように「な」が次の行の先頭へ落ちた。pretty は最後の行だけを見て、詰め込める所では折らない。 */
    text-wrap: pretty;
  }
  /* 名前は途中で割らない(入り切らないときだけ折る)。anywhere だと「yuna_macaro / n」のように1文字だけ次の行へ落ちた。 */
  /* 名前は1行に収める。入り切らないときは venuePickupDrag.js が名前と人数の札の文字だけを縮める。
     折り返しを許すと、狭い窓の最大で「broccolip / unch02 1」「ponde072 / 1 4」のように名前の末尾が次の行へ落ちた。 */
  html .nlsb-root .nlsb-pickup .nlsb-pickup__meta {
    white-space: nowrap !important;
  }
  html .nlsb-root .nlsb-pickup .nlsb-speech-count {
    white-space: nowrap;
  }
  /* 影響力の札は名前のすぐ横に置く。本文の段を縦並びにしたままだと、札だけが名前と本文の間の1行になり、文字も 12px のまま残った。 */
  html .nlsb-root .nlsb-pickup .nlsb-pickup__main {
    display: block !important;
  }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__meta {
    display: inline !important;
  }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__body {
    display: block;
    font-size: calc(18px * var(--nlsb-pickup-s, 1));
    line-height: 1.35;
  }
  html .nlsb-root .nlsb-pickup .nlsb-speech-count {
    font-size: calc(12px * min(var(--nlsb-pickup-s, 1), 3));
    margin-left: 0.5em;
    opacity: 0.7;
  }
  /* 文節の中では折り返さない。折り返しは文節の境目だけ。 */
  html .nlsb-root .nlsb-pickup .nlsb-pickup__ph { white-space: nowrap; }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__ph[data-split] { white-space: normal; }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__wd { white-space: nowrap; }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__wd[data-split] { white-space: normal; overflow-wrap: anywhere; }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__ck { white-space: nowrap; }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__ck[data-split] { white-space: normal; overflow-wrap: anywhere; }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__size { margin-left: auto; }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__grip,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__hint {
    zoom: 1 !important;
    transform: none !important;
  }
  .nlsb-pickup__body {
    flex: 1 1 auto;
    min-width: 0;
    font-weight: 700;
  }
  .nlsb-pickup__meta {
    flex: 0 0 auto;
    font-size: calc(12px * min(var(--nlsb-pickup-s, 1), 3));
    opacity: 0.75;
    color: inherit;
    text-decoration: none;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .nlsb-pickup__meta:empty { display: none; }
  a.nlsb-pickup__meta[href] { text-decoration: underline; text-underline-offset: 2px; }
${EMOTION_TONE_CSS}
`;

/**
 * ピックアップ枠のDOMを作る(1回だけ呼ぶ)。
 *
 * @param {Document} doc
 * @returns {{ root: HTMLElement, body: HTMLElement, meta: HTMLElement, face: HTMLElement, main: HTMLElement, ico: HTMLElement }}
 */
export function createVenuePickupBanner(doc) {
  const root = doc.createElement('div');
  root.className = VENUE_PICKUP_CLASS;
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');
  root.setAttribute('aria-label', 'ピックアップされた応援コメント');

  const badge = doc.createElement('span');
  badge.className = 'nlsb-pickup__badge';
  badge.textContent = 'PICK UP';

  const ico = doc.createElement('span');
  ico.className = 'nlsb-pickup__ico';
  ico.setAttribute('aria-hidden', 'true');
  ico.setAttribute('hidden', '');

  // 発言者のサムネ(2026-10-17・§3.5 サムネ+ハンドル名+ID+リンクをセットで出す)。無いときは隠す(空の枠を作らない)。
  const face = doc.createElement('img');
  face.className = 'nlsb-pickup__face';
  face.setAttribute('alt', '');
  face.setAttribute('hidden', '');

  // 名前の行を本文の上に置く（ニコ生・YouTube・ABEMA で同じ）。数値IDはユーザーページへのリンク(a)、匿名はリンクなし。
  const main = doc.createElement('span');
  main.className = 'nlsb-pickup__main';
  const body = doc.createElement('span');
  body.className = 'nlsb-pickup__body';
  const meta = doc.createElement('a');
  meta.className = 'nlsb-pickup__meta';
  main.append(meta, body);

  root.append(badge, ico, face, main);
  return { root, body, meta, face, main, ico };
}

/**
 * 表示用の内容を組み立てる純関数(DOMに触れない=テストしやすい)。
 *
 * @param {{ entry?: any, why?: string }|null|undefined} picked pickTickerHighlightEntry の戻り
 * @param {{ maxChars?: number }} [opts]
 * @returns {{ text: string, meta: string, empty: boolean, speaker: any }}
 */
export function buildVenuePickupView(picked, opts = {}) {
  const maxChars = Math.max(8, Math.floor(Number(opts.maxChars) || 60));
  const p = picked && typeof picked === 'object' ? picked : null;
  const e = p?.entry && typeof p.entry === 'object' ? /** @type {any} */ (p.entry) : null;
  const raw = String(e?.text ?? '').replace(/\s+/g, ' ').trim();
  const isGift = String(p?.why || '') === 'gift';
  const giftName = String(e?.name ?? e?.nickname ?? '').trim();
  /** 発言者の情報セット(venuePickupSpeaker.js)。無い行(旧入力)は従来の表示。 */
  const speaker = e?.speaker && typeof e.speaker === 'object' ? e.speaker : null;
  if (!raw) {
    // ★ギフト行は本文が空のことがある(会場の行は text:'' で kind:'gift')。
    //   選ばれているのに案内文が出ると「動いていない」ように見えるので、
    //   ギフトはギフトとして必ず言葉にする(実データで踏んだ穴)。
    if (isGift) {
      return {
        text: giftName ? `${giftName} さんがギフトを贈りました` : 'ギフトが届きました',
        meta: '🎁 ギフト',
        empty: false,
        speaker
      };
    }
    return {
      text: 'コメントが流れると、ここに1件ずつ大きく出るよ',
      meta: '',
      empty: true,
      speaker: null
    };
  }
  const chars = Array.from(raw);
  const text = chars.length > maxChars ? `${chars.slice(0, maxChars).join('')}…` : raw;
  // 誰の発言かを添える(匿名は名前を出さない=無い名前を捏造しない)。
  const speakerMeta = speaker ? [String(speaker.name || ''), String(speaker.idLine || '')].filter(Boolean).join(' ・ ') : '';
  const meta = isGift ? '🎁 ギフト' : (speakerMeta || giftName || '');
  return { text, meta, empty: false, speaker };
}

/** 枠ごとの、いま出している人。 @type {WeakMap<HTMLElement, any>} */
const shownSpeakers = new WeakMap();

/**
 * 枠の顔を描く。同じ値の src 再代入でも読み込みと onerror が起き、404 の人は発言のたびに点滅していた。
 * 出す src は faceImg.js で決め、変わったときだけ書く。
 * @param {{ root: HTMLElement, face?: HTMLElement|any }} els
 * @param {any} sp
 */
function paintPickupFace(els, sp) {
  shownSpeakers.set(els.root, sp);
  const src = sp ? faceSrcFor(sp) : '';
  els.root.dataset.nlPickupAvatar = src;
  if (!els.face) return;
  if (!src) {
    els.face.setAttribute('hidden', '');
    els.face.removeAttribute('src');
    return;
  }
  els.face.removeAttribute('hidden');
  els.face.onload = () => noteFaceLoaded(sp.uid, els.face.getAttribute('src') || '');
  els.face.onerror = () => {
    els.face.onerror = null;
    const failed = els.face.getAttribute('src') || '';
    noteFaceFailed(failed);
    if (sp.fallbackAvatar && sp.fallbackAvatar !== failed) els.face.setAttribute('src', String(sp.fallbackAvatar));
    else els.face.setAttribute('hidden', '');
  };
  if (els.face.getAttribute('src') !== src) els.face.setAttribute('src', src);
}

/**
 * 出している人のアイコンが発言のあとで分かったら、枠の顔を替える(席の描き直しのたびに呼ぶ)。
 * @param {{ root: HTMLElement, face?: HTMLElement|any }} els
 */
export function refreshVenuePickupFace(els) {
  const sp = shownSpeakers.get(els.root);
  if (sp && !isHttpOrHttpsUrl(els.root.dataset.nlPickupAvatar) && isHttpOrHttpsUrl(faceSrcFor(sp))) paintPickupFace(els, sp);
}

/**
 * 枠の中身を更新する。同じ内容なら DOM を書き換えない(diff-skip)。
 *
 * ★「消す側」も同じ経路を通す(消す/空にする側に計器も diff-skip も無いのが
 *   ちらつき7版の真犯人だった、という既存の教訓に倣う)。
 *
 * @param {{ root: HTMLElement, body: HTMLElement, meta: HTMLElement, face?: HTMLElement|any, ico?: HTMLElement|any }|null|undefined} els
 * @param {{ text: string, meta: string, empty: boolean, speaker?: any }} view
 * @returns {boolean} DOM を書き換えたら true
 */
export function applyVenuePickupView(els, view) {
  if (!els || !els.root || !els.body) return false;
  const sp = view?.speaker && typeof view.speaker === 'object' ? view.speaker : null;
  const key = `${view?.empty ? 'e' : 'f'}|${view?.text || ''}|${view?.meta || ''}|${sp ? `${sp.avatar || ''}|${sp.href || ''}` : ''}`;
  if (els.root.dataset.nlPickupKey === key) return false;
  els.root.dataset.nlPickupKey = key;
  const em = applyEmotionTone(els.root, view?.text, { skip: Boolean(view?.empty || String(view?.meta || '').includes('ギフト')) });
  if (els.ico) {
    if (em && em.icon) {
      els.ico.textContent = em.icon;
      els.ico.removeAttribute('hidden');
    } else {
      els.ico.textContent = '';
      els.ico.setAttribute('hidden', '');
    }
  }
  els.body.textContent = String(view?.text || '');
  if (els.meta) {
    els.meta.textContent = String(view?.meta || '');
    // 数値IDだけユーザーページへのリンク(匿名・ギフトは href なし=リンクにしない)。
    if (sp && sp.href) {
      els.meta.setAttribute('href', String(sp.href));
      els.meta.setAttribute('target', '_blank');
      els.meta.setAttribute('rel', 'noopener noreferrer');
    } else {
      els.meta.removeAttribute('href');
      els.meta.removeAttribute('target');
      els.meta.removeAttribute('rel');
    }
  }
  paintPickupFace(els, sp);
  // v0.1.1900: 顔/名前クリックで「この人の発言」パネルを開くための手がかり(venuePickupDrag.js が読む)。
  els.root.dataset.nlPickupUid = sp ? String(sp.uid || '') : '';
  els.root.dataset.nlPickupName = sp ? String(sp.name || '') : '';
  if (view?.empty) els.root.setAttribute('data-empty', '1');
  else els.root.removeAttribute('data-empty');
  return true;
}

/**
 * v0.1.1869 PICK UP の吹き出しを「映像の上端中央」に置く位置(純関数)。
 *   会場全体の中央だと YouTube のチャット欄に はみ出した(PC 実測 1400px で 146px)。
 *   上端は額縁の3キャラ(会場の上の余白)に重ならないよう minTop より上へは出さない。
 * @param {{ left:number, top:number, width:number, height:number } | null | undefined} video 映像の矩形(画面座標)
 * @param {{ left:number, top:number, width:number }} layout 吹き出しの親(stageLayout)の矩形(画面座標)
 * @param {{ maxWidth?: number, minTop?: number, margin?: number }} [opts]
 * @returns {{ left:number, top:number, width:number } | null} 親の中での中心 x・上端・幅(映像が分からなければ null=CSS の既定)
 */
export function venuePickupPlacement(video, layout, opts = {}) {
  if (!video || !layout || !(video.width >= VENUE_PICKUP_MAIN_VIDEO_MIN_PX) || !(video.height >= 120)) return null;
  const maxWidth = opts.maxWidth ?? 860;
  const minTop = opts.minTop ?? 20;
  const margin = opts.margin ?? 12;
  const width = Math.round(Math.max(200, Math.min(maxWidth, video.width - margin * 2)));
  const left = Math.round(video.left - layout.left + video.width / 2);
  const top = Math.round(Math.max(minTop, video.top - layout.top + 8));
  return { left, top, width };
}

/**
 * 自動位置が会場の箱(順位・席・発言欄)に掛かるときは、箱のすぐ上へ上げる。
 *   ニコ生の放送ページは映像の上端がページの下のほうにあり、狭い窓では会場の箱の中に入る(会社PC 885x783 で席を 68px 隠した)。
 *   上に入りきらなければ箱の下、下にも入らなければ上の限界(minTop)に置く。どこでも同じだけ隠れるなら動かさない。
 * @param {number} top 自動位置の上端
 * @param {number} height 吹き出しの高さ(尻尾は含めない)
 * @param {{ top:number, bottom:number }} box 会場の箱(top と同じ座標)
 * @param {number} floor 窓の下端(top と同じ座標)
 * @param {number} [minTop]
 * @returns {number}
 */
export function venuePickupTopClearOf(top, height, box, floor, minTop = 20) {
  const full = height + 20; // 尻尾(::before bottom:-20px)まで
  const gap = 4;
  if (!(height > 0) || !(box.bottom > box.top) || top + full + gap <= box.top || top >= box.bottom) return top;
  // 入るかは背の高い形(人数の行が付くと 85px)で決める。今の高さで決めると、発言が替わるたびに上と下を行き来した
  const room = Math.max(height, 85) + 20 + gap;
  if (box.top - room >= minTop) return Math.round(box.top - full - gap);
  if (box.bottom + room <= floor) return Math.round(box.bottom + gap);
  const hidden = (/** @type {number} */ t) => Math.min(t + full, box.bottom) - Math.max(t, box.top);
  return hidden(minTop) < hidden(top) ? minTop : top;
}

/**
 * 会場の最大化中に、吹き出しのために会場の上で空ける高さ。最大化は窓いっぱいに広がり、空けないと応援者トップの顔や窓のボタンに重なる。
 *   名前の行の有無で会場が上下しないよう、背の高い形(85px)を下限にする。
 *   「A＋」で窓の4割より大きくした吹き出しには空けない(席が残らない)。
 * @param {number} height 吹き出しの高さ(尻尾は含めない)
 * @param {number} windowHeight
 * @returns {{ room: number, top: number }} room=空ける高さ・top=吹き出しの上端(会場の親の中)。room 0 は空けない
 */
export function venuePickupMaximizedRoom(height, windowHeight) {
  const under = 24; // 尻尾 20px と、箱とのすき間 4px
  const room = Math.round(Math.max(height, 85) + under);
  if (!(height > 0) || room > windowHeight * 0.4) return { room: 0, top: 0 };
  return { room, top: Math.round(room - under - height) };
}

/**
 * 今の窓と映像から、吹き出しに書く幅。細くも太くも、呼ぶたびに今の大きさだけを返す。
 * 前に書いた px は見ない。サイドパネルを開いて窓が細くなったあと、閉じたときに窓が広がれば元の幅へ戻る。
 * 480px 未満の video（コメント欄）は使わない。本編映像が窓より細いときだけ、映像の幅までにする。
 * @param {number} videoWidth
 * @param {number} viewportWidth
 * @returns {number} 0 は書けない（CSS の既定に任せる）
 */
export function venuePickupDisplayWidth(videoWidth, viewportWidth) {
  const vw = Math.max(0, Number(viewportWidth) || 0);
  if (!(vw > 0)) return 0;
  const fit = Math.round(Math.min(VENUE_PICKUP_MAX_PX, Math.max(160, vw - VENUE_PICKUP_VW_GUTTER)));
  const video = Number(videoWidth);
  if (!(Number.isFinite(video) && video >= VENUE_PICKUP_MAIN_VIDEO_MIN_PX)) return fit;
  const fromVideo = Math.round(Math.max(200, Math.min(VENUE_PICKUP_MAX_PX, video - 24)));
  return Math.min(fit, fromVideo);
}

/**
 * v0.1.1899 PICK UP の吹き出しをドラッグで好きな位置へ(りんく「ドラッグでうごかせるようにしておきたい」)。
 *   位置は会場(stageLayout)に対する割合で覚える=窓の大きさが変わっても同じあたりに出る。
 *   置ける範囲は画面(窓)の内側(吹き出しが丸ごと見える範囲に締める・画面の外へ失くさない)。
 *   ★会場の枠ではなく窓で締める: 放送ページの会場は上端がニコ生のヘッダーの下にあり、映像の上端より上へ持っていけなかった(りんく実機 11/06)。
 *   そのため保存する割合は会場の外(負や1超)もあり得る(-2〜3 に締める)。
 *   ★ダブルクリックで元の自動位置(映像の上端中央)に戻す。
 */

/** これ未満の動きはクリック扱い(ドラッグにしない)。 */
export const VENUE_PICKUP_DRAG_THRESHOLD_PX = 4;

/**
 * 保存値の形を確かめる(壊れた値・旧形は null=自動位置。§3.6 fail-soft)。
 * @param {unknown} raw
 * @returns {{ cx: number, top: number } | null} cx=中心xの割合・top=上端の割合(会場に対して。窓で締めるので -2〜3)
 */
export function normalizeVenuePickupSavedPos(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const o = /** @type {any} */ (raw);
  const cx = Number(o.cx);
  const top = Number(o.top);
  if (!Number.isFinite(cx) || !Number.isFinite(top)) return null;
  const c = (/** @type {number} */ v) => Math.min(3, Math.max(-2, v));
  return { cx: c(cx), top: c(top) };
}

/**
 * 吹き出しの中心x・上端(会場の中の px)を、吹き出しが丸ごと置ける範囲に収まるよう締める。
 * @param {number} cxPx
 * @param {number} topPx
 * @param {{ width:number, height:number }} layout 会場の大きさ
 * @param {{ width:number, height:number }} box 吹き出しの大きさ(尻尾 20px 込みで見る)
 * @param {{ minX:number, minY:number, maxX:number, maxY:number }} [bounds] 置ける範囲(会場の座標)。省略時は会場の内側
 * @returns {{ left:number, top:number }} left=中心x(CSS の translateX(-50%) と対)
 */
export function clampVenuePickupPx(cxPx, topPx, layout, box, bounds) {
  const W = Math.max(0, Number(layout?.width) || 0);
  const H = Math.max(0, Number(layout?.height) || 0);
  const B = bounds || { minX: 0, minY: 0, maxX: W, maxY: H };
  const w = Math.max(0, Number(box?.width) || 0);
  const h = Math.max(0, Number(box?.height) || 0) + 20; // 尻尾(::before bottom:-20px)まで見せる
  const minX = B.minX + w / 2;
  const maxX = B.maxX - w / 2;
  const left = maxX < minX ? (B.minX + B.maxX) / 2 : Math.min(maxX, Math.max(minX, Number(cxPx) || 0));
  const maxY = B.maxY - h;
  const top = maxY < B.minY ? B.minY : Math.min(maxY, Math.max(B.minY, Number(topPx) || 0));
  return { left: Math.round(left), top: Math.round(top) };
}

/**
 * 窓(画面)の内側を、会場の座標で表す(clampVenuePickupPx の bounds)。
 * @param {{ left:number, top:number }} layoutRect 会場の矩形(画面座標)
 * @param {{ width:number, height:number }} viewport 窓の大きさ
 */
export function venuePickupViewportBounds(layoutRect, viewport) {
  return { minX: -layoutRect.left, minY: -layoutRect.top, maxX: viewport.width - layoutRect.left, maxY: viewport.height - layoutRect.top };
}

/**
 * 保存値(割合)→ 会場の中の px(締めたあと)。
 * @param {{ cx:number, top:number } | null} saved
 * @param {{ width:number, height:number }} layout
 * @param {{ width:number, height:number }} box
 * @param {{ minX:number, minY:number, maxX:number, maxY:number }} [bounds]
 * @returns {{ left:number, top:number } | null} 保存値が無ければ null(=自動位置)
 */
export function venuePickupSavedPlacement(saved, layout, box, bounds) {
  const s = normalizeVenuePickupSavedPos(saved);
  if (!s || !(Number(layout?.width) > 0) || !(Number(layout?.height) > 0)) return null;
  return clampVenuePickupPx(s.cx * layout.width, s.top * layout.height, layout, box, bounds);
}

/**
 * ドラッグで置いた px(締めたあと)→ 保存する割合。
 * @param {{ left:number, top:number }} px
 * @param {{ width:number, height:number }} layout
 * @returns {{ cx:number, top:number } | null}
 */
export function venuePickupPosToSave(px, layout) {
  if (!(Number(layout?.width) > 0) || !(Number(layout?.height) > 0)) return null;
  return normalizeVenuePickupSavedPos({
    cx: Math.round((px.left / layout.width) * 10000) / 10000,
    top: Math.round((px.top / layout.height) * 10000) / 10000
  });
}

/**
 * PICK UP の大きさ(りんく 2026-12-19「好きなだけ大きく・最大は画面いっぱい・目が悪い人でも」)。
 *   1 が今までの大きさ。上限は窓に収まるところ(venuePickupDrag.js が実際の高さを測って決める)。ここは保存値の形だけ見る。
 */
export const VENUE_PICKUP_SCALE_STEP = 1.25;
export const VENUE_PICKUP_SCALE_MAX = 16;

/**
 * @param {unknown} raw 保存値
 * @returns {number} 1〜VENUE_PICKUP_SCALE_MAX(壊れた値は 1)
 */
export function normalizeVenuePickupScale(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.round(Math.min(VENUE_PICKUP_SCALE_MAX, Math.max(1, n)) * 100) / 100;
}

/**
 * 映像に合わせた幅(venuePickupDisplayWidth)を大きさに合わせて広げる。窓の幅より広くはしない。
 * @param {number} baseWidth 0 は「書けない」のまま返す
 * @param {number} scale
 * @param {number} viewportWidth
 */
export function venuePickupScaledWidth(baseWidth, scale, viewportWidth) {
  const base = Number(baseWidth) || 0;
  if (!(base > 0)) return 0;
  const s = normalizeVenuePickupScale(scale);
  const vw = Number(viewportWidth) || 0;
  const scaled = Math.round(base * s);
  return vw > 0 ? Math.min(scaled, Math.max(base, Math.round(vw - VENUE_PICKUP_VW_GUTTER))) : scaled;
}

/** 案内の位置。venuePickupDrag.js の -30px・18px は枠線(2px)の内側から数えるので、外側から見ると 28px・20px。 */
const HINT_OUT_PX = 28;
const HINT_RIGHT_PX = 20;

/**
 * 「ドラッグで移動」の案内を吹き出しの上と下のどちらに出すか。窓に収まり、人の顔に重ならないほう。どちらもよければ上。
 * @param {{ top:number, right:number, bottom:number }} pickup 吹き出しの四角
 * @param {{ width:number, height:number }} hint 案内の大きさ
 * @param {number} windowHeight
 * @param {Array<{ left:number, top:number, right:number, bottom:number }>} faces 見えている人の四角
 * @returns {'above' | 'below' | ''} 空はどちらも置けない(出さない)
 */
export function venuePickupHintSide(pickup, hint, windowHeight, faces) {
  const right = pickup.right - HINT_RIGHT_PX;
  const fits = (/** @type {number} */ top) => top >= 0 && top + hint.height <= windowHeight
    && !coveredBubbleIndexes({ left: right - hint.width, top, right, bottom: top + hint.height }, faces, 0.01).length;
  if (fits(pickup.top - HINT_OUT_PX)) return 'above';
  return fits(pickup.bottom + HINT_OUT_PX - hint.height) ? 'below' : '';
}
