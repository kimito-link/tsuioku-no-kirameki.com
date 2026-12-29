/**
 * 同じ取得が重なったとき、あとから始めた取得の結果を、遅れて届いた前の取得で上書きしないための順番札。
 *   「最後に始めた取得だけ使う」にはしない。周期より応答が遅い回線では、いつまでも画面に出なくなるため。
 *
 * @module responseOrder
 */

export function createResponseOrder() {
  let started = 0;
  let used = 0;
  return {
    /** 取得を始めるときに番号を取る。 */
    begin: () => (started += 1),
    /**
     * 届いた結果を使ってよいか。これより後に始めた取得を先に使っていたら false。
     * @param {number} no
     */
    accept(no) {
      if (no < used) return false;
      used = no;
      return true;
    }
  };
}
