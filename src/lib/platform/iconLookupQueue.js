/**
 * 顔を1人ずつ聞く順番待ち(聞ける回数に限りのあるサービス用)。いま話した人を先に聞き、手元に顔がある人は最後に回す。
 *   2026-12-23 本物の Kick: 待ちが60人で古い人から捨てていて、4分で1,220人が話す配信では65人しか聞けず、
 *   捨てた人は次に話すまで仮の顔のままだった。
 * @param {number} max 待たせる人数の上限。超えたら、いちばん後に聞く人から捨てる
 */
export function createIconLookupQueue(max) {
  /** @type {string[]} 後ろほど先に聞く */
  const order = [];
  const waiting = new Set();
  return {
    get size() {
      return order.length;
    },
    /** @param {string} name */
    has: (name) => waiting.has(name),
    /**
     * @param {string} name
     * @param {boolean} [hasFace] 前に分かった顔が手元にある
     * @returns {string} 上限を超えて捨てた人('' = なし)
     */
    add(name, hasFace = false) {
      const at = waiting.has(name) ? order.indexOf(name) : -1;
      if (at >= 0) {
        if (hasFace) return '';
        order.splice(at, 1);
      }
      waiting.add(name);
      if (hasFace) order.unshift(name);
      else order.push(name);
      if (order.length <= max) return '';
      const dropped = /** @type {string} */ (order.shift());
      waiting.delete(dropped);
      return dropped;
    },
    /** @returns {string} 次に聞く人('' = いない) */
    next() {
      const name = order.pop() || '';
      waiting.delete(name);
      return name;
    },
  };
}
