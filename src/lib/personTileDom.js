// @ts-nocheck — DOM 専用; 候補行は popup 由来のゆるい形をそのまま渡す
/**
 * 人物タイル(丸サムネ＋ID＋ニックネーム)の DOM ビルダー（person-tile-unify 第2コミット・2026-06-17）。
 *
 * ───────────────────────────────────────────────────────────────────────────
 * 目的: popup 応援アイコン列の「1人ぶんのタイル」を作る処理を、ループ本体から
 *   純 DOM ビルダー buildPersonTileEl に切り出して【1つの正本】にする。
 *   将来 venue(会場の席)もこのビルダーでタイル本体を作り、popup と顔ぶれ・見た目を
 *   一致させる(第3コミット)。設計正本: docs/person-tile-architecture.md /
 *   council/person-tile-unify-SYNTHESIS.md(§描画層)。
 *
 * 【厳守(退化ガード)】
 *   - 生成する DOM(タグ・class・属性・子の順序)を【1バイトも変えない】。これは
 *     renderStoryUserLaneDom.js:fillLaneTier のループ本体をそのまま移したもの。
 *     見た目不変は personTileDom.test.js の characterization test で固定する。
 *   - レイアウト(横並び・innerHTML クリア・hidden 制御)は呼び出し側の責務。
 *     ここは「タイル1個の要素」を返すだけ(SYNTHESIS §描画層: タイル本体は共通・
 *     レイアウトは呼び出し側)。
 *   - venue 専用の吹き出し・読み上げ・ギフト演出は、呼び出し側がこの要素に被せる
 *     (タイル本体は触らない)。
 * ───────────────────────────────────────────────────────────────────────────
 */

import { isNumericNicoUserId } from '../domain/user/identity.js';
import { nicoUserPageUrl } from './nicoUserPage.js';
import { identiconFallbackForAvatarUrl } from './avatarFallbackFromUrl.js';
import { resolvePersonDisplay } from './personDisplayResolver.js';
import { isNameOnlyPersonKey } from './nicoAnonymousDisplay.js';
import { INFLUENCE_FACE_BADGE_SELECTOR, influenceFaceKeysValue } from './influenceFaceAudit.js';
import { influenceBadgeClass } from './influenceBadge.js';
import { faceLetterOf } from './letterFace.js';
import { publicIdOfPersonKey } from './videoWatch/vodHandle.js';

/** 使い回したタイルで、人数が同じなら DOM を触らない。 */
const influenceStamps = new WeakMap();

/**
 * @typedef {{
 *   displaySrc: string,
 *   title: string,
 *   meta: { idLine: string, nameLine: string },
 *   entry: { userId?: string },
 *   faceKey?: string 顔を決める鍵(entry.userId が表示用の名前のとき)
 *   pageUrl?: string
 * }} PersonTileItem
 */

/**
 * @typedef {{
 *   storyAvatarLoadGuard: { pickDisplaySrc: (s: string, personKey?: string) => string, noteRemoteAttempt: (img: HTMLImageElement, requested: string, personKey?: string) => void },
 *   isHttpOrHttpsUrl: (u: unknown) => boolean,
 *   storyTileUsesYukkuriTvStyle: (requested: string, display: string) => boolean,
 *   upgradeAnonymousAvatarImage?: (img: HTMLImageElement, userKey: string, sizePx?: number) => unknown,
 *   cachedAnonymousFace?: (userKey: string) => string,
 *   deferFarImages?: boolean,
 *   whenNearViewport?: (img: HTMLImageElement) => Promise<boolean>,
 *   scheduleImageSrc?: (img: HTMLImageElement, src: string, faceKey: string) => void faceKey は顔の絵を出す人の鍵(本人のアイコンか頭文字の丸の人は '')
 * }} PersonTileIo
 */

/**
 * 2026-12-10(りんく「名前が2重にでてる」): タイルの1行目(ID・ハンドル)と2行目(名前)が同じ人は ID の行を空にする(名前は残す。会場は空いた ID の行に時刻・高評価を入れる)。
 *   YouTube の @ハンドルしか無い人など、全サービス・全画面のタイルがここを通る(正本)。
 * @param {unknown} idLine
 * @param {unknown} nameLine
 * @param {unknown} [fullId] 短くする前の ID。長いハンドルは ID の行が「Alanw…sic」になり、行どうしを比べても同じと分からない
 * @returns {{ idLine: string, nameLine: string }}
 */
export function personTileLines(idLine, nameLine, fullId = '') {
  const id = String(idLine ?? '');
  const name = String(nameLine ?? '');
  return { idLine: isSamePersonText(id, name) || isSamePersonText(fullId, name) ? '' : id, nameLine: name };
}

/**
 * ID と名前が、@ と大文字小文字のちがいだけの同じ文字か。
 * @param {unknown} a
 * @param {unknown} b
 */
function isSamePersonText(a, b) {
  const norm = (/** @type {unknown} */ v) => String(v ?? '').normalize('NFKC').trim().replace(/^@/, '').toLowerCase();
  return norm(a) !== '' && norm(a) === norm(b);
}

/**
 * 候補1件から人物タイル要素を1個作って返す純 DOM ビルダー。
 * 数値 ID(5〜14桁)なら <a>(ユーザーページリンク)、それ以外は <span>。
 *
 * @param {PersonTileItem} p 候補行(popup 由来のゆるい形)
 * @param {PersonTileIo} io アバター解決・URL 判定などの I/O 注入
 * @returns {HTMLElement} cell 要素(img + meta を内包・呼び出し側が好きな親へ append)
 */
export function buildPersonTileEl(p, io) {
  const fullUid = String(p.entry?.userId || '').trim();
  // 本登録の数値 ID ならニコニコのユーザーページにリンク。
  // リンク可否は domain 正本 isNumericNicoUserId(^\d{5,14}$=本登録)・URL は nicoUserPageUrl に
  // 寄せる(旧インライン /^\d{5,14}$/ の重複を排し、venue 席のリンク判定と同一基準にしてドリフト防止)。
  // v0.1.2268: ニコ生以外の画面は、登録された決め手が内部ID の人の表示(名前・リンク・ID 行)を決める。
  //   登録が無い(ニコ生)・内部ID でない人は null=下の今までの経路そのまま。
  const foreign = resolvePersonDisplay(fullUid, { title: p.title, idLine: p.meta.idLine, nameLine: p.meta.nameLine });
  //   p.pageUrl は記録の行が持つ住所(動画のコメントの人・venuePersonPage.js)。'' なら数字だけの ID でもニコニコへ飛ばさない。
  const ownUrl = foreign ? foreign.href : p.pageUrl;
  const pageUrl = ownUrl ?? nicoUserPageUrl(fullUid);
  const isLinkable = pageUrl !== '' && (ownUrl !== undefined || isNumericNicoUserId(fullUid));
  const cell = isLinkable
    ? document.createElement('a')
    : document.createElement('span');
  cell.className = 'nl-story-userlane-cell';
  if (isLinkable) {
    /** @type {HTMLAnchorElement} */ (cell).href = pageUrl;
    /** @type {HTMLAnchorElement} */ (cell).target = '_blank';
    /** @type {HTMLAnchorElement} */ (cell).rel = 'noopener noreferrer';
    cell.classList.add('nl-story-userlane-cell--linkable');
  }

  const faceKey = p.faceKey || fullUid;
  const img = document.createElement('img');
  img.className = 'nl-story-userlane-avatar';
  const requestedLane = p.displaySrc;
  const displayLane = io.storyAvatarLoadGuard.pickDisplaySrc(requestedLane, faceKey);
  // v0.1.1685: 合成済みの顔(PNG)がメモリにあれば、最初から顔を出す(SVG の仮の顔→PNG の差し替えちらつきを出さない)。
  //   匿名の仮の顔(SVG)が要求されたときだけ。本物のアイコン URL・会場(注入しない)は従来どおり。
  const cachedFace =
    faceKey &&
    requestedLane.startsWith('data:image/svg+xml') &&
    typeof io.cachedAnonymousFace === 'function'
      ? io.cachedAnonymousFace(faceKey)
      : '';
  // v0.1.2010: 人の多い段(横の欄)では、画面から遠いマスの画像は近くに来てから読む(io.deferFarImages)。
  //   開いた直後に 2,000 人分の仮の顔と本物の顔の確かめ(1人につき画像2〜3回)が一度に走り、
  //   遅いPCで記録の読み出しの返事が受け取れなくなっていた(会社の PC・CPU 4倍遅く: 件数が出るまで 31〜48 秒)。
  //   会場は 3D 変形で可視判定が崩れるので使わない(呼び出し側が渡さない・下の loading="lazy" 撤回の経緯と同じ)。
  const deferFar = io.deferFarImages === true && typeof io.whenNearViewport === 'function';
  if (deferFar) img.loading = 'lazy'; // src より先に付ける(後から付けても読み込みは始まっている)
  // v0.1.2265: 遠いマスでも、最初は代わりの顔を出す。本物の HTTPS を先に指すと、読み込み前は白い空のマスになる。
  //   確かめ(noteRemoteAttempt)は今までどおり近づいてから。読めなかったときは代わりの顔のまま。
  const directFar =
    deferFar && !cachedFace && displayLane !== requestedLane &&
    io.isHttpOrHttpsUrl(requestedLane) && !identiconFallbackForAvatarUrl(requestedLane);
  if (directFar) {
    img.addEventListener('error', () => {
      if (img.getAttribute('src') !== requestedLane) return;
      img.src = displayLane;
      img.classList.toggle('nl-avatar--tv-fallback', io.storyTileUsesYukkuriTvStyle(requestedLane, displayLane));
    }, { once: true });
  }
  // 2026-12-05 遅い PC で会場が開いた瞬間に固まる件: SVG の顔は1枚ごとに小さな文書を組み立てて重い。
  //   io.scheduleImageSrc があれば(会場)、SVG の顔だけ少しずつ入れる(slicedImageSrc.js)。それ以外は今までどおりその場で。
  const firstSrc = cachedFace || displayLane;
  if (!directFar && typeof io.scheduleImageSrc === 'function' && firstSrc.startsWith('data:image/svg+xml')) {
    io.scheduleImageSrc(img, firstSrc, requestedLane.startsWith('data:image/svg+xml') && !faceLetterOf(faceKey) ? faceKey : '');
  } else {
    img.src = firstSrc;
  }
  if (deferFar && displayLane !== requestedLane && io.isHttpOrHttpsUrl(requestedLane)) {
    // 本物の顔の確かめ(隠し画像での読み込み試験)は、マスが画面の近くに来てから始める。
    void Promise.resolve(io.whenNearViewport(img)).then((near) => {
      if (!near || img.isConnected === false) return;
      io.storyAvatarLoadGuard.noteRemoteAttempt(img, requestedLane, faceKey);
    }).catch(() => { /* 待ちの失敗で描画を止めない */ });
  } else {
    io.storyAvatarLoadGuard.noteRemoteAttempt(img, requestedLane, faceKey);
  }
  img.classList.toggle(
    'nl-avatar--tv-fallback',
    io.storyTileUsesYukkuriTvStyle(requestedLane, displayLane)
  );
  img.alt = '';
  // ニコ生以外の人の鍵(tt:… など)の頭は中の印。画面とホバーの文字には、出してよい ID だけを使う
  const shownUid = publicIdOfPersonKey(fullUid) ?? fullUid;
  const tip = foreign
    ? foreign.title
    : shownUid && shownUid !== p.meta.idLine && !isNameOnlyPersonKey(shownUid) && !isSamePersonText(shownUid, p.title) ? `${p.title} | ${shownUid}` : p.title;
  img.title = tip;
  cell.title = tip;
  img.decoding = 'async';
  // 2026-06-22 会場「全員500人」: 当初 loading="lazy" を入れたが【撤回】。会場の席は段(tier)が
  //   CSS 3D変形(translateZ/scale)で動くため、ブラウザの「ビューポート内」判定が崩れ lazy 画像が
  //   ロードされず【サムネが出ない】実機症状を招いた(状態速報で確認)。正しい遅延化は会場側の
  //   IntersectionObserver(会議PR・3D変形を考慮した可視判定)で別途行う=ここでは即ロードに戻す。
  if (io.isHttpOrHttpsUrl(img.src)) {
    img.referrerPolicy = 'no-referrer';
  }
  if (
    faceKey &&
    requestedLane.startsWith('data:image/svg+xml') &&
    typeof io.upgradeAnonymousAvatarImage === 'function'
  ) {
    io.upgradeAnonymousAvatarImage(img, faceKey, 64);
  }

  const metaEl = document.createElement('span');
  metaEl.className = 'nl-story-userlane-meta';
  const idRow = document.createElement('span');
  idRow.className = 'nl-story-userlane-meta__id';
  const lines = foreign ? personTileLines(foreign.idLine, foreign.nameLine) : personTileLines(p.meta.idLine, p.meta.nameLine, shownUid);
  idRow.textContent = lines.idLine;
  const nameRow = document.createElement('span');
  nameRow.className = 'nl-story-userlane-meta__name';
  nameRow.textContent = lines.nameLine;
  metaEl.appendChild(idRow);
  metaEl.appendChild(nameRow);

  cell.appendChild(img);
  cell.appendChild(metaEl);
  syncPersonTileInfluence(cell, p);
  return cell;
}

/**
 * タイル → その人の人数の鍵(空白区切り)。DOM には書かない(席に内部の番号を出さない・v0.1.2268)。
 * collectInfluenceFaces が「控えがあるのに札が無い顔」を数えるときに読む。
 */
const influenceFaceKeys = new WeakMap();

/**
 * 使い回したタイルの人数だけを追従する。顔の img は取り替えない。
 * 人数が無いときは札を外すだけ(顔の包みは動かさない)。
 * 顔ごとにその人の人数の鍵も覚える(influenceFaceAudit.js が「控えがあるのに札が無い顔」を数える)。
 * @param {HTMLElement | null | undefined} tileEl
 * @param {{ influenceLabel?: unknown, influenceGold?: unknown } | null | undefined} person
 * @param {unknown} [source] 人数の鍵を引く人(省くと person)
 */
export function syncPersonTileInfluence(tileEl, person, source = person) {
  if (!tileEl || typeof tileEl.querySelector !== 'function') return;
  influenceFaceKeys.set(tileEl, source && typeof source === 'object' ? influenceFaceKeysValue(source) : '');
  const label = String(person?.influenceLabel || '').trim();
  const gold = person?.influenceGold === true && label !== '';
  const stamp = label ? (gold ? `g:${label}` : `q:${label}`) : '';
  if (influenceStamps.get(tileEl) === stamp) return;
  influenceStamps.set(tileEl, stamp);
  const tag = tileEl.querySelector('.nl-influence-tag');
  if (!label) {
    if (tag) tag.remove();
    return;
  }
  const cls = influenceBadgeClass({ label, gold }, 'face');
  if (tag) {
    if (tag.textContent !== label) tag.textContent = label;
    if (tag.className !== cls) tag.className = cls;
    return;
  }
  const img = tileEl.querySelector('.nl-story-userlane-avatar');
  if (!img || !img.parentElement) return;
  const parent = img.parentElement;
  let face = parent.classList.contains('nl-influence-face') ? parent : null;
  if (!face) {
    face = tileEl.ownerDocument.createElement('span');
    face.className = 'nl-influence-face';
    parent.insertBefore(face, img);
    face.appendChild(img);
  }
  const el = tileEl.ownerDocument.createElement('span');
  el.className = cls;
  el.textContent = label;
  face.appendChild(el);
}

/**
 * タイル以外の顔(発言パネルの見出し・PICK UP・吹き出しなど)も、札を描いたところで人数の鍵を覚える。
 * 覚えた顔は collectInfluenceFaces が数え、覚えていない顔の画像は collectUnregisteredFaces が「部品を通っていない顔」として数える。
 * @param {Element | null | undefined} el 顔と札を含む箱
 * @param {unknown} source 人数の鍵を引く人
 */
export function noteInfluenceFace(el, source) {
  if (!el) return;
  influenceFaceKeys.set(el, source && typeof source === 'object' ? influenceFaceKeysValue(source) : '');
}

/** HTML の文字列で描く顔の番号 → 人数の鍵。番号は画面の中だけの通し番号(人の ID は DOM に書かない)。 */
const faceKeysById = new Map();
const faceIdByKeys = new Map();

/**
 * HTML の文字列で描く顔の箱に付ける属性。札と同じ部品を通ったことの印で、計器が人数の鍵を引く。
 * @param {unknown} source 人数の鍵を引く人
 * @returns {string} ` data-nl-face="N"`
 */
export function influenceFaceAttr(source) {
  const keys = source && typeof source === 'object' ? influenceFaceKeysValue(source) : '';
  let id = faceIdByKeys.get(keys);
  if (id === undefined) {
    id = faceKeysById.size + 1;
    faceKeysById.set(id, keys);
    faceIdByKeys.set(keys, id);
  }
  return ` data-nl-face="${id}"`;
}

/** @param {Element} el @returns {string | undefined} */
function noteKeysOf(el) {
  const k = influenceFaceKeys.get(el);
  if (k !== undefined) return k;
  const id = el.getAttribute ? el.getAttribute('data-nl-face') : null;
  return id === null ? undefined : (faceKeysById.get(Number(id)) ?? '');
}

/** @param {Element} node @returns {Element | null} いちばん近い、部品を通った顔の箱 */
function nearestNoted(node) {
  for (let el = /** @type {Element | null} */ (node); el; el = el.parentElement) if (noteKeysOf(el) !== undefined) return el;
  return null;
}

/**
 * 顔の画像のうち、noteInfluenceFace / syncPersonTileInfluence / influenceFaceAttr を通った箱の中に無いもの。
 * @param {ParentNode | null | undefined} root
 * @param {string} selector 人の顔の画像(influenceFaceAudit.js の PERSON_FACE_IMG_SELECTOR)
 * @returns {Array<{ where: string, cls: string }>}
 */
export function collectUnregisteredFaces(root, selector) {
  if (!root || typeof root.querySelectorAll !== 'function') return [];
  /** @type {Array<{ where: string, cls: string }>} */
  const out = [];
  for (const img of root.querySelectorAll(selector)) {
    if (img.closest('.nlsb-entry-proj')) continue; // 席へ飛ぶ演出の間だけの写し(本人の顔は席にある)
    // イベントランキングの配信者の顔。配信者の行には影響力の札を付けない決まり（paintTopSupportRankStyleIntoElement.js）なので、部品の抜けではない
    if (img.closest('[data-nl-influence-skip="broadcaster"]')) continue;
    if (!img.getAttribute('src') || nearestNoted(img)) continue; // 顔がまだ入っていない画像(使い回すカードの空きなど)は数えない
    const box = img.parentElement ? img.parentElement.closest('[id]') : null;
    out.push({ where: box ? box.id : 'unknown', cls: String(img.getAttribute('class') || img.tagName.toLowerCase()) });
  }
  return out;
}

/**
 * 画面にある顔(syncPersonTileInfluence を通ったタイル)を集める。場所はいちばん近い id の付いた箱の名前。
 * auditInfluenceFaces(influenceFaceAudit.js)へ渡す。確かめるときだけ呼ぶ(全要素を見る)。
 * @param {ParentNode | null | undefined} root
 * @returns {Array<{ where: string, keys: string, hasBadge: boolean, kind: string }>}
 */
export function collectInfluenceFaces(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return [];
  /** @type {Array<{ where: string, keys: string, hasBadge: boolean, kind: string }>} */
  const out = [];
  for (const el of root.querySelectorAll('*')) {
    const keys = noteKeysOf(el);
    if (keys === undefined) continue;
    const box = el.parentElement ? el.parentElement.closest('[id]') : null;
    out.push({
      where: box ? box.id : 'unknown',
      keys,
      kind: String(el.getAttribute('class') || el.tagName.toLowerCase()).split(/\s+/)[0],
      // 中に別の人の顔(返信した人など)があるときは、その人の札を数えない
      hasBadge: Array.from(el.querySelectorAll(INFLUENCE_FACE_BADGE_SELECTOR)).some((badge) => nearestNoted(badge) === el),
    });
  }
  return out;
}
