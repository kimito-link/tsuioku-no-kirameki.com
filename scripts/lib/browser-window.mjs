/** browser-window.mjs — 試験や計測で開くブラウザに窓を出すかを決める1か所。
 *  2026-12-23: 会社PC で確認用の窓が開くたびに入力先を奪い、りんくが文字を打てなくなった。画面の外に置いた窓でも奪う。
 *  Windows は人が使っている PC なので窓を出さない。Linux(CI の xvfb)は今までどおり窓あり。
 *  使っている人がいないと分かっているときだけ NL_SHOW_WINDOW=1 で出せる。
 *  headless でも拡張を読み込めるのは channel: 'chromium' だけなので、2つを組で返す。 */
export function browserWindow(env = process.env, platform = process.platform) {
  const hidden = env.PW_HEADLESS === '1' || (platform === 'win32' && env.NL_SHOW_WINDOW !== '1');
  return hidden ? { headless: true, channel: 'chromium' } : { headless: false };
}
