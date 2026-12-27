/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】コメント行の配列を畳んだ結果の控え(うしろに足されただけなら足した分だけ畳む)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】行の配列の「同じ・足しただけ」の見分けはこのファイルと laneAggregatesMemo.js
 *
 * appendOnlyRowsFold.js — コメント行の配列を1行ずつ畳んだ結果(件数・集合など)を控えておき、次に呼ばれたとき
 *   「前と同じ行」なら控えをそのまま、「うしろに行が足されただけ」なら足された行だけ畳んで返す(2026-12-06)。
 *
 * 背景(遅い PC の計測・4万行・毎秒30件): 横の欄は描き直しのたびに、同じ4万行を頭から数え直していた
 *   (自分の投稿の数・自分の投稿の人・直近5分の人ごとの数・人ごとの行の束)。1件増えただけでも4万行を歩き、
 *   そのたびに4万個の小さな物を作って捨てるので、ごみ集め(GC)が2分で17〜19秒になっていた。
 *
 * 前提: 行は書き換えず作り直す(selfPosted も名前の補いも `{ ...entry }` の写しで付く)。
 *   なので「同じ位置に同じ物が並んでいる」なら、その行の畳んだ結果も同じ。途中の行が1つでも別の物なら全部畳み直す。
 *   ★横の欄は読み直しのたびに行の物そのものを作り直す(計測で控えがほぼ効かなかった)。そこで sameRow を渡すと、
 *   「step が読む欄が全部同じ行」を同じ行とみなす(step の答えはその欄だけで決まるので、畳んだ結果も同じ)。
 *   配列そのものは描き直しのたびに作り直されるので、行の並びは自分の写しで持つ(元の配列が後で変わっても比べられる)。
 *
 * 呼ぶ側がちがう配列を交互に渡す(保存の行・表示の行)ので、控えは slots 個まで持つ。
 */

/**
 * @template S
 * @param {{
 *   init: () => S,
 *   step: (state: S, row: any, index: number) => void,
 *   sameRow?: (a: any, b: any) => boolean,
 *   minRows?: number,
 *   slots?: number
 * }} deps
 *   init: 空の状態を作る。step: 1行を状態に足す(状態を書き換えてよい)。
 *   minRows 未満の配列は控えを使わず毎回畳む(小さい配信は今までどおり)。
 *   sameRow: step が読む欄だけを比べる(省略時は同じ物か)。state に行そのものを入れるなら、その行から読む欄も全部比べること。
 * @returns {{ fold: (list: readonly any[]) => S, diag: { hits: number, appends: number, rebuilds: number, bypassed: number } }}
 *   fold が返す状態は控えそのもの。呼ぶ側は書き換えないこと(足したいときは写してから)。
 */
export function createAppendOnlyRowsFold(deps) {
  const minRows = Math.max(0, Number(deps.minRows) || 0);
  const slotCount = Math.max(1, Math.floor(Number(deps.slots) || 3));
  /** @type {{ rows: any[], state: S, usedAt: number, lastList?: readonly any[], lastFirst?: any, lastLast?: any }[]} */
  const slots = [];
  /**
   * 最後に照らし合わせた配列そのものを覚える(次に同じ配列が来たら比べ直さない)。
   * @param {{ lastList?: readonly any[], lastFirst?: any, lastLast?: any }} slot
   * @param {readonly any[]} arr
   */
  const remember = (slot, arr) => {
    slot.lastList = arr;
    slot.lastFirst = arr[0];
    slot.lastLast = arr[arr.length - 1];
  };
  let tick = 0;
  const diag = { hits: 0, appends: 0, rebuilds: 0, bypassed: 0, lastMiss: /** @type {any} */ (null) };
  /** @type {(a: any, b: any) => boolean} */
  const same = typeof deps.sameRow === 'function'
    ? (a, b) => a === b || (a != null && b != null && /** @type {any} */ (deps.sameRow)(a, b))
    : (a, b) => a === b;

  /**
   * @param {readonly any[]} list
   * @param {number} from
   * @param {S} state
   */
  const foldFrom = (list, from, state) => {
    for (let i = from; i < list.length; i += 1) deps.step(state, list[i], i);
  };

  /**
   * 控えの行が list の頭に同じ物の並びで入っているか(list の方が長くてもよい)。
   * @param {readonly any[]} rows
   * @param {readonly any[]} list
   */
  const isPrefixOf = (rows, list) => {
    const n = rows.length;
    if (list.length < n) return false;
    if (n && (!same(rows[n - 1], list[n - 1]) || !same(rows[0], list[0]))) return false;
    for (let i = 1; i < n - 1; i += 1) {
      if (rows[i] !== list[i] && !same(rows[i], list[i])) return false; // ほとんどは同じ物。関数を呼ばずに済ませる
    }
    return true;
  };

  /** @param {readonly any[]} list */
  const fold = (list) => {
    const arr = Array.isArray(list) ? list : [];
    tick += 1;
    if (arr.length < minRows) {
      diag.bypassed += 1;
      const state = deps.init();
      foldFrom(arr, 0, state);
      return state;
    }
    // 同じ配列(同じ長さ・頭と末尾が同じ物)をもう一度渡されたとき(1回の読み直しで何度も呼ばれる)は、全行を比べ直さない。
    for (const slot of slots) {
      if (slot.lastList === arr && slot.rows.length === arr.length && arr.length && slot.lastFirst === arr[0] && slot.lastLast === arr[arr.length - 1]) {
        slot.usedAt = tick;
        diag.hits += 1;
        return slot.state;
      }
    }
    for (const slot of slots) {
      if (!slot.rows.length || !isPrefixOf(slot.rows, arr)) continue;
      remember(slot, arr);
      slot.usedAt = tick;
      if (slot.rows.length === arr.length) {
        diag.hits += 1;
        return slot.state;
      }
      diag.appends += 1;
      const from = slot.rows.length;
      foldFrom(arr, from, slot.state);
      for (let i = from; i < arr.length; i += 1) slot.rows.push(arr[i]);
      return slot.state;
    }
    diag.rebuilds += 1;
    // 計器: なぜ使えなかったか(控えごとに 長さ と 最初に違った位置)。数え直すときだけ測る。
    diag.lastMiss = {
      len: arr.length,
      slots: slots.map((slot) => {
        let at = -1;
        const n = Math.min(slot.rows.length, arr.length);
        for (let i = 0; i < n; i += 1) {
          if (!same(slot.rows[i], arr[i])) { at = i; break; }
        }
        return [slot.rows.length, at];
      })
    };
    const state = deps.init();
    foldFrom(arr, 0, state);
    /** @type {{ rows: any[], state: S, usedAt: number, lastList?: readonly any[], lastFirst?: any, lastLast?: any }} */
    const fresh = { rows: arr.slice(), state, usedAt: tick };
    remember(fresh, arr);
    if (slots.length < slotCount) {
      slots.push(fresh);
    } else {
      let oldest = 0;
      for (let i = 1; i < slots.length; i += 1) {
        if (slots[i].usedAt < slots[oldest].usedAt) oldest = i;
      }
      slots[oldest] = fresh;
    }
    return state;
  };

  return { fold, diag };
}
