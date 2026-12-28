/**
 * 【層】L2 配線(chrome.storage を読む)
 * 【この箱に入るもの】影響力の人数の「読み出し」の正本。1つの画面(横の欄・会場・コメビュ)に1つ。
 *   - コメントした人の人数: 控え nls_influence_v1(書くのは裏方1人・influenceCacheOwner.js)
 *   - 配信者の人数: 標本 nls_follower_samples_<lv>(全サービス共通の置き場・素のキー)
 * 【この箱に入らないもの】人数を取りに行く通信(influenceCacheClient.js)・札の描き方(influenceBadge.js / personTileDom.js)
 *
 * 2026-12-24 りんく「影響力の数字とか機能でコンポーネントの方針」: 会場・横の欄・コメビュ・配信者の顔が、
 *   それぞれ自分で控えと標本を読み、YouTube などの画面だけ配信者の人数を読めずにいた。読み出しをここ1か所にする。
 *   ほかの場所で readInfluenceCount を呼ぶと single-source-rules の influence-read が赤になる。
 */
import {
  INFLUENCE_CACHE_KEY,
  INFLUENCE_CACHE_KEYS,
  applyPopInfluenceLabels,
  followerCountMark,
  influenceKeysForPerson,
  influenceMapAfterChanges,
  influenceMapFromBag,
  influenceMissingText,
  influenceReadDue,
  normalizeInfluenceCache,
  readInfluenceCount,
} from '../lib/influentialViewer.js';
import { rankByInfluence } from '../lib/influenceRanking.js';
import { isChatBot } from '../lib/chatBots.js';
import { followerSampleForDisplay } from '../lib/platform/followerCountSample.js';
import { followerSamplesStorageKey } from '../lib/platform/followerSampleStore.js';

/**
 * @typedef {{ label: string, gold: boolean }} InfluenceMark
 */

/**
 * 控えから、その人の人数の札を作る。無ければ null。
 * @param {unknown} map
 * @param {unknown} person
 * @param {unknown} streamerCount
 * @param {number} now
 * @returns {InfluenceMark | null}
 */
export function influenceMarkFromMap(map, person, streamerCount, now) {
  const n = influenceCountFromMap(map, person, now);
  return n === null ? null : followerCountMark(n, streamerCount);
}

/**
 * 控えにある、その人の人数。無ければ null。
 * @param {unknown} map
 * @param {unknown} person
 * @param {number} now
 * @returns {number | null}
 */
export function influenceCountFromMap(map, person, now) {
  for (const key of influenceKeysForPerson(person)) {
    const n = readInfluenceCount(map, key, now);
    if (typeof n === 'number') return n;
  }
  return null;
}

/**
 * @param {{ storage?: { get: (keys: string[]) => Promise<Record<string, unknown>> }, onChanged?: { addListener: (fn: (changes: Record<string, { newValue?: unknown }>, area: string) => void) => void } | null, now?: () => number }} [deps]
 */
export function createInfluenceMarks(deps = {}) {
  const storage = deps.storage || (typeof chrome !== 'undefined' ? chrome.storage?.local : undefined);
  const onChanged = deps.onChanged !== undefined ? deps.onChanged : (typeof chrome !== 'undefined' ? chrome.storage?.onChanged : null);
  const now = deps.now || (() => Date.now());
  /** @type {Record<string, { count: number | null, at: number }>} */
  let map = {};
  let mapRevision = 0;
  let loaded = false;
  let ready = false;
  let liveId = '';
  let samplesRevision = 0;
  /** @type {unknown} */
  let storedSamples = null;
  /** @type {unknown} */
  let pageSamples = null;
  /** @type {((keys: string[]) => void) | null} */
  let readUnread = null;
  // 自動応答の bot(Nightbot など・chatBots.js)の人数は出さない。名前の分かる行で覚えた鍵は、ID だけで引く顔でも外す
  /** @type {Set<string>} */
  const botKeys = new Set();
  /** @param {unknown} person @returns {boolean} */
  const isBot = (person) => {
    if (isChatBot(person)) {
      for (const key of influenceKeysForPerson(person)) botKeys.add(key);
      return true;
    }
    return botKeys.size > 0 && influenceKeysForPerson(person).some((key) => botKeys.has(key));
  };
  /**
   * 順位づけで引いた人数の控え(人の行 → 人数)。人が数千人いる配信で、描き直しのたびに全員を引き直していた(2026-12-27)。
   * 人数の控え(map)・bot の顔ぶれ・1分ごとの区切り(控えの期限)が変わったら捨てる。
   */
  let rankCounts = { map, bots: 0, minute: 0, byPerson: /** @type {WeakMap<object, number | null | 'bot'>} */ (new WeakMap()) };
  /** @param {unknown} person @param {number} t @returns {number | null | 'bot'} */
  const rankCountOf = (person, t) => {
    const minute = Math.floor(t / 60_000);
    if (rankCounts.map !== map || rankCounts.bots !== botKeys.size || rankCounts.minute !== minute) {
      rankCounts = { map, bots: botKeys.size, minute, byPerson: new WeakMap() };
    }
    if (!person || typeof person !== 'object') return null;
    const hit = rankCounts.byPerson.get(person);
    if (hit !== undefined) return hit;
    const n = isBot(person) ? 'bot' : influenceCountFromMap(map, person, t);
    rankCounts.byPerson.set(person, n);
    return n;
  };
  /** @param {string} key @param {number} t */
  const countOfKey = (key, t) => (botKeys.has(key) ? null : readInfluenceCount(map, key, t));
  /** @param {unknown} person */
  const askIfUnread = (person) => {
    // 控えを読み終える前は全員が未読に見える。読み終えてから聞く
    if (!readUnread || !ready || !person || isBot(person)) return;
    const keys = influenceKeysForPerson(person);
    if (keys.length && keys.every((key) => influenceReadDue(map, key, now()))) readUnread(keys);
  };
  /** @type {Set<() => void>} */
  const listeners = new Set();
  let watching = false;

  const notify = () => {
    for (const fn of listeners) {
      try { fn(); } catch { /* 画面が無い */ }
    }
  };

  const streamerSample = () => followerSampleForDisplay(storedSamples) || followerSampleForDisplay(pageSamples);
  const streamerCount = () => {
    const s = streamerSample();
    return s && Number.isInteger(s.count) ? s.count : null;
  };

  const read = (/** @type {string[]} */ keys) => {
    if (!storage || typeof storage.get !== 'function') return;
    const revision = mapRevision;
    const sRevision = samplesRevision;
    const lid = liveId;
    try {
      storage.get(keys).then((bag) => {
        let dirty = false;
        if (keys.includes(INFLUENCE_CACHE_KEY)) ready = true;
        if (keys.includes(INFLUENCE_CACHE_KEY) && revision === mapRevision) {
          // 読んでいる間に足された人(手元にある)のほうが新しい
          map = { ...influenceMapFromBag(bag), ...map };
          mapRevision += 1;
          dirty = true;
        }
        const sk = lid ? followerSamplesStorageKey(lid) : '';
        if (sk && keys.includes(sk) && lid === liveId && sRevision === samplesRevision) {
          storedSamples = bag?.[sk] ?? null;
          dirty = true;
        }
        if (dirty) notify();
      }).catch(() => {});
    } catch { /* 拡張が無い */ }
  };

  /** @param {Record<string, { newValue?: unknown }> | null | undefined} changes @returns {boolean} */
  const noteChanges = (changes) => {
    if (!changes) return false;
    let dirty = false;
    const changedMap = influenceMapAfterChanges(map, changes);
    if (changedMap) {
      map = changedMap;
      // 小さい控えだけの変化では、最初の読み込みの結果を捨てない(大きい控えの人が出なくなる)
      if (changes[INFLUENCE_CACHE_KEY]) {
        ready = true;
        mapRevision += 1;
      }
      dirty = true;
    }
    const sk = liveId ? followerSamplesStorageKey(liveId) : '';
    if (sk && changes[sk]) {
      storedSamples = changes[sk].newValue ?? null;
      samplesRevision += 1;
      dirty = true;
    }
    return dirty;
  };

  const watch = () => {
    if (watching || !onChanged || typeof onChanged.addListener !== 'function') return;
    watching = true;
    try {
      onChanged.addListener((changes, area) => {
        if (area === 'local' && noteChanges(changes)) notify();
      });
    } catch { /* 拡張が無い */ }
  };

  const ensureLoaded = () => {
    watch();
    if (loaded) return;
    loaded = true;
    read([...INFLUENCE_CACHE_KEYS, ...(liveId ? [followerSamplesStorageKey(liveId)] : [])]);
  };

  return {
    /** いま見ている配信(配信者の人数を読む)。変わったら読み直す。 @param {unknown} lid */
    setLiveId(lid) {
      const next = String(lid || '').trim().toLowerCase();
      ensureLoaded();
      if (next === liveId) return;
      liveId = next;
      storedSamples = null;
      pageSamples = null;
      samplesRevision += 1;
      if (next) read([followerSamplesStorageKey(next)]);
    },
    /**
     * storage の変化を受け取る(この口の見張りが呼ぶ。試験からも呼べる)。
     * @param {Record<string, { newValue?: unknown }> | null | undefined} changes
     * @returns {boolean} 控えか配信者の人数が変わった
     */
    noteChanges(changes) {
      return noteChanges(changes);
    },
    /** 控えの中身を先に持っている画面・試験用。 @param {unknown} value */
    noteCache(value) {
      ready = true;
      map = normalizeInfluenceCache(value);
      mapRevision += 1;
    },
    /** 配信者の人数(整数)。無ければ null。 */
    streamerCount() {
      ensureLoaded();
      return streamerCount();
    },
    /**
     * 並べる人に札の文字(influenceLabel / influenceGold)を付ける。
     * @param {Array<{ entry?: unknown, influenceLabel?: string, influenceGold?: boolean }> | null | undefined} picked
     */
    stampPeople(picked) {
      ensureLoaded();
      for (const p of Array.isArray(picked) ? picked : []) if (!isBot(p?.entry)) askIfUnread(p?.entry);
      applyPopInfluenceLabels(picked, (key) => countOfKey(key, now()), streamerCount());
    },
    /** 画面が先に持っている配信者の人数の標本(開いた瞬間に出すため)。 @param {unknown} samples */
    notePageSamples(samples) {
      pageSamples = Array.isArray(samples) && samples.length ? samples : null;
    },
    /** 配信者の人数の標本(顔の横に出す)。無ければ null。 */
    streamerSample() {
      ensureLoaded();
      return streamerSample();
    },
    /** コメントした人の札。無ければ null。 @param {unknown} person @returns {InfluenceMark | null} */
    markFor(person) {
      ensureLoaded();
      if (isBot(person)) return null;
      const mark = influenceMarkFromMap(map, person, streamerCount(), now());
      askIfUnread(person);
      return mark;
    },
    /**
     * 札を出す顔の人数をまだ一度も取りに行っていないとき、その鍵で呼ぶ(画面ごとの読み手を渡す)。
     * 2026-12-24: タイムシフトの顔など、記録の経路を通らない顔は誰も人数を聞いていなかった。
     * @param {((keys: string[]) => void) | null} fn
     */
    readUnreadWith(fn) {
      readUnread = typeof fn === 'function' ? fn : null;
    },
    /**
     * 影響力ランキング(並べ方は influenceRanking.js・レポートと同じ)。人数の無い人は入れない。ここでは人数を聞きに行かない。
     * @template T
     * @param {readonly T[]} items
     * @param {{ personsOf: (item: T) => unknown[], commentsOf: (item: T) => number, uidOf?: (item: T) => unknown }} how 人数を引く人(先に見つかった方)と、同じ人数のときの並び
     */
    rankPeople(items, how) {
      ensureLoaded();
      const t = now();
      const people = items.map((item) => {
        const counts = how.personsOf(item).map((person) => rankCountOf(person, t));
        const found = counts.includes('bot') ? undefined : counts.find((n) => typeof n === 'number');
        return { item, followerCount: typeof found === 'number' ? found : null, commentCount: how.commentsOf(item), uid: String(how.uidOf?.(item) || '') };
      });
      return rankByInfluence(people, streamerCount());
    },
    /** 金色の札(影響力のある人)だけ。 @param {unknown} person */
    goldLabelFor(person) {
      const mark = this.markFor(person);
      return mark && mark.gold ? mark.label : '';
    },
    /** 鍵1つの人数(未読 undefined・無し null)。 @param {string} key */
    countOf(key) {
      ensureLoaded();
      return countOfKey(key, now());
    },
    /** 読み終えて人数が無いと分かった人の一言。 @param {unknown} person */
    missingText(person) {
      ensureLoaded();
      return influenceMissingText(person, map, now());
    },
    /**
     * 計器(influenceFaceAudit)に渡す控えから、bot の人数を「人数なし」にする(わざと札を出さない顔を、札の抜けに数えない)。
     * @param {Record<string, { count: number | null, at: number }>} m
     */
    withBotsUncounted(m) {
      return botKeys.size ? Object.fromEntries(Object.entries(m).map(([key, v]) => [key, botKeys.has(key) ? { ...v, count: null } : v])) : m;
    },
    /** 控えか配信者の人数が変わったら呼ぶ。 @param {() => void} fn */
    subscribe(fn) {
      ensureLoaded();
      if (typeof fn === 'function') listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** @type {ReturnType<typeof createInfluenceMarks> | null} */
let shared = null;

/** この画面の読み出し口(1つだけ)。 */
export function influenceMarks() {
  if (!shared) shared = createInfluenceMarks();
  return shared;
}
