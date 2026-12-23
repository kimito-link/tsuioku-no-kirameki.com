/**
 * ポップアップの顔レーンへ、影響力の印を付ける。
 * 人数の読み出しは画面に1つの口(influenceMarks.js)。ここはレーンの人に札の文字を付け、変わったら描き直すだけ。
 */
import { wireInfluenceAnnounce } from './wireInfluenceAnnounce.js';
import { installInfluenceFaceAudit } from '../influenceFaceAuditHook.js';
import { influenceMarks } from '../influenceMarks.js';

export { wireInfluenceAnnounce };

let influencePaintTimer = 0;
/** @type {() => unknown} */
let getLiveId = () => '';
/** @type {() => void} */
let renderLane = () => {};
/** @type {(() => void) | null} */
let onLoadedOnce = null;
let subscribed = false;
let faceAuditInstalled = false;

function scheduleInfluencePaint() {
  if (influencePaintTimer) return;
  influencePaintTimer = setTimeout(() => {
    influencePaintTimer = 0;
    try { renderLane(); } catch { /* 画面が無い */ }
  }, 1000);
}

function subscribeOnce() {
  if (subscribed) return;
  subscribed = true;
  influenceMarks().subscribe(() => {
    const first = onLoadedOnce;
    if (first) {
      onLoadedOnce = null;
      first();
    } else {
      scheduleInfluencePaint();
    }
  });
}

/**
 * @param {Array<{ entry?: unknown, influenceLabel?: string }> | null | undefined} picked
 * @param {unknown} liveId 配信 ID(動画ページの横の欄は空。そのときは配信者の人数を読まない)
 * @param {() => void} [onLoaded] 控えを初めて読み終えたときに呼ぶ(動画の横の欄の描き直し)
 */
export function stampStoryLaneInfluence(picked, liveId, onLoaded) {
  if (!faceAuditInstalled) {
    faceAuditInstalled = true;
    installInfluenceFaceAudit();
  }
  if (onLoaded && !subscribed) onLoadedOnce = onLoaded;
  subscribeOnce();
  const marks = influenceMarks();
  const lid = String(liveId || '').trim().toLowerCase();
  if (lid) marks.setLiveId(lid);
  marks.stampPeople(picked);
}

/** 試験と、控えを先に持っている画面用。 @param {unknown} value */
export function updateStoryLaneInfluenceCache(value) {
  influenceMarks().noteCache(value);
}

/**
 * @param {{ getLiveId?: () => unknown, renderLane?: () => void }} [hooks]
 */
export function startInfluenceMarkWatch(hooks = {}) {
  if (typeof hooks.getLiveId === 'function') getLiveId = hooks.getLiveId;
  if (typeof hooks.renderLane === 'function') renderLane = hooks.renderLane;
  const lid = String(getLiveId() || '').trim().toLowerCase();
  if (lid) influenceMarks().setLiveId(lid);
  subscribeOnce();
}
