/**
 * 【層】L2 拡張の配線(chrome.storage を読む。判定は src/lib/chProgramReadId.js)
 * 【この箱に入るもの】チャンネル放送(ch…)の読み手が「lv… と ch… のどちらのキーを読むか」を storage から決める係
 * 【この箱に入らないもの】決め方そのもの(lib)・書く側(content-entry.js の maybePublishChProgramAlias)
 *
 * ★なぜ(2026-12-14・PR B1): 読み手(popup・状態の画面・コメビュ)が全部同じやり方で
 *   「今の番組の lv… のキーを先に見て、無ければ ch… のキー」を読むための 1 か所。
 *   storage の読みは 2 回まで: ①対応表 1 キー ②(ch… で対応が新しいときだけ)軽いキー 2 つ × 候補。
 *   対応表を既に持っている画面(popup の refresh の一括読み)は aliasBag を渡せば ① を省ける。
 */
import { KEY_CH_PROGRAM_ALIAS } from '../lib/storageKeys.js';
import {
  chProgramReadIdCandidates,
  chProgramReadProbeKeys,
  pickChProgramReadId
} from '../lib/chProgramReadId.js';

/**
 * @typedef {(keys: string | string[]) => Promise<Record<string, unknown>>} StorageGet
 */

/** @type {StorageGet} */
function defaultGet(keys) {
  return chrome.storage.local.get(keys);
}

/**
 * 対応表(`nls_ch_program_alias_v1`)を読む。読めなければ null(=引き直さない=今までどおり)。
 * @param {StorageGet} [get]
 * @returns {Promise<unknown>}
 */
export async function loadChProgramAliasBag(get = defaultGet) {
  try {
    const bag = await get(KEY_CH_PROGRAM_ALIAS);
    return bag?.[KEY_CH_PROGRAM_ALIAS] ?? null;
  } catch {
    return null;
  }
}

/**
 * 生の ID(URL から取った lv… / ch…)ごとに、読む ID を決める。
 *   ch… で対応が新しいものだけ、軽いキーを 1 回の get でまとめて読んで決める。それ以外は生の ID のまま。
 * @param {readonly string[]} rawIds
 * @param {{ get?: StorageGet, nowMs?: number, aliasBag?: unknown, prevReadIds?: Map<string, string> }} [opts]
 *   aliasBag を渡すと対応表を読み直さない(undefined のときだけ読む)。prevReadIds は前回選んだ ID(行ったり来たりを防ぐ)。
 * @returns {Promise<{ readIds: Map<string, string>, aliasBag: unknown }>}
 */
export async function resolveChProgramReadIds(rawIds, opts = {}) {
  const get = opts.get || defaultGet;
  const nowMs = typeof opts.nowMs === 'number' ? opts.nowMs : Date.now();
  const ids = [...new Set((Array.isArray(rawIds) ? rawIds : []).map((x) => String(x || '').trim().toLowerCase()).filter(Boolean))];
  /** @type {Map<string, string>} */
  const readIds = new Map(ids.map((id) => [id, id]));
  const aliasBag = opts.aliasBag !== undefined ? opts.aliasBag : await loadChProgramAliasBag(get);
  /** @type {string[]} */
  const probeIds = [];
  for (const id of ids) {
    const cands = chProgramReadIdCandidates(id, aliasBag, nowMs);
    if (cands.length > 1) probeIds.push(...cands);
  }
  if (probeIds.length === 0) return { readIds, aliasBag };
  /** @type {Record<string, unknown>} */
  let probeBag = {};
  try {
    probeBag = (await get(chProgramReadProbeKeys(probeIds))) || {};
  } catch {
    return { readIds, aliasBag }; // 読めない=生の ID のまま(今までどおり)
  }
  for (const id of ids) {
    const pick = pickChProgramReadId({ rawId: id, aliasBag, nowMs, probeBag, prevReadId: opts.prevReadIds?.get(id) });
    readIds.set(id, pick.readId || id);
  }
  return { readIds, aliasBag };
}

/**
 * 1 つだけ決める版。
 * @param {string} rawId
 * @param {{ get?: StorageGet, nowMs?: number, aliasBag?: unknown, prevReadId?: string }} [opts]
 * @returns {Promise<{ readId: string, aliasBag: unknown }>}
 */
export async function resolveChProgramReadId(rawId, opts = {}) {
  const raw = String(rawId || '').trim().toLowerCase();
  if (!raw) return { readId: '', aliasBag: opts.aliasBag ?? null };
  const prevReadIds = opts.prevReadId ? new Map([[raw, String(opts.prevReadId)]]) : undefined;
  const r = await resolveChProgramReadIds([raw], { ...opts, prevReadIds });
  return { readId: r.readIds.get(raw) || raw, aliasBag: r.aliasBag };
}

/**
 * 画面ごとに 1 つ持つ「対応表と前回決めた読む ID」の入れ物(popup・状態の画面)。
 *   ctx()        … 照合用の { aliasBag, nowMs }(watchSnapshotAlignment などに渡す=両辺を引き直す)
 *   readIdFor()  … 同期で引く所(tick・エラー帯)用。前回決めた読む ID(まだなら生の ID)
 *   resolve()    … 1 つ決める(有界。遅い・読めないときは前回の答えか生の ID)
 *   resolveList()… 一覧を決める(ch… が 1 つも無ければ storage を触らない)
 * @param {{ get?: StorageGet, timeoutMs?: number }} [opts]
 */
export function createChProgramReadIdCache(opts = {}) {
  /** @type {unknown} */
  let aliasBag = null;
  /** @type {Map<string, string>} */
  const prev = new Map();
  const timeoutMs = typeof opts.timeoutMs === 'number' ? opts.timeoutMs : 900;
  /** @param {unknown} raw */
  const norm = (raw) => String(raw || '').trim().toLowerCase();
  /**
   * @template T
   * @param {Promise<T>} p
   * @returns {Promise<T>}
   */
  const bounded = (p) => {
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let t;
    return Promise.race([
      p,
      new Promise((_r, rej) => {
        t = setTimeout(() => rej(new Error('ch_read_id_timeout')), timeoutMs);
      })
    ]).finally(() => clearTimeout(t));
  };
  return {
    /** @param {unknown} b */
    setAliasBag(b) {
      aliasBag = b ?? null;
    },
    aliasBag: () => aliasBag,
    ctx: () => ({ aliasBag, nowMs: Date.now() }),
    /** @param {unknown} raw */
    readIdFor: (raw) => prev.get(norm(raw)) || norm(raw),
    /**
     * @param {unknown} rawId
     * @param {{ reloadAlias?: boolean }} [o] reloadAlias=true で対応表も読み直す(持っていない画面用)
     * @returns {Promise<string>}
     */
    async resolve(rawId, o = {}) {
      const raw = norm(rawId);
      if (!raw) return raw;
      try {
        const r = await bounded(
          resolveChProgramReadId(raw, { get: opts.get, aliasBag: o.reloadAlias ? undefined : aliasBag, prevReadId: prev.get(raw) })
        );
        if (o.reloadAlias) aliasBag = r.aliasBag ?? null;
        prev.set(raw, r.readId || raw);
        return r.readId || raw;
      } catch {
        return prev.get(raw) || raw;
      }
    },
    /**
     * @param {readonly string[]} rawIds
     * @returns {Promise<string[]>} 同じ並びの読む ID
     */
    async resolveList(rawIds) {
      const list = (Array.isArray(rawIds) ? rawIds : []).map(norm);
      if (!list.some((id) => id.startsWith('ch'))) return list;
      try {
        const r = await bounded(resolveChProgramReadIds(list, { get: opts.get, prevReadIds: prev }));
        aliasBag = r.aliasBag ?? null;
        for (const [k, v] of r.readIds) prev.set(k, v);
        return list.map((id) => r.readIds.get(id) || id);
      } catch {
        return list.map((id) => prev.get(id) || id);
      }
    }
  };
}
