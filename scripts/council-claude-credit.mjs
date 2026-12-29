// council-claude-credit.mjs — 会議の統括・統合の席に Claude を、Ultra の「毎月 $200 の API クレジット」で座らせる（2026-12-29）。
//
// なぜ要るか: クレジットは前払い・持ち越しなしで、ほぼ毎月使わずに消えていた（claude_credit.py 冒頭）。
//   会議の統合（全員の回答を1案にまとめる工程）は質が結論を左右するので、消えるお金で一番強い頭脳を座らせる。
//
// 新しい課金を起こさないための決まり（どれも web-ios-android/docs/ai-workflows/tools/claude_credit.py と同じ）:
//   - 鍵はユーザー環境変数 ANTHROPIC_CREDIT_API_KEY。ANTHROPIC_API_KEY は使わない・PC 全体に置かない。
//     鍵はこのファイルの1リクエストの x-api-key にだけ載せる（子プロセスにも渡さない）。
//   - 帳簿は claude_credit.py と同じ <LOCALAPPDATA>/llm-proxy/claude-credit-ledger.jsonl。dispatch の claude-api と財布を共有する。
//   - 使ってよい額も同じ: 毎月18日(JST)始まりのサイクルで $140、次の付与日の4日前から $195（残しても消えるため）。
//     環境変数 CLAUDE_CREDIT_CYCLE_DAY / CLAUDE_CREDIT_BUDGET_USD / CLAUDE_CREDIT_LAST_DAYS_BUDGET_USD も同じ名前で効く。
//   - 1回の上限 COUNCIL_CLAUDE_MAX_USD（既定 $0.50）。呼ぶ前に最悪の費用を見積もり、上限か残りを超えるなら呼ばない。
//   - 上限に達したら席に着かない（meeting.mjs は従来の統合順へ落ちる）。
//   - Claude Code 経由（購入残高から引かれる）は使わない。Messages API を直接呼ぶ（クレジットの対象）。
//
// 料金（$/100万トークン）: Opus 5.6・5.5 とも入力 $4・出力 $20（claude_credit.py の DEFAULT_MODEL 注記・12/29 確認）。
//   表に無いモデルは呼ばない（費用を記録できないまま使うと上限が効かない）。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const KEY_ENV = 'ANTHROPIC_CREDIT_API_KEY';
export const DEFAULT_MODEL = 'claude-opus-5-6';

/** $/100万トークン。キャッシュは使わない（会議の入力は毎回ちがう）。 */
export const PRICES = {
  'claude-opus-5-6': { in: 4, out: 20 },
  'claude-opus-5-5': { in: 4, out: 20 },
};

const num = (v, d) => (String(v ?? '').trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : d);
const CYCLE_DAY = () => num(process.env.CLAUDE_CREDIT_CYCLE_DAY, 18);
const BUDGET = () => num(process.env.CLAUDE_CREDIT_BUDGET_USD, 140);
const LAST_DAYS_BUDGET = () => num(process.env.CLAUDE_CREDIT_LAST_DAYS_BUDGET_USD, 195);
const LAST_DAYS = 4;
const JST_MS = 9 * 3600 * 1000;
/** 統合の出力上限。3000 では手順4つ＋4見出しを書き切れず途中切れした（12/29 の比較）。6000 で 2/2・2852字/1950字・$0.12/$0.08。 */
export const CREDIT_SYNTH_MAX_TOKENS = 6000;
/** ふつうの回答（400〜900字の依頼）の出力上限。1600 だと日本語で切れる余地があるので少し広げる。 */
export const CREDIT_ANSWER_MAX_TOKENS = 2400;
export const MAX_USD_PER_CALL = () => num(process.env.COUNCIL_CLAUDE_MAX_USD, 0.5);

export function ledgerPath() {
  const base = path.join(process.env.LOCALAPPDATA || os.homedir(), 'llm-proxy');
  return path.join(base, 'claude-credit-ledger.jsonl');
}

/** このサイクルの [始まり, 次の付与日] を、JST の CYCLE_DAY 0:00 で（UTC の Date として）返す。 */
export function cycleBounds(now = new Date()) {
  const day = CYCLE_DAY();
  const j = new Date(now.getTime() + JST_MS); // UTC の各欄を JST の暦として読む
  let y = j.getUTCFullYear();
  let m = j.getUTCMonth();
  if (j.getUTCDate() < day) { m -= 1; if (m < 0) { m = 11; y -= 1; } }
  const start = new Date(Date.UTC(y, m, day) - JST_MS);
  const next = new Date(Date.UTC(m === 11 ? y + 1 : y, (m + 1) % 12, day) - JST_MS);
  return [start, next];
}

export function budgetNow(now = new Date()) {
  const [, next] = cycleBounds(now);
  return (next.getTime() - now.getTime()) <= LAST_DAYS * 86400000 ? LAST_DAYS_BUDGET() : BUDGET();
}

export function spentThisCycle(now = new Date(), file = ledgerPath()) {
  const [start] = cycleBounds(now);
  let text = '';
  // 帳簿が無いときだけ 0。読めない（権限・I/O）ときは支出が分からないので例外にし、呼ばない側に倒す（2026-12-29 別AIレビュー）。
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return 0; throw e; }
  let total = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const rec = JSON.parse(line);
      if (Date.parse(rec.at) >= start.getTime()) total += Number(rec.cost_usd) || 0;
    } catch { /* 壊れた行は数えない（claude_credit.py と同じ） */ }
  }
  return Math.round(total * 10000) / 10000;
}

/** 使ってよい残り（ドル）。 */
export function leftUsd(now = new Date(), file = ledgerPath()) {
  return Math.max(0, budgetNow(now) - spentThisCycle(now, file));
}

/** 席に着けない理由（着けるなら null）。 */
export function unavailableReason({ model = DEFAULT_MODEL, now = new Date(), file = ledgerPath(), env = process.env } = {}) {
  if (!env[KEY_ENV]) return `${KEY_ENV} が無い`;
  if (!PRICES[model]) return `料金表に無いモデル ${model}（費用を記録できないので呼ばない）`;
  let left;
  try { left = leftUsd(now, file); } catch (e) { return `帳簿を読めない（${e.code || e.message}・${file}）ので呼ばない`; }
  if (left < MAX_USD_PER_CALL()) return `API クレジットの残り $${left.toFixed(2)} が1回の上限 $${MAX_USD_PER_CALL()} を下回った（帳簿 ${file}）`;
  return null;
}

/** 日本語は1字≒1.3トークンで見積もる（council-synth.mjs の TOKENS_PER_CHAR と同じ・多めに出る側）。 */
export function worstCaseUsd(model, promptChars, maxTokens) {
  const p = PRICES[model];
  if (!p) return Infinity;
  return (Math.ceil(promptChars * 1.3) * p.in + maxTokens * p.out) / 1e6;
}

export function costOfUsage(model, usage = {}) {
  const p = PRICES[model];
  if (!p || !usage) return 0;
  const inTok = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
  return Math.round((inTok * p.in + (usage.output_tokens || 0) * p.out)) / 1e6;
}

export function nowAt() {
  return new Date(Date.now() + JST_MS).toISOString().replace(/\.\d{3}Z$/, '+09:00');
}

/** 帳簿に1行足す。at を渡すとその時刻で書く（精算は予約と同じ at にし、サイクルの境目をまたいでも同じサイクルで相殺させる）。 */
export function record(cost, model, ok, file = ledgerPath(), kind, at = nowAt()) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const rec = { at, cost_usd: Math.round((cost || 0) * 1e6) / 1e6, model, cwd: 'council', ok: !!ok };
  if (kind) rec.kind = kind;
  fs.appendFileSync(file, JSON.stringify(rec) + '\n');
}

/** lock を待つ長さ。Windows では別プロセスが書いたばかりの帳簿の読み取りが 10秒ほど詰まることがある（2026-12-29 会社PCで実測）ので、それより長く待つ。 */
const LOCK_WAIT_MS = () => num(process.env.CLAUDE_CREDIT_LOCK_WAIT_MS, 30000);
/** 判定と予約はふつう数ミリ秒で終わる。これより古い lock は持ち主が途中で落ちた残りとみなす（上の詰まりより十分長く）。 */
const LOCK_STALE_MS = 120000;
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const inoOf = (f) => { try { return fs.statSync(f, { bigint: true }).ino; } catch { return null; } };
let lockSeq = 0;

/** lock を、ファイルの番号（ino）が ino と同じときだけ外す。パスを直接消さず、自分だけの名前へ rename してから番号を確かめる
 *  （rename は1本しか通らない）。違ったら元の名前へ戻す（link は既にあれば失敗するので、新しい lock を潰さない）。
 *  中身は読まない: Windows では作ったばかりの lock を読むと 10秒詰まることがあった（2026-12-29 実測）。 */
function releaseIfSame(lock, ino) {
  const mine = `${lock}.${process.pid}.${Date.now()}.${++lockSeq}.del`;
  try { fs.renameSync(lock, mine); } catch { return false; }
  const same = inoOf(mine) === ino;
  if (!same) { try { fs.linkSync(mine, lock); } catch { /* 先に別の lock がある */ } }
  try { fs.unlinkSync(mine); } catch { /* 既に無い */ }
  return same;
}

/** 帳簿の判定と予約を、別のプロセスとも1本ずつにする（<帳簿>.lock を排他作成する）。
 *  取れないまま待ち時間（既定30秒）が尽きたら呼ばない（上限が甘くなる側に倒さない。stat などが失敗し続けても同じ期限で止まる）。
 *  外すのは自分が作った lock（同じファイル番号）だけ。120秒より古い lock は、見たときと同じファイルのときだけ外す（2026-12-29 別AIレビュー）。 */
export function withLedgerLock(file, fn) {
  const lock = file + '.lock';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const until = Date.now() + LOCK_WAIT_MS();
  let myIno;
  let fd;
  for (;;) {
    try {
      // 作った lock は外し終えるまで開いたままにする。開いている間はファイル番号が他のファイルに使い回されない
      //  （Linux は消えたファイルの番号をすぐ次に使うので、閉じると他人の新しい lock を自分のものと見誤る。CI で実測）。
      fd = fs.openSync(lock, 'wx');
      myIno = fs.fstatSync(fd, { bigint: true }).ino;
      break;
    } catch (e) {
      if (fd !== undefined) { try { fs.closeSync(fd); } catch { /* 閉じ済み */ } fd = undefined; }
      if (e.code !== 'EEXIST') throw e;
    }
    try {
      const st = fs.statSync(lock, { bigint: true });
      if (Date.now() - Number(st.mtimeMs) > LOCK_STALE_MS) releaseIfSame(lock, st.ino);
    } catch { /* 見ている間に消えた: 期限の判定へ進む */ }
    if (Date.now() > until) throw new Error(`claude-credit: 帳簿の lock（${lock}）が ${LOCK_WAIT_MS() / 1000} 秒取れないので呼ばない`);
    sleepSync(20);
  }
  try { return fn(); } finally {
    try { releaseIfSame(lock, myIno); } finally { fs.closeSync(fd); }
  }
}

/** 席の決め方（2026-12-29 別AIレビュー）。ANTHROPIC_API_KEY（従量・帳簿なし）と同じモデルでも、クレジットが使えるならクレジットの席を優先する。
 *  以前はクレジットの席を外して従量の席を残したので、統合が同じラベルの従量の鍵で走り、上限が効かなかった。 */
export function seatPlan({ anthroKey, anthroModel, creditModel, creditWhy }) {
  const credit = !creditWhy;
  return { credit, anthro: !!anthroKey && !(credit && anthroModel === creditModel) };
}

/**
 * クレジットの鍵で Messages API を1回呼ぶ。帳簿の上限と1回の上限を呼ぶ前に確かめ、使った額を帳簿に書く。
 * 戻り値は本文。失敗は例外（meeting.mjs の席の失敗として扱われる）。
 */
export async function creditChat(model, prompt, system = '', timeoutMs = 180000, maxTokens = 1600, { file = ledgerPath(), onUsage } = {}) {
  const est = worstCaseUsd(model, String(prompt).length + String(system || '').length, maxTokens);
  // 2026-12-29 別AIレビュー: 判定から記録までの間に、同時に走る呼び出し（COUNCIL_SAMPLES>1・並列の会議）が同じ残りで通り、上限を超えていた。
  //  判定と、最悪の見積もりの「予約」の書き込みを、帳簿の lock の中で1本ずつ行う（別プロセスの会議とも）。応答が来たら実額との差を書き戻す。
  //  応答の前に失敗した（通信の例外・時間切れ）ときや、応答の本体が読めず請求額が分からないときは、予約を残す（上限が甘くなる側に倒さない）。
  const reservedAt = withLedgerLock(file, () => {
    const why = unavailableReason({ model, file });
    if (why) throw new Error('claude-credit: ' + why);
    const cap = Math.min(MAX_USD_PER_CALL(), leftUsd(new Date(), file));
    if (est > cap) throw new Error(`claude-credit: 見積もり $${est.toFixed(3)} が上限 $${cap.toFixed(2)} を超えるので呼ばない`);
    const at = nowAt();
    record(est, model, false, file, 'reserve', at);
    return at;
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const body = { model, max_tokens: maxTokens, messages: [{ role: 'user', content: prompt }] };
    if (system) body.system = system;
    let r;
    try {
      r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json', 'x-api-key': process.env[KEY_ENV], 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(body),
      });
    } catch (e) {
      throw new Error('claude-credit: 応答の前に失敗した（予約 $' + est.toFixed(3) + ' は帳簿に残す）: ' + (e?.message || e));
    }
    let parsed = true;
    const j = await r.json().catch(() => { parsed = false; return {}; });
    const cost = costOfUsage(model, j.usage);
    const text = (j?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    const ok = r.ok && !j.error && !!text && j.stop_reason !== 'max_tokens';
    // 応答が来たら予約を実額に直す（予約と同じ at で書く）。usage があれば失敗でも請求されているので実額。
    //  本体が読めて usage が無いエラー応答（!r.ok か error）だけ、請求なしとして予約を戻す。
    //  成功なのに usage が無い・本体が読めないときは請求額が分からないので予約を残す（2026-12-29 別AIレビュー）。
    if (j.usage) record(cost - est, model, ok, file, 'settle', reservedAt);
    else if (parsed && (!r.ok || j.error)) record(-est, model, ok, file, 'settle', reservedAt);
    if (onUsage) onUsage({ cost, usage: j.usage || null, stop: j.stop_reason || null });
    if (!r.ok || j.error) throw new Error('HTTP ' + r.status + ' ' + (j.error?.message || JSON.stringify(j).slice(0, 160)));
    if (!text) throw new Error('empty content');
    if (j.stop_reason === 'max_tokens') throw new Error(`truncated (stop_reason=max_tokens, out_tokens=${j.usage?.output_tokens}, max_tokens=${maxTokens})`);
    return text;
  } finally { clearTimeout(timer); }
}
