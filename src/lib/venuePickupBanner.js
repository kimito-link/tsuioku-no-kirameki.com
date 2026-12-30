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
import { paintVenueBubbleText } from './venueBubbleText.js';

export const VENUE_PICKUP_MAIN_VIDEO_MIN_PX = 480;

/**
 * 折り返した本文の1行に必ず残す文字数。これより細くなるなら、顔やボタンと段を分け、大きくした文字は小さくする。
 * 14 あれば Chrome の文節の折り返し(word-break: auto-phrase)で「お願いしま/す」のような割れ方がほぼ出ない。
 */
export const VENUE_PICKUP_LINE_CHARS = 14;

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
    z-index: 6;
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
    padding: calc(10px * min(var(--nlsb-pickup-s, 1), 1.5)) var(--nlsb-pickup-px, calc(22px * min(var(--nlsb-pickup-s, 1), 1.5)));
    border-radius: calc(28px * min(var(--nlsb-pickup-s, 1), 1.5));
    border: 2px solid rgba(255, 176, 62, 0.9);
    background: #fffdf8;
    color: #1f2328;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
    font-size: calc(18px * var(--nlsb-pickup-s, 1));
    line-height: 1.4;
    pointer-events: auto;
  }
  /* 後ろに回した間は吹き出し(z5)の下。会場の箱の下になる所は venuePickupLayer.js が切り抜く。観客の絵(.nlsb-stage-layout z1 の中)より前なので、箱の外では読める */
  html .nlsb-root .nlsb-pickup[data-behind] { z-index: 1; }
  html .nlsb-root .nlsb-pickup[data-behind='under'] { z-index: 0; }
  .nlsb-pickup[data-dragging] { will-change: translate; }
  .nlsb-pickup:focus { outline: none; }
  .nlsb-pickup:focus-visible { outline: 3px solid #1f6feb; outline-offset: 2px; }
  .nlsb-pickup::before, .nlsb-pickup::after { content: ''; position: absolute; left: 48px; width: 0; height: 0; border-style: solid; }
  .nlsb-pickup::before { bottom: -20px; border-width: 20px 14px 0 0; border-color: rgba(255, 176, 62, 0.9) transparent transparent transparent; }
  .nlsb-pickup::after { bottom: -15px; left: 50px; border-width: 16px 11px 0 0; border-color: #fffdf8 transparent transparent transparent; }
  html .nlsb-root .nlsb-pickup[data-empty='1'],
  html .nlsb-root .nlsb-pickup[data-out]:not([data-dragging]) { display: none; }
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
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 1px 0.3em;
  }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__main,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__body,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__meta,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__badge,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__face {
    zoom: 1 !important;
    transform: none !important;
    word-break: normal !important;
    white-space: nowrap !important;
  }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__main,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__body,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__meta,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__badge {
    width: auto !important;
    max-width: none !important;
    min-width: 0 !important;
  }
  /* 横に入らないときは、顔の下の段へ回って吹き出しの幅いっぱいを使う */
  html .nlsb-root .nlsb-pickup .nlsb-pickup__main {
    flex: 1 1 ${VENUE_PICKUP_LINE_CHARS}em !important;
    min-width: min(100%, ${VENUE_PICKUP_LINE_CHARS}em) !important;
  }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__face {
    width: calc(44px * min(var(--nlsb-pickup-s, 1), 2.5)) !important;
    height: calc(44px * min(var(--nlsb-pickup-s, 1), 2.5)) !important;
    max-width: calc(44px * min(var(--nlsb-pickup-s, 1), 2.5)) !important;
  }
  /* どの大きさでも全文を出し、文節の切れ目で折る */
  html .nlsb-root .nlsb-pickup .nlsb-pickup__body {
    white-space: normal !important;
    word-break: auto-phrase !important;
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  html .nlsb-root .nlsb-pickup .nlsb-pickup__grip,
  html .nlsb-root .nlsb-pickup .nlsb-pickup__hint {
    zoom: 1 !important;
    transform: none !important;
  }
  /* 狭い窓では大きさのボタンに本文の幅を取らせない。指で触る画面は下の段に出したまま、マウスなら触れたときだけ下の縁に出す */
  @media (width <= 720px) {
    html .nlsb-root .nlsb-pickup { padding-right: var(--nlsb-pickup-px, 36px); }
    .nlsb-pickup__grip { position: absolute; right: 12px; top: calc(50% - 11px); }
    /* 余白を詰めたときは、つまみを右上の角へ寄せて、広がった本文に重ねない */
    html .nlsb-root .nlsb-pickup[data-tight] .nlsb-pickup__grip { top: 4px; right: 6px; }
  }
  html .nlsb-root .nlsb-pickup[data-tight] {
    width: var(--nlsb-pickup-tight-width, min(calc(${VENUE_PICKUP_MAX_PX}px * var(--nlsb-pickup-s, 1)), calc(100vw - 32px))) !important;
    max-width: calc(100vw - 8px) !important;
  }
  html .nlsb-root .nlsb-pickup[data-overflow] {
    max-height: calc(100vh - 28px);
    overflow-y: auto !important;
    align-content: flex-start;
    padding-bottom: 56px;
  }
  /* 枠内スクロールでは、下の縁からはみ出した大きさボタンが切れるので、枠の内側へ寄せる */
  html .nlsb-root .nlsb-pickup[data-overflow] .nlsb-pickup__size {
    position: absolute;
    left: 4px;
    right: 28px;
    bottom: 4px;
    transform: none;
    flex-wrap: wrap;
    justify-content: flex-end;
    margin-left: 0;
  }
  @media (width <= 720px) and (hover: none) {
    .nlsb-pickup__size { order: 1; flex: 0 0 100% !important; justify-content: flex-end; opacity: 1 !important; }
  }
  @media (width <= 720px) and (hover: hover) {
    .nlsb-pickup__size {
      position: absolute;
      right: 1em;
      bottom: 0;
      transform: translateY(60%);
      opacity: 0 !important;
      pointer-events: none;
    }
    .nlsb-pickup:is(:hover, :focus-visible, :has(:focus-visible)) .nlsb-pickup__size {
      opacity: 1 !important;
      pointer-events: auto;
    }
  }
  .nlsb-pickup__body {
    flex: 1 0 100%;
    font-weight: 700;
  }
  .nlsb-pickup__meta {
    flex: 0 1 auto;
    font-size: calc(12px * min(var(--nlsb-pickup-s, 1), 3));
    opacity: 0.75;
    color: inherit;
    text-decoration: none;
  }
  /* 大きくしたときや狭い窓で、名前を「…」で切らずに折り返して全部出す */
  html .nlsb-root .nlsb-pickup .nlsb-pickup__meta {
    white-space: normal !important;
    word-break: auto-phrase !important;
    overflow-wrap: anywhere;
    max-width: 100% !important;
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
  body.lang = 'ja'; // 文節の折り返しは日本語と分かる要素だけに効く。配信ページの言語に任せない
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
 * @returns {{ text: string, meta: string, empty: boolean, speaker: any, segments?: unknown }}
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
  const segments = Array.isArray(e?.segments) ? cutSegments(e.segments, maxChars) : null;
  const chars = Array.from(raw);
  const text = chars.length > maxChars ? `${chars.slice(0, maxChars).join('')}…` : raw;
  // 誰の発言かを添える(匿名は名前を出さない=無い名前を捏造しない)。
  const speakerMeta = speaker ? [String(speaker.name || ''), String(speaker.idLine || '')].filter(Boolean).join(' ・ ') : '';
  const meta = isGift ? '🎁 ギフト' : (speakerMeta || giftName || '');
  return { text, meta, empty: false, speaker, ...(segments ? { segments } : {}) };
}

/**
 * 絵文字の入った本文を、絵文字1つを1文字と数えて切る(名前の途中で切ると、絵が文字に戻る)。
 * @param {{ t: string, v?: string }[]} segments streamEmotes.js の部品
 * @param {number} max
 */
function cutSegments(segments, max) {
  let left = max;
  const out = [];
  for (const sg of segments) {
    if (left <= 0) return [...out, { t: 'text', v: '…' }];
    if (sg.t !== 'text') {
      out.push(sg);
      left -= 1;
      continue;
    }
    const chars = Array.from(String(sg.v || ''));
    out.push(chars.length > left ? { t: 'text', v: `${chars.slice(0, left).join('')}…` } : sg);
    if (chars.length > left) return out;
    left -= chars.length;
  }
  return out;
}

/** 枠ごとの、いま出している中身。 @type {WeakMap<HTMLElement, any>} */
const shownViews = new WeakMap();

/** いま出している中身。顔は、あとから差し替わったものも含めて今出ている絵にする(別ウィンドウへ写す)。 @param {HTMLElement} root */
export function venuePickupShownView(root) {
  const view = shownViews.get(root);
  if (!view?.speaker) return view || null;
  return { ...view, speaker: { ...view.speaker, avatar: root.dataset.nlPickupAvatar || view.speaker.avatar } };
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
 * 本文の URL を「/」の後ろで折れるようにする(ブラウザに任せると「youtube.co/m」のように途中で折れる)。
 * @param {HTMLElement} body
 */
function breakUrlsAtSlash(body) {
  const text = /** @type {Text} */ (body.firstChild);
  for (const url of [...text.data.matchAll(/https?:\/\/[!-~]+/g)].reverse()) {
    for (const slash of [...url[0].matchAll(/\/(?=[^/])/g)].reverse()) {
      text.splitText(url.index + slash.index + 1).before(body.ownerDocument.createElement('wbr'));
    }
  }
}

/**
 * 枠の中身を更新する。同じ内容なら DOM を書き換えない(diff-skip)。
 *
 * ★「消す側」も同じ経路を通す(消す/空にする側に計器も diff-skip も無いのが
 *   ちらつき7版の真犯人だった、という既存の教訓に倣う)。
 *
 * @param {{ root: HTMLElement, body: HTMLElement, meta: HTMLElement, face?: HTMLElement|any, ico?: HTMLElement|any }|null|undefined} els
 * @param {{ text: string, meta: string, empty: boolean, speaker?: any, segments?: unknown }} view
 * @returns {boolean} DOM を書き換えたら true
 */
export function applyVenuePickupView(els, view) {
  if (!els || !els.root || !els.body) return false;
  const sp = view?.speaker && typeof view.speaker === 'object' ? view.speaker : null;
  const key = `${view?.empty ? 'e' : 'f'}|${view?.text || ''}|${view?.meta || ''}|${sp ? `${sp.avatar || ''}|${sp.href || ''}` : ''}|${view?.segments ? 'p' : ''}`;
  if (els.root.dataset.nlPickupKey === key) return false;
  els.root.dataset.nlPickupKey = key;
  shownViews.set(els.root, view);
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
  paintVenueBubbleText(els.body, String(view?.text || ''), view?.segments);
  if (!view?.segments && /https?:\/\//.test(els.body.textContent)) breakUrlsAtSlash(els.body);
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
/**
 * PICK UP の寸法の決め方(1か所)。
 *   いつもの大きさ(文字 18px・幅は最大 860px)は、窓 1280x720 を基準にする。
 *   それより大きい窓では、幅と高さの比の小さいほうだけ大きくする(縦長・横長でも窓からはみ出さない)。
 *   基準より小さい窓では小さくしない(文字が小さすぎると読めない)。窓に入らない分は venuePickupDrag.js が測って締める。
 */
export const VENUE_PICKUP_REF_WIDTH = 1280;
export const VENUE_PICKUP_REF_HEIGHT = 720;
/** 狭い窓で本文に回す左右の余白の下限。これより詰めると枠線と文字がくっつく。 */
export const VENUE_PICKUP_MIN_PAD_PX = 8;

/**
 * 窓の大きさから、いつもの大きさの倍率。
 * @param {number} viewportWidth
 * @param {number} viewportHeight
 * @returns {number} 1〜VENUE_PICKUP_SCALE_MAX
 */
export function venuePickupWindowScale(viewportWidth, viewportHeight) {
  const w = Number(viewportWidth) || 0;
  const h = Number(viewportHeight) || 0;
  if (!(w > 0) || !(h > 0)) return 1;
  const ratio = Math.min(w / VENUE_PICKUP_REF_WIDTH, h / VENUE_PICKUP_REF_HEIGHT);
  return Math.round(Math.min(VENUE_PICKUP_SCALE_MAX, Math.max(1, ratio)) * 100) / 100;
}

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
 * 人が選んで覚える大きさ。1 が窓に合わせた「いつもの大きさ」。
 * 大きい窓では、自分で文字 18px(表示の倍率 1)まで小さくできるので 1 未満も覚える。
 * @param {unknown} raw
 * @returns {number}
 */
export function normalizeVenuePickupChoice(raw) {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw >= 1 || raw <= 0) return normalizeVenuePickupScale(raw);
  return Math.round(Math.max(1 / VENUE_PICKUP_SCALE_MAX, raw) * 10000) / 10000;
}


/**
 * 今見えている幅を、保存する wide に戻す。
 * 表示幅は baseWidth × wide × 窓の倍率なので、見えている幅からは窓の倍率を割り戻す。
 * by は1段ぶん(A＋なら 1.25、A−なら 1/1.25)。
 * @param {number} shownWidth
 * @param {number} baseWidth
 * @param {number} winScale
 * @param {number} [by]
 * @returns {number | null}
 */
export function venuePickupWideFromShown(shownWidth, baseWidth, winScale, by = 1) {
  const base = Number(baseWidth) || 0;
  const win = Number(winScale) || 0;
  const shown = Number(shownWidth) || 0;
  if (!(base > 0) || !(win > 0) || !(shown > 0)) return null;
  return normalizeVenuePickupWide((shown * by) / base / win);
}

/**
 * ふちで決めた幅の保存値(映像に合わせた幅の何倍か)。
 * @param {unknown} raw
 * @returns {number | null} null は「文字の大きさなり」
 */
export function normalizeVenuePickupWide(raw) {
  return typeof raw === 'number' && raw > 0 && raw <= VENUE_PICKUP_SCALE_MAX ? Math.round(raw * 10000) / 10000 : null;
}

/**
 * 足りない本文の幅だけを余白から取る。余白が下限になってから、残りの分だけ窓のすき間を本文へ回す。
 * @param {{ lack:number, padLeft:number, padRight:number, width:number, viewportWidth:number }} o
 */
export function planVenuePickupTight({ lack, padLeft, padRight, width, viewportWidth }) {
  const needed = Math.max(0, lack);
  const pad = Math.max(VENUE_PICKUP_MIN_PAD_PX, Math.min(padLeft, Math.floor((padLeft + padRight - needed) / 2)));
  const gained = (padLeft - pad) + (padRight - pad);
  const remaining = Math.max(0, Math.ceil(needed - gained));
  const extra = Math.min(remaining, VENUE_PICKUP_VW_GUTTER - 8, Math.max(0, Math.round(viewportWidth - 8 - width)));
  return { pad, extra, width: width + extra };
}

/**
 * 自分で大きくしていない PICK UP は、窓が大きくても本編映像の内側に収める。
 * @param {number} width
 * @param {{ width:number, height:number } | null | undefined} video
 */
export function venuePickupWithinVideo(width, video) {
  if (!video || !(video.width >= VENUE_PICKUP_MAIN_VIDEO_MIN_PX) || !(video.height >= 120)) return width;
  return Math.min(width, Math.floor(video.width - 24));
}

/**
 * 映像に合わせた幅(venuePickupDisplayWidth)を大きさに合わせて広げる。窓の幅より広くはしない。
 * @param {number} baseWidth 0 は「書けない」のまま返す
 * @param {number} scale
 * @param {number} viewportWidth
 * @param {number | null} [wide] ふちで決めた幅(baseWidth の何倍か)。null は文字の大きさなり
 */
export function venuePickupScaledWidth(baseWidth, scale, viewportWidth, wide = null) {
  const base = Number(baseWidth) || 0;
  if (!(base > 0)) return 0;
  const s = wide ?? normalizeVenuePickupScale(scale);
  const vw = Number(viewportWidth) || 0;
  const scaled = Math.round(base * s);
  return vw > 0 ? Math.min(scaled, Math.max(base, Math.round(vw - VENUE_PICKUP_VW_GUTTER))) : scaled;
}

/**
 * 矢印キーで変える倍率。↑→ で大きく、↓← で小さく(ボタンの1段と同じ)。ほかのキーは 0。
 * @param {{ key: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean, shiftKey?: boolean }} ev
 */
export function venuePickupKeyStep(ev) {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return 0;
  if (ev.key === 'ArrowUp' || ev.key === 'ArrowRight') return VENUE_PICKUP_SCALE_STEP;
  return ev.key === 'ArrowDown' || ev.key === 'ArrowLeft' ? 1 / VENUE_PICKUP_SCALE_STEP : 0;
}

/** 角とみなす幅。角は丸いので、辺より広く取る。 */
const CORNER_PX = 24;

/**
 * ポインタが枠のどのふちにいるか(ウィンドウと同じ8方向)。
 * @param {{ left:number, top:number, right:number, bottom:number }} box
 * @param {number} x
 * @param {number} y
 * @param {number} [edge] 辺とみなす幅
 * @returns {'' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'} CSS の `${値}-resize` にそのまま使える
 */
export function venuePickupEdgeAt(box, x, y, edge = 8) {
  const [l, r, t, b] = [x - box.left, box.right - x, y - box.top, box.bottom - y];
  if (Math.min(l, r, t, b) < 0) return '';
  const side = (/** @type {number} */ px) => /** @type {const} */ ([t <= px ? 'n' : b <= px ? 's' : '', l <= px ? 'w' : r <= px ? 'e' : '']);
  const [cv, ch] = side(CORNER_PX);
  if (cv && ch) return `${cv}${ch}`;
  const [v, h] = side(edge);
  return v || h;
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
