// venueSpeech.js
// v0.1.711: ライブ会場モードの「発言→吹き出し」純関数。
//
// 設計正本: memory/reference_venue_fullscreen_meeting.md(PR4)。
//   会場のひな壇アバター(誰がいるか=venueSeats の集計)とは別の概念で、こちらは
//   「いま誰が何を言ったか」をリアルタイムに拾って、その発言者のアバターの上に吹き出しを
//   ポップさせるためのイベント抽出を担う。
//
// 最重要(会議で確定): **初回フラッシュ防止**。会場を開いた時点で既にある過去ログを一斉に
//   吹き出すと画面が埋まる事故になる。初回は何も出さず「最後に見たコメント」を基準として覚え、
//   以後その基準より新しいコメントだけを吹き出す。
//
// このファイルは抽出ロジックだけ(DOM/storage/chrome.* 非依存・テスト可能・Web/OBS版で共用)。

import { bubbleEmotePlan } from './platform/streamEmotes.js';

/**
 * 行に付いた絵文字と、覚えてある名前→画像を合わせる。
 * 記録から emotes を落としたあとも、同じ名前は文字に戻さない。
 * @param {unknown} rowEmotes
 * @param {string} text
 * @param {unknown} dict
 */
function emotesForSpeech(rowEmotes, text, dict) {
  const list = Array.isArray(rowEmotes) ? [...rowEmotes] : [];
  if (!dict || typeof dict !== 'object') return list;
  const have = new Set(list.map((e) => String(e && typeof e === 'object' ? /** @type {{ name?: unknown }} */ (e).name || '' : '')));
  for (const [name, url] of Object.entries(/** @type {Record<string, unknown>} */ (dict))) {
    if (!name || have.has(name) || typeof url !== 'string' || !url) continue;
    if (!text.includes(name)) continue;
    have.add(name);
    list.push({ name, url });
  }
  return list;
}

/**
 * コメント行の一意キー(時系列で単調増加するもの優先)。commentNo があればそれ、
 * 無ければ id、無ければ userId+text+capturedAt の合成。venueSeats の normalizeComeviewRow と同思想。
 *
 * @param {Record<string, unknown>} row
 * @returns {string}
 */
export function venueSpeechKey(row) {
  if (!row || typeof row !== 'object') return '';
  const no = row.commentNo ?? row.no;
  if (no != null && String(no).trim()) return `no:${String(no).trim()}`;
  if (row.id != null && String(row.id).trim()) return `id:${String(row.id).trim()}`;
  const uid = String(row.userId ?? '').trim();
  const text = String(row.text ?? '').trim();
  const cap = row.capturedAt != null ? String(row.capturedAt) : '';
  return `c:${uid}:${text}:${cap}`;
}

/**
 * 発言者の会場席キー。venueParticipantKey と同じ規約(userId 優先・無ければ name)。
 * 吹き出しを「どのアバターの上に出すか」を席キーで照合するため、venueSeats の seatByKey と一致させる。
 *
 * @param {{ userId?: string, name?: string }} row
 * @returns {string}
 */
export function venueSpeakerKey(row) {
  const uid = String(row?.userId ?? '').trim();
  if (uid) return `u:${uid}`;
  const name = String(row?.name ?? '').trim();
  return name ? `n:${name}` : '';
}

/**
 * v0.1.752 リアルタイム吹き出しの安全フィルタ: ライブ経路(persistCommentRows の in-memory tap)
 * で会場へ流す行を「commentNo を持つ行だけ」に絞る純関数。
 *
 * 設計(クロスソース二重吹き出し防止): 同じコメントは後から storage 経路(pollSpeech)でも届く。
 *   両経路で venueSpeechKey が一致しないと2度吹き出す。commentNo を持つ行は両経路とも
 *   `no:<commentNo>` で一致し、共有する speechState.seenKeys で2度目が弾かれる(=1回だけ)。
 *   commentNo を持たない行(DOM harvest で no 未取得等)は合成キー(c:uid:text:cap)になり、
 *   後から storage 側が commentNo を得ると `no:` 形に化けてキーがずれ二重吹き出しになりうる。
 *   それを避けるため、ライブ経路は commentNo 確定行だけに限定し、未確定行は従来どおり storage
 *   経路に委ねる(リアルタイムの主役 NDGR_FORWARD は commentNo を必ず持つので体感は損なわない)。
 *
 * @param {ReadonlyArray<Record<string, unknown>>} rows
 * @returns {Array<Record<string, unknown>>} commentNo(または no エイリアス)を持つ行だけ
 */
export function liveFeedSpeechRows(rows) {
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const no = r.commentNo ?? r.no;
    if (no == null) continue;
    if (!String(no).trim()) continue;
    out.push(r);
  }
  return out;
}

/** 開いてからこの間は、書かれた時刻の分からない行を「開く前のコメント」とみなす(過去分は何束かに分かれて届く)。 */
const OPEN_SETTLE_MS = 8_000;
/** 書かれた時刻だけで「開く前」と決めてよい間。PC の時計がずれていても、読まない時間はここまで。 */
const OPEN_CLOCK_MS = 60_000;
/** 開いた時刻より、この分だけ前に書かれたものまでは新しいコメントとして扱う。 */
const OPEN_SLACK_MS = 5_000;

/**
 * 会場が読み始める前に書かれたコメントか。
 *   ニコ生は開いたあとも過去のコメントが何束かに分かれて届き、番号の差だけでは新着と見分けられない。
 * @param {Record<string, unknown>} row
 * @param {{ now: number, primedAt: number, openNo: number }} open openNo=開いた直後に届いた中で一番大きい番号
 */
function isWrittenBeforeOpen(row, { now, primedAt, openNo }) {
  if (!(now > 0 && primedAt > 0)) return false;
  const n = Number(row.commentNo ?? row.no);
  const knownNo = n > 0 && n <= openNo;
  const writtenAt = Number(row.capturedAt);
  if (writtenAt > 0) return writtenAt < primedAt - OPEN_SLACK_MS && (knownNo || now - primedAt < OPEN_CLOCK_MS);
  return knownNo || now - primedAt < OPEN_SETTLE_MS;
}

/**
 * 新着発言を抽出する純関数。
 *
 * @param {ReadonlyArray<Record<string, unknown>>} rows ライブ新着コメント(昇順=古い→新しい想定)
 * @param {{ seenKeys?: Set<string>|null, primed?: boolean, hiNo?: number, primedAt?: number, openNo?: number }} state
 *   hiNo=これまでに見た最大の commentNo(過去のコメントを見分ける基準・無ければ 0)
 *   seenKeys=既に処理済みのコメントキー集合 / primed=初回シード済みか(false なら初回=吹き出さない)
 * @param {{ maxEmit?: number, primeEmit?: number, oldNoGap?: number, now?: number, emoteDict?: Record<string, string> }} [opts] now=今の時刻(渡すと、開く前に書かれたコメントを2束目以降も新着にしない)/ maxEmit=1回の抽出で返す最大件数(同時多発の洪水を防ぐ・既定8)/ primeEmit=初回に出す直近件数(既定0=初回無音)。emoteDict=覚えた絵文字(名前を文字に戻さない)
 * @returns {{
 *   speeches: Array<{ key: string, speakerKey: string, userId: string, channelId: string, login: string, name: string, text: string, voiceText: string, segments: unknown, capturedAt: number }>,
 *   seenKeys: Set<string>,
 *   primed: boolean,
 *   freshCount?: number,
 *   hiNo?: number,
 *   primedAt?: number,
 *   openNo?: number,
 *   skippedOld?: number
 * }}
 *   oldNoGap>0 のとき、最大の commentNo よりこれ以上小さい番号の行は「過去のコメント」として
 *   既読にだけして吹き出さない(skippedOld に数える)。0/未指定は従来どおり(判定しない)。
 *   speeches=新着発言(初回や該当なしは空)。seenKeys/primed=次回呼び出しに渡す更新後の状態。
 */
export function pickNewVenueSpeech(rows, state = {}, opts = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const maxEmit =
    Number.isFinite(opts.maxEmit) && opts.maxEmit > 0 ? Math.floor(opts.maxEmit) : 8;
  // primeEmit: 初回(会場を開いた瞬間)に出す「直近 N 件」。0 なら従来どおり初回は無音。
  //   過疎番組でも開いた瞬間に最近の発言が数個ポンと出て「会場が喋ってる」感を出す。
  //   過去ログ全部が一斉に飛ぶ事故は防ぐ(直近 N 件だけ)。
  const primeEmit =
    Number.isFinite(opts.primeEmit) && opts.primeEmit > 0 ? Math.floor(opts.primeEmit) : 0;
  const seen = state.seenKeys instanceof Set ? new Set(state.seenKeys) : new Set();
  const wasPrimed = state.primed === true;
  // v0.1.1914: 過去のコメントの見分け。過去ログ取り込み(backfill)の行も新着と同じ経路で届き、
  //   何十分も前のコメントが24件ずつ一気に吹き出していた(りんく実機・計器 venueBubbleBurst)。
  //   commentNo は配信全体の通し番号なので、今までの最大(この束の分も含む)より oldNoGap 以上
  //   小さい番号は「今しゃべったコメントではない」=既読にだけする。番号の無い行は対象外。
  const oldNoGap =
    Number.isFinite(opts.oldNoGap) && Number(opts.oldNoGap) > 0 ? Math.floor(Number(opts.oldNoGap)) : 0;
  let hiNo = Number.isFinite(Number(state.hiNo)) && Number(state.hiNo) > 0 ? Math.floor(Number(state.hiNo)) : 0;
  for (const r of list) {
    const n = Number(r?.commentNo ?? r?.no);
    if (Number.isFinite(n) && n > hiNo) hiNo = Math.floor(n);
  }
  const now = Number(opts.now) || 0;
  const primedAt = wasPrimed ? Number(state.primedAt) || 0 : now;
  const openNo = now - primedAt < OPEN_SETTLE_MS ? hiNo : Number(state.openNo) || 0;
  /** @param {Record<string, unknown>} r */
  const isOldRow = (r) => {
    // 配信の最初からさかのぼって読み足した過去分(他サービス・skipVoice)は番号が新しくても「今しゃべった」ではない
    if (r?.skipVoice === true) return true;
    if (oldNoGap <= 0 || hiNo <= 0) return false;
    const n = Number(r?.commentNo ?? r?.no);
    return Number.isFinite(n) && n > 0 && n < hiNo - oldNoGap;
  };
  let skippedOld = 0;

  // text のある行だけを発言とみなす(システム行/空行は吹き出さない)。
  const speakable = [];
  for (const r of list) {
    if (!r || typeof r !== 'object') continue;
    const text = String(r.text ?? '').trim();
    if (!text) continue;
    const key = venueSpeechKey(r);
    if (!key) continue;
    // v0.1.2372: 2回目以降は既読の行の絵文字解析を省く(後段の fresh 抽出で必ず捨てられるため結果は同じ)。
    //   毎回の取り込みで束の全行(数百件)に emotesForSpeech(辞書全体×includes)を回し、YouTube 会場の固まりに効いていた。
    if (wasPrimed && seen.has(key)) continue;
    const plan = bubbleEmotePlan(text, emotesForSpeech(r.emotes, text, opts.emoteDict));
    if (plan.drop) {
      seen.add(key);
      continue;
    }
    speakable.push({
      row: r,
      key,
      text: plan.text,
      voiceText: plan.voiceText,
      segments: plan.segments
    });
  }

  // 初回(未シード): 既存キーは「既知」として覚える。ただし直近 primeEmit 件だけは
  //   seen に入れず後続の fresh 抽出に回して吹き出す(過疎番組の寂しさ対策)。
  let primeSet = null;
  if (!wasPrimed) {
    // 開いた瞬間の「直近 N 件」も過去の番号は選ばない(過去ログが末尾に付いた束で古い発言を出さない)。
    const primeable = speakable.filter((s) => !isOldRow(s.row));
    primeSet = new Set(
      primeable.slice(Math.max(0, primeable.length - primeEmit)).map((s) => s.key)
    );
    for (const s of speakable) {
      if (primeSet.has(s.key)) continue; // 直近 N 件は seen に入れない(吹き出す)
      seen.add(s.key);
    }
    if (primeEmit <= 0) {
      return { speeches: [], seenKeys: seen, primed: true, freshCount: 0, hiNo, primedAt, openNo, skippedOld: 0 };
    }
  }

  // 2回目以降(or 初回の直近 N 件): まだ見ていないキーだけを新着として返す。
  /** @type {Array<{ key: string, speakerKey: string, userId: string, channelId: string, login: string, name: string, text: string, voiceText: string, segments: unknown, capturedAt: number }>} */
  const fresh = [];
  for (const s of speakable) {
    if (seen.has(s.key)) continue;
    seen.add(s.key);
    if (isOldRow(s.row) || (wasPrimed && isWrittenBeforeOpen(s.row, { now, primedAt, openNo }))) { skippedOld += 1; continue; }
    const speakerKey = venueSpeakerKey(s.row);
    if (!speakerKey) continue; // 席に紐付けられない発言者(無名・匿名)は吹き出さない
    fresh.push({
      key: s.key,
      speakerKey,
      userId: String(s.row.userId ?? '').trim(),
      channelId: String(s.row.channelId || s.row.ytChannelId || '').trim(),
      login: String(s.row.login ?? '').trim(),
      name: String(s.row.name ?? '').trim(),
      text: s.text,
      voiceText: s.voiceText,
      segments: s.segments,
      // 2026-10-22計器(P1): 受信時刻。読み上げの「受信→キュー」の遅れを測るために渡す(0=不明)。
      capturedAt: Number(s.row.capturedAt) > 0 ? Number(s.row.capturedAt) : 0
    });
  }

  // 同時多発の洪水を防ぐため、最新側 maxEmit 件だけ返す(古い取りこぼしは許容=吹き出しは速報性優先)。
  const speeches = fresh.length > maxEmit ? fresh.slice(fresh.length - maxEmit) : fresh;

  // seenKeys が無限に増えないよう、適度に刈る(直近の十分な数だけ保持)。
  //   番号の差で「過去」と分かる行は覚えなくてよい。過去分が数千件届いたとき、読んだばかりのコメントを押し出さないため先に外す。
  const SEEN_CAP = 4000;
  if (seen.size > SEEN_CAP) {
    const arr = Array.from(seen).filter((key) => !(oldNoGap > 0 && key.startsWith('no:') && Number(key.slice(3)) < hiNo - oldNoGap));
    return {
      speeches,
      seenKeys: new Set(arr.slice(-SEEN_CAP)),
      primed: true,
      freshCount: fresh.length,
      hiNo,
      primedAt,
      openNo,
      skippedOld
    };
  }
  // freshCount: maxEmit で切る前の新着数(計器 venueBubbleBurst 用・挙動には使わない)。
  return { speeches, seenKeys: seen, primed: true, freshCount: fresh.length, hiNo, primedAt, openNo, skippedOld };
}

/**
 * 新着発言者を会場行(venueSeats の入力)へマージする純関数。
 *
 * ユーザー方針(2026-06-13)「しゃべった人を席に出して吹かせる」: ニコ生実況は新着が匿名/新規
 *   ばかりで、全期間集計の常連20席はめったにしゃべらない=吹き出しが出ない。そこで新着発言者を
 *   「いましゃべった人」として会場行に足し、最終発言時刻を now にすることで buildVenueSeating の
 *   lastAt 優先ロジックが自動的に上位席へ出す。これで会場が常にしゃべって生きて見える。
 *
 * 同一 userId が既に baseRows に居れば lastAt(capturedAt)を now に更新するだけ(重複行を作らない)。
 * 名前のある発言者はアリーナ席、名前の無い匿名は観客のまま(venueParticipantKey の規約に従う)。
 *
 * @param {ReadonlyArray<{userId?: string, name?: string, avatar?: string, capturedAt?: number, [k: string]: any}>} baseRows
 * @param {ReadonlyArray<{userId?: string, name?: string, text?: string}>} speeches pickNewVenueSpeech の speeches
 * @param {number} nowMs 現在時刻(発言を最新に並べるため)
 * @returns {Array<{userId: string, name: string, avatar: string, text: string, capturedAt: number, [k: string]: any}>}
 */
export function mergeSpeakersIntoVenueRows(baseRows, speeches, nowMs) {
  const base = Array.isArray(baseRows) ? baseRows : [];
  const talks = Array.isArray(speeches) ? speeches : [];
  const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : 0;

  /** @type {Map<string, {userId: string, name: string, avatar: string, text: string, capturedAt: number, [k: string]: any}>} */
  const byUid = new Map();
  const out = [];
  for (const r of base) {
    if (!r || typeof r !== 'object') continue;
    const uid = String(r.userId ?? '').trim();
    /*
     * ★v0.1.1641: 既存行は【全フィールドを引き継ぐ】(spread)。以前は 5 項目だけで作り直していたため、発言が1件届くたびに
     *   全員の speech(発言の証拠)・recentTexts(本文)・preCount・preHasGift・preGiftCount が消え、ホバーカードが次の集計
     *   (最長30秒)まで『会場に居る』だけに崩れた。『個別列挙で作り直すと項目が黙って落ちる』型の再発防止。
     *   正規化する 5 項目だけを上書きする(新しい項目が増えても自動で通る)。
     */
    const row = {
      ...r,
      userId: uid,
      name: String(r.name ?? '').trim(),
      avatar: String(r.avatar ?? '').trim(),
      text: String(r.text ?? ''),
      capturedAt: Number.isFinite(Number(r.capturedAt)) ? Number(r.capturedAt) : 0
    };
    out.push(row);
    if (uid) byUid.set(uid, row);
  }

  for (const sp of talks) {
    if (!sp || typeof sp !== 'object') continue;
    const uid = String(sp.userId ?? '').trim();
    const name = String(sp.name ?? '').trim();
    if (!uid && !name) continue;
    const existing = uid ? byUid.get(uid) : null;
    if (existing) {
      // 既に会場に居る人がしゃべった→最終発言を now に更新(上位席へ繰り上がる)。
      existing.capturedAt = now;
      if (name && !existing.name) existing.name = name;
    } else {
      // 会場に居ない人がしゃべった→新規に席へ(now で最優先)。
      const row = { userId: uid, name, avatar: '', text: '', capturedAt: now };
      out.push(row);
      if (uid) byUid.set(uid, row);
    }
  }
  return out;
}
