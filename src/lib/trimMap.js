/**
 * Map のサイズを max 以下に制限し、先頭（最古挿入順）から削除する。
 * content-entry.js の activeUserTimestamps / interceptedUsers で3箇所重複していたパターンを統一。
 *
 * @template K, V
 * @param {Map<K, V>} map
 * @param {number} max
 */
export function trimMapToMax(map, max) {
  if (map.size <= max) return;
  const excess = map.size - max;
  const iter = map.keys();
  for (let i = 0; i < excess; i++) {
    const key = iter.next().value;
    if (key != null) map.delete(key);
  }
}

/**
 * Map に key → value を入れ、「いちばん新しく使った」位置へ移してから max 以下に削る(LRU)。
 * Map.set だけでは既存キーの並び順が変わらず、今も出てくる人が先頭(最古)のまま削られてしまうため、
 * 一度消してから入れ直す。page-intercept の人 → 名前・アイコンの補助マップで使う。
 *
 * @template K, V
 * @param {Map<K, V>} map
 * @param {K} key
 * @param {V} value
 * @param {number} max
 */
export function setMapEntryLru(map, key, value, max) {
  map.delete(key);
  map.set(key, value);
  trimMapToMax(map, max);
}

/**
 * Map から key の値を読み、あれば「いちばん新しく使った」位置へ移す(LRU の読み)。
 *
 * @template K, V
 * @param {Map<K, V>} map
 * @param {K} key
 * @returns {V | undefined}
 */
export function getMapEntryLru(map, key) {
  if (!map.has(key)) return undefined;
  const value = /** @type {V} */ (map.get(key));
  map.delete(key);
  map.set(key, value);
  return value;
}
