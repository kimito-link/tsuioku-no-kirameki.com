/**
 * charaLiveFloat.js — 3人のふわふわを、画面を描く側(コンポジタ)に任せる。
 *
 * ★なぜ: inline の transform を毎秒十数回書くと、そのたびに会場の席500人ぶんの重ね順が作り直される
 *   (2026-12-24 実測: 3秒で約250ms。遅いPCではその4倍)。先の十数秒ぶんの動きをまとめて渡せば作り直しは起きない。
 * 動きの正本は charaLiveState.resolveCharaFloat のまま。ここは先の動きを読み出して渡すだけ。
 * しゃべる・考えるなど idle 以外の姿勢は、従来どおり charaLiveStage が1コマずつ書く。
 */
import { charaFloatPeriodMs, resolveCharaFloat } from './charaLiveState.js';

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

/**
 * 揺れの拍。3人が同じ拍で動き、盛り上がりは拍が替わるときだけ取り込む。
 * ★周期を変えるときは位相(floatMs / 周期)を引き継ぐ。時刻から直に求めると、
 *   盛り上がりが 0.01 違うだけで別の姿勢へ跳ぶ(時刻が Date.now() なので位相が大きくずれる)。
 * @typedef {{ at: number, floatMs: number, heatLevel: number }} FloatBeat
 */

export function createCharaFloatPlayer() {
  /** @type {FloatBeat|null} */
  let beat = null;
  /** @type {Map<Element, { anim: Animation, beat: FloatBeat, easing: string }>} */
  const playing = new Map();

  /** 渡し終えた先は最後の姿勢で止まっている。 @param {FloatBeat} b @param {number} timeMs */
  const floatMsAt = (b, timeMs) => b.floatMs + Math.min(timeMs - b.at, FLOAT_CHUNK_MS);
  /** @param {FloatBeat} b @param {number} timeMs @param {string} charaId */
  const poseAt = (b, timeMs, charaId) => resolveCharaFloat(floatMsAt(b, timeMs), charaId, { heatLevel: b.heatLevel });

  return {
    /** 描くたびに最初に呼ぶ。 @param {number} timeMs @param {number} heatLevel */
    advance(timeMs, heatLevel) {
      if (beat && timeMs < beat.at + FLOAT_CHUNK_MS - FLOAT_RENEW_BEFORE_MS) return;
      const floatMs = beat
        ? (floatMsAt(beat, timeMs) / charaFloatPeriodMs(beat.heatLevel)) * charaFloatPeriodMs(heatLevel)
        : timeMs;
      beat = { at: timeMs, floatMs, heatLevel };
    },
    /** しゃべる・考える間に1コマずつ描く姿勢。 @param {number} timeMs @param {string} charaId */
    pose: (timeMs, charaId) => poseAt(/** @type {FloatBeat} */ (beat), timeMs, charaId),
    /**
     * @param {HTMLElement} el
     * @param {string} charaId
     * @param {number} timeMs
     * @param {number} frameGapMs
     */
    play(el, charaId, timeMs, frameGapMs) {
      const b = /** @type {FloatBeat} */ (beat);
      const cur = playing.get(el);
      const easing = floatEasing(frameGapMs);
      if (cur?.beat === b && cur.easing === easing) return;
      const duration = b.at + FLOAT_CHUNK_MS - timeMs;
      const count = Math.ceil(duration / FLOAT_STEP_MS);
      // 拍が替わると揺れの幅も変わるので、今出ている姿勢から始める
      const keyframes = [{ transform: poseTransform(poseAt(cur?.beat ?? b, timeMs, charaId)), easing }];
      for (let i = 1; i <= count; i += 1) {
        keyframes.push({ transform: poseTransform(poseAt(b, timeMs + (duration * i) / count, charaId)), easing });
      }
      const anim = el.animate(keyframes, { duration, fill: 'forwards' });
      cur?.anim.cancel();
      playing.set(el, { anim, beat: b, easing });
    },
    /** @param {HTMLElement} el */
    stop(el) {
      playing.get(el)?.anim.cancel();
      playing.delete(el);
    },
    stopAll() {
      for (const { anim } of playing.values()) anim.cancel();
      playing.clear();
    }
  };
}
