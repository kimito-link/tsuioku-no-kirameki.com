/**
 * 【層】L1 拡張の画面から呼ぶ部品(chrome.storage と fetch を外から受け取る=試験で差し替えられる)
 * 【この箱に入るもの】サポーターのコード・証明書の保存と取り直し・「マーケ HTML を開けるか」の問い合わせ
 * 【この箱に入らないもの】判定そのもの(supporterLicense.js)・画面の描画(marketing-export-entry.js)
 *
 * ★v0.1.1893(課金 第3段): 関所はまだ開けたまま(SUPPORTER_GATE_ENFORCED=false)。
 * ★v0.1.2176: 開発用の読み込み(未パック / NL_STORE_BUILD ではないビルド)だけ、
 *   isDevMarketingUnlock でマーケ HTML を通す。ストア提出ビルドとストアから入れた版は通さない。
 *   - お試しの14日は「初めてマーケ HTML ができた日」から数える(0件や失敗で開いただけの日は使わない。2026-12-27 りんく)。
 *     判定は日を保存しない。保存するのは、できたあとに呼ぶ startSupporterTrial だけ。
 *   - サーバーに届かない・Stripe が落ちている → 手元の証明書(期限+7日の猶予)で判定し、止めない。
 *   - 保存キーは nls_supporter_ で始める(YouTube 版の画面とも共有する=ytMergedIsolation が素通しする)。
 * @module supporterAccess
 */

import {
  GRACE_MS,
  SUPPORTER_GATE_ENFORCED,
  decideFeatureAccess,
  deviceTagFor,
  isValidDeviceId,
  isValidSupporterCode,
  bytesToBase64url,
  shouldShowCreditBadge,
  shouldRefreshLicense,
  verifyLicenseToken
} from './supporterLicense.js';
import { isDevMarketingUnlock } from './devMarketingUnlock.js';

export const KEY_SUPPORTER_CODE = 'nls_supporter_code_v1';
export const KEY_SUPPORTER_LICENSE = 'nls_supporter_license_v1';
export const KEY_SUPPORTER_FIRST_SEEN_AT = 'nls_supporter_first_seen_at_v1';
/** この PC の印(v0.1.1896・1コード1台)。乱数で1回だけ作り、消さない。 */
export const KEY_SUPPORTER_DEVICE = 'nls_supporter_device_v1';
/**
 * コードはあるのにサーバーに届かず確かめられなかった最初の時刻(2026-12-05 りんく「確かめられないときは開ける」)。
 *   払った人を通信の不調で締め出さないため、この時刻から GRACE_MS(7日)は開ける。
 *   サーバーに届いて答えが返ったら(有効・止まっている・見つからない のどれでも)消す=作り話のコードで何度も延ばせない。
 */
export const KEY_SUPPORTER_OFFLINE_SINCE = 'nls_supporter_offline_since_v1';
/** YouTube 版と共有するキーの頭(ytMergedIsolation が「ytm:」を付けずに通す)。 */
export const SUPPORTER_SHARED_KEY_PREFIX = 'nls_supporter_';

export const SUPPORTER_API_BASE = 'https://app.tsuioku-no-kirameki.com/api/billing';
export const SUPPORTER_PAGE_URL = 'https://app.tsuioku-no-kirameki.com/supporter';

/**
 * @typedef {{
 *   get: (keys: string[]) => Promise<Record<string, any>>,
 *   set: (items: Record<string, any>) => Promise<void>,
 *   remove?: (keys: string[]) => Promise<void>
 * }} StorageLike
 */

const LICENSE_LOCK = 'nls-supporter-license';

/**
 * コードと証明書の読み書きを、開いている画面どうしで1つずつ行う(返事を待つ間に、別の画面の保存と混ざらない)。
 * @template T
 * @param {() => Promise<T>} run
 * @returns {Promise<T>}
 */
function oneAtATime(run) {
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request(LICENSE_LOCK, run) : run();
}

/**
 * この PC の印を読む(無ければ作って保存する)。保存できない環境でもその場の印は返す。
 * @param {StorageLike} storage
 * @returns {Promise<string>}
 */
export async function getOrCreateDeviceId(storage) {
  try {
    const bag = (await storage.get([KEY_SUPPORTER_DEVICE])) || {};
    if (isValidDeviceId(bag[KEY_SUPPORTER_DEVICE])) return bag[KEY_SUPPORTER_DEVICE];
  } catch {
    /* 読めなければ作る */
  }
  const bytes = new Uint8Array(18);
  globalThis.crypto.getRandomValues(bytes);
  const id = bytesToBase64url(bytes);
  try {
    await storage.set({ [KEY_SUPPORTER_DEVICE]: id });
  } catch {
    /* 保存できなくても今回は使う */
  }
  return id;
}

/**
 * 証明書がこの PC 用か(dev が無い古い証明書・印を計算できない環境は通す)。
 * @param {{ dev?: string } | null | undefined} payload
 * @param {string} deviceId
 */
export async function isLicenseForThisDevice(payload, deviceId) {
  if (!payload || !payload.dev) return true;
  const tag = await deviceTagFor(deviceId);
  return tag == null || tag === payload.dev;
}

/**
 * 証明書を取り直す(届かなければ null=手元のものを使い続ける)。
 * @param {string} code
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number, deviceId?: string }} [opts]
 * @returns {Promise<{ active: boolean, license: string | null } | { unknownCode: true } | { deviceLimit: true } | null>}
 */
export async function fetchSupporterLicense(code, opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), opts.timeoutMs ?? 8000) : null;
  try {
    const res = await fetchImpl(`${SUPPORTER_API_BASE}?action=license`, {
      method: 'POST',
      headers: { 'x-supporter-code': code, 'x-supporter-device': opts.deviceId || '', 'Content-Type': 'application/json' },
      body: '{}',
      signal: ctl?.signal
    });
    if (res.status === 404) return { unknownCode: true };
    if (res.status === 409) return { deviceLimit: true };
    if (!res.ok) return null;
    /** @type {any} */
    const j = await res.json().catch(() => /** @type {any} */ (null));
    if (!j || typeof j.active !== 'boolean') return null;
    return { active: j.active, license: typeof j.license === 'string' ? j.license : null };
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * マーケ HTML を開けるか(必要なら証明書を取り直す)。
 * @param {{
 *   storage: StorageLike,
 *   nowMs?: number,
 *   enforced?: boolean,
 *   devUnlock?: boolean,
 *   fetchImpl?: typeof fetch,
 *   publicKeys?: Readonly<Record<string, string>>
 * }} deps
 */
export function checkMarketingAccess(deps) {
  return oneAtATime(() => checkMarketingAccessNow(deps));
}

/** @param {Parameters<typeof checkMarketingAccess>[0]} deps */
async function checkMarketingAccessNow(deps) {
  const nowMs = deps.nowMs ?? Date.now();
  const enforced = deps.enforced ?? SUPPORTER_GATE_ENFORCED;
  const devUnlock = deps.devUnlock ?? isDevMarketingUnlock();
  if (devUnlock) {
    return { allowed: true, reason: 'dev_build', trialDaysLeft: 0, hasCode: false, deviceLimit: false };
  }
  /** @type {Record<string, any>} */
  let bag = {};
  try {
    bag =
      (await deps.storage.get([
        KEY_SUPPORTER_CODE,
        KEY_SUPPORTER_LICENSE,
        KEY_SUPPORTER_FIRST_SEEN_AT,
        KEY_SUPPORTER_OFFLINE_SINCE
      ])) || {};
  } catch {
    bag = {};
  }
  const firstSeenAtMs = Number.isFinite(bag[KEY_SUPPORTER_FIRST_SEEN_AT]) ? bag[KEY_SUPPORTER_FIRST_SEEN_AT] : null;
  const code = typeof bag[KEY_SUPPORTER_CODE] === 'string' ? bag[KEY_SUPPORTER_CODE] : '';
  let license = typeof bag[KEY_SUPPORTER_LICENSE] === 'string' ? bag[KEY_SUPPORTER_LICENSE] : '';
  const deviceId = await getOrCreateDeviceId(deps.storage);
  /** 証明書を確かめる(ほかの PC 用の証明書は無いものとして扱う=1コード1台)。 */
  const verifyHere = async (/** @type {string} */ tok) => {
    if (!tok) return null;
    const r = await verifyLicenseToken(tok, { nowMs, publicKeys: deps.publicKeys });
    return (await isLicenseForThisDevice(r.payload, deviceId)) ? r : null;
  };
  let v = await verifyHere(license);
  const hasCode = isValidSupporterCode(code);
  let deviceLimit = false;
  /** サーバーに届かず確かめられなかった(届いて答えが返ったときは false)。 */
  let unreachable = false;
  if (shouldRefreshLicense({ hasCode, payload: v && v.status !== 'bad_signature' ? v.payload : null, nowMs })) {
    const got = await fetchSupporterLicense(code, { fetchImpl: deps.fetchImpl, deviceId });
    unreachable = got == null;
    if (!unreachable && bag[KEY_SUPPORTER_OFFLINE_SINCE] != null) {
      try {
        if (deps.storage.remove) await deps.storage.remove([KEY_SUPPORTER_OFFLINE_SINCE]);
      } catch {
        /* 消せなくても次に届いたとき消す */
      }
    }
    if (got && 'deviceLimit' in got) deviceLimit = true;
    if (got && 'active' in got) {
      license = got.license || '';
      try {
        if (license) await deps.storage.set({ [KEY_SUPPORTER_LICENSE]: license });
        else if (deps.storage.remove) await deps.storage.remove([KEY_SUPPORTER_LICENSE]);
      } catch {
        /* 保存できなくても今回の判定には使う */
      }
      v = await verifyHere(license);
    }
  }
  const decision = decideFeatureAccess({
    enforced,
    licenseStatus: v ? v.status : null,
    licenseFeatures: v?.payload?.feat ?? null,
    firstSeenAtMs,
    nowMs
  });
  if (!decision.allowed && hasCode && unreachable) {
    const since = Number.isFinite(bag[KEY_SUPPORTER_OFFLINE_SINCE]) ? bag[KEY_SUPPORTER_OFFLINE_SINCE] : null;
    if (since == null || nowMs - since <= GRACE_MS) {
      if (since == null) {
        try {
          await deps.storage.set({ [KEY_SUPPORTER_OFFLINE_SINCE]: nowMs });
        } catch {
          /* 記録できなくても今回は開ける */
        }
      }
      return { allowed: true, reason: 'unverifiable', trialDaysLeft: 0, hasCode, deviceLimit, firstSeenAtMs };
    }
  }
  return { ...decision, hasCode, deviceLimit, firstSeenAtMs };
}

/**
 * マーケ HTML ができたときに呼ぶ。初めてならこの日からお試しを数え始める(2回目からは変えない)。
 * @param {StorageLike} storage
 * @param {number} [nowMs]
 * @returns {Promise<number>} 数え始めの時刻
 */
export async function startSupporterTrial(storage, nowMs = Date.now()) {
  const saved = (await storage.get([KEY_SUPPORTER_FIRST_SEEN_AT]))?.[KEY_SUPPORTER_FIRST_SEEN_AT];
  if (Number.isFinite(saved)) return saved;
  await storage.set({ [KEY_SUPPORTER_FIRST_SEEN_AT]: nowMs });
  return nowMs;
}

/**
 * コメビュの隅の「追憶のきらめき」の印を出すか(手元の証明書だけで決める=配信中に通信しない)。
 *   ★判定に失敗したら出さない側(配信画面に勝手にロゴが出るほうが困る)。
 * @param {{ storage: StorageLike, nowMs?: number, enforced?: boolean, publicKeys?: Readonly<Record<string, string>> }} deps
 */
export async function checkCreditBadge(deps) {
  const enforced = deps.enforced ?? SUPPORTER_GATE_ENFORCED;
  if (!enforced) return false;
  try {
    const bag = (await deps.storage.get([KEY_SUPPORTER_LICENSE, KEY_SUPPORTER_DEVICE])) || {};
    const license = typeof bag[KEY_SUPPORTER_LICENSE] === 'string' ? bag[KEY_SUPPORTER_LICENSE] : '';
    let v = license
      ? await verifyLicenseToken(license, { nowMs: deps.nowMs ?? Date.now(), publicKeys: deps.publicKeys })
      : null;
    if (v && !(await isLicenseForThisDevice(v.payload, String(bag[KEY_SUPPORTER_DEVICE] || '')))) v = null;
    return shouldShowCreditBadge({ enforced, licenseStatus: v ? v.status : null });
  } catch {
    return false;
  }
}

/**
 * 利用者が入れたコードを保存し、すぐ証明書を取りに行く。
 * @param {{ storage: StorageLike, code: string, fetchImpl?: typeof fetch }} p
 * @returns {Promise<'ok' | 'inactive' | 'unknown' | 'bad_format' | 'offline' | 'device_limit'>}
 */
export function saveSupporterCode(p) {
  return oneAtATime(() => saveSupporterCodeNow(p));
}

/**
 * @param {Parameters<typeof saveSupporterCode>[0]} p
 * @returns {ReturnType<typeof saveSupporterCode>}
 */
async function saveSupporterCodeNow(p) {
  const code = String(p.code || '').trim();
  if (!isValidSupporterCode(code)) return 'bad_format';
  // 読めないときはここで止まる(呼び出し側は通信できないときと同じ扱い)
  const bag = await p.storage.get([KEY_SUPPORTER_CODE, KEY_SUPPORTER_DEVICE]);
  const deviceId = isValidDeviceId(bag[KEY_SUPPORTER_DEVICE]) ? bag[KEY_SUPPORTER_DEVICE] : await getOrCreateDeviceId(p.storage);
  const got = await fetchSupporterLicense(code, { fetchImpl: p.fetchImpl, deviceId });
  if (got && 'unknownCode' in got) return 'unknown';
  const answer = got && 'active' in got ? got : null;
  const license = answer?.license || '';
  const refused = Boolean(got) && !answer?.active;
  // 前の証明書を残すのは、同じコードで断られていないときだけ。コードと証明書は1回で保存する
  const keepOld = !license && !refused && bag[KEY_SUPPORTER_CODE] === code;
  await p.storage.set({ [KEY_SUPPORTER_CODE]: code, ...(keepOld ? {} : { [KEY_SUPPORTER_LICENSE]: license }) });
  if (!got) return 'offline';
  if (!answer) return 'device_limit';
  return answer.active ? 'ok' : 'inactive';
}
