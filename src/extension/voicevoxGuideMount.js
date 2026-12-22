/**
 * voicevoxGuideMount.js — 既存の読み上げ案内の隣へ、小さな VOICEVOX 案内を入れる。
 * 判定と保存の形は voicevoxGuide.js。文言は voiceLagNotice.js。
 * storage は「出すかもしれない」ときだけ1回読む。閉じたときだけ書く。タイマーは足さない。
 */

import {
  VOICEVOX_GUIDE_CLOSE_LABEL,
  VOICEVOX_GUIDE_LINK_LABEL,
  VOICEVOX_GUIDE_TEXT
} from '../lib/voiceLagNotice.js';
import {
  VOICEVOX_GUIDE_SEEN_KEY,
  VOICEVOX_OFFICIAL_URL,
  readVoicevoxGuideSeen,
  shouldShowVoicevoxGuide,
  voicevoxGuideSeenPatch
} from '../lib/voicevoxGuide.js';

const VENUE_GUIDE_CSS = [
  '.nlsb-voicevox-guide{margin-left:8px;color:#243044;font-size:12px;font-weight:400;line-height:1.4;pointer-events:auto}',
  '.nlsb-voicevox-guide a{margin-left:6px;color:#0f6f9e;white-space:nowrap}',
  '.nlsb-voicevox-guide button{margin-left:6px;padding:0;border:0;background:transparent;color:#243044;font:inherit;cursor:pointer;pointer-events:auto}',
  '.nlsb-voicevox-guide a:focus-visible,.nlsb-voicevox-guide button:focus-visible{outline:2px solid #0f6f9e;outline-offset:2px}'
].join('');

/** @param {Document | null | undefined} doc */
function ensureVenueGuideStyle(doc) {
  if (!doc || doc.getElementById('nlsb-voicevox-guide-style')) return;
  const style = doc.createElement('style');
  style.id = 'nlsb-voicevox-guide-style';
  style.textContent = VENUE_GUIDE_CSS;
  (doc.head || doc.documentElement).appendChild(style);
}

/**
 * @param {HTMLElement} host 中身を入れる既存の要素。最初は隠しておく。
 * @param {{ storage?: { get?: (key: string) => any, set?: (patch: Record<string, true>) => any } | null }} [opts]
 * @returns {{ paint: (diag: { engineMissingLight?: boolean, lightVoiceActive?: boolean } | null | undefined) => void }}
 */
export function mountVoicevoxGuide(host, opts = {}) {
  const doc = host.ownerDocument;
  const text = doc.createElement('span');
  text.textContent = VOICEVOX_GUIDE_TEXT;
  const link = doc.createElement('a');
  link.href = VOICEVOX_OFFICIAL_URL;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = VOICEVOX_GUIDE_LINK_LABEL;
  const close = doc.createElement('button');
  close.type = 'button';
  close.textContent = VOICEVOX_GUIDE_CLOSE_LABEL;
  host.replaceChildren(text, link, close);
  host.title = VOICEVOX_GUIDE_TEXT;
  host.hidden = true;

  let seen = false;
  let known = false;
  let reading = false;
  /** @type {{ engineMissingLight?: boolean, lightVoiceActive?: boolean } | null} */
  let lastDiag = null;

  const apply = () => {
    const show = known && shouldShowVoicevoxGuide(lastDiag, seen);
    if (host.hidden !== !show) host.hidden = !show;
  };

  const ensureSeen = () => {
    if (known || reading) return;
    const storage = opts.storage;
    if (!storage || typeof storage.get !== 'function') {
      known = true;
      apply();
      return;
    }
    reading = true;
    try {
      Promise.resolve(storage.get(VOICEVOX_GUIDE_SEEN_KEY)).then((bag) => {
        seen = readVoicevoxGuideSeen(bag);
        known = true;
        reading = false;
        apply();
      }, () => {
        known = true;
        reading = false;
        apply();
      });
    } catch {
      known = true;
      reading = false;
      apply();
    }
  };

  close.addEventListener('click', () => {
    seen = true;
    known = true;
    host.hidden = true;
    const storage = opts.storage;
    if (!storage || typeof storage.set !== 'function') return;
    try {
      const ret = storage.set(voicevoxGuideSeenPatch());
      if (ret && typeof ret.catch === 'function') ret.catch(() => {});
    } catch { /* 保存に失敗しても、この画面ではもう出さない */ }
  });

  return {
    paint(diag) {
      lastDiag = diag || null;
      // 閉じた印は、出すかもしれないときだけ1回読む。読み終わったあとは毎回出し直す
      // （つながって案内が消えたあと、また見つからなくなっても、閉じていなければ戻す）。
      if (!known && shouldShowVoicevoxGuide(lastDiag, false)) {
        ensureSeen();
        return;
      }
      apply();
    }
  };
}

/**
 * 会場の遅れの一言の中に案内を置く。文言の更新は setNotice。
 * @param {HTMLElement} voiceLag
 * @param {{ storage?: { get?: (key: string) => any, set?: (patch: Record<string, true>) => any } | null }} [opts]
 */
export function attachVoiceLagGuide(voiceLag, opts = {}) {
  ensureVenueGuideStyle(voiceLag.ownerDocument);
  const text = voiceLag.ownerDocument.createElement('span');
  text.className = 'nlsb-voice-lag__text';
  const host = voiceLag.ownerDocument.createElement('span');
  host.className = 'nlsb-voicevox-guide';
  host.hidden = true;
  voiceLag.append(text, host);
  const guide = mountVoicevoxGuide(host, opts);
  return {
    /**
     * @param {string} notice
     * @param {any} diag
     */
    setNotice(notice, diag) {
      text.textContent = notice;
      text.title = notice;
      voiceLag.hidden = !notice;
      guide.paint(diag);
    }
  };
}
