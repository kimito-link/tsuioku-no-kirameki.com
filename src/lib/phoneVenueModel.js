/**
 * v0.1.1739: スマホの「かんたん会場モード」の中身(純関数)。
 *   拡張の会場モード(venueBar.js・7000行超・chrome.storage 前提)はスマホでは動かせない。
 *   スマホに届いているのはコメント鏡(commentTimelineMirror・最新60件)だけなので、そこから
 *   ① 席に座る人(最近コメントした人・新しい順・同じ人は1席) ② 新しく来たコメント/ギフト を作る。
 *   ★最初に見た分は出来事にしない(開いた瞬間に過去のコメントが一斉に吹き出さないように)。
 *   ★顔は §3.5 の原則どおり: 届いた顔 → 数値IDなら公式の顔URL → 匿名は識別できる identicon。
 *
 * ★制約: 純関数(DOM・chrome 非依存)。描くのは app/live-view-venue.js。
 * @module phoneVenueModel
 */
import { deriveAvatarUrlFromUid } from './deriveAvatarUrlFromUid.js';
import { noteFaceName } from './letterFace.js';
import { anonymousIdenticonDataUrl } from './anonymousIdenticon.js';
import { identiconFallbackForAvatarUrl } from './avatarFallbackFromUrl.js';
import { isBlankIcon, uidFromUserPageUrl } from './liveRankingView.js';
import { giftRowSoundKey } from './phoneSoundCues.js';

/** 席の上限(スマホ1画面に顔が判別できる大きさで並ぶ数)。 */
export const PHONE_VENUE_MAX_SEATS = 24;
/** 1回の更新で出す出来事の上限(新しい方を残す。間をあけて出すのは phoneVenueBubbleWaitMs)。 */
export const PHONE_VENUE_MAX_EVENTS = 12;
const SEEN_CAP = 400;

/** @param {unknown} v */
const s = (v) => String(v == null ? '' : v).trim();

/**
 * 席のキー(同じ人は1席)。ID が無い行は名前で束ねる。お知らせ(来場など)は人ではないので ''。
 * @param {any} row
 */
export function phoneVenuePersonKey(row) {
  if (row?.kind === 'notice') return '';
  const uid = s(row && row.userId);
  if (uid) return `u:${uid}`;
  const name = s(row && row.name);
  return name ? `n:${name}` : '';
}

/**
 * 出来事のキー(同じコメントを2度出さない)。番号があれば番号、ギフトは効果音と同じキー。
 * @param {any} row
 */
export function phoneVenueRowKey(row) {
  const r = row && typeof row === 'object' ? row : {};
  if (r.kind === 'gift') return giftRowSoundKey(r);
  if (s(r.no)) return `c:#${s(r.no)}`;
  return `c:${s(r.userId) || s(r.name)}:${Number(r.at) || 0}:${s(r.text)}`;
}

/**
 * 顔の URL。届いた顔 → 数値ID の公式の顔 → 匿名の identicon → ''(呼び出し側が既定の顔を出す)。
 * @param {any} row
 */
export function phoneVenueAvatar(row) {
  const r = row && typeof row === 'object' ? row : {};
  const uid = s(r.userId);
  noteFaceName(uid, r.name);
  const url = s(r.avatarUrl);
  if (url) return url;
  if (/^\d{2,15}$/.test(uid)) return deriveAvatarUrlFromUid(uid);
  return uid ? anonymousIdenticonDataUrl(uid, 64) : '';
}

/**
 * v0.1.1747: 顔が読めなかった(404・アイコン未設定・退会)ときの代わりの顔。PC の会場と同じく
 *   「その人ごとのゆっくり顔」(identicon)にする。以前は全員ゆっくりりんく(配信者側のキャラ)になっていた。
 *   URL の数値ID → 席の userId → 席のキー の順で、その人に決まる顔を作る。作れなければ ''(呼び出し側の既定)。
 * @param {string} failedSrc 読めなかった顔の URL
 * @param {{ userId?: string, key?: string }} seat
 */
export function phoneVenueFallbackFace(failedSrc, seat) {
  const fromUrl = identiconFallbackForAvatarUrl(failedSrc);
  if (fromUrl) return fromUrl;
  const id = s(seat && seat.userId) || s(seat && seat.key);
  return id ? anonymousIdenticonDataUrl(id, 64) || '' : '';
}

/**
 * 最近コメント/ギフトした人を新しい順に席へ(同じ人は1席・最大 max)。
 * @param {any[]} rows 鏡の行(古→新)
 * @param {number} [max]
 * @returns {{ key: string, name: string, userId: string, avatarUrl: string }[]}
 */
export function buildPhoneVenueSeats(rows, max = PHONE_VENUE_MAX_SEATS) {
  const list = Array.isArray(rows) ? rows : [];
  const seats = [];
  const taken = new Set();
  for (let i = list.length - 1; i >= 0 && seats.length < max; i -= 1) {
    const row = list[i];
    const key = phoneVenuePersonKey(row);
    if (!key || taken.has(key)) continue;
    taken.add(key);
    seats.push({ key, name: s(row.name), userId: s(row.userId), avatarUrl: phoneVenueAvatar(row) });
  }
  return seats;
}

/**
 * 前の席順を保ったまま座り直す。居る人は動かさず、新しい人は空いた席か、一番長く黙っている人の席に入る。
 *   新しい順に並べ直すと、コメントが来るたびに全員の顔がずれて誰がどこか分からなくなる。
 * @template {{ key: string }} T
 * @param {T[]} prev 前の席(席順)
 * @param {T[]} wanted いま座る人(buildPhoneVenueSeats の新しい順・席数ぶん)
 * @returns {T[]}
 */
export function keepPhoneVenueSeats(prev, wanted) {
  const waiting = new Map(wanted.map((x) => [x.key, x]));
  /** @type {(T|undefined)[]} */
  const seats = prev.slice(0, wanted.length).map((x) => {
    const now = waiting.get(x.key);
    waiting.delete(x.key);
    return now;
  });
  while (seats.length < wanted.length) seats.push(undefined);
  const newcomers = waiting.values();
  return seats.map((x) => x || /** @type {T} */ (newcomers.next().value));
}

/** 応援者トップの1列に並べる人数(幅に入りきらない分は出さない)。 */
export const PHONE_VENUE_TOP_MAX = 10;

/** @param {{ point: number }[]} all 多い順 */
const withRank = (all) => all.slice(0, PHONE_VENUE_TOP_MAX).map((p) => ({ ...p, rank: 1 + all.findIndex((x) => x.point === p.point) }));

/**
 * 受け取ったコメントとギフトを人ごとに数え足す(前に数えた行は渡さないこと)。
 * @typedef {{ uid: string, name: string, count: number, pt: number, lastAt: number }} VenuePerson
 * @param {Map<string, VenuePerson>} people 数え続ける表(この関数が書き足す)
 * @param {any[]} rows 新しく来た行
 */
export function tallyPhoneVenuePeople(people, rows) {
  for (const row of rows) {
    const key = phoneVenuePersonKey(row);
    if (!key) continue;
    const p = people.get(key) || { uid: s(row.userId), name: '', count: 0, pt: 0, lastAt: 0 };
    p.name = s(row.name) || p.name;
    if (row.kind === 'gift') p.pt += Number(row.point) || 0;
    else p.count += 1;
    p.lastAt = Math.max(p.lastAt, Number(row.at) || 0);
    people.set(key, p);
  }
}

/**
 * コメント数の順位(同じ数なら先に来た人が上・同じ数は同じ順位)。
 * @param {Map<string, VenuePerson>} people
 */
export function topPhoneVenueCommenters(people) {
  return withRank([...people.values()].filter((p) => p.count).map(({ uid, name, count }) => ({ uid, name, point: count })).sort((a, b) => b.point - a.point));
}

/**
 * ギフトの順位。公式の順位は1分ごとにしか取り直せないので、その間に届いたギフトを足して動かす。
 *   同じギフトを2回数えない: 公式の値を土台にし、その値を取った時刻より後のギフトだけを足す。
 *   公式が追いついたら、公式の値を新しい土台にする。公式が遅れている間は、出した数を減らさない。
 *   ID の無い行(名無し)は、同じ名前でも別の人かもしれない。まとめず、公式の表のまま並べて毎回入れ替える。
 */
export function createPhoneVenueGiftStandings() {
  /** @type {Map<string, { uid: string, name: string, avatar: string, url: string, base: number, since: number, gifts: { point: number, atMs: number }[] }>} */
  const people = new Map();
  /** @type {{ uid: string, name: string, avatar: string, url: string, point: number }[]} */
  let nameless = [];
  /** 公式の順位を最後に取った時刻(まだなら 0)。 */
  let officialAt = 0;
  let loaded = false;
  const person = (/** @type {string} */ key) => {
    const p = people.get(key) || { uid: '', name: '', avatar: '', url: '', base: 0, since: 0, gifts: [] };
    people.set(key, p);
    return p;
  };
  /** @param {{ base: number, gifts: { point: number }[] }} p */
  const total = (p) => p.gifts.reduce((sum, g) => sum + g.point, p.base);
  return {
    /** @param {any[]} rows supporterRows の gift @param {number} atMs その順位を取った時刻 */
    onOfficial(rows, atMs) {
      loaded = true;
      officialAt = Math.max(officialAt, atMs);
      nameless = rows.filter((r) => !r.uid).map(({ name, avatar, url, point }) => ({ uid: '', name, avatar, url, point }));
      for (const p of people.values()) if (!p.uid) p.gifts = p.gifts.filter((g) => g.atMs > atMs);
      for (const r of rows) {
        if (!r.uid) continue;
        const p = person(phoneVenuePersonKey({ userId: r.uid }));
        Object.assign(p, { uid: r.uid, name: r.name, avatar: r.avatar, url: r.url });
        const left = p.gifts.filter((g) => g.atMs > atMs);
        if (r.point + left.reduce((sum, g) => sum + g.point, 0) < total(p)) continue;
        Object.assign(p, { base: r.point, since: atMs, gifts: left });
      }
    },
    /** @param {any[]} rows 新しく届いたギフト */
    onGifts(rows) {
      for (const row of rows) {
        const key = phoneVenuePersonKey(row);
        if (!key || !(row.point > 0)) continue;
        const p = person(key);
        p.uid ||= s(row.userId);
        p.name ||= s(row.name);
        // ID の無い人の公式の値は nameless にあるので、取った時刻より前のギフトは足さない。
        if (row.atMs > (p.uid ? p.since : officialAt)) p.gifts.push({ point: row.point, atMs: row.atMs });
      }
    },
    /** 順位の行。公式の順位もギフトもまだ無ければ null(取得中)。 */
    rows() {
      if (!loaded && !people.size) return null;
      return withRank([...nameless, ...[...people.values()].map((p) => ({ uid: p.uid, name: p.name, avatar: p.avatar, url: p.url, point: total(p) }))].filter((p) => p.point > 0).sort((a, b) => b.point - a.point));
    }
  };
}

/**
 * PC とつなぐ形のまとめから、会場の応援者の欄の行を作る。届いていない欄は undefined のまま返す。
 * @param {any} snapshot
 */
export function phoneVenueSupportersFromSnapshot(snapshot) {
  const lanes = snapshot?.northStarMirror?.lanes;
  const official = (/** @type {any} */ rows) => (Array.isArray(rows) ? rows.map((r) => ({
    rank: r.rank,
    name: s(r.name),
    point: Number(r.contribution) || 0,
    avatar: isBlankIcon(r.thumbnailUrl) ? '' : s(r.thumbnailUrl),
    url: s(r.userPageUrl),
    uid: uidFromUserPageUrl(r.userPageUrl)
  })) : undefined);
  const counted = snapshot?.topSupporters?.rows;
  return {
    gift: official(lanes?.contributionRanking),
    ad: official(lanes?.adRanking),
    comment: Array.isArray(counted) ? counted.map((r, i) => ({
      rank: i + 1, name: s(r.name || r.nickname), point: Number(r.count) || 0, avatar: s(r.avatarUrl), url: '', uid: s(r.userId || r.userKey)
    })) : undefined
  };
}

/** 吹き出しが読める最短の時間。混んでいるときも、これより早くは次に譲らせない。 */
export const PHONE_VENUE_BUBBLE_MIN_MS = 2000;
/** 続けて出すときの間。直接受信は数秒ぶんがまとめて届くので、一度に出すと読めない。 */
export const PHONE_VENUE_BUBBLE_GAP_MS = 500;
/** 順番を待てる件数。超えたら古い方から捨てる(遅れて出すより、いまの声を出す)。 */
export const PHONE_VENUE_BUBBLE_QUEUE_MAX = 12;

/**
 * 次の吹き出しをいつ出せるか。出ている数が上限なら、一番古い吹き出しが読める時間を過ぎるまで待つ。
 * @param {{ bornAt: number[], max: number, nowMs: number }} a bornAt=いま出ている吹き出しの出た時刻(古→新)
 * @returns {number} 待つ ms(0 = いま出す)
 */
export function phoneVenueBubbleWaitMs({ bornAt, max, nowMs }) {
  if (!bornAt.length) return 0;
  const gap = bornAt[bornAt.length - 1] + PHONE_VENUE_BUBBLE_GAP_MS - nowMs;
  const room = bornAt.length < max ? 0 : bornAt[0] + PHONE_VENUE_BUBBLE_MIN_MS - nowMs;
  return Math.max(0, gap, room);
}

/**
 * 席の枠に何人座れるか。枠の幅・高さと、1席の大きさ・間から数える(席は横にも縦にも動かさない)。
 * @param {{ height: number, padTop: number, padBottom: number, cols: number, seatH: number, gapY: number }} a
 */
export function phoneVenueSeatCapacity(a) {
  const rows = Math.floor((a.height - a.padTop - a.padBottom + a.gapY) / (a.seatH + a.gapY));
  return Math.min(PHONE_VENUE_MAX_SEATS, a.cols * Math.max(1, rows));
}

/**
 * 新しく来たコメント/ギフト(古→新・最大 PHONE_VENUE_MAX_EVENTS 件)。
 * @param {{ rows: any[], seen: Set<string>|null }} a seen が null = まだ一度も見ていない(覚えるだけ)
 * @returns {{ events: { type: 'comment'|'gift', personKey: string, name: string, text: string, itemName: string, point: number, no: string }[], seen: Set<string> }}
 */
export function diffPhoneVenueEvents(a) {
  const rows = Array.isArray(a && a.rows) ? a.rows : [];
  const first = !(a && a.seen instanceof Set);
  const seen = first ? new Set() : new Set(a.seen);
  /** @type {{ type: 'comment'|'gift', personKey: string, name: string, text: string, itemName: string, point: number, no: string }[]} */
  const events = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const key = phoneVenueRowKey(row);
    if (seen.has(key)) continue;
    seen.add(key);
    if (first || row.kind === 'notice') continue;
    const gift = row.kind === 'gift';
    events.push({
      type: gift ? 'gift' : 'comment',
      personKey: phoneVenuePersonKey(row),
      name: s(row.name),
      text: s(row.text),
      itemName: gift ? s(row.itemName || row.text) : '',
      point: gift ? Math.max(0, Math.floor(Number(row.point) || 0)) : 0,
      // v0.1.1742: コメント番号(読み上げの声と吹き出しを合わせる目印)。無ければ空。
      no: gift ? '' : /^\d{1,10}$/.test(s(row.no)) ? s(row.no) : ''
    });
  }
  while (seen.size > SEEN_CAP) seen.delete(/** @type {string} */ (seen.values().next().value));
  return { events: events.slice(-PHONE_VENUE_MAX_EVENTS), seen };
}
