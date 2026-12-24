// small-face-sw-entry.js — 会場に出す小さい代わりの顔を、裏方で描いて返す(lib/smallFace.js)。
//   会場は配信ページの中で動くので、そこで描くとページが重くなる。
//   background.js(直書きクラシック SW)は ES import できないので、IIFE バンドルにして importScripts で読む。
import { renderAvatarFace } from '../lib/avatarFaceRender.js';
import { selectAvatarParts } from '../lib/avatarPartsComposer.js';
import { SMALL_FACE_MSG, SMALL_FACE_SIZE, SMALL_FACE_TYPE, createSmallFacePainter } from '../lib/smallFace.js';

/** @type {Map<string, Promise<any>>} */
const partCache = new Map();

/** @param {Blob} blob */
async function blobToDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return `data:${blob.type};base64,${btoa(String.fromCharCode(...bytes))}`;
}

const paint = createSmallFacePainter({
  select: selectAvatarParts,
  render: (parts) => renderAvatarFace({
    baseUrl: chrome.runtime.getURL('images/avatar-parts/'),
    files: {
      hair: `hair-${parts.hairKey}.png`,
      eyes: `eyes-${parts.eyesKey}.png`,
      mouth: `mouth-${parts.mouthKey}.png`,
      cheek: parts.cheekKey == null ? null : `cheek-${parts.cheekKey}.png`
    },
    hairHue: parts.hairHue,
    size: SMALL_FACE_SIZE,
    type: SMALL_FACE_TYPE
  }, {
    fetchFn: (url) => fetch(url),
    createImageBitmapFn: (blob) => createImageBitmap(blob),
    makeCanvas: (w, h) => new OffscreenCanvas(w, h),
    blobToDataUrl,
    partCache
  })
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object' || msg.type !== SMALL_FACE_MSG) return false;
  if (!sender || sender.id !== chrome.runtime.id) return false;
  paint(msg.keys)
    .then((faces) => sendResponse({ faces }))
    .catch(() => sendResponse({ faces: {} }));
  return true;
});
