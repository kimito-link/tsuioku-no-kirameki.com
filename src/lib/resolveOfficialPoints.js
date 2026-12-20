/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】番組pt(広告pt/ギフトpt)の「DOM値 と NDGR値 のどちらを採るか」の優先順位解決
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】pt表示の DOM↔NDGR 優先順位の判断根拠はこのファイルのみ
 *
 * resolveOfficialPoints.js — 公式 pt(広告/ギフト) の DOM 値優先の単一定義。
 *
 * v0.1.1720: 「番組pt・広告pt の優先順位が status と popup で逆」の根治。
 *
 * 真因: popup は DOM(watch ページ programStats、常時取れる)を優先し、無いときだけ
 *   NDGR(stats 由来・遅延/欠落しうる)に落とす、という優先順位を意図して採っていた
 *   (popup-entry.js refreshNorthStarProgramPointsLane の JSDoc に明記:
 *   「bundle.programStats.giftPoints > snap.officialGiftPointsNdgr > 未取得」)。
 *   一方 status-entry.js summarizeOneLive は
 *   `numOrNull(snap?.officialAdPointsNdgr) ?? numOrNull(s?.adPoints)` と
 *   NDGR を先頭 fallback にしており、同じ pt が画面(popup)と状態速報(status)で
 *   別の値に化けていた。popup 側の設計が正(DOM 優先)なので status を揃える。
 *
 * ★正しい定義(popup の documented 優先順位に一致):
 *   pt = DOM 値(programStats / panel summary の adPoints・giftPoints。0 より大きいとき)を優先し、
 *   無ければ NDGR 値(officialAdPointsNdgr・officialGiftPointsNdgr)。
 *   どちらも有効値でなければ null(未取得)。
 *   pt は非負整数なので、有限かつ 0 以上のみ採る(負値=破損データは捨てて null)。
 *
 * ★watch の値の 0 は「まだ入っていない」扱い(NDGR に落ちる。NDGR も無ければ null=未取得):
 *   watch の値は本家プレイヤーの番組統計メニュー(officialEventBannerDom.js
 *   scrapeProgramStatisticsMenuFromDom)の data-value。本家は本当の 0 を数字で出さず「-」にするので、
 *   読むと null になる(docs/handoff/timeshift-sidepanel-symptoms-MAP.md §1.4 の実測:
 *   公式 API が totalAdPoint:0 のとき DOM は「-」→ programStats.adPoints:null。
 *   northStarLaneReason.js も「programStats はあるが giftPoints が null → ギフト 0 件」と読む)。
 *   また pt は番組の累計で減らないので、NDGR が正の値なのに watch が 0 なら、その 0 は古い。
 *   横の欄の帯は v0.1.606 から watch の 0 を使わず NDGR を見ていた(popup-entry の `> 0`)。
 *   状態ページ・広告ランキングだけが 0 をそのまま使い、同じ配信で 100 と 0 に割れていたので、ここで1つにした。
 *   NDGR の 0 はサーバーの統計が明示した値なので 0 のまま採る。
 */

/**
 * 有限かつ 0 以上の数なら number、そうでなければ null。
 * @param {unknown} v
 * @returns {number|null}
 */
function nonNegNumOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

/**
 * 公式 pt(広告pt / ギフトpt / 番組累計pt)を単一定義で解決する。
 *
 * @param {Object} sources
 * @param {unknown} [sources.domValue]  watch ページ DOM(programStats / panel summary)由来の pt(最優先)
 * @param {unknown} [sources.ndgrValue] NDGR stats 由来の pt(fallback)
 * @returns {number|null}  pt。どちらも有効値でなければ null(= 未取得)。
 */
export function resolveOfficialPoints(sources) {
  const fromDom = positiveNumOrNull(sources?.domValue);
  if (fromDom != null) return fromDom;
  return nonNegNumOrNull(sources?.ndgrValue);
}

/**
 * 有限かつ 0 より大きい数なら number、そうでなければ null(watch の値の 0 は「まだ入っていない」)。
 * @param {unknown} v
 * @returns {number|null}
 */
function positiveNumOrNull(v) {
  const n = nonNegNumOrNull(v);
  return n != null && n > 0 ? n : null;
}

/**
 * content が視聴スナップショットに相乗りさせる watch(番組統計メニュー)の広告pt・ギフトpt。
 *   状態ページ・会場・マーケ・タイムシフトの欄は event DOM bundle を持たないので、ここで写した値を
 *   resolveSnapshotOfficialPoints が読む。値の判定はしない(0 も写す。0 の扱いは resolveOfficialPoints が決める)。
 * @param {{ adPoints?: unknown, giftPoints?: unknown }|null|undefined} programStats
 * @returns {{ officialAdPointsWatch?: number, officialGiftPointsWatch?: number }}
 */
export function watchProgramPointsSnapshotFields(programStats) {
  const ad = nonNegNumOrNull(programStats?.adPoints);
  const gift = nonNegNumOrNull(programStats?.giftPoints);
  return {
    ...(ad != null ? { officialAdPointsWatch: ad } : null),
    ...(gift != null ? { officialGiftPointsWatch: gift } : null)
  };
}

/**
 * 視聴スナップショット(+あれば event DOM bundle の programStats)から、番組の広告pt・ギフトpt を
 * resolveOfficialPoints の決まりで出す。横の欄・状態ページ・会場・マーケ・タイムシフトの欄の共通の入口。
 *   watch の値 = programStats の正の値 → 無ければスナップショットに相乗りした officialXxxPointsWatch。
 *   NDGR の値 = officialXxxPointsNdgr → 無ければ古いスナップショットの名前 officialXxxPoints(帯の digest が見ていた控え)。
 * @param {Record<string, unknown>|null|undefined} snapshot
 * @param {{ adPoints?: unknown, giftPoints?: unknown }|null} [programStats]
 * @returns {{ adPoints: number|null, giftPoints: number|null }}
 */
export function resolveSnapshotOfficialPoints(snapshot, programStats = null) {
  const snap = snapshot && typeof snapshot === 'object' ? snapshot : {};
  /** @param {'adPoints'|'giftPoints'} key @param {string} watchKey @param {string} ndgrKey @param {string} legacyKey */
  const one = (key, watchKey, ndgrKey, legacyKey) =>
    resolveOfficialPoints({
      domValue: positiveNumOrNull(programStats?.[key]) ?? snap[watchKey],
      ndgrValue: nonNegNumOrNull(snap[ndgrKey]) ?? snap[legacyKey]
    });
  return {
    adPoints: one('adPoints', 'officialAdPointsWatch', 'officialAdPointsNdgr', 'officialAdPoints'),
    giftPoints: one('giftPoints', 'officialGiftPointsWatch', 'officialGiftPointsNdgr', 'officialGiftPoints')
  };
}
