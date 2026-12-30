/**
 * 横の欄の「シェア」ボタンと、その窓。画面に出ている題・数字・応援者をカード画像にして、見てから配れるようにする。
 * popup.html は全サービスの横の欄の元なので、置き場所はここ1か所(ニコ生・YouTube・ほかのサービス、ライブ・動画・録画とも)。
 * 中身の選び方と文は lib/share/shareCardModel.js、絵は lib/share/shareCardDraw.js が正本。
 * @module wireShareCard
 */
import { anonymousIdenticonDataUrl } from '../../lib/anonymousIdenticon.js';
import { isSiteDefaultSilhouetteUrl } from '../../lib/avatarFallbackFromUrl.js';
import { noteFaceName } from '../../lib/letterFace.js';
import { drawShareCard } from '../../lib/share/shareCardDraw.js';
import { pickShareStats, shareFaceOrigins, shareCardShown, shareCardSpoken, shareCardTag, shareCardText, shareCardTime, shareCardXUrl, shareLinkOf, SHARE_CARD_HASHTAG, SHARE_CARD_SUPPORTERS_MAX } from '../../lib/share/shareCardModel.js';
import { KEY_SHARE_CARD_PREFS } from '../../lib/storageKeys.js';
import { buildVideoTopSupporters } from '../../lib/videoWatch/videoTopSupporters.js';

/** @typedef {import('../../lib/share/shareCardModel.js').ShareCardModel} ShareCardModel */
/** @typedef {import('../../lib/share/shareCardDraw.js').SharePics} SharePics */
/** @typedef {{ placeNumber: number | null, nameLine: string, count: number, thumbSrc: string, userKey: string }} LiveSupporter */
/**
 * @typedef {{
 *   livePageUrl: () => Promise<string>,
 *   liveSupporters: () => LiveSupporter[],
 *   video: () => { key: string, url?: string, card?: any } | null,
 *   captureFrame: () => Promise<any>
 * }} ShareCardDeps
 */

const CHARA = 'images/yukkuri-charactore-english';
const MASCOTS = [
  `${CHARA}/link/link-yukkuri-smile-mouth-open.thumb128.png`,
  `${CHARA}/konta/kitsune-yukkuri-smile-mouth-open.thumb128.png`,
  `${CHARA}/tanunee/tanuki-yukkuri-smile-mouth-open.thumb128.png`
];
const NO_PAGE_TEXT = '配信か動画のページを開いてから押すと、ここにシェア用の画像が出ます。';

/** @param {ParentNode} root @param {string} sel */
const textOf = (root, sel) => {
  const el = root.querySelector(sel);
  return el?.checkVisibility() ? String(el.textContent || '').trim() : '';
};

/** 画面に出ている札だけを読む(隠れている札は別の配信の値が残っていることがある)。 @param {ParentNode} root @param {string} casterCount */
function readStats(root, casterCount) {
  const read = (/** @type {string} */ box, /** @type {string} */ part) =>
    [...root.querySelectorAll(box)].map((el) => ({
      label: textOf(el, `.${part}label`),
      value: textOf(el, `.${part}${part.startsWith('nl-live') ? 'value' : 'val'}`),
      unit: textOf(el, `.${part}unit`)
    }));
  return pickShareStats(read('.nl-live-stat-card', 'nl-live-stat-'), read('.nl-official-nico-stats__chip', 'nl-official-nico-stats__'), casterCount);
}

/** 配信者の顔。data: は「未取得」の札なので使わない(頭文字の丸にする)。 @param {ParentNode} doc @param {string} sel */
const iconOf = (doc, sel) => (/** @type {HTMLImageElement|null} */ (doc.querySelector(sel))?.src || '').replace(/^data:.*/s, '');

/**
 * いま横の欄に出ている物から、カードの中身を作る。配信も動画も開いていなければ null。
 * @param {Document} doc
 * @param {ShareCardDeps} deps
 * @returns {Promise<ShareCardModel | null>}
 */
export async function readShareCard(doc, deps) {
  const at = shareCardTime(new Date());
  if (doc.documentElement.getAttribute('data-nl-video-watch') === '1') {
    const video = deps.video();
    const url = shareLinkOf(video?.url);
    const card = video?.card?.card;
    const stats = doc.querySelector('[data-nl-video-top-stats]');
    if (!url || !card || !stats) return null;
    const head = '[data-nl-caster-head]';
    const count = textOf(doc, `${head} .nl-caster-banner__count`);
    return {
      tag: shareCardTag(url, 'video'),
      kind: 'video',
      title: String(card.title || ''),
      url,
      at,
      caster: { name: textOf(doc, `${head} .nl-caster-banner__name`), count, iconSrc: iconOf(doc, `${head} .nl-caster-banner__icon`) },
      stats: readStats(stats, count),
      supportersTitle: 'コメントした人（コメント数）',
      supporters: buildVideoTopSupporters(card.behavior, SHARE_CARD_SUPPORTERS_MAX).map(({ rank, participant }) => ({
        place: rank,
        name: String(participant.name || ''),
        count: `${participant.count}件`,
        faceSrc: String(participant.avatar || ''),
        faceKey: String(participant.faceKey || participant.userId || '')
      }))
    };
  }
  const url = shareLinkOf(await deps.livePageUrl());
  const stats = doc.getElementById('liveStatCards');
  if (!url || !stats) return null;
  const count = textOf(doc, '#casterBannerCount');
  const known = (/** @type {string} */ id) => String(doc.getElementById(id)?.textContent || '').trim().replace(/^-$/, '');
  return {
    tag: shareCardTag(url, 'live'),
    kind: 'live',
    title: known('watchTitle'),
    url,
    at,
    caster: { name: known('watchBroadcaster'), count, iconSrc: iconOf(doc, '#casterBannerIcon') },
    stats: readStats(stats, count),
    supportersTitle: '応援してくれた人（コメント数）',
    supporters: deps.liveSupporters().filter((x) => x.placeNumber != null).slice(0, SHARE_CARD_SUPPORTERS_MAX).map((x) => ({
      place: Number(x.placeNumber),
      name: x.nameLine,
      count: `${x.count}件`,
      faceSrc: x.thumbSrc,
      faceKey: x.userKey
    }))
  };
}

/** 映像を撮れないとき @returns {{ ok: boolean, dataUrl?: string }} */
const noFrame = () => ({ ok: false });

/** 許可が無くて取りに行けない画像か @param {string} src */
const isBlocked = async (src) => /^https?:/.test(src) && !(await chrome.permissions.contains({ origins: [`${new URL(src).origin}/*`] }));

/** @param {string} src */
async function decoded(src) {
  const img = new Image();
  img.src = src;
  await img.decode();
  return img;
}

/**
 * 画像を読む。別のサイトの画像は、許可のある所だけ取りに行く(許可の無い画像を描くと、カードを書き出せなくなる)。
 * @param {string} src
 * @returns {Promise<HTMLImageElement | null>} 読めなければ null
 */
async function loadPic(src) {
  if (!src) return null;
  try {
    if (await isBlocked(src)) return null;
    if (!/^https?:/.test(src)) return await decoded(src);
    const res = await fetch(src, { credentials: 'omit', signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const blobUrl = URL.createObjectURL(await res.blob());
    try {
      return await decoded(blobUrl);
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  } catch {
    return null;
  }
}

/** 本人の顔。取れなければ、ほかの画面と同じ頭文字の丸かゆっくり顔(unread に取れなかった画像の場所)。 @param {string} src @param {string} key @param {string} name */
async function loadFace(src, key, name) {
  noteFaceName(key, name);
  const own = isSiteDefaultSilhouetteUrl(src) ? '' : src;
  const pic = await loadPic(own);
  return pic ? { pic, unread: '' } : { pic: await loadPic(anonymousIdenticonDataUrl(key, 128)), unread: own };
}

/**
 * @param {Document} doc
 * @param {ShareCardDeps} deps
 */
export function wireShareCard(doc, deps) {
  const el = (/** @type {string} */ id) => /** @type {any} */ (doc.getElementById(id));
  const openBtn = /** @type {HTMLButtonElement|null} */ (el('shareCardBtn'));
  if (!openBtn) return;
  const dialog = /** @type {HTMLDialogElement} */ (el('shareCardDialog'));
  const canvas = /** @type {HTMLCanvasElement} */ (el('shareCardCanvas'));
  const form = /** @type {HTMLFieldSetElement} */ (el('shareCardForm'));
  const text = /** @type {HTMLTextAreaElement} */ (el('shareCardText'));
  const useFrame = /** @type {HTMLInputElement} */ (el('shareCardUseFrame'));
  const useNames = /** @type {HTMLInputElement} */ (el('shareCardUseNames'));
  const wait = /** @type {HTMLElement} */ (el('shareCardWait'));
  const status = /** @type {HTMLElement} */ (el('shareCardStatus'));

  /** @type {ShareCardModel | null} */
  let model = null;
  /** @type {SharePics} */
  let pics = { frame: null, caster: null, supporters: [], mascots: [] };
  let opened = 0;

  const facesBtn = /** @type {HTMLButtonElement} */ (el('shareCardFacesBtn'));
  /** いまのカードの顔のうち、まだ許可の無い画像置き場(押されたときに頼むのは、この分だけ) @type {string[]} */
  let missingOrigins = [];
  /** 許可はあるのに読めなかった顔の数 */
  let failedFaces = 0;

  /** 名前を載せないときは、応援者の画像を読みに行かない。 @param {ShareCardModel} m */
  const loadFaces = async (m) => {
    const people = useNames.checked ? m.supporters : [];
    const faces = await Promise.all([
      loadFace(m.caster.iconSrc, `name:${m.caster.name}`, m.caster.name),
      ...people.map((p) => loadFace(p.faceSrc, p.faceKey, p.name))
    ]);
    const unread = faces.map((f) => f.unread).filter(Boolean);
    const isBlockedAt = await Promise.all(unread.map(isBlocked));
    failedFaces = isBlockedAt.filter((x) => !x).length;
    missingOrigins = shareFaceOrigins(unread.filter((_, i) => isBlockedAt[i]), chrome.runtime.getManifest().optional_host_permissions || []);
    facesBtn.hidden = !missingOrigins.length;
    const [caster, ...supporters] = faces.map((f) => f.pic);
    return { caster, supporters };
  };

  const draw = () => {
    if (!model) return;
    const frame = useFrame.checked ? pics.frame : null;
    const m = shareCardShown(model, { frame: Boolean(frame), names: useNames.checked });
    drawShareCard(/** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')), m, { ...pics, frame });
    canvas.setAttribute('aria-label', shareCardSpoken(m));
  };

  /** @param {boolean} reopen 配信が替わって読み直している途中か */
  const open = async (reopen = false) => {
    const turn = ++opened;
    model = await readShareCard(doc, deps);
    // 読み直している間に利用者が窓を閉じたら、閉じた窓を開き直さない
    if (turn !== opened || (reopen && !dialog.open)) return;
    status.textContent = model ? '' : NO_PAGE_TEXT;
    canvas.hidden = true;
    wait.hidden = !model;
    form.disabled = true;
    form.hidden = !model;
    text.value = model ? shareCardText(model) : '';
    el('shareCardLink').textContent = model ? `${model.url} #${SHARE_CARD_HASHTAG}` : '';
    // 読み込みを待つ間に配信が替わって読み直すとき、すでに開いている窓をもう一度開くと例外で止まる
    if (!dialog.open) dialog.showModal();
    if (!model) return;
    const m = model;
    const saved = await chrome.storage.local.get(KEY_SHARE_CARD_PREFS);
    const prefs = /** @type {{ frame?: boolean, names?: boolean }} */ (saved[KEY_SHARE_CARD_PREFS] || {});
    useFrame.checked = prefs.frame !== false;
    useNames.checked = prefs.names !== false;
    const [shot, faces, mascots] = await Promise.all([
      m.kind === 'live' ? deps.captureFrame().catch(noFrame) : noFrame(),
      loadFaces(m),
      Promise.all(MASCOTS.map(loadPic))
    ]);
    const frame = await loadPic(shot?.ok ? String(shot.dataUrl || '') : '');
    // 待つ間に横の欄が別の配信へ替わったら、前の配信の物と混ぜず、最初から読み直す
    const now = await readShareCard(doc, deps);
    if (turn !== opened || !dialog.open) return;
    if (now?.url !== m.url || now.title !== m.title || now.caster.name !== m.caster.name) return open(true);
    pics = { frame, ...faces, mascots: mascots.filter((x) => x !== null) };
    /** @type {HTMLElement} */ (useFrame.closest('label')).hidden = !frame;
    /** @type {HTMLElement} */ (useNames.closest('label')).hidden = !m.supporters.length;
    if (m.kind === 'live' && !frame) status.textContent = 'いまは配信の画面を撮れないため、題と数字のカードにしています。';
    draw();
    wait.hidden = true;
    canvas.hidden = false;
    form.disabled = false;
  };

  const toBlob = () => new Promise((/** @type {(b: Blob) => void} */ resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('empty'))), 'image/png');
  });
  const copy = async () => navigator.clipboard.write([new ClipboardItem({ 'image/png': toBlob() })]);
  const save = async () => {
    const url = URL.createObjectURL(await toBlob());
    try {
      await chrome.downloads.download({ url, filename: `tsuioku-share-${Date.now()}.png`, saveAs: false });
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }
  };

  /**
   * 終わるまで保存・コピー・投稿を押せなくする。待つ間に窓を開き直したら、開き直した側に任せる。
   * @param {() => Promise<string>} run 終わったときの一言を返す
   */
  const whileLocked = async (run) => {
    const turn = opened;
    form.disabled = true;
    const said = await run().catch(() => 'うまくいきませんでした。もう一度押してください。');
    if (turn !== opened) return;
    status.textContent = said;
    form.disabled = false;
  };
  /** @param {string} id @param {() => Promise<string>} run */
  const onPress = (id, run) => el(id).addEventListener('click', () => whileLocked(run));

  onPress('shareCardFacesBtn', async () => {
    if (!(await chrome.permissions.request({ origins: missingOrigins }))) return '名前の1文字目の丸のままにしました。';
    if (model) pics = { ...pics, ...(await loadFaces(model)) };
    draw();
    return failedFaces
      ? `${failedFaces}人分のアイコンは読めなかったため、名前の1文字目の丸のままです。`
      : '本人のアイコンに変えました。';
  });
  onPress('shareCardXBtn', async () => {
    const url = shareCardXUrl(text.value.trim(), model?.url || '');
    const how = await copy().then(
      () => 'X の投稿画面を開きました。本文の欄で貼り付けると、コピー済みの画像が付きます。',
      () => save().then(() => 'X の投稿画面を開きました。ダウンロードに保存した画像を選んで付けてください。')
    );
    await chrome.tabs.create({ url });
    return how;
  });
  onPress('shareCardCopyBtn', () => copy().then(() => '画像をコピーしました。', () => 'コピーできませんでした。「画像を保存」を使ってください。'));
  onPress('shareCardSaveBtn', () => save().then(() => '画像をダウンロードに保存しました。'));

  for (const box of [useFrame, useNames]) {
    box.addEventListener('change', async () => {
      draw(); // 名前を外したら、画像を読み直す前に名前の無い絵へ替える
      void chrome.storage.local.set({ [KEY_SHARE_CARD_PREFS]: { frame: useFrame.checked, names: useNames.checked } }).catch(() => {});
      if (box !== useNames) return;
      await whileLocked(async () => {
        const m = model;
        if (!m) return '';
        const faces = await loadFaces(m);
        if (m === model) pics = { ...pics, ...faces };
        draw();
        return '';
      });
      box.focus(); // 押せなくした間に外れた選択を戻す
    });
  }
  openBtn.addEventListener('click', () => void open());
  el('shareCardCloseBtn').addEventListener('click', () => dialog.close());
}
