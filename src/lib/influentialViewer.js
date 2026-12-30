/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】影響力のしきい値、人数の短い表示、24時間の控え、混雑時の見送り、読み上げの既定
 * 【この箱に入らないもの】fetch / storage / chrome.* / DOM
 * 【書けるstorageキー】なし(キー名の定数だけ。読み書きは拡張側)
 * 【正本宣言】人数が取れない人は印を出さない。数は作らない。
 *
 * influentialViewer.js — 影響力のある視聴者の印。しきい値と表示の正本はここだけ。
 */

export const INFLUENCE_MIN_FOLLOWERS = 5000;
export const INFLUENCE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** 読み直しが済むまで、前に読んだ人数を出しておく長さ。24時間で消すと、毎日同じ時刻の配信の途中や翌日のレポートで数字が消える。 */
export const INFLUENCE_SHOW_MS = 30 * INFLUENCE_CACHE_TTL_MS;
export const INFLUENCE_HIGHLIGHT_MS = 5000;
export const INFLUENCE_CACHE_MAX = 4000;
export const INFLUENCE_CACHE_KEY = 'nls_influence_v1';
/**
 * 最近足した人だけの小さい控え。storage は書いた鍵の前と後の全文を全部の画面とタブへ配るので、
 *   1人足すたびに数千人の控えを書かず、先にここへ足して、あとでまとめて移す(influenceCacheOwner.js)。
 */
export const INFLUENCE_NEW_KEY = 'nls_influence_new_v1';
/** 控えを読むときに storage から取る鍵。読んだ物は influenceMapFromBag で1つにする。 */
export const INFLUENCE_CACHE_KEYS = Object.freeze([INFLUENCE_CACHE_KEY, INFLUENCE_NEW_KEY]);
export const INFLUENCE_ANNOUNCE_KEY = 'nls_influence_announce';

const COUNT_MAX = 2_000_000_000;
export const INFLUENCE_PLATFORM_CODES = Object.freeze(['nico', 'yt', 'tw', 'ww', 'sr', 'mx', 'kk', 'tc', 'tt', 'ig']);
const PLATFORMS = new Set(INFLUENCE_PLATFORM_CODES);
const PLATFORM_PREFIX_RE = /^(nico|yt|tw|ww|sr|mx|kk|tc|tt|ig):/i;
const FOREIGN_PLATFORM_PREFIX_RE = /^(?:yt|tw|ww|sr|mx|kk|tc|tt|ab|ig):/i;
const LOWERCASE_PLATFORMS = new Set(['tw', 'kk', 'tc', 'tt', 'ig']);
const PERSON_IDENTITY_FIELDS = Object.freeze(['ytChannelId', 'channelId', 'login', 'handle', 'ytKind', 'ytPlatform']);

/**
 * ツイキャス匿名の仮 ID（配信内だけの席キー・共有アカウント c:tw*・匿名ギフト送信者）か。
 * @param {string} body
 */
function isTcAnonBody(body) {
  const s = body.trim().toLowerCase();
  return !s || s === 'twitcastinguest' || /^n:匿名(?:#\d+)?$/.test(s) || /^c:tw\d{1,3}$/.test(s);
}

/**
 * 影響力キャッシュ照合に必要な本人識別フィールド（非空のものだけ）を写す。
 * 該当フィールドが無い行にはキーを追加しない。
 * @template {Record<string, any>} T
 * @param {T} target
 * @param {unknown} source
 * @returns {T}
 */
export function copyPersonIdentityFields(target, source) {
  if (!target || typeof target !== 'object' || !source || typeof source !== 'object') return target;
  const dst = /** @type {Record<string, unknown>} */ (target);
  const src = /** @type {Record<string, unknown>} */ (source);
  for (const field of PERSON_IDENTITY_FIELDS) {
    if (dst[field]) continue;
    const v = String(src[field] ?? '').trim();
    if (v) dst[field] = v;
  }
  return target;
}

/**
 * 影響力キャッシュで扱うサービス接頭辞付き ID（または YouTube の UC…）か。
 * @param {unknown} raw
 */
export function isInfluencePrefixedId(raw) {
  const s = String(raw || '').trim();
  return PLATFORM_PREFIX_RE.test(s) || /^UC[A-Za-z0-9_-]{22}$/.test(s);
}

/**
 * 視聴者の人数が、配信者の 10% 以上かつ 5,000 以上か。
 * どちらかが整数でなければ false(無い数は作らない)。
 * @param {unknown} viewerCount
 * @param {unknown} streamerCount
 */
export function isInfluentialViewer(viewerCount, streamerCount) {
  if (!isCount(viewerCount) || !isCount(streamerCount)) return false;
  if (viewerCount < INFLUENCE_MIN_FOLLOWERS) return false;
  return viewerCount * 10 >= streamerCount;
}

/**
 * 印に出す短い人数。1万未満はそのまま、万・億は小数1桁を切り捨て。作れない値は空。
 * @param {unknown} count
 * @returns {string}
 */
export function formatInfluenceCount(count) {
  if (!isCount(count)) return '';
  if (count >= 100000000) return scaleFloor(count, 100000000, '億');
  if (count >= 10000) return scaleFloor(count, 10000, '万');
  return String(count);
}

/**
 * しきい値を超えた人だけ短い人数。超えていなければ空。読み上げの文はこちらだけを使う。
 * @param {unknown} viewerCount
 * @param {unknown} streamerCount
 */
export function influenceLabelFor(viewerCount, streamerCount) {
  if (!isInfluentialViewer(viewerCount, streamerCount)) return '';
  return formatInfluenceCount(viewerCount);
}

/**
 * 分かっている人数の出し方。金色は影響力のある人だけ。人数が作れなければ null。
 * 配信者の人数が不明でも、視聴者の人数は出す(金色にはしない)。
 * @param {unknown} viewerCount
 * @param {unknown} streamerCount
 * @returns {{ label: string, gold: boolean } | null}
 */
export function followerCountMark(viewerCount, streamerCount) {
  const label = formatInfluenceCount(viewerCount);
  if (!label) return null;
  return { label, gold: isInfluentialViewer(viewerCount, streamerCount) };
}

/**
 * レーンに出ている人へ、分かっている人数を付ける。上限は無い。
 * 金色(influenceGold)は影響力のある人だけ。人数が無い人は文字を持たない。
 * @param {Array<{ entry?: unknown, influenceLabel?: string, influenceGold?: boolean }> | null | undefined} picked
 * @param {(key: string) => number | null | undefined} countOf
 * @param {unknown} streamerCount
 */
export function applyPopInfluenceLabels(picked, countOf, streamerCount) {
  const list = Array.isArray(picked) ? picked : [];
  for (const person of list) {
    if (!person || typeof person !== 'object') continue;
    const keys = typeof countOf === 'function' ? influenceKeysForPerson(person.entry) : [];
    let count;
    for (const key of keys) {
      const n = countOf(key);
      if (typeof n === 'number') {
        count = n;
        break;
      }
    }
    const mark = typeof count === 'number' ? followerCountMark(count, streamerCount) : null;
    if (!mark) {
      if (Object.prototype.hasOwnProperty.call(person, 'influenceLabel')) delete person.influenceLabel;
      if (Object.prototype.hasOwnProperty.call(person, 'influenceGold')) delete person.influenceGold;
      continue;
    }
    person.influenceLabel = mark.label;
    person.influenceGold = mark.gold;
  }
}

/**
 * 控えの1件が、いまから見て 24 時間より新しいか。
 * @param {unknown} entry
 * @param {unknown} now
 * @param {number} [ttl]
 */
export function influenceCacheFresh(entry, now, ttl = INFLUENCE_CACHE_TTL_MS) {
  if (!entry || typeof entry !== 'object') return false;
  const at = /** @type {{ at?: unknown }} */ (entry).at;
  if (typeof at !== 'number' || typeof now !== 'number' || typeof ttl !== 'number') return false;
  if (now < at) return false;
  return now - at < ttl;
}

/**
 * 控えから、画面とレポートに出す人数を読む。未読は undefined、読んだが無かった人は null、人数は整数。
 * 人数は30日まで出す。「無かった」は24時間まで。読み直すかどうかは influenceReadDue で決める。
 * @param {unknown} map
 * @param {unknown} key
 * @param {unknown} now
 * @returns {number | null | undefined}
 */
export function readInfluenceCount(map, key, now) {
  const k = String(key || '');
  if (!k || !map || typeof map !== 'object' || Array.isArray(map)) return undefined;
  const entry = /** @type {Record<string, unknown>} */ (map)[k];
  if (!influenceCacheFresh(entry, now, INFLUENCE_SHOW_MS)) return undefined;
  const count = /** @type {{ count?: unknown }} */ (entry).count;
  if (count === null) return influenceCacheFresh(entry, now) ? null : undefined;
  return isCount(count) ? count : undefined;
}

/**
 * 人数を読みに行く番か(まだ読んでいない・読んでから24時間たった)。読み直して人数が取れなかった人(triedAt)も、24時間は聞き直さない。
 * @param {unknown} map
 * @param {unknown} key
 * @param {unknown} now
 */
export function influenceReadDue(map, key, now) {
  if (readInfluenceCount(map, key, now) === undefined) return true;
  const entry = /** @type {Record<string, { at: number, triedAt?: number }>} */ (map)[String(key)];
  return !influenceCacheFresh(entry, now) && !influenceCacheFresh({ at: entry.triedAt }, now);
}

/**
 * 読み終えて人数が無いと分かった人にだけ出す一言。まだ読んでいない人・匿名・ABEMA は ''(鍵が無い)。
 * 0人と非公開は見分けられないので、どちらもこの言葉。
 * @param {unknown} entry
 * @param {unknown} map
 * @param {unknown} now
 */
export function influenceMissingText(entry, map, now) {
  const keys = influenceKeysForPerson(entry);
  let none = false;
  for (const key of keys) {
    const n = readInfluenceCount(map, key, now);
    if (typeof n === 'number') return '';
    if (n === null) none = true;
  }
  if (!none) return '';
  return keys[0].startsWith('yt:') ? '登録者数は出ていません' : 'フォロワー数は出ていません';
}

/**
 * 1人分を控える。入力のオブジェクトは変えない。壊れた数は null(無い、として控える)。
 * @param {unknown} map
 * @param {unknown} key
 * @param {unknown} count
 * @param {number} now
 */
export function writeInfluenceCache(map, key, count, now) {
  const base = map && typeof map === 'object' && !Array.isArray(map)
    ? { .../** @type {Record<string, { count: number | null, at: number, triedAt?: number }>} */ (map) }
    : {};
  const k = String(key || '');
  if (!k || typeof now !== 'number') return base;
  base[k] = { count: isCount(count) ? count : null, at: now };
  const keys = Object.keys(base);
  if (keys.length > INFLUENCE_CACHE_MAX) {
    keys.sort((a, b) => (base[a]?.at || 0) - (base[b]?.at || 0));
    for (const old of keys.slice(0, keys.length - INFLUENCE_CACHE_MAX)) delete base[old];
  }
  return base;
}

/**
 * 保存値を、人数か null だけの控えに揃える。
 * @param {unknown} raw
 */
export function normalizeInfluenceCache(raw) {
  /** @type {Record<string, { count: number | null, at: number, triedAt?: number }>} */
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    if (!value || typeof value !== 'object') continue;
    const { at, count, triedAt } = /** @type {{ at?: unknown, count?: unknown, triedAt?: unknown }} */ (value);
    if (typeof at !== 'number') continue;
    if (count === null || isCount(count)) out[key] = { count: /** @type {number | null} */ (count), at, ...(typeof triedAt === 'number' ? { triedAt } : {}) };
  }
  return out;
}

/**
 * storage から読んだ物を、1つの控えにする。最近足した人のほうが新しい。
 * @param {Record<string, unknown> | null | undefined} bag INFLUENCE_CACHE_KEYS で読んだ物
 */
export function influenceMapFromBag(bag) {
  return { ...normalizeInfluenceCache(bag?.[INFLUENCE_CACHE_KEY]), ...normalizeInfluenceCache(bag?.[INFLUENCE_NEW_KEY]) };
}

/**
 * storage の変化の知らせを、手元の控えに当てる。控えに関わる変化でなければ null。
 * @param {Record<string, { count: number | null, at: number }>} map
 * @param {Record<string, { newValue?: unknown }> | null | undefined} changes
 */
export function influenceMapAfterChanges(map, changes) {
  const all = changes?.[INFLUENCE_CACHE_KEY];
  const recent = changes?.[INFLUENCE_NEW_KEY];
  if (!all && !recent) return null;
  // 小さい控えを空にするのは、同じ1回の書き込みで大きい控えへ移したときだけ。人は減らない
  return { ...(all ? normalizeInfluenceCache(all.newValue) : map), ...normalizeInfluenceCache(recent?.newValue) };
}

/**
 * 混んでいるとき・画面が隠れているときは、人数を読みに行かない。
 * @param {{ busy?: boolean, hidden?: boolean } | null | undefined} opts
 */
export function shouldDeferInfluenceRead(opts) {
  return opts?.busy === true || opts?.hidden === true;
}

/**
 * まだ控えていない人だけ、一度に少しだけ読む。混雑中は空。
 * @param {unknown[]} ids
 * @param {unknown} map
 * @param {number} now
 * @param {{ busy?: boolean, hidden?: boolean, limit?: number }} [opts]
 * @returns {string[]}
 */
export function planInfluenceReads(ids, map, now, opts = {}) {
  if (shouldDeferInfluenceRead(opts)) return [];
  const limit = Math.max(0, Math.min(2, Number.isInteger(opts.limit) ? /** @type {number} */ (opts.limit) : 1));
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const id of Array.isArray(ids) ? ids : []) {
    const key = String(id || '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (!influenceReadDue(map, key, now)) continue;
    out.push(key);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * 読み上げは、保存値が true のときだけ。未設定はオフ。
 * @param {unknown} stored
 */
export function influenceAnnounceEnabled(stored) {
  return stored === true;
}

/**
 * 読み上げる文。人数の印だけ。コメント本文は受け取らない。
 * @param {unknown} label
 */
export function influenceAnnounceText(label) {
  const s = String(label ?? '').trim();
  if (!/^\d+(?:\.\d)?(?:万|億)?$/.test(s)) return '';
  return `フォロワー${s}`;
}

/**
 * 会場で初めて印が付いた瞬間だけ 5 秒。2回目は時刻を動かさない。
 * @param {unknown} memory
 * @param {unknown} id
 * @param {number} now
 * @returns {{ memory: Record<string, number>, fresh: boolean, started: boolean }}
 */
export function noteInfluenceHighlight(memory, id, now) {
  const mem = memory && typeof memory === 'object' && !Array.isArray(memory)
    ? { .../** @type {Record<string, number>} */ (memory) }
    : {};
  const key = String(id || '');
  if (!key || typeof now !== 'number') return { memory: mem, fresh: false, started: false };
  const prev = mem[key];
  if (typeof prev === 'number') {
    return { memory: mem, fresh: now >= prev && now - prev < INFLUENCE_HIGHLIGHT_MS, started: false };
  }
  mem[key] = now;
  return { memory: mem, fresh: true, started: true };
}

/**
 * 控えのキー。サービスと本人の id だけ。
 * @param {unknown} platform
 * @param {unknown} id
 */
export function influenceCacheKey(platform, id) {
  const p = String(platform || '').trim().toLowerCase();
  const body = String(id || '').trim();
  if (!PLATFORMS.has(p) || !body) return '';
  if (p === 'tc' && isTcAnonBody(body)) return '';
  if (LOWERCASE_PLATFORMS.has(p) || (p === 'yt' && body.startsWith('@'))) {
    return `${p}:${body.toLowerCase()}`;
  }
  return `${p}:${body}`;
}

/** @type {((uid: string) => string) | null} */
let pseudoUidKeyOf = null;

/**
 * 他サービスの人に画面側が割り当てた仮の10桁(8で始まる)から、その人の元の鍵(kk:1002・UC… など)を引く関数を渡す。
 * 仮の数字はニコニコの ID ではないので、引けないときも nico: の鍵にはしない(2026-12-24 計器で見つかった)。
 * @param {((uid: string) => string) | null} fn
 */
export function setPseudoUidKeyResolver(fn) {
  pseudoUidKeyOf = typeof fn === 'function' ? fn : null;
}

const PSEUDO_UID_RE = /^8\d{9}$/;

/** 他サービスの人に画面側が割り当てた仮の10桁か(ニコニコの ID ではない)。 @param {unknown} uid */
export function isForeignPseudoUid(uid) {
  return PSEUDO_UID_RE.test(String(uid ?? '').trim());
}

/**
 * コメント行から、控えを引くキー。本人の欄だけ見る。
 * 他サービスの行は仮の数字 ID をニコニコの番号にしない（別の人の人数を出さない）。
 * @param {unknown} entry
 * @returns {string[]}
 */
export function influenceKeysForPerson(entry) {
  const row = entry && typeof entry === 'object' ? /** @type {Record<string, unknown>} */ (entry) : {};
  /** @type {string[]} */
  const keys = [];
  const add = (/** @type {string} */ key) => {
    if (key && !keys.includes(key)) keys.push(key);
  };
  let sawForeignPrefix = false;
  const absorb = (/** @type {unknown} */ raw) => {
    const s = String(raw ?? '').trim();
    if (!s) return;
    // ABEMA は人のページが無い
    if (/^ab:/i.test(s)) {
      sawForeignPrefix = true;
      return;
    }
    const prefixed = PLATFORM_PREFIX_RE.exec(s);
    if (prefixed) {
      const code = prefixed[1].toLowerCase();
      const body = s.slice(prefixed[0].length).trim();
      if (code !== 'nico') sawForeignPrefix = true;
      if (code === 'tc') {
        const clean = body.startsWith('@') ? body.slice(1).trim() : body;
        if (!isTcAnonBody(clean)) add(influenceCacheKey('tc', clean));
        return;
      }
      // <サービス>:n:<名前> は ID の無い人(匿名など)。人数を引けないので鍵にしない
      if (body.startsWith('n:')) return;
      add(influenceCacheKey(code, body));
      // 2026-12-17: Twitch の人数は tw:@login でも控える。録画の行の id は tw:<login> なので、そちらの控えも引く。
      if (code === 'tw' && !body.startsWith('@') && !/^\d+$/.test(body)) add(`tw:@${body.toLowerCase()}`);
      if (code === 'kk' && !body.startsWith('@') && !/^\d+$/.test(body) && /^[a-z0-9][a-z0-9_-]{1,24}$/i.test(body)) {
        add(`kk:@${body.toLowerCase()}`);
      }
      if (code === 'tt' && !body.startsWith('@') && !/^\d+$/.test(body) && /^[A-Za-z0-9_.]{2,24}$/.test(body) && !/^\.+$/.test(body)) {
        add(`tt:@${body.toLowerCase()}`);
      }
      return;
    }
    if (/^UC[A-Za-z0-9_-]{22}$/.test(s)) add(influenceCacheKey('yt', s));
  };
  for (const raw of [row.ytChannelId, row.channelId, row.userId, row.id]) absorb(raw);
  for (const raw of [row.userId, row.id]) {
    const s = String(raw ?? '').trim();
    if (!PSEUDO_UID_RE.test(s) || !pseudoUidKeyOf) continue;
    const original = String(pseudoUidKeyOf(s) || '').replace(/^topfan:/, '');
    if (original && !original.startsWith('name:')) absorb(original);
  }
  const namedPlatform = sawForeignPrefix || keys.some((key) => FOREIGN_PLATFORM_PREFIX_RE.test(key));
  // ニコニコ動画のコメントは、ほかのサービスの動画と同じ形(ytKind あり)で保存される。ID はニコニコの番号のまま
  const nicoVideo = row.ytPlatform === 'niconico';
  const foreign = namedPlatform || Boolean(row.ytChannelId) || (!nicoVideo && Boolean(row.ytKind || row.ytPlatform));
  // YouTube 動画の DOM コメント投稿者は @handle だけ（UC... 無し）のことがある。他サービス接頭辞が無い @handle は yt:@handle として照合する。
  const hasNonYtPlatform = sawForeignPrefix || keys.some((key) => /^(?:nico|tw|ww|sr|mx|kk|tc|tt|ig):/.test(key));
  if (!hasNonYtPlatform) {
    const handleFields = [row.handle, row.channelId, row.id, row.userId];
    if (row.ytKind) handleFields.push(row.login);
    for (const raw of handleFields) {
      const s = String(raw ?? '').trim();
      if (/^@[^\s/?#]{1,100}$/.test(s)) add(influenceCacheKey('yt', s));
    }
  }
  const hasForeignNow = foreign || keys.some((key) => FOREIGN_PLATFORM_PREFIX_RE.test(key));
  if (!hasForeignNow) {
    for (const raw of [row.userId, row.channelId, row.id]) {
      const s = String(raw ?? '').trim();
      if (/^\d{1,18}$/.test(s) && !PSEUDO_UID_RE.test(s)) add(influenceCacheKey('nico', s));
    }
  }
  // 2026-12-30: 録画・動画の行の id は tw:<login> / tt:<uniqueId>。数字だけのログイン名・ユーザー名だと、同じ数字のユーザーID の別人の控え(tw:<userId> / tt:<uid>)を先に引いてしまう。
  //   login がその数字と同じなら、その id はログイン名・ユーザー名なので、数字のユーザーID の鍵は外して tw:@login / tt:@login だけで引く。
  const loginBody = String(row.login ?? '').trim().replace(/^@/, '').toLowerCase();
  if (/^\d+$/.test(loginBody)) {
    for (const code of ['tw', 'tt']) {
      const bare = `${code}:${loginBody}`;
      const at = keys.indexOf(bare);
      if (at < 0) continue;
      const uid = String(row.userId ?? '').trim().replace(new RegExp(`^${code}:`), '');
      if ((code === 'tt' || code === 'tw') && uid && uid === loginBody) continue;
      keys.splice(at, 1);
      add(`${code}:@${loginBody}`);
    }
  }
  const login = String(row.login ?? '').trim().toLowerCase();
  const handleBody = String(row.handle ?? '').trim().replace(/^@/, '').toLowerCase();
  const hasKk = keys.some((key) => key.startsWith('kk:'));
  if (hasKk) {
    if (/^[a-z0-9][a-z0-9_-]{1,24}$/.test(login)) add(`kk:@${login}`);
    if (/^[a-z0-9][a-z0-9_-]{1,24}$/.test(handleBody)) add(`kk:@${handleBody}`);
  }
  const hasTc = keys.some((key) => key.startsWith('tc:'));
  if (hasTc) {
    if (/^(?:[a-z]{1,3}:)?[a-z0-9_]{1,40}$/.test(login) && !isTcAnonBody(login)) add(influenceCacheKey('tc', login));
    if (/^(?:[a-z]{1,3}:)?[a-z0-9_]{1,40}$/.test(handleBody) && !isTcAnonBody(handleBody)) add(influenceCacheKey('tc', handleBody));
  }
  const hasTt = keys.some((key) => key.startsWith('tt:'));
  if (hasTt) {
    if (/^[a-z0-9_.]{2,24}$/.test(login) && !/^\.+$/.test(login)) add(`tt:@${login}`);
    if (/^[a-z0-9_.]{2,24}$/.test(handleBody) && !/^\.+$/.test(handleBody)) add(`tt:@${handleBody}`);
  }
  if (/^[a-z0-9_]{3,25}$/.test(login)) {
    const hasTw = keys.some((key) => key.startsWith('tw:'));
    const hasOther = sawForeignPrefix || keys.some((key) => /^(?:nico|yt|ww|sr|mx|kk|tc|tt|ig):/.test(key));
    if (hasTw || !hasOther) add(`tw:@${login}`);
  }
  return keys;
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isCount(value) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= COUNT_MAX;
}

/**
 * @param {number} count
 * @param {number} unit
 * @param {string} name
 */
function scaleFloor(count, unit, name) {
  const tenths = Math.floor(count / (unit / 10));
  const whole = Math.floor(tenths / 10);
  const frac = tenths % 10;
  return frac === 0 ? `${whole}${name}` : `${whole}.${frac}${name}`;
}

/**
 * フォローの控えには人数があるのに、影響力の控えに無い人を拾う(フォローの控えのほうが先に取れていた人)。
 * @param {Iterable<unknown>} uids
 * @param {Record<string, { followerCount?: unknown }> | null | undefined} followMap
 * @param {unknown} influenceMap
 * @param {number} now
 * @param {number} [limit]
 * @returns {{ key: string, count: number }[]}
 */
export function influencePairsFromFollowCache(uids, followMap, influenceMap, now, limit = 200) {
  /** @type {{ key: string, count: number }[]} */
  const out = [];
  const follow = followMap && typeof followMap === 'object' ? followMap : {};
  for (const raw of uids || []) {
    const uid = String(raw ?? '').trim();
    const count = follow[uid]?.followerCount;
    if (!isCount(count)) continue;
    const key = influenceCacheKey('nico', uid);
    if (!key || !influenceReadDue(influenceMap, key, now)) continue;
    out.push({ key, count: /** @type {number} */ (count) });
    if (out.length >= limit) break;
  }
  return out;
}
