/**
 * 保存値を読んで設定の部品に出す。読んでいる間に利用者が触った部品には出さない
 * (先に選んだ値を、遅れて届いた古い保存値で戻さないため)。
 * @param {HTMLElement} control
 * @param {{ get: (key: string) => Promise<Record<string, unknown>|null|undefined> }} storage
 * @param {string} key
 * @param {(value: unknown) => void} show 読めなかったときは undefined を渡す
 */
export function showSavedValue(control, storage, key, show) {
  let touched = false;
  for (const type of ['input', 'change']) control.addEventListener(type, () => { touched = true; }, { once: true });
  void Promise.resolve(storage.get(key))
    .then((bag) => bag?.[key], () => /** @type {unknown} */ (undefined))
    .then((value) => { if (!touched) show(value); });
}
