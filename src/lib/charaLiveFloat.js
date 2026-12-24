/**
 * charaLiveFloat.js — 3人のふわふわを、画面を描く側(コンポジタ)に任せる。
 *
 * ★なぜ: inline の transform を毎秒十数回書くと、そのたびに会場の席500人ぶんの重ね順が作り直される
 *   (2026-12-24 実測: 3秒で約250ms。遅いPCではその4倍)。先の十数秒ぶんの動きをまとめて渡せば作り直しは起きない。
 * 動きの正本は charaLiveState.resolveCharaFloat のまま。ここは先の動きを読み出して渡すだけ。
 * しゃべる・考えるなど idle 以外の姿勢は、従来どおり charaLiveStage が1コマずつ書く。
 */
import { resolveCharaFloat } from './charaLiveState.js';

/** 1回に渡す長さと、姿勢を読み出す間隔(揺れの1往復は3.6〜5.2秒)。 */
export const FLOAT_CHUNK_MS = 12000;
const FLOAT_STEP_MS = 200;
/** 200ms を何コマで動かすか。ふだんは4コマ=毎秒20コマ、混んでいるときは描く間隔(frameGapMs)に合わせて減らす。
 *  なめらかに動かすと、絵を重ねる側が毎秒60回働く。 @param {number} frameGapMs */
const floatEasing = (frameGapMs) => `steps(${Math.max(1, Math.round(FLOAT_STEP_MS / frameGapMs))})`;
/** 終わる前に次を渡す余裕。描く間隔は最長1秒(charaLiveController の frameGap)。 */
const FLOAT_RENEW_BEFORE_MS = 2000;

/** @param {{ x: number, y: number, rotateDeg: number, scale: number }} p */
const poseTransform = (p) => `translate(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px) rotate(${p.rotateDeg.toFixed(2)}deg) scale(${p.scale.toFixed(4)})`;

export function createCharaFloatPlayer() {
  /** @type {Map<Element, { anim: Animation, heat: number, until: number }>} */
  const playing = new Map();
  return {
    /**
     * @param {HTMLElement} el
     * @param {string} charaId
     * @param {number} timeMs
     * @param {number} heatLevel
     * @param {number} frameGapMs
     */
    play(el, charaId, timeMs, heatLevel, frameGapMs) {
      const cur = playing.get(el);
      if (cur && timeMs < cur.until - FLOAT_RENEW_BEFORE_MS) return;
      const easing = floatEasing(frameGapMs);
      const keyframes = [];
      for (let ms = 0; ms <= FLOAT_CHUNK_MS; ms += FLOAT_STEP_MS) {
        // 最初の姿勢は今出ている姿勢。盛り上がりが変わると揺れの位相も変わるので、つながないと跳ぶ
        const pose = ms === 0 && cur
          ? resolveCharaFloat(Math.min(timeMs, cur.until), charaId, { heatLevel: cur.heat })
          : resolveCharaFloat(timeMs + ms, charaId, { heatLevel });
        keyframes.push({ transform: poseTransform(pose), easing });
      }
      const anim = el.animate(keyframes, { duration: FLOAT_CHUNK_MS, fill: 'forwards' });
      cur?.anim.cancel();
      playing.set(el, { anim, heat: heatLevel, until: timeMs + FLOAT_CHUNK_MS });
    },
    /** @param {HTMLElement} el */
    stop(el) {
      playing.get(el)?.anim.cancel();
      playing.delete(el);
    }
  };
}
