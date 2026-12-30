/**
 * 会場の「鏡優先+同型フォールバック」供給(純関数)。①POP が実 paint した5段 buckets の鏡
 * (KEY_LANE_MIRROR = laneMirror.js の LaneMirrorSnapshot)を会場の正本に昇格させる。
 *
 * 設計正本: memory/reference_pop_venue_parity_SYNTHESIS.md §B/§C-1。
 *   - P層: 鏡の5段をそのままの順序で描く(集合も順序も①と同一)。
 *   - T層: ①が cap で切った残り(鏡に居ない集計候補)を各段の末尾へ継ぎ足す(会場=全員500の方針)。
 *   - X層: 鏡にまだ居ない直近発言者は fallback 側の即着席がそのまま尾に出る(60秒で鏡と同化)。
 *   - preCount/preHasGift/preGiftCount は集計候補から join(L7: 落とすとVIP光らせが死ぬ・v0.1.734の轍)。
 *
 * DOM/chrome 非依存=単体テスト可能。venueBar.js が snap/candidates/seats を渡す。
 */

import { mirrorPlatformId } from './laneMirror.js';
import { speechEvidenceFromCandidate, speechEvidenceFromMirrorCell } from './speechEvidence.js';
import {
  VENUE_LANE_MIRROR_SOFT_WINDOW_MS,
  VENUE_LANE_MIRROR_HARD_WINDOW_MS
} from './venueLaneParity.js';

/** @typedef {import('./laneMirror.js').LaneMirrorSnapshot} LaneMirrorSnapshot */

const TIERS = /** @type {const} */ (['link', 'gift', 'ad', 'konta', 'tanu']);
const TIER_PROFILE = { link: 3, gift: 3, ad: 3, konta: 2, tanu: 1 };

/** @param {unknown} u @returns {boolean} */
function isHttpUrl(u) {
  return /^https?:\/\//i.test(String(u || '').trim());
}

/**
 * 鏡が会場の正本として使えるか(mode 判定)。
 * @param {Partial<LaneMirrorSnapshot>|null|undefined} snap
 * @param {string} liveId 現配信
 * @param {number} nowMs 壁時計(Date.now)。snap.capturedAt も壁時計(publishLaneMirror が Date.now で刻印)。
 * 年齢は二段窓で見る(venue-avatar-stale-mirror-DESIGN.md §C-根治2):
 *   - SOFT(180s)以内       : usable=true。
 *   - SOFT超〜HARD(15分)以内: reason='stale'。呼び出し側(venueBar.js の staleButUsable)が
 *                             鏡を使い続ける=C2のちらつき防止(v0.1.1136)を維持する。
 *   - HARD超               : reason='staleHard'。popup実質不在とみなし fallback へ降格させ、
 *                             その間に来た新規参加者を段に出す。
 * ヒステリシスは不要(鏡が更新されない限り年齢は単調増加なので境界の往復が構造的に起きない)。
 *
 * @returns {{ usable: boolean, reason: ''|'absent'|'liveIdMismatch'|'stale'|'staleHard'|'empty' }}
 */
export function isLaneMirrorUsableForVenue(snap, liveId, nowMs) {
  if (!snap || typeof snap !== 'object') return { usable: false, reason: 'absent' };
  const snapLive = String(snap.liveId || '').trim().toLowerCase();
  const cur = String(liveId || '').trim().toLowerCase();
  if (!snapLive || !cur || snapLive !== cur) return { usable: false, reason: 'liveIdMismatch' };
  const capturedAt = Number(snap.capturedAt) || 0;
  const now = Number(nowMs) || 0;
  if (capturedAt <= 0) return { usable: false, reason: 'staleHard' };
  const ageMs = now - capturedAt;
  if (ageMs > VENUE_LANE_MIRROR_HARD_WINDOW_MS) {
    return { usable: false, reason: 'staleHard' };
  }
  if (ageMs > VENUE_LANE_MIRROR_SOFT_WINDOW_MS) {
    return { usable: false, reason: 'stale' };
  }
  const total = TIERS.reduce(
    (a, t) => a + (Array.isArray(/** @type {any} */ (snap)[t]) ? /** @type {any} */ (snap)[t].length : 0),
    0
  );
  if (total <= 0) return { usable: false, reason: 'empty' };
  return { usable: true, reason: '' };
}

/**
 * 会場が鏡を【採用してよいか】(2026-10-09)。現配信の鏡だけを採用する。
 *   旧グローバルキー(KEY_LANE_MIRROR)は他配信の①も書く(最後の書き手が勝つ)ため、
 *   2配信を同時に記録していると、通知で届いた【別配信の鏡】が良い鏡を上書きし、
 *   isLaneMirrorUsableForVenue が liveIdMismatch で弾く→会場が fallback へ降格して
 *   りんく/ギフト/広告段が空になり、次の自配信の鏡で戻る=「会場が出たり消えたりする」。
 *   弾いても失うものは無い(別配信の鏡は usable で必ず弾かれる)。
 * @param {Partial<LaneMirrorSnapshot>|null|undefined} snap
 * @param {string} liveId 現配信
 * @returns {boolean}
 */
export function shouldAdoptLaneMirrorForVenue(snap, liveId) {
  if (!snap || typeof snap !== 'object') return false;
  const snapLive = String(snap.liveId || '').trim().toLowerCase();
  const cur = String(liveId || '').trim().toLowerCase();
  return Boolean(snapLive && cur && snapLive === cur);
}

/** @param {Partial<LaneMirrorSnapshot>|null|undefined} snap @returns {number} 5段のセル総数 */
export function countLaneMirrorCells(snap) {
  if (!snap || typeof snap !== 'object') return 0;
  const s = /** @type {any} */ (snap);
  return TIERS.reduce((a, t) => a + (Array.isArray(s[t]) ? s[t].length : 0), 0);
}

/**
 * 会場が鏡を【採用してよいか】の縮小ガード付き版(2026-10-13・ユーザー確定「増えるのはいい・途中で減るのはだめ」)。
 *   同一配信で、いま描いている鏡より【セル総数が少ない】鏡が来ても採らない(直近の良い鏡を保持)。
 *   ★古い大きい鏡を居座らせない: 保持中の鏡が HARD 窓(15分)を超えて古ければ縮小でも採る
 *   (その鏡は isLaneMirrorUsableForVenue が staleHard で降格させるため、居座っても fallback に落ちるだけ)。
 *   配信が替われば liveId が違うので current は比較対象外=採用(shouldAdoptLaneMirrorForVenue が先に通る)。
 * @param {Partial<LaneMirrorSnapshot>|null|undefined} current いま保持している鏡
 * @param {Partial<LaneMirrorSnapshot>|null|undefined} incoming 新着の鏡
 * @param {string} liveId 現配信
 * @param {number} nowMs
 * @returns {{ adopt: boolean, shrunk: boolean, from: number, to: number }}
 */
export function decideVenueMirrorAdoption(current, incoming, liveId, nowMs) {
  const from = countLaneMirrorCells(current);
  const to = countLaneMirrorCells(incoming);
  if (!shouldAdoptLaneMirrorForVenue(incoming, liveId)) return { adopt: false, shrunk: false, from, to };
  const sameLive =
    current &&
    String(current.liveId || '').trim().toLowerCase() === String(liveId || '').trim().toLowerCase();
  if (!sameLive || to >= from) return { adopt: true, shrunk: false, from, to };
  const heldAt = Number(current.capturedAt) || 0;
  const heldAge = (Number(nowMs) || 0) - heldAt;
  if (heldAt <= 0 || heldAge > VENUE_LANE_MIRROR_HARD_WINDOW_MS) return { adopt: true, shrunk: true, from, to };
  return { adopt: false, shrunk: true, from, to };
}

/**
 * 鏡セル→buildVenueSeating が食える行(P層)。uid のあるセルだけが席を持てる(uid無しの広告主
 * セル等は席に座らず、compose 側で lane に直接出る)。同一 uid の重複(link と gift の両在籍等)は
 * 先勝ちで1席に畳む。preCount 系は候補集計から join(L7)。
 *
 * @param {Partial<LaneMirrorSnapshot>|null|undefined} snap
 * @param {ReadonlyMap<string, { commentCount?: unknown, giftCount?: unknown, _laneSortAt?: unknown }>} candidatesByUid
 *   userLaneCandidatesFromStorage 由来の候補(userId→候補)。
 * @returns {Array<{userId: string, name: string, avatar: string, text: string, capturedAt: number, preCount: number, preHasGift: boolean, preGiftCount: number}>}
 */
export function venueRowsFromLaneMirror(snap, candidatesByUid) {
  const s = /** @type {any} */ (snap && typeof snap === 'object' ? snap : {});
  const byUid = candidatesByUid instanceof Map ? candidatesByUid : new Map();
  /** @type {Set<string>} */
  const seen = new Set();
  const out = [];
  const fallbackAt = Math.max(0, Number(s.capturedAt) || 0);
  for (const tier of TIERS) {
    const arr = Array.isArray(s[tier]) ? s[tier] : [];
    for (const cell of arr) {
      const uid = String(cell?.userId || '').trim();
      if (!uid || seen.has(uid)) continue;
      seen.add(uid);
      const cand = /** @type {any} */ (byUid.get(uid) || null);
      const giftCount = Math.max(0, Math.floor(Number(cand?.giftCount) || 0));
      out.push({
        userId: uid,
        name: String(cell?.title || '').trim(),
        // displaySrc は http 実サムネのときだけ avatar として引き継ぐ(identicon データURL等は
        //   会場側の生成に任せる=enrich 関所とも整合)。
        avatar: isHttpUrl(cell?.displaySrc) ? String(cell.displaySrc).trim() : '',
        text: '',
        // v0.1.1220: ホバーカードの直近発言。会場は鏡が使えるとき鏡を優先するので、
        //   ここを通さないと候補側に足しても届かない(v0.1.1218/1219 で2回踏んだ)。
        recentTexts: Array.isArray(cell?.recentTexts) ? cell.recentTexts.slice() : [],
        capturedAt: Math.max(0, Number(cand?._laneSortAt) || 0) || fallbackAt,
        preCount: Math.max(1, Math.floor(Number(cand?.commentCount) || 0) || 1),
        preHasGift: giftCount > 0,
        preGiftCount: giftCount,
        // 2026-10-16(発言の証拠): 候補があれば候補の実数、無ければ鏡セルの stats.c と本文だけ(★鏡の発行時刻から発言時刻を作らない)。
        speech: cand ? speechEvidenceFromCandidate(cand) : speechEvidenceFromMirrorCell(cell)
      });
    }
  }
  return out;
}

/**
 * 段割当の合成 v3(2026-07-14 会場独自受け皿の撤去): P層=鏡の順序そのままの5段【のみ】を buckets に返す。
 *   T/X層(鏡外=①のcap外+直近発言者)は会場独自の受け皿を持たず、単に描かない
 *   (①に載った瞬間、次の鏡publishで会場にも現れる)。これで「5つの段=鏡=①の実paint」が
 *   集合・順序・件数まで厳密同一になる。
 *
 * @param {{
 *   mirrorBuckets: { link: any[], gift: any[], ad: any[], konta: any[], tanu: any[] },
 *   seatIndexByUid: ReadonlyMap<string, number>
 * }} input
 *   - mirrorBuckets: restoreLaneMirrorBuckets(snap) の出力({displaySrc,title,meta,entry})。
 * @returns {{ buckets: { link: any[], gift: any[], ad: any[], konta: any[], tanu: any[] } }}
 */
export function composeVenueLaneBuckets(input) {
  const inp = /** @type {any} */ (input && typeof input === 'object' ? input : {});
  const mirror = inp.mirrorBuckets && typeof inp.mirrorBuckets === 'object' ? inp.mirrorBuckets : {};
  const seatIndexByUid = inp.seatIndexByUid instanceof Map ? inp.seatIndexByUid : new Map();

  /** @type {Record<string, any[]>} */
  const out = {};
  for (const tier of TIERS) {
    const rows = [];
    const arr = Array.isArray(mirror[tier]) ? mirror[tier] : [];
    for (let i = 0; i < arr.length; i += 1) {
      const cell = arr[i] || {};
      const uid = String(cell?.entry?.userId || '').trim();
      const seatIdxRaw = uid && seatIndexByUid.has(uid) ? Number(seatIndexByUid.get(uid)) : -1;
      const extId = mirrorPlatformId(cell?.entry, uid);
      rows.push({
        entryIndex: i,
        profileTier: TIER_PROFILE[tier] || 1,
        thumbScore: isHttpUrl(cell?.displaySrc) ? 2 : 0,
        displaySrc: String(cell?.displaySrc || ''),
        title: String(cell?.title || ''),
        entry: extId ? { userId: uid, ytChannelId: extId } : { userId: uid },
        meta: {
          idLine: String(cell?.meta?.idLine || ''),
          nameLine: String(cell?.meta?.nameLine || '')
        },
        // 席が無い(uid無し/席未割当)アイテムは -1 = wrapTileEl が素通し(席ラップしない)。
        // v0.1.1562: タイル 3 行目の値。個別列挙で作り直す型なので明示的に引き継ぐ(落とすと会場だけ黙って消える)。
        ...(cell?.stats ? { stats: cell.stats } : {}),
        ...(cell?.pulse ? { pulse: cell.pulse } : {}),
        // 2026-10-12: 発言(ホバーカードの「セリフ」)。同上=個別列挙で作り直すので明示的に引き継ぐ。
        ...(Array.isArray(cell?.recentTexts) && cell.recentTexts.length ? { recentTexts: cell.recentTexts.slice() } : {}),
        _venueSeatIndex: Number.isInteger(seatIdxRaw) && seatIdxRaw >= 0 ? seatIdxRaw : -1,
        _venueIsVip: isHttpUrl(cell?.displaySrc),
        _venueMirror: true
      });
    }
    out[tier] = rows;
  }
  return /** @type {any} */ ({ buckets: out });
}

/**
 * visibleSeats(席エントリ)から uid→seatIndex の索引を作る。
 *
 * ★join の契約(venue-exact-parity-SPEC-2026-08-07 §5-2・成文化 v0.1.1284):
 *   【鏡セルが席を得る条件は uid 一致のみ】。uid が無い/名前でしか同定できないセルは
 *   席と結びつかず `_venueSeatIndex = -1` の生タイルとして段に直接出る=これは【正常】。
 *   その件数は会場の診断1行に `席なしN` として出る(黙って消えるわけではない)。
 *
 * ★なぜ uid だけなのか(席資格 venueParticipantKey は uid→名前の2段なのに、ここは非対称):
 *   照合鍵のアルファベットが3種あるため。席の第2鍵は `n:${roster生name}`、パリティ鍵の
 *   第2鍵は `c:${idLine}|${title}`、鏡セルの title は表示名(enrich後)。名前正規化の差で
 *   【別人ラップ】(席の乗っ取り)が起きると、「同じ人=同じ席」の安定契約(venueSeats.js:25)が
 *   壊れ、席の顔が入れ替わるちらつきとして現れる。
 *   ★席は会場独自の【装飾レイヤ】で①に対応物が無く、完全一致の判定対象は段タイルのみ。
 *     装飾のために顔ぶれの安定を賭けるのは割に合わない。
 *   → name-join への拡張は identity 一元化([[user-identity-unification-design-2026-07-17]])の
 *     縄張りとして Phase 3 で裁定する。ここで場当たりに広げないこと。
 *
 * @param {ReadonlyArray<{ seatIndex?: unknown, participant?: { userId?: unknown } }>} visibleSeats
 * @returns {Map<string, number>}
 */
export function venueSeatIndexByUid(visibleSeats) {
  /** @type {Map<string, number>} */
  const map = new Map();
  const list = Array.isArray(visibleSeats) ? visibleSeats : [];
  for (const entry of list) {
    const uid = String(entry?.participant?.userId || '').trim();
    if (!uid || map.has(uid)) continue;
    const idx = Math.floor(Number(entry?.seatIndex));
    if (Number.isInteger(idx) && idx >= 0) map.set(uid, idx);
  }
  return map;
}

/**
 * 見出しの人数に入る席のうち、鏡のどの段にもいない人がいるか。人数ではなく人で比べる(同じ人数で顔ぶれが違うことがある)。
 * @param {any} snap 鏡
 * @param {Array<{ participant?: any }>} visibleSeats
 * @returns {boolean}
 */
export function laneMirrorMissesSeats(snap, visibleSeats) {
  const inMirror = new Set(['link', 'gift', 'ad', 'konta', 'tanu']
    .flatMap((tier) => (Array.isArray(snap?.[tier]) ? snap[tier] : []))
    .map((cell) => String(cell?.userId || '').trim()));
  return visibleSeats.some((seat) => {
    const uid = String(seat?.participant?.userId || '').trim();
    return uid !== '' && !inMirror.has(uid);
  });
}

/**
 * 横の欄を閉じたあとに来た人を、鏡の段の末尾へ足す。
 *   鏡は横の欄を閉じると止まるので、足さないと、それ以後に来た人が最大15分(HARD 窓)どの段にも出ない。
 *   鏡にいる人の段と順番は動かさない。発言者の3段は、鏡のどれかの段にいれば足さない(同じ人が2つの段に出ない)。
 *
 * @typedef {{ link: any[], gift: any[], ad: any[], konta: any[], tanu: any[] }} LaneBuckets
 * @param {LaneBuckets} mirror composeVenueLaneBuckets の buckets
 * @param {LaneBuckets} own 会場が自分の記録から組んだ段(composeVenueFallbackLaneBuckets)
 * @returns {LaneBuckets}
 */
export function appendLateLaneItems(mirror, own) {
  const keyOf = (/** @type {any} */ it) => String(it?.entry?.userId || '').trim() || String(it?.title || '').trim();
  const speakers = new Set([...mirror.link, ...mirror.konta, ...mirror.tanu].map(keyOf));
  const late = (/** @type {any[]} */ items, /** @type {Set<string>} */ seen) => items.filter((it) => !seen.has(keyOf(it)));
  return {
    link: [...mirror.link, ...late(own.link, speakers)],
    gift: [...mirror.gift, ...late(own.gift, new Set(mirror.gift.map(keyOf)))],
    ad: [...mirror.ad, ...late(own.ad, new Set(mirror.ad.map(keyOf)))],
    konta: [...mirror.konta, ...late(own.konta, speakers)],
    tanu: [...mirror.tanu, ...late(own.tanu, speakers)]
  };
}
