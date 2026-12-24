/**
 * happy-dom は、誰も読んでいない Animation.finished も作るので、cancel すると受け手の無い失敗になる。
 * ブラウザでは起きないので、試験の中だけ受けておく。
 */
if (globalThis.Element?.prototype.animate) {
  const nativeAnimate = globalThis.Element.prototype.animate;
  globalThis.Element.prototype.animate = function (...args) {
    const anim = nativeAnimate.apply(this, args);
    anim.finished.catch(() => {});
    return anim;
  };
}
