/**
 * コメント行のアカウント種別(accountStatus)の読み方の正本。読む側はここだけを通す。
 *
 * 公式の定義: n-air-app/nicolive-comment-protobuf の proto/dwango/nicolive/chat/data/atoms.proto、
 *   message Chat { enum AccountStatus { Standard = 0; Premium = 1; } AccountStatus account_status = 4; }
 * (syntax = "proto3"。account_status に optional は付いていない)。
 * proto3 では既定値 0 は通信に載らないので、一般の人の Chat は field 4 が無いまま届く。
 *
 * 保存の約束(書く側): 通信(NDGR)の Chat を解読した行は、field 4 が無ければ 0(一般)を明示して保存する
 * (ndgrDecode.js decodeChat)。だから保存された行では
 *   1 = プレミアム / 0 = 一般 / 数が無い = 不明(画面だけから読んだ行・この約束より前に保存された通信の行)。
 * 数が無い通信の行を「一般」と読まないのは、#1457 より前の生放送の行は種別が畳み込みで落ちていて
 * プレミアムの人も数が無いため。2 以上は公式の定義に無いので不明として扱う。
 */

export const ACCOUNT_STATUS_STANDARD = 0;
export const ACCOUNT_STATUS_PREMIUM = 1;

/** @typedef {'premium'|'standard'|'unknown'} AccountKind */

/**
 * @param {unknown} accountStatus
 * @returns {AccountKind}
 */
export function accountKindFromStatus(accountStatus) {
  if (accountStatus === ACCOUNT_STATUS_PREMIUM) return 'premium';
  if (accountStatus === ACCOUNT_STATUS_STANDARD) return 'standard';
  return 'unknown';
}

/**
 * @param {unknown} row
 * @returns {AccountKind}
 */
export function accountKind(row) {
  if (!row || typeof row !== 'object') return 'unknown';
  return accountKindFromStatus(/** @type {{ accountStatus?: unknown }} */ (row).accountStatus);
}

/**
 * @param {unknown} accountStatus
 * @returns {boolean}
 */
export function isPremiumAccountStatus(accountStatus) {
  return accountStatus === ACCOUNT_STATUS_PREMIUM;
}

/** @type {Record<AccountKind, number>} */
const KIND_RANK = { unknown: 0, standard: 1, premium: 2 };

/**
 * 同じ人の行を1人にまとめるときの種別。プレミアム > 一般 > 不明(一度でもプレミアムならプレミアム)。
 * 不明どうしなら undefined。
 * @param {unknown} current
 * @param {unknown} next
 * @returns {0|1|undefined}
 */
export function strongerAccountStatus(current, next) {
  const a = accountKindFromStatus(current);
  const b = accountKindFromStatus(next);
  const kind = KIND_RANK[b] > KIND_RANK[a] ? b : a;
  if (kind === 'premium') return ACCOUNT_STATUS_PREMIUM;
  if (kind === 'standard') return ACCOUNT_STATUS_STANDARD;
  return undefined;
}

/**
 * 応援者・コメントした人の名前の横の会員種別の印。不明は空。
 * @param {unknown} accountStatus
 * @returns {string}
 */
export function memberAccountBadgeHtml(accountStatus) {
  const kind = accountKindFromStatus(accountStatus);
  if (kind === 'premium') return '<span class="mkt-acct-badge mkt-acct-badge--prem">プレミアム</span>';
  if (kind === 'standard') return '<span class="mkt-acct-badge mkt-acct-badge--reg">一般</span>';
  return '';
}
