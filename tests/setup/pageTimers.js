/**
 * 画面(happy-dom)の試験が終わったら、本体が仕掛けたまま残っている時計を止める。
 *
 * ページに入るスクリプトは、ページが閉じるまで見回りを続ける作り(止める口は無い)。試験で読み込むと、
 * 試験が終わって document が片付いたあとに見回りが動き、「document is not defined」で全試験が赤になることがあった
 * (2026-12-25・pageInterceptChProgramSwitch.test.js・CI だけでときどき)。本物のページでは起きない。
 */
import { afterAll } from 'vitest';

if (typeof document !== 'undefined') {
  /** @type {Set<any>} */
  const running = new Set();
  const stop = globalThis.clearTimeout; // 試験が偽の時計に差し替えたままでも、本物の時計を止める
  for (const name of /** @type {const} */ (['setTimeout', 'setInterval'])) {
    const real = globalThis[name];
    // util.promisify(setTimeout) などの付き物も残す
    globalThis[name] = Object.assign((/** @type {any[]} */ ...args) => {
      const id = Reflect.apply(real, globalThis, args);
      running.add(id);
      return id;
    }, real);
  }
  afterAll(() => {
    for (const id of running) stop(id);
    running.clear();
  });
}
