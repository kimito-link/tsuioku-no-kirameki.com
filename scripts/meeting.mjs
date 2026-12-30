#!/usr/bin/env node
/**
 * 会議ハーネス: 同じ問いを「無料クラウド4系統 + ローカル ollama 数体」に投げ、
 * 回答を集めて出力する。司令塔(Claude Code)が集約・裏取りする前提の素材集め用。
 *
 * 使い方:
 *   node scripts/meeting.mjs path/to/question.txt [--out path/to/answers.json]
 *   または node scripts/meeting.mjs --q "問い文字列"
 *
 * 2026-06-17 改修: 動的ルーティングを導入。
 *   既定では「お題を1体で分類 → そのカテゴリに効く 3〜4体だけ召集 → 批判役だけ
 *   他案を読んで1往復」する。重いローカル大物の常時起動を避け、待ち時間と歩留まりを改善。
 *   選抜は council-roles.mjs の weightOf で速度を考慮し、重いローカルは既定1体までに制限。
 *   退避弁:
 *     COUNCIL_FULL=1   … 従来どおり全メンバー召集（ルーティングを無効化）
 *     COUNCIL_AB=1     … 全員集合とルーティング選抜の両方を回して結果を並べる(新旧A/B)
 *     COUNCIL_ROLES=0  … 役割注入そのものを切る（素の問いだけ投げる従来動作）
 *     COUNCIL_MAX_HEAVY=N … 重いローカルを1ラウンドに何体まで入れるか（既定1）
 *
 * キーは User スコープ env から読む(setx 永続済)。呼ぶ側(PowerShell)が User スコープを
 * Set-Item で現プロセスに流し込んでから node を起動すること。
 *
 * 詳細・動くモデルと罠は memory/reference-free-cloud-llm-apis.md を参照。
 */
import { readFileSync, writeFileSync, existsSync, unlinkSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// 記録の保存先はスクリプト位置基準（cwd非依存）。scout-models.mjs:28 と同じ流儀にして、
// どのディレクトリから起動しても scout が読む council/ に落ちるようにする。
const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
import {
  buildSystem, roleOf, ROLE_LABEL,
  classifyPrompt, parseCategory, selectMembers, CATEGORIES, weightOf,
  classifyByDecisions, DECISIONS_MODEL,
} from './council-roles.mjs';
import { LINEUP, ENV_NAMES } from './council-lineup.mjs';
import {
  orderSynthChain, shouldWaitAndRetry,
  SYNTH_MAX_TOKENS, buildSynthSystem, buildSynthPrompt, checkSynthAnswer, pickLeastIncomplete,
} from './council-synth.mjs';
import { creditChat, seatPlan as creditSeatPlan, unavailableReason as creditUnavailableReason, DEFAULT_MODEL as CREDIT_DEFAULT_MODEL, CREDIT_SYNTH_MAX_TOKENS, CREDIT_ANSWER_MAX_TOKENS } from './council-claude-credit.mjs';

const args = process.argv.slice(2);
let question = '';
let outPath = '';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--q') question = args[++i] || '';
  else if (args[i] === '--out') outPath = args[++i] || '';
  else if (!question && args[i] && !args[i].startsWith('--')) question = readFileSync(args[i], 'utf8');
}
if (!question.trim()) {
  console.error('質問が空です。node scripts/meeting.mjs <file> か --q "..." を渡してください。');
  process.exit(1);
}

// ── 重いローカルの共有スロット（2026-06-22・並列対応へ方針転換）─────────────
// 方針: 能力重視で会議は何本でも並列に走らせてよい。ただし VRAM 12GB(RTX 4070 Ti) では
// deepseek-r1:14b≒10.3GB 級の「重いローカル」を2本同時に載せると、Ollama がロード↔アンロードを
// 往復(スワッシング)して最悪の固まりを生む。そこで「重いローカルだけ」を PC 全体で
// MAX_HEAVY_SLOTS 体までに制限する共有スロットを持つ。スロットが空いていなければ、その会議は
// 待たずに重いローカルを諦め、クラウドの強モデルへ自動で振り替える（後段の振り替えで使用）。
//   - 会議プロセスそのものは拒否しない（並列OK）。クラウドは VRAM 無関係なので無制限に並走できる。
//   - スロットはチャット/端末をまたいで共有（同じ Temp のファイル群で表現）。
//   - 退避弁: COUNCIL_MAX_HEAVY_SLOTS=N で同時許容数を変更（既定1）。0 で重いローカル全面禁止。
const HEAVY_DIR = join(tmpdir(), 'council-heavy-slots');
const MAX_HEAVY_SLOTS = Number(process.env.COUNCIL_MAX_HEAVY_SLOTS ?? 1);
const SLOT_STALE_MS = Number(process.env.COUNCIL_SLOT_STALE_MS) || 20 * 60 * 1000;
function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
/** 現在有効な（生きていて陳腐でない）重いスロットの保持者数を数える。陳腐は掃除。 */
function countHeavySlots() {
  try {
    if (!existsSync(HEAVY_DIR)) { mkdirSync(HEAVY_DIR, { recursive: true }); return 0; }
    let n = 0;
    for (const f of readdirSync(HEAVY_DIR)) {
      const p = join(HEAVY_DIR, f);
      let info = {};
      try { info = JSON.parse(readFileSync(p, 'utf8')); } catch { /* 壊れ=陳腐 */ }
      const fresh = info.pid && pidAlive(info.pid) && (Date.now() - (info.at || 0) < SLOT_STALE_MS);
      if (fresh) n++; else { try { unlinkSync(p); } catch { /* 無視 */ } }
    }
    return n;
  } catch { return 0; }
}
let heavySlotPath = '';
/** 重いローカルを使ってよいか確保を試みる。確保できたら true（このプロセスがスロット保持）。 */
function tryAcquireHeavySlot() {
  if (MAX_HEAVY_SLOTS <= 0) return false;
  if (heavySlotPath) return true; // 既に保持
  if (countHeavySlots() >= MAX_HEAVY_SLOTS) return false; // 満杯 → 重いローカルは諦める
  try {
    mkdirSync(HEAVY_DIR, { recursive: true });
    const p = join(HEAVY_DIR, `slot-${process.pid}.json`);
    writeFileSync(p, JSON.stringify({ pid: process.pid, at: Date.now() }), 'utf8');
    heavySlotPath = p;
    return true;
  } catch { return false; }
}
function releaseHeavySlot() {
  if (!heavySlotPath) return;
  try { if (existsSync(heavySlotPath)) unlinkSync(heavySlotPath); } catch { /* 無視 */ }
  heavySlotPath = '';
}
process.on('exit', releaseHeavySlot);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(sig, () => { releaseHeavySlot(); process.exit(130); });
}

const ROLES_ON = process.env.COUNCIL_ROLES !== '0';
const FULL = process.env.COUNCIL_FULL === '1';
const AB = process.env.COUNCIL_AB === '1';
const FAST = process.env.COUNCIL_FAST === '1'; // 批判役もクラウドに回して最速化（深さより速度）

// ── 質向上スイッチ（2026-06-22 追加・既定は従来動作のまま＝全OFF相当）──────────
// いずれもエンジン（モデルの地頭）は変えず「議論の回し方」を改善する。副作用は時間増と
// 重いローカルの再呼び出しによるTOリスク増。デグレ時は env を外せば即・従来動作に戻る。
//   COUNCIL_QUALITY=1   … 下の4つをまとめてON（推奨プリセット）
//   COUNCIL_SAMPLES=N   … ④各メンバーをN回サンプリングし最長回答を採用（既定1=従来）
//   COUNCIL_CRITICS=N   … ③批判役を最大N体召集（既定1）。多視点で穴を拾う
//   COUNCIL_REVISE=1    … ①批判を受けて、指摘された側が2巡目で答えを修正する
//   COUNCIL_SYNTH=1     … ②統括(lead)役が全回答を読んで最後に1案へ統合する
// 2026-07-04 会議品質向上設計: SAMPLES は「回数で稼ぐ」施策で費用対効果が低いと判定し、
// QUALITY時の既定を2→1に変更（諮問結果: 冗長サンプリングより1発で深い出力を狙う方が
// TPD/レート制限下で効率的）。明示指定 COUNCIL_SAMPLES=N は退避弁として存続。
const QUALITY = process.env.COUNCIL_QUALITY === '1';
const SAMPLES = Math.max(1, Number(process.env.COUNCIL_SAMPLES) || 1);
const CRITICS = Math.max(1, Number(process.env.COUNCIL_CRITICS) || (QUALITY ? 2 : 1));
const REVISE = process.env.COUNCIL_REVISE === '1' || QUALITY;
// 2026-08-16: SYNTH(②統合)を既定ONに反転（退避弁 COUNCIL_SYNTH=0 で従来動作）。
//  根拠: 統合は「全員の回答を1案に束ねる」会議の最終成果物であり、+1コールで得られる
//  費用対効果が最も高い。従来は QUALITY を明示した会議でしか走らず、84件の実績では
//  30件がQUALITY痕跡を持ちながら統合がJSONに残ったのは10件だけだった——原因は
//  「統合が一発勝負でリトライ無し・失敗しても無言」という欠陥（2026-08-13に修正済み。
//  TPM 429なら待って再試行→priority次点へフォールバック→全滅時は明示ログ）。
//  反転のゲート（Fable設計の基準）: 修正後のQUALITY実会議2回で統合が2/2成立すること。
//  実測: 2回とも groq/gpt-oss-120b が統合を成立させ「成功 6/6」（歴史値は6/12＝50%）。
//  なお CRITICS(批判2体)・REVISE(2巡目)・MAX_MEMBERS までを含む QUALITY 全体の既定化は
//  まだ行わない: 1会議あたりのトークン消費が概ね2倍になりTPD枯渇のリスクがあるため、
//  本反転の運用実績（record.meta.events の tpd-exhausted 件数）を見てから判断する
//  （「1つ直したら測ってから次」）。
const SYNTH = process.env.COUNCIL_SYNTH !== '0' || QUALITY;
// 統合役を「最強クラウド」に固定するか（2026-07-04設計・既定ON）。0で従来のlead選出に戻す。
const SYNTH_STRONG = process.env.COUNCIL_SYNTH_STRONG !== '0';
// 2026-07-03 設計: QUALITY時はCRITICS=2が2席使うため want 側が痩せないよう既定+1(5)。
const MAX_MEMBERS = Number(process.env.COUNCIL_MAX_MEMBERS) || (QUALITY ? 5 : 4);

const G = process.env.GROQ_API_KEY, N = process.env.NVIDIA_API_KEY, O = process.env.OPENROUTER_API_KEY, E = process.env.GEMINI_API_KEY;
// SambaNova Cloud（OpenAI互換）。2026-07-31追加: Free Tierは支払い方法未登録時に自動適用され
// カード登録不要。ただしMiniMax-M2.7のように「カタログには残るが402で無料枠対象外」という
// glm-5.2型の劣化パターンがあり得るため、採用エントリにはliveProbe必須（council-lineup.mjs参照）。
const SN = process.env.SAMBANOVA_API_KEY;
// Mistral AI La Plateforme（OpenAI互換）。2026-08-05追加: 無料枠はカード登録不要で、
// 実機で6モデル200・2並列200を裏取り済み（council-lineup.mjs のエントリコメント参照）。
// 月次クォータ枯渇時の挙動（429で止まるか課金に移るか）がAPI側から判別できないため、
// 採用エントリには liveProbe 必須。
const MI = process.env.MISTRAL_API_KEY;
// さくらのAI Engine（OpenAI互換・Bearer "<UUID>:<シークレット>"）。2026-11-18追加: 基盤モデル無償プランは
// 月3,000回で、超えると課金ではなく 429 で止まる（manual.sakura.ad.jp/cloud/ai-engine/02-howto.html）。
// "preview/" のモデルは予告なく変わる・終わるため、採用エントリには liveProbe を付ける。
const SK = process.env.SAKURA_AI_ENGINE_TOKEN;
// Kilo Gateway（OpenAI互換）。2026-12-22追加: ":free" / "-free" のモデルは鍵なしで呼べる（りんくのPCで実測）。
// 鍵が無くても動くので requires は空。KILO_API_KEY があれば付ける（無料枠の上限が上がる）。
const KL = process.env.KILO_API_KEY || '';
// Cloudflare Workers AI（OpenAI互換）。トークン1つ＋アカウントID(公開情報)で叩ける無料枠。
// 2026-06-27 実機確認: glm-5.2 / nemotron-3-120b / kimi-k2.7-code が 200＋本文で返ることを裏取り済み。
// ★2026-09-16: Workers AI は **CF_WORKERS_AI_TOKEN を優先**する。
//  CLOUDFLARE_API_TOKEN（ゾーンDNS用途で発行されたトークン）はアカウント系の権限が無く、
//  Workers AI を叩くと 401 Authentication error になる。この日、CF勢6体全員が毎回401で
//  落ちていた真因がこれだった（トークン自体は verify で active・ゾーン一覧も200なので
//  「生きている」と誤認しやすい。**見えている≠その機能が使える**）。
//  正しいトークンは最初から環境変数 CF_WORKERS_AI_TOKEN にあり、
//  web-ios-android/docs/ai-workflows/MULTI-BRAIN-HOWTO.md が「権限はWorkers AIだけ」と
//  規約化していた。会議側が古い変数名を読み続けていただけ＝人の作業もダッシュボードも不要だった。
//  旧名もフォールバックに残す（旧名しか持たない環境を壊さないため）。
const CF = process.env.CF_WORKERS_AI_TOKEN || process.env.CLOUDFLARE_API_TOKEN;
const CF_ACC = process.env.CLOUDFLARE_ACCOUNT_ID;
// OLLAMA_HOST は "0.0.0.0:11434" のようにスキームなしのことがある → 補う。127.0.0.1 で叩く。
let OLLAMA = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';
if (!/^https?:\/\//.test(OLLAMA)) OLLAMA = 'http://' + OLLAMA;
OLLAMA = OLLAMA.replace('0.0.0.0', '127.0.0.1');

/** @typedef {{label:string, role:string, kind:string, run:(prompt:string, system?:string, o?:{minOutTokens?:number})=>Promise<string>}} Member */

/**
 * 出力上限を呼び出しごとに引き上げる（2026-11-10・②統合用）。o.minOutTokens が無ければ何も変えない。
 * 名簿の opts に max_tokens を実測で決めてあるモデル（例: groq/qwen3.8-27b の800）は、その値を動かさない
 * ——上げると構造的に落ちると確かめてある値だから。
 */
function outOpts(opts, o) {
  if (!o?.minOutTokens || opts?.max_tokens) return opts;
  return { ...(opts || {}), max_tokens: o.minOutTokens };
}

/**
 * thinking 系モデル（qwen3.6-27b / qwen3-32b 等）が content に混ぜる <think>…</think> を除去する。
 * 司令塔Claudeの統合を汚さないため。閉じタグが無い片割れ（max_tokens切れ）も頭から本文を救う。
 * 2026-06-25 追加: Groq の qwen3.6-27b 実機で <think> 混入を確認したため。
 */
function stripThinking(text) {
  if (!text) return text;
  let t = text.replace(/<think>[\s\S]*?<\/think>/gi, '');
  // 開きタグだけ残った場合（生成途中で切れた）は、最後の </think> 以降か、無ければ元のまま返す。
  if (/<think>/i.test(t)) {
    const close = t.lastIndexOf('</think>');
    t = close >= 0 ? t.slice(close + 8) : t.replace(/<think>[\s\S]*$/i, '');
  }
  return t.trim() || text.trim(); // 全部 think だった異常時は元を返す（空回答にしない）
}

// ── TPD(1日トークン上限)枯渇のセッション内検知（2026-07-04 追加）──────────────
// 背景: 実機で groq/llama-3.3-70b-versatile が「Limit 100000, Used 99486... tokens per day (TPD)」
//   で429 FAILEDする事例を確認。同日中は何度リトライしても回復しないため、検知したら「本セッション」
//   の以降のラウンド・敗者復活の対象から外す。翌日はプロセス再起動で自然にリセットされるため
//   フラグは永続化しない（永続化すると枯渇解消後も除外され続ける事故になる）。
// 注意: TPM(1分あたり上限)は数十秒〜1分で回復するため、TPDと区別してセッション除外の
//   対象にしない（実機確認: "tokens per minute (TPM)" は誤検知しやすく、TPD専用の文言で絞る）。
const exhaustedLabels = new Set();
function isTpdExhaustedError(message) {
  return /tokens per day|\bTPD\b/i.test(String(message || ''));
}

/** OpenAI互換チャットを叩く。system 任意。 */
async function openaiChat(url, key, model, prompt, system = '', extra = {}, timeoutMs = 150000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const messages = system ? [{ role: 'system', content: system }, { role: 'user', content: prompt }]
                            : [{ role: 'user', content: prompt }];
    const r = await fetch(url, {
      method: 'POST', signal: ctrl.signal,
      // 鍵なしで呼べる経路（Kilo の無料モデル）では Authorization を付けない（"Bearer " だけ送ると 401 になり得る）。
      headers: { 'Content-Type': 'application/json', ...(key ? { 'Authorization': 'Bearer ' + key } : {}) },
      body: JSON.stringify({ model, messages, max_tokens: 1600, temperature: 0.6, ...extra })
    });
    const j = await r.json();
    if (!r.ok || j.error) {
      const msg = 'HTTP ' + r.status + ' ' + (j.error?.message || JSON.stringify(j).slice(0, 120));
      if (r.status === 429 && isTpdExhaustedError(msg)) {
        throw Object.assign(new Error(msg), { tpdExhausted: true });
      }
      throw new Error(msg);
    }
    const msg = j?.choices?.[0]?.message;
    const finish = j?.choices?.[0]?.finish_reason;
    const reasoningText = msg?.reasoning_content || msg?.reasoning || '';
    // ★2026-10-17: 本文が空で reasoning だけ、かつ finish_reason が 'length' のときは採用しない。
    //  それは「最終回答に至る前に上限を使い切った推論の途中経過」で、回答ではなく独白。
    //  実会議(COUNCIL_FULL・20体)で cloudflare/glm-4.7-flash(5975字)と nvidia/deepseek-v4.1-flash(5898字)が
    //  "Analyze the Request: ..." / "We need answer in Japanese..." をそのまま回答として出し、統合(digest)を
    //  9109字に膨らませていた。失敗(FAILED)として正直に数えれば、日報の成績にも出て撤去判断の材料になる。
    //  ★finish が 'stop' で本文が空のときは従来どおり reasoning を回答に使う（glm-4.7-flash 等が
    //  最終回答を reasoning フィールドに入れる型。2026-07-04 実機確認）。
    // ★2026-12-22: 失敗の記録に「出力トークン数／上限」を足した。reasoning_len（返ってきた推論の字数）だけだと、
    //  12/09 の cloudflare/gpt-oss-20b のように「推論88字なのに上限切れ」の原因（推論で使い切ったのか・
    //  本文が別の欄に出て捨てられたのか）を後から判別できなかった。usage.completion_tokens は各社とも返す。
    const outTok = j?.usage?.completion_tokens;
    const tokNote = (outTok != null ? ' out_tokens=' + outTok : '') + ' max_tokens=' + (extra?.max_tokens ?? 1600);
    if (!msg?.content && reasoningText && finish === 'length') {
      throw new Error('reasoning-only (finish=length): 推論で上限を使い切り最終回答なし (reasoning_len=' + String(reasoningText).length + tokNote + ')');
    }
    // reasoning系モデル(glm-4.7-flash等)は content が null で reasoning フィールドに
    // 中身を返すことがある(2026-07-04 実機確認)。content優先だが、無ければreasoningで救う。
    const content = msg?.content || reasoningText || '';
    if (!content) throw new Error('empty content (finish=' + finish + ' reasoning_len=' + String(msg?.reasoning_content || msg?.reasoning || '').length + tokNote + ')');
    return stripThinking(content);
  } finally { clearTimeout(timer); }
}

/** Gemini を叩く。system は systemInstruction で渡す。 */
async function geminiChat(model, prompt, system = '', timeoutMs = 90000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const body = {
      contents: [{ parts: [{ text: prompt }] }],
      // ★2026-10-17: 2048 → 4096。Gemini 2.5 系は思考トークンが出力上限に含まれるため、2048だと
      //  回答が途中で切れる。実会議(COUNCIL_FULL)で gemini-2.5-flash(weight1)の本文が118字で途切れていた
      //  （同じ会議の gemini-3.7-flash は1220字）。上限を上げても短い回答は短いまま＝費用は増えない。
      // ★2026-10-28: 4096 → 8192。統合（入力1万字超）で gemini-2.5-flash が280字で途切れた。
      //  入力が長く指示が複雑なほど思考トークンが増え、4096では本文に届かない。
      generationConfig: { maxOutputTokens: 8192, temperature: 0.6 },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${E}`, {
      method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error('HTTP ' + r.status + ' ' + (j.error?.message || '').slice(0, 120));
    const t = j?.candidates?.[0]?.content?.parts?.map(p => p.text).join('') || '';
    if (!t) throw new Error('empty');
    // ★2026-10-28: 出力上限で途中切れした本文は成功として扱わない（openaiChat の reasoning-only と同じ考え方）。
    //  途中で切れた統合を「会議の結論」として記録すると、読む人は欠けていることに気づけない。
    //  失敗にすれば統合は次の候補へ進み、日報の成績にも出る。
    const finish = j?.candidates?.[0]?.finishReason;
    if (finish === 'MAX_TOKENS') throw new Error('truncated (finishReason=MAX_TOKENS): 出力上限で本文が途中切れ (len=' + t.length + ')');
    return t;
  } finally { clearTimeout(timer); }
}

/** Anthropic Messages API を叩く（OpenAI非互換: x-api-key / system別フィールド / content配列）。 */
async function anthropicChat(model, prompt, system = '', timeoutMs = 120000, maxTokens = 1600) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const body = { model, max_tokens: maxTokens, temperature: 0.6, messages: [{ role: 'user', content: prompt }] };
    if (system) body.system = system;
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    if (!r.ok || j.error) throw new Error('HTTP ' + r.status + ' ' + (j.error?.message || JSON.stringify(j).slice(0, 120)));
    const t = (j?.content || []).filter(b => b.type === 'text').map(b => b.text).join('') || '';
    if (!t) throw new Error('empty content');
    return t;
  } finally { clearTimeout(timer); }
}

/** ollama /api/generate(stream:false)。spinner汚染を避けるため run でなく API。 */
async function ollamaChat(model, prompt, system = '', timeoutMs = Number(process.env.OLLAMA_TIMEOUT_MS) || 180000, numPredict = 1600) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const body = {
      model, prompt, stream: false, think: false,
      options: { temperature: 0.6, num_predict: numPredict },
    };
    if (system) body.system = system;
    const r = await fetch(`${OLLAMA}/api/generate`, {
      method: 'POST', signal: ctrl.signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return (j.response || '').trim();
  } finally { clearTimeout(timer); }
}

/** 全候補メンバーを構築（このPC/キーで実際に呼べるものだけ）。 */
/** @type {Member[]} */
const allMembers = [];
const GROQ = 'https://api.groq.com/openai/v1/chat/completions';
const NV = 'https://integrate.api.nvidia.com/v1/chat/completions';
const OR = 'https://openrouter.ai/api/v1/chat/completions';
const SNV = 'https://api.sambanova.ai/v1/chat/completions';
const MIS = 'https://api.mistral.ai/v1/chat/completions';
const SAK = 'https://api.ai.sakura.ad.jp/v1/chat/completions';
const KILO = 'https://api.kilo.ai/api/gateway/chat/completions';
// Cloudflare Workers AI の OpenAI 互換エンドポイント（アカウントIDをパスに含む）。
const CF_URL = CF_ACC ? `https://api.cloudflare.com/client/v4/accounts/${CF_ACC}/ai/v1/chat/completions` : '';
// rawId = プロバイダ側の実モデルID（起動時ライブ実在チェックで /models と突き合わせる用。任意）。
// provider = 実在チェックのグループ（'groq'|'gemini'|'ollama' のみ検証対象。他は listing が無い/不安定なので素通し）。
// run はTPD枯渇検知でラップする: HTTP 429のtpdExhaustedエラーを検知したら exhaustedLabels に
// 記録して1行報告し、そのまま投げ直す（本セッションの以降のラウンド/敗者復活選定は
// exhaustedLabels を見て除外する側の責務。ここでは記録だけ行う・永続化はしない）。
const push = (label, kind, run, rawId = '', provider = '') => {
  const wrapped = async (p, s, o) => {
    try {
      return await run(p, s, o);
    } catch (e) {
      if (e?.tpdExhausted && !exhaustedLabels.has(label)) {
        exhaustedLabels.add(label);
        console.error(`[TPD枯渇] ${label} を本セッション除外（${String(e.message).slice(0, 100)}）`);
        noteEvent('tpd-exhausted', { label });
      }
      throw e;
    }
  };
  allMembers.push({ label, role: roleOf(label), kind, run: wrapped, rawId, provider });
};

// council-lineup.mjs の LINEUP をここで実行可能な run 関数に変換して push する。
// 2026-07-16 リファクタ（HANDOFF-council-scout-design.md Phase 0）: 個別の
// push(...) 呼び出し列を LINEUP データ + このループに置き換えた。挙動は不変
// （requires/provider/rawId/apiModel/opts/timeoutMs は元のpush引数と1:1対応）。
// ENV_FLAGS は略号→「キーの値」、council-lineup.mjs の ENV_NAMES は略号→「env名」。
// 役割が違うので両方あってよいが、**キーの集合は必ず一致していなければならない**
// （片方に足し忘れると該当メンバーが無言で消える。下の欠落ログはそれを可視化する）。
const ENV_FLAGS = { G, N, O, E, CF, CF_ACC, SN, MI, SK };
const PROVIDER_RUN = {
  groq: (entry) => (p, s, o) => openaiChat(GROQ, G, entry.apiModel, p, s, outOpts(entry.opts, o), entry.timeoutMs || undefined),
  gemini: (entry) => (p, s) => geminiChat(entry.apiModel, p, s, entry.timeoutMs || undefined),
  nvidia: (entry) => (p, s, o) => openaiChat(NV, N, entry.apiModel, p, s, outOpts(entry.opts, o), entry.timeoutMs || undefined),
  cloudflare: (entry) => (p, s, o) => openaiChat(CF_URL, CF, entry.apiModel, p, s, outOpts(entry.opts, o), entry.timeoutMs || undefined),
  openrouter: (entry) => (p, s, o) => openaiChat(OR, O, entry.apiModel, p, s, outOpts(entry.opts, o), entry.timeoutMs || undefined),
  sambanova: (entry) => (p, s, o) => openaiChat(SNV, SN, entry.apiModel, p, s, outOpts(entry.opts, o), entry.timeoutMs || undefined),
  mistral: (entry) => (p, s, o) => openaiChat(MIS, MI, entry.apiModel, p, s, outOpts(entry.opts, o), entry.timeoutMs || undefined),
  sakura: (entry) => (p, s, o) => openaiChat(SAK, SK, entry.apiModel, p, s, outOpts(entry.opts, o), entry.timeoutMs || undefined),
  kilo: (entry) => (p, s, o) => openaiChat(KILO, KL, entry.apiModel, p, s, outOpts(entry.opts, o), entry.timeoutMs || undefined),
};
// openaiChat/geminiChat の timeoutMs 既定引数を上書きしないよう、未指定時は
// 呼び出し側の既定値に委ねる（下の runFor が entry.timeoutMs 未設定なら省略する）。
function runFor(entry) {
  const build = PROVIDER_RUN[entry.provider];
  if (!build) throw new Error(`unknown provider in council-lineup: ${entry.provider}`);
  if (!entry.timeoutMs) {
    // xxxChat の既定タイムアウトを使わせるため、明示引数を渡さない薄いラッパーにする。
    if (entry.provider === 'groq' || entry.provider === 'nvidia' || entry.provider === 'cloudflare' || entry.provider === 'openrouter' || entry.provider === 'sambanova' || entry.provider === 'mistral' || entry.provider === 'sakura' || entry.provider === 'kilo') {
      const url = { groq: GROQ, nvidia: NV, cloudflare: CF_URL, openrouter: OR, sambanova: SNV, mistral: MIS, sakura: SAK, kilo: KILO }[entry.provider];
      const key = { groq: G, nvidia: N, cloudflare: CF, openrouter: O, sambanova: SN, mistral: MI, sakura: SK, kilo: KL }[entry.provider];
      return (p, s, o) => openaiChat(url, key, entry.apiModel, p, s, outOpts(entry.opts, o));
    }
    if (entry.provider === 'gemini') return (p, s) => geminiChat(entry.apiModel, p, s);
  }
  return build(entry);
}
// 2026-08-25: 欠落envで落ちたメンバーを数える。以前はここが単に continue するだけで、
//  キーが1本足りないと該当メンバーが**無言で消えていた**。実際、手順書のenv一覧が
//  古いまま SambaNova/Mistral の2キーが流れず、スキル経由の会議が半月以上
//  16体中12体で回っていた（critic 4→2・lead 3→2・implement 2→1）のに誰も気づけなかった。
//  fail-closed の流儀に従い「黙って落とさず、落とした件数と影響を明記する」。
//  なお exit(1) はしない: キーが1本も無い環境でもローカル縮退で回すのは既存の正規運用
//  （COUNCIL-HOWTOのローカルのみ構成）であり、そこを壊さないため。
const envMissing = {};   // env名 -> 落ちたメンバー数
const envDroppedRoles = {};
const tooLongFor = [];   // maxPromptChars を超える問いで外した席（2026-11-26・推論を止められない席の空打ちを防ぐ）
for (const entry of LINEUP) {
  // 推論を止められず、長い問いでは推論だけで上限を使い切って本文0字になる席（例: sakura/glm-5.3-flash）は、
  // 問いがその長さを超えたら呼ばない。呼んでも FAILED になるだけで、無料枠（さくらは月3,000回）を減らす。
  if (entry.maxPromptChars && question.length > entry.maxPromptChars) {
    tooLongFor.push(entry.label);
    continue;
  }
  const lack = entry.requires.filter((k) => !ENV_FLAGS[k]);
  if (lack.length) {
    for (const k of lack) {
      const name = ENV_NAMES[k] || k;
      envMissing[name] = (envMissing[name] || 0) + 1;
    }
    const r = roleOf(entry.label) || '(none)';
    envDroppedRoles[r] = (envDroppedRoles[r] || 0) + 1;
    continue;
  }
  // provider が実在チェック対象('groq'|'gemini')の場合のみ rawId/provider を渡す
  // （meeting.mjs の verifyLiveModels は provider が groq/gemini/ollama のときだけ効く）。
  const verifiable = entry.provider === 'groq' || entry.provider === 'gemini';
  push(entry.label, 'cloud', runFor(entry), verifiable ? entry.rawId : '', verifiable ? entry.provider : '');
}
{
  const enabledCount = LINEUP.length - tooLongFor.length - Object.values(envDroppedRoles).reduce((a, b) => a + b, 0);
  if (Object.keys(envMissing).length) {
    const envs = Object.entries(envMissing).map(([n, c]) => `${n}(${c}体)`).join(', ');
    const roles = Object.entries(envDroppedRoles).map(([r, c]) => `${r} -${c}`).join(', ');
    console.error(`[env] 有効 ${enabledCount}/${LINEUP.length}体。欠落env: ${envs} → ${roles}`);
  } else {
    console.error(`[env] 有効 ${enabledCount}/${LINEUP.length}体（欠落なし）`);
  }
  if (tooLongFor.length) {
    console.error(`[問いの長さ] ${question.length}字は上限を超えるので外した: ${tooLongFor.join(', ')}（council-lineup.mjs の maxPromptChars）`);
  }
}
// 司令塔 Claude(Opus 5.5) を会議の最強メンバー(統括/批判)として自動参加させる。
// 既定(プランB)は ANTHROPIC_API_KEY 無し＝このブロックは無効で、Claude はチャット側で手動統括する。
// キーを env に入れた日から自動で会議に降臨する（プランA・従量課金）。OpenAI 非互換なので専用 fetch。
const ANTHRO = process.env.ANTHROPIC_API_KEY;
const ANTHRO_MODEL = process.env.COUNCIL_CLAUDE_MODEL || 'claude-opus-5-5';
// 2026-12-29: Ultra の月 $200 API クレジット（ANTHROPIC_CREDIT_API_KEY）で Claude を統括・統合の席に座らせる。
//  帳簿と上限は claude_credit.py と共有（council-claude-credit.mjs 冒頭）。上限に達した・鍵が無いときは席に着かず、
//  統合は下の priority の次（groq/gpt-oss-120b → gemini-3.5-flash-lite → …）へ落ちる。ANTHROPIC_API_KEY は使わない。
//  統合だけ出力上限を広げる: Opus 5.6 は 3000 トークンで手順4つ＋4見出しを書き切れず途中切れした（12/29 の比較で 1/2）。
const CREDIT_MODEL = process.env.COUNCIL_CREDIT_MODEL || CREDIT_DEFAULT_MODEL;
const CREDIT_LABEL = `anthropic/${CREDIT_MODEL}`;
{
  const why = creditUnavailableReason({ model: CREDIT_MODEL });
  if (why) console.error(`[claude-credit] ${CREDIT_LABEL} は席に着かない: ${why}`);
  // 同じモデルなら、帳簿と上限のあるクレジットの席を優先する（2026-12-29 別AIレビュー。seatPlan の注記）。
  const seats = creditSeatPlan({ anthroKey: ANTHRO, anthroModel: ANTHRO_MODEL, creditModel: CREDIT_MODEL, creditWhy: why });
  if (seats.anthro) push(`anthropic/${ANTHRO_MODEL}`, 'cloud', (p, s, o) => anthropicChat(ANTHRO_MODEL, p, s, undefined, o?.minOutTokens || undefined));
  if (seats.credit) push(CREDIT_LABEL, 'cloud', (p, s, o) => creditChat(CREDIT_MODEL, p, s, 240000, o?.minOutTokens ? CREDIT_SYNTH_MAX_TOKENS : CREDIT_ANSWER_MAX_TOKENS));
}
// ローカル(オフライン保険・別頭脳・無料無制限)。MEETING_LOCAL_MODELS=csv で上書き可。
// ※ glm-5.2:cloud は Ollama サブスク必須(無料は subscription エラー)のため不採用。
// 2026-06-24 棚卸し: gemma4:31b(19GB/最重量・統括は latest+Opus で代替) を削除。
// 2026-07-03 棚卸し: hermes3:8b(役割未定のまま無価値・fastはクラウドで充足) を削除。
//
// ★★2026-10-12 全面入れ替え（6体中5体が「幽霊」だった実損の修正）:
//  旧: gpt-oss:20b / qwen3.5:9b / qwen3:14b / deepseek-r1:14b / gemma4:latest / qwen2.5-coder:14b
//  このうち**実在したのは qwen2.5-coder:14b だけ**で、残り5体は未インストール＝毎会議
//  `model not found` で落ちていた（09-30 に qwen3.5:9b の roleOf 判定行だけ消して、
//  **呼ぶ側のこのリストを直し忘れていた**。穴の片側しか塞いでいなかった）。
//
//  ★選定基準は「12GB(RTX 4070 Ti)に収まるか」＝**100% GPU で動くか**。
//   実測(2026-10-12・同一プロンプト・他モデルを停止してVRAMを空けてから計測):
//     wwhite/whiterabbitneo-v3-7b:q4_k_m …  7.5秒 / **100% GPU** / 5.7GB
//     qwen2.5-coder-14b-8k:latest        …  9.1秒 / **100% GPU** / 9.5GB
//     qwen2.5:14b                        … 26.6秒 / 81% GPU(CPUはみ出し)
//     qwen2.5-coder:14b (旧採用)          … 25.8秒 / 81% GPU ← **8k版と同じ中身で3倍遅い**
//     qwen2.5-coder-32b-8k               … 67秒   / 48% GPU
//     qwen3.6-35b-a3b-8k                 … 185秒  / 42% GPU
//     qwen3.8:27b                        … **300秒でタイムアウト** / 42% GPU
//   ＝**VRAMからはみ出した瞬間に実用外**。`-8k` 付きは文脈長を絞ってこのカードに
//   収めるための版で、同じ14bでも 25.8秒→9.1秒 と約3倍速い。**32k版を選ぶ理由は無い**。
//
//  ★役割は roleOf が自動で付ける（判定行の追加は不要・実測で確認）:
//     coder-14b-8k → implement / whiterabbitneo-7b → generalist
//  ★ローカルは「オフライン保険・無料無制限」であって主力ではない。クラウド18体で会議は
//   成立するので、**速い2体だけ**置く（遅い大物を足すと会議全体が待たされるだけ）。
//  ★モデルを消したら、このリストも直すこと——とは言え**直し忘れても自動で外れる**ように
//   verifyLiveModels() が /api/tags と突き合わせるようにした（2026-10-12・同コミット）。
// ★2026-11-26: qwen2.5-coder-14b-8k は会社PCから消えていて（ollama list に無い）、毎会議「未インストール→除外」と出ていた。
//  implement 役はクラウドの cloudflare/qwen2.5-coder-32b・sakura/kimi-k2.7-code が答えている（同日の実会議で成功）ので外す。
//  残る qwen3.6-35b-a3b 系は上の実測で 185秒・42% GPU＝会議の席には遅すぎる（試験場・dispatch の1ファイル仕事で使う）。
const LOCAL_DEFAULT = [
  'wwhite/whiterabbitneo-v3-7b:q4_k_m',
];
const localModels = (process.env.MEETING_LOCAL_MODELS || LOCAL_DEFAULT.join(','))
  .split(',').map((s) => s.trim()).filter(Boolean);
for (const m of localModels) {
  // provider='ollama' で起動時ライブ実在チェックに参加させる（下記 fetchLiveModelIds 参照）。
  // rawId=モデル名そのもの（Ollamaは1台構成でIDのゆらぎが無いためlabelと同じでよい）。
  push(`local/${m}`, 'local', (p, s, o) => ollamaChat(m, p, s, undefined, o?.minOutTokens || undefined), m, 'ollama');
}

// ── 起動時ライブ実在チェック（2026-07-01 追加）────────────────────────────────
// 背景: HOWTO の最大の運用コストは「会議が幻覚モデル名を提案し、人間が毎回 /models で確認」。
//   実例2026-07-01: 会議は "Mistral-7B" / "Llama-3-8b" を Groq に足せと推したが両方とも実在せず。
// 対策: 起動時に検証可能プロバイダ(groq/gemini)の /models を1回だけ叩き、live 一覧に無い rawId の
//   クラウドメンバーを警告して除外する。listing の無い/不安定な CF・OpenRouter・NVIDIA は素通し。
//   ネットワーク不調で一覧が取れなかったプロバイダは「検証不能」として除外しない（会議は止めない）。
// 退避弁: COUNCIL_VERIFY_MODELS=0 で無効化（従来動作＝一切チェックしない）。
const VERIFY_MODELS = process.env.COUNCIL_VERIFY_MODELS !== '0';
/** groq/gemini の実在モデルID集合を取得。取れなければ null（=検証不能・除外しない）。 */
async function fetchLiveModelIds(provider) {
  try {
    if (provider === 'groq') {
      const r = await fetch('https://api.groq.com/openai/v1/models', {
        headers: { 'Authorization': 'Bearer ' + G }, signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) return null;
      const j = await r.json();
      return new Set((j.data || []).map(m => m.id));
    }
    if (provider === 'gemini') {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${E}`,
        { signal: AbortSignal.timeout(12000) });
      if (!r.ok) return null;
      const j = await r.json();
      // name は "models/gemini-2.5-flash" 形式 → 末尾だけ取る。
      return new Set((j.models || []).map(m => String(m.name).replace(/^models\//, '')));
    }
  } catch { return null; }
  return null;
}
// 2026-07-03 設計: Ollama の生死判定は groq/gemini の実在チェックとは意味論が逆になる。
//   groq/gemini: null(検証不能)=素通し・除外しない / Set(検証可能)=一覧に無ければ除外。
//   ollama:      到達不能=Ollamaが起動していない=ローカル全メンバーを丸ごと除外すべき状況。
// そのため fetchLiveModelIds の null 分岐を流用せず、ollama 専用の生死フラグを別に持つ。
/**
 * Ollama の /api/tags に2秒timeoutで疎通確認し、**実在モデル名の集合**も返す。
 *
 * ★2026-10-12 改修（幽霊メンバーを機械で落とすため）:
 *  従来は `return r.ok` で**生死だけ**を見て、応答の中身（インストール済み一覧）を捨てていた。
 *  そのため「Ollamaは起動しているが、そのモデルは消している」という状態を検出できず、
 *  **存在しないモデルを毎会議召集し続けていた**（2026-10-12 の実会議で6体中5体が該当）。
 *  /api/tags は元から一覧を返しているので、捨てずに使う＝新しい通信は増えない。
 *  これで「名簿に書いたモデルを後で消した」場合も、次の会議で自動的に外れる。
 * @returns {Promise<{alive: boolean, names: Set<string>|null}>}
 *   alive=false は Ollama 自体が落ちている（ローカル勢を丸ごと除外すべき状況）。
 *   names=null は一覧が読めなかった場合＝**個別判定はしない**（生きている前提で素通し）。
 */
async function fetchOllamaStatus() {
  try {
    const r = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(2000) });
    if (!r.ok) return { alive: false, names: null };
    try {
      const j = await r.json();
      const names = new Set((j?.models || []).map((m) => String(m?.name || '')).filter(Boolean));
      // 一覧が空なら「読めなかった」扱いにする（0件の可能性もあるが、誤って全除外する方が有害）。
      return { alive: true, names: names.size ? names : null };
    } catch {
      return { alive: true, names: null }; // 疎通はしたが本文が壊れている→生きている扱い
    }
  } catch { return { alive: false, names: null }; }
}
/** allMembers から、live 一覧に無い(=幻覚/廃止)クラウドメンバーを警告除去する。 */
async function verifyLiveModels() {
  if (!VERIFY_MODELS) return;
  const providers = [...new Set(allMembers.map(m => m.provider).filter(Boolean).filter(p => p !== 'ollama'))];
  const live = new Map();
  const hasOllamaMembers = allMembers.some(m => m.provider === 'ollama');
  const [, ollamaStatus] = await Promise.all([
    Promise.all(providers.map(async p => { live.set(p, await fetchLiveModelIds(p)); })),
    hasOllamaMembers ? fetchOllamaStatus() : Promise.resolve({ alive: true, names: null }),
  ]);
  const ollamaAlive = ollamaStatus.alive;
  let removed = 0;
  if (hasOllamaMembers && !ollamaAlive) {
    const before = allMembers.length;
    for (let i = allMembers.length - 1; i >= 0; i--) {
      if (allMembers[i].provider === 'ollama') allMembers.splice(i, 1);
    }
    const droppedCount = before - allMembers.length;
    removed += droppedCount;
    console.error(`[Ollama生死] http://127.0.0.1:11434 に到達不能 → local ${droppedCount}体を除外（クラウドのみで縮退運用）`);
  }
  // Ollama が生きていて一覧も読めたなら、**個々のモデルの実在**を下のループに判定させる。
  // ここで live に積むだけでクラウドと同じ経路に乗る（判定ロジックを増やさない＝2箇所目を書かない）。
  // names=null（一覧が読めない/空）のときは積まない＝従来どおり素通し。
  if (hasOllamaMembers && ollamaAlive && ollamaStatus.names) live.set('ollama', ollamaStatus.names);
  for (let i = allMembers.length - 1; i >= 0; i--) {
    const m = allMembers[i];
    const set = m.provider && live.get(m.provider);
    if (!set) continue; // 検証不能 or 対象外 → 残す
    if (m.rawId && !set.has(m.rawId)) {
      const why = m.provider === 'ollama'
        ? '未インストール→除外（`ollama pull` するか LOCAL_DEFAULT から外す）'
        : '除外（幻覚/廃止の可能性）';
      console.error(`[実在チェック] ${m.label}（${m.rawId}）は ${m.provider} のライブ一覧に無い→${why}`);
      allMembers.splice(i, 1);
      removed++;
    }
  }
  // ollama は providers から除外してあるので、照合できたときだけ表示に足す
  // （「何を照合したか」が出ないと、検査が動いたのか判らない＝沈黙する検査になる）。
  const okProviders = [...providers.filter(p => live.get(p)), ...(live.get('ollama') ? ['ollama'] : [])];
  if (okProviders.length) {
    console.error(`[実在チェック] ${okProviders.join('/')} を照合。${removed ? removed + '体を除外' : '全メンバー実在OK'}`);
  }
}

/** あるメンバーに、役割注入込みの prompt/system を作って1回実行する。 */
async function askOnce(member, taskText, extraContext = '') {
  let system = '';
  // ★member.systemOverride（②統合だけが付ける）があれば、モデル名から決まる役割文より優先する。
  //  モデル名で決めると、統合の筆頭 groq/gpt-oss-120b が「批判役」の型を受け取り、統合せずに批判文を返していた
  //  （2026-11-10・理由は council-synth.mjs 冒頭）。
  if (typeof member.systemOverride === 'string') {
    system = member.systemOverride;
  } else if (ROLES_ON) {
    system = buildSystem({ modelName: member.label, taskText }).system;
  }
  const prompt = extraContext ? `${taskText}\n\n${extraContext}` : taskText;
  return member.run(prompt, system, member.minOutTokens ? { minOutTokens: member.minOutTokens } : undefined);
}

/**
 * ④ 2回サンプリング: SAMPLES回引いて「最も中身のある（最長の非空）」回答を採る。
 * 小型モデルは1発が外れて短いスタブを返すことがあるため、複数引いて良い方を使う。
 * SAMPLES=1（既定）なら従来どおり1回だけ。失敗(throw)は次の試行で取り返す。
 */
async function ask(member, taskText, extraContext = '') {
  if (SAMPLES <= 1) return askOnce(member, taskText, extraContext);
  const settled = await Promise.allSettled(
    Array.from({ length: SAMPLES }, () => askOnce(member, taskText, extraContext))
  );
  const oks = settled.filter(s => s.status === 'fulfilled' && (s.value || '').trim())
                     .map(s => s.value);
  if (!oks.length) {
    // 全滅なら最初の失敗を投げ直して runRound に error として拾わせる
    const firstErr = settled.find(s => s.status === 'rejected');
    throw (firstErr ? firstErr.reason : new Error('empty (all samples)'));
  }
  return oks.sort((a, b) => b.length - a.length)[0];
}

/** メンバー配列に並列で問い合わせ、結果配列を返す。 */
async function runRound(members, taskText, extraContextFor = null) {
  const settled = await Promise.allSettled(members.map(async m => {
    const s = Date.now();
    const extra = extraContextFor ? extraContextFor(m) : '';
    const answer = await ask(m, taskText, extra);
    return { label: m.label, role: m.role, ms: Date.now() - s, answer };
  }));
  return settled.map((r, i) => r.status === 'fulfilled'
    ? r.value
    : { label: members[i].label, role: members[i].role, ms: 0, answer: '', error: String(r.reason?.message || r.reason).slice(0, 200) });
}

// 2026-07-03 設計: 分類器専任のllama-3.1-8b-instant。1語JSONを返すだけの仕事にfast主力の
// TPD(1日トークン上限)を使うのは浪費（2026-07-04実測でllama-3.3-70bがTPD枯渇した一因）。
// 正規メンバー(allMembers)には入れない＝動的ルーティングの穴埋め候補にはならない。
//
// 2026-08-18 撤去（llama-3.1-8b-instant の専任枠）: GroqがLlama系を一斉廃止し404になった。
//  ★このとき「フォールバック鎖の2番目に生存モデル(gemini-2.5-flash)が居るのに、全ての問いが
//    generalへ落ち続ける」という症状が出た。真因はモデルの死ではなく下の classify() の構造で、
//    `classifierOnly || order...` は **GROQ_API_KEYがある限り常に左辺が真** になるため、
//    order配列（鎖）が一度も評価されなかった。＝専任モデルが死んだ瞬間、鎖は無意味な飾りになり
//    catch で general に固定される設計だった（会議のルーティングが丸ごと死ぬ単一障害点）。
//  ★教訓: フォールバック鎖の「手前に無条件の固定枠」を置くと、鎖は永久に歩かれない。
//    専任という最適化（TPD節約）のために、可用性を落としていた。
//  対処: 専任という概念自体を捨て、下の classify() を「候補を順に試し、最初に成功した1体を使う」
//    実挙動に変えた。TPD節約の当初目的は、鎖の先頭を軽量モデルにすることで達成できる。

/** 分類器: 候補を順に試し、最初に成功した1体の判定を使う。全滅時のみ general。
 *  2026-08-18改修: 従来は先頭1体に固定で、それが死ぬと鎖を歩かず general に落ち続けた。
 *  鎖の順序は「軽い順・別プロバイダを跨ぐ順」——1語のJSONを返すだけの仕事に重い主力の
 *  レート枠を使わないという当初の意図を、専任枠ではなく順序で表現する。 */
async function classify(taskText) {
  // 2026-11-12: gemini-3.5-flash-lite を2番目に足した（速い・11/12 実測で 3/3 OK。12/1 に 2.5-flash の転送先になる）。
  // 2026-11-16: gemini-2.5-flash を外し、gemini-3.5-flash-lite を先頭にした（12/1 に 2.5-flash は lite へ自動転送される。
  //  後継の決定と実測は council-lineup.mjs の同日の注記）。
  const order = ['gemini-3.5-flash-lite', 'groq/gpt-oss-20b', 'groq/gpt-oss-120b', 'local/qwen3.5:9b'];
  const cands = order.map(l => allMembers.find(m => m.label === l)).filter(Boolean);
  if (!cands.length && allMembers.length) cands.push(allMembers[0]);
  // ★この行は現行経路では到達しない（上の行が allMembers から必ず1体入れるため、
  //  ここへ来るのは allMembers 自体が空＝メンバー0体の構成のときだけ）。
  //  **防御として意図的に残す**（2026-09-23 に「消すか」を検討して残す判断をした）:
  //  classify() を「呼び出し元の前提に依存しない全域関数」に保つための番人で、
  //  消すと下の for が空回りして cands[0] 前提の経路に undefined が流れ得る＝fail-closed に逆行。
  //  ★次の人へ: 「到達しないから消せる」と判断しないこと。上の :1066 で消したのは
  //   「2段目と同じ集合＝拾えるものが無い飾り」であって、こちらは役割が違う。
  // 2026-12-07: 1番手は Gemini Decisions API（会議の席ではない・無料枠が別）。使えない／自信不足なら下の鎖へ（council-roles.mjs の注記）。
  const d = await classifyByDecisions(taskText);
  if (d) return { category: d.category, by: DECISIONS_MODEL, raw: `confidence=${d.confidence.toFixed(2)}` };
  noteEvent('classifier-decisions-skip', {});
  if (!cands.length) return { category: 'general', by: '(none)', raw: '' };
  let lastErr = '';
  for (const c of cands) {
    try {
      const raw = await c.run(classifyPrompt(taskText), '');
      const category = parseCategory(raw);
      return { category, by: c.label, raw: String(raw).slice(0, 160) };
    } catch (e) {
      lastErr = String(e?.message || e).slice(0, 120);
      console.error(`[分類器] ${c.label} が失敗 → 次の候補へ（${lastErr}）`);
      noteEvent('classifier-failed', { label: c.label, error: lastErr });
    }
  }
  // 全滅時のみ general。従来はここに「1体でも死ねば」到達していた。
  noteEvent('classifier-none', { tried: cands.length });
  return { category: 'general', by: '(all failed)', raw: lastErr };
}

/** 結果配列を整形して標準出力へ。 */
function printResults(title, results) {
  console.log('\n' + '#'.repeat(72));
  console.log('# ' + title);
  console.log('#'.repeat(72));
  for (const r of results) {
    const role = ROLE_LABEL[r.role] || r.role || '';
    const tags = [r.rebutted && '反論', r.revised && '修正', r.synthesis && '統合'].filter(Boolean).join('+');
    console.log('\n' + '='.repeat(72));
    console.log(`### ${r.label}  [${role}]${tags ? '  〔' + tags + '〕' : ''}  (${r.ms}ms)${r.error ? '  [FAILED: ' + r.error + ']' : ''}`);
    console.log('='.repeat(72));
    console.log(r.answer || '(no answer)');
  }
}

// ── メイン ───────────────────────────────────────────────────────────────
const t0 = Date.now();
// 2026-08-16 追加: record を「それ単体で会議を再現・評価できる」自己記述型にする。
// 動機: council/*.json 84件を初めて解析したとき、JSONだけでは
//   「QUALITYだったのか」「統合は試みて失敗したのか、そもそも走らなかったのか」
//   「誰が召集されたのか」が一切分からず、stderrログ54件との突合が必要だった。
//   その結果「統合10回＝QUALITYがほぼ使われていない」と誤読しかけた（実際は30/84回で
//   使われており、統合の2/3が無言で消えていただけ）。記録の穴が判断を歪めた実例。
// 方針: 自動で何かを変える機構は作らない（30年後楽＝足すコードを増やさない）。
//   人間が節目に解析するための材料を、既存recordに相乗りさせるだけに留める。
const record = {
  question, mode: '', category: '', classifier: '', rounds: {}, at: new Date().toISOString(),
  meta: {
    flags: { quality: QUALITY, critics: CRITICS, revise: REVISE, synth: SYNTH, samples: SAMPLES, maxMembers: MAX_MEMBERS },
    members: [],  // 実際に召集された {label, role} （stderrにしか出ていなかった）
    events: [],   // 統合失敗/敗者復活/振替/TPD枯渇。安全網が発動したかを後から数えられる
  },
};
/** 会議中の特筆イベントを record に残す（stderr出力と対で呼ぶ）。 */
function noteEvent(type, detail) {
  try { record.meta.events.push({ type, ...detail }); } catch { /* 記録失敗で会議を止めない */ }
}

// 2026-08-25: envの欠落は LINEUP ループ(上部)で検出するが、その時点では record が
//  まだ無いので noteEvent を呼べない。検出結果を持ち越してここで1件だけ記録する
//  （「stderrには出ていたがJSONから追えない」状態を作らないため）。
if (Object.keys(envMissing).length) {
  noteEvent('env-missing', { missing: envMissing, roles: envDroppedRoles });
}

if (!allMembers.length) {
  console.error('利用可能なメンバーが0体です。env キーと Ollama を確認してください。');
  process.exit(1);
}

// 幻覚/廃止モデルを起動時に自動除去（groq/gemini のみ・検証不能なら素通し・COUNCIL_VERIFY_MODELS=0で無効）。
await verifyLiveModels();
if (!allMembers.length) {
  console.error('実在チェック後に利用可能なメンバーが0体になりました。ネットワーク/キーを確認してください。');
  process.exit(1);
}

// ── 回答の重複排除（2026-07-01 追加・費用ゼロの質向上）──────────────────────
// 背景: 会議で別モデルが「ほぼ同一の回答」を出すことがある（実例 2026-07-01: groq/gpt-oss-120b と
//   groq/llama-3.3-70b が同一の表を出力）。多様性の死んだ重複に統合コストを払うのは無駄なので、
//   統合(SYNTH)・表示の前に近すぎる回答を1つへ畳む。畳んだ件数は必ずログに出す（黙って消さない）。
// 方針: エラー/統合(synthesis)/批判往復済みの重要行は畳まない。素の初回回答どうしだけを比較する。
//   類似は「正規化して単語集合の Jaccard」で測る。既定閾値0.82（保守的＝本当にそっくりな時だけ束ねる）。
// 退避弁: COUNCIL_DEDUP=0 で無効化（従来動作）。COUNCIL_DEDUP_THRESHOLD=0.9 等で厳しく/緩く。
//
// 2026-08-16 検証（「導入以来一度も畳んでいない＝壊れているのでは」への回答）:
//  council/*.json 84件の回答ペア349組の類似度を実測したところ、**最大 0.691**（local/deepseek-r1
//  vs local/qwen2.5-coder）で、閾値0.82に一度も届いていなかった。分布は0.2台158ペアが最頻で、
//  0.6台はわずか4ペア。＝**未発動は正常**であり、会議メンバーの回答は十分に多様だったことを示す。
//  この機構が黙っていることは「重複が無い」という健全性の報告であって、故障ではない。
//  閾値0.82は保守的に過ぎるようにも見えるが、下げると「似ているが結論の違う回答」を
//  畳むリスクが出る（0.6台の4ペアは実際に結論が異なる）。実測の最大値0.691と閾値0.82の
//  間には余裕があり、この設定のままでよい。畳んだ件数は record.meta.events の type:'dedup'
//  でも数えられる（2026-08-16に計器を追加）。
const DEDUP_ON = process.env.COUNCIL_DEDUP !== '0';
const DEDUP_THRESHOLD = Math.min(1, Math.max(0.5, Number(process.env.COUNCIL_DEDUP_THRESHOLD) || 0.82));
/**
 * 回答テキストを「文字bigramの集合(Set)」にする。日本語は空白で区切られない＝単語split では
 * ほぼ一致せず類似度が過小評価される（実測: 単語splitだと near-dup でも 0.31 しか出ない）。
 * 文字bigram(シングル)なら日英どちらでも効き、near-dup が 0.9 台、別物が 0 近くと綺麗に分かれる
 * （2026-07-01 実データで検証）。空白・記号・全半角のゆれは正規化で吸収する。
 */
function tokenSet(text) {
  const norm = String(text || '')
    .toLowerCase()
    .normalize('NFKC')                 // 全角→半角など統一
    .replace(/[\s#>*`|:_\-—–・･。、,.()[\]{}!?！？「」【】]/g, ''); // 空白・記号を除去
  const s = new Set();
  for (let i = 0; i < norm.length - 1; i++) s.add(norm.slice(i, i + 2));
  return s;
}
/** 2つの集合の Jaccard 類似度（0..1）。 */
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}
/**
 * 近すぎる素の回答を畳む。畳まれた側は表示から外し、残す代表行に dupOf を記録してログ。
 * synthesis/error 行は対象外（重要なので常に残す）。長い回答を代表として残す。
 * @param {any[]} results
 * @param {string} label ログ用の会議ラベル
 * @returns {any[]} 表示・記録に使う配列（畳んだぶんは除去済み）
 */
function dedupResults(results, label) {
  if (!DEDUP_ON) return results;
  const eligible = results.filter(r => !r.error && !r.synthesis && (r.answer || '').trim());
  if (eligible.length < 2) return results;
  const sets = new Map(eligible.map(r => [r, tokenSet(r.answer)]));
  const dropped = new Set();
  const folds = []; // { keep, gone } ログ用
  for (let i = 0; i < eligible.length; i++) {
    const a = eligible[i];
    if (dropped.has(a)) continue;
    for (let j = i + 1; j < eligible.length; j++) {
      const b = eligible[j];
      if (dropped.has(b)) continue;
      if (jaccard(sets.get(a), sets.get(b)) >= DEDUP_THRESHOLD) {
        // 長い方(=中身が多い方)を代表として残し、短い方を畳む。
        const [keep, gone] = (a.answer.length >= b.answer.length) ? [a, b] : [b, a];
        dropped.add(gone);
        folds.push({ keep: keep.label, gone: gone.label });
        if (gone === a) break; // a 自体が畳まれたら以降の比較は無意味
      }
    }
  }
  if (!folds.length) return results;
  for (const f of folds) console.error(`[dedup] ${f.gone} は ${f.keep} とほぼ同一(≥${DEDUP_THRESHOLD})→統合前に畳む`);
  console.error(`[dedup] ${label}: ${folds.length}件を重複として畳んだ（残 ${results.length - dropped.size}/${results.length}）`);
  noteEvent('dedup', { round: label, folded: folds.length, kept: results.length - dropped.size });
  // 代表行に「畳んだ相手」を注記（記録に残す）。
  for (const f of folds) {
    const k = results.find(r => r.label === f.keep);
    if (k) k.dedupFolded = [...(k.dedupFolded || []), f.gone];
  }
  return results.filter(r => !dropped.has(r));
}

/**
 * 1件の回答テキストを、統合(SYNTH)・批判往復への同梱用に圧縮する。
 * 2026-07-04設計: 旧実装は先頭からcap文字での機械的な頭切りで、4ブロック型の回答は
 * 常に「具体案」ブロックが切り捨てられていた（結論・根拠が長いと具体案まで届かない）。
 * 見出しがある回答は「結論(全量)＋反論・リスク(先頭400字)＋具体案(先頭400字)」を優先的に
 * 抽出する（根拠ブロックは統合に最も不要なので落とす）。見出しが無い回答（critic の
 * (0)〜(3)構造や、フォーマットを外したモデル）は従来通り先頭capで丸めるが、
 * 【最重要】を含む行だけは必ず残す（capの外に落ちても末尾に追記）。
 *
 * 2026-08-16 記録（実装を試して実測で否定した仮説。同じ道を二度通らないために残す）:
 * 「根拠ブロックは統合に最も不要」という上の判断には理論上の欠陥がある——統合プロンプトは
 * 「(2)判定: どちらを採るか理由付きで決める」と要求しているのに、その判定材料である根拠を
 * 入力から消しており、根拠を見せずに根拠に基づく判定を命じている形になっている。
 * そこで「根拠ブロックのうち数値を含む行だけを200字上限で統合digestに同梱する」改修を
 * 実装し、A/Bで測ったが【効果を確認できず撤回した】。実測（統合役=groq/gpt-oss-120b・
 * 「根拠を見ないと裁けない対立」を仕込んだ同一プロンプト）:
 *   根拠なし(現状)          … 決定的な実測値の引用 0/4
 *   数値行のみ各案に付記     … 1/4  ← 採用基準(2/3以上)に届かず
 *   数値行を冒頭に集約       … 0/2（成功率自体も低下）
 *   根拠ブロック全文を同梱   … 2/2（効くが、TPM 8000超過で429の主因になるため採用不可。
 *                                 実測: 同一プロンプトで入力3600字にすると429）
 * ＝「効かせるには全文が要るが、全文はレート制限で落ちる」という板挟みで、部分同梱では
 * 埋まらない。効かない機能を入れると退避弁のenvと専用関数が永久に残る（30年後楽＝足す
 * コードを増やさない、に反する）ため、実装ごと撤回して本コメントだけを残す判断をした。
 * 再挑戦するなら「統合役をTPMの緩い別プロバイダにして全文を渡す」方向が筋（部分同梱の
 * 微調整は上記3パターンで既に潰してある）。
 */
function compressAnswer(answer, cap) {
  const text = String(answer || '');
  const m = text.match(/##\s*結論([\s\S]*?)(?:##\s*根拠|$)/);
  if (m) {
    const conclusion = text.match(/##\s*結論[\s\S]*?(?=##\s*根拠|$)/)?.[0] || '';
    const risk = text.match(/##\s*反論・リスク[\s\S]*?(?=##\s*具体案|$)/)?.[0]?.slice(0, 400) || '';
    const plan = text.match(/##\s*具体案[\s\S]*/)?.[0]?.slice(0, 400) || '';
    return [conclusion.trim(), risk.trim(), plan.trim()].filter(Boolean).join('\n');
  }
  const head = text.slice(0, cap);
  const criticalLine = text.split('\n').find(l => l.includes('【最重要】'));
  if (criticalLine && !head.includes(criticalLine)) {
    return head + '\n(【最重要】行): ' + criticalLine.trim();
  }
  return head;
}

/** 結果配列を「■ ラベル（役割）の結論: …」のダイジェストに畳む（プロンプト同梱用）。 */
function digestOf(results, cap = 700) {
  return results.filter(r => !r.error && (r.answer || '').trim())
    .map(r => `■ ${r.label}（${ROLE_LABEL[r.role] || r.role}）:\n${compressAnswer(r.answer, cap)}`)
    .join('\n\n');
}

/** 1ラウンド回して結果を出力・記録する共通処理。批判→（①修正）→（②統合）まで回す。 */
async function council(members, label, key) {
  console.error(`[${label}] ${members.length}体に問い合わせ中: ${members.map(m => m.label).join(', ')}`
    + (SAMPLES > 1 ? `（各${SAMPLES}回サンプリング）` : ''));
  const first = await runRound(members, question);

  // ③ 批判役（最大 CRITICS 体）が他メンバーの結論を読んで1往復（独立投票→討論の最小形）。
  const critics = members.filter(m => m.role === 'critic');
  const others = first.filter(r => !r.error && r.role !== 'critic');
  if (critics.length && others.length) {
    const digest = digestOf(others);
    const rebuttal = await runRound(critics, question, () =>
      `【他メンバーの回答（これらを読んで、最も危ういものを名指しで批判し、見落としを最低1つ挙げること）】\n${digest}`);
    for (const rb of rebuttal) {
      const idx = first.findIndex(r => r.label === rb.label);
      if (idx >= 0 && !rb.error) first[idx] = { ...rb, ms: first[idx].ms + rb.ms, rebutted: true };
    }

    // ① 反論を受けて2巡目: 批判された側（critic以外）が、批判を読んで自案を修正する。
    // 2026-07-04設計: 「採用/反論」の明示を義務化。旧版は批判を黙殺しても検出できなかった。
    if (REVISE && others.length) {
      const critDigest = first.filter(r => r.role === 'critic' && !r.error && (r.answer || '').trim())
        .map(r => `■ 批判（${r.label}）:\n${(r.answer || '').slice(0, 1000)}`).join('\n\n');
      if (critDigest) {
        const revisers = members.filter(m => m.role !== 'critic'
          && first.some(r => r.label === m.label && !r.error));
        console.error(`[${label}] ①2巡目: ${revisers.length}体が批判を受けて修正`);
        const revised = await runRound(revisers, question, () =>
          `【あなたの先の回答への批判】\n${critDigest}\n\n` +
          `冒頭で、批判の各指摘に対し「採用/反論」を1行ずつ明示すること。【最重要】印の指摘を最初に扱う。` +
          `反論は1文で簡潔に。そのうえで最終形の案だけを、元と同じ4ブロックの見出しで出し直すこと。`);
        for (const rv of revised) {
          const idx = first.findIndex(r => r.label === rv.label);
          if (idx >= 0 && !rv.error) first[idx] = { ...rv, ms: first[idx].ms + rv.ms, rebutted: first[idx].rebutted, revised: true };
        }
      }
    }
  }

  // 回答dedup: 統合・表示の前に「ほぼ同一の素回答」を畳む（費用ゼロの質向上・黙って消さずログ）。
  let shown = dedupResults(first, label);

  // 敗者復活（rescue 1回制・2026-07-04 追加）: 有効回答が3体未満なら、まだ召集していない
  // 安定クラウド(weight<=2)1体に同じ問いを1回だけ追加で投げる。CF予備勢のFAILED連発や
  // TPD枯渇での歩留まり低下を、追加コスト最小(1体・1回のみ)で救う。再帰はしない。
  //
  // 2026-08-16 検証（「導入以来一度も発動していない＝壊れているのでは」への回答）:
  //  council/*.json 84件を実測したところ、有効回答が3体未満だったラウンドは8件あったが、
  //  その8件すべてが 2026-06-17〜06-22 で、この機構の導入(07-04)より前だった。
  //  ＝導入後に発動条件を満たした会議は0件。**未発動は正常**であり、コードの欠陥ではない。
  //  むしろ7月以降は歩留まりが改善して条件に触れなくなったことを示している
  //  （実際、有効3体27ラウンド・有効4体44ラウンドで、2体以下は導入後ゼロ）。
  //  候補プールが空という疑いも否定済み: weight<=2は5体あり、典型的なdesign会議で
  //  4体召集した後も gemini-2.5-flash が候補として残る。
  //  今後の発動は record.meta.events の type:'rescue' で数えられる（2026-08-16に計器を追加）。
  //  もし発動したのに救えていない、という事象が出たらそのとき初めて機構を疑うこと。
  //  ★2026-09-23: その「救えていない」の判定方法を実際に用意した。
  //   'rescue' は**試行前**に出るので、これ単体では成否が分からない（＝上の判断基準を
  //   満たせなかった）。'rescue-result' の ok:false を数えること。
  //   判定式: events に rescue があるのに rescue-result.ok===true が無ければ「救えていない」。
  //   ★'rescue' の方を消さないこと（例外で抜けた場合でも「試みた」事実が残る）。
  const okCount = shown.filter(r => !r.error).length;
  if (okCount < 3) {
    const usedLabels = new Set(members.map(m => m.label));
    const rescueCand = allMembers
      .filter(m => !usedLabels.has(m.label) && !exhaustedLabels.has(m.label) && weightOf(m.label) <= 2)
      .sort((a, b) => weightOf(a.label) - weightOf(b.label))[0];
    if (rescueCand) {
      console.error(`[${label}] 敗者復活: 有効回答${okCount}体のため ${rescueCand.label} に1回だけ追加依頼`);
      noteEvent('rescue', { round: label, okCount, cand: rescueCand.label });
      const rescued = await runRound([rescueCand], question);
      if (rescued[0] && !rescued[0].error) {
        shown = [...shown, rescued[0]];
        noteEvent('rescue-result', { round: label, cand: rescueCand.label, ok: true });
      } else {
        const why = String(rescued[0]?.error || '(no result)').slice(0, 120);
        console.error(`[${label}] 敗者復活が失敗: ${rescueCand.label} → ${why}`);
        noteEvent('rescue-result', { round: label, cand: rescueCand.label, ok: false, error: why });
      }
    }
  }

  // ② 統括(lead)が全回答を読んで1案へ統合する。
  // 2026-07-04設計: 統合役を「最強クラウド」に固定する（L1レバー）。従来は
  // routedMembers 内の lead(=local/gemma4 8B) が統合を担っており、会議で最も地頭が
  // 要る工程を最弱メンバーがやっているのが Fable との差の最大要因だった。
  // routedMembers に参加していないモデルが統合するのは問題ない（digest を読むだけの独立工程）。
  if (SYNTH) {
    let synth = null;
    // 2026-08-13: priority は下の統合チェーン（次点フォールバック）からも参照するため
    // SYNTH_STRONG ブロックの外へ引き上げた（値・順序は不変）。
    let priority = [];
    if (SYNTH_STRONG) {
      // 2026-07-14: nvidia/mistral-large-3-675bは統合失敗時にリトライが無い一発工程のため
      // 即座にpriority先頭へは入れない。QUALITY会議2回連続でFAILEDゼロなら先頭に昇格させる
      // （cloudflare/glm-4.7-flashのトライアル方式と同じ流儀）。
      // 2026-08-13: 末尾の 'cloudflare/glm-5.2' を撤去。2026-07-31にWorkers有料プラン専用化で
      // LINEUPから撤去済みのラベルで、findが永久に外れる死に要素だった（council-lineup.mjsの
      // 撤去コメント参照）。挙動は変わらないが、統合はリトライ無しの一発工程であり、
      // 候補列に「絶対に当たらない選択肢」が混ざっていること自体が次に読む人を誤らせる。
      // 2番手のcloudflare/nemotron-120bは残す: weight4でCF勢は並列FAILED実績があるものの、
      // groqがTPD枯渇した日に統合役が全滅するのを防ぐ最後の砦として機能する（順序も変えない）。
      // 2026-08-18: 'groq/llama-3.3-70b' を撤去。同日GroqのLlama一斉廃止で404になった死にラベルで、
      // 上のcloudflare/glm-5.2撤去(2026-08-13)と同じ「findが永久に外れる死に要素」。挙動は
      // 変わらないが、統合はリトライ無しの一発工程であり、絶対に当たらない選択肢を候補列に残さない。
      // 2026-10-28: 2番手を cloudflare/nemotron-120b → gemini-2.5-flash に入れ替え。全員召集(digest 11510字)で
      //  groq が後ろへ回ると nemotron が先頭になるが、max_tokens 3000 でも推論9145字で上限を使い切り本文なしだった。
      //  gemini-2.5-flash は同じ入力で2770字・24秒・4見出しを書き切った（実測・りんくのPC）。nemotron は最後の砦として残す。
      // 2026-11-12: 3番手に gemini-3.5-flash-lite を足した。12/1 から gemini-2.5-flash は Google 側でこのモデルへ転送される。
      //  統合の実測（digest 10790字）で 2/2 合格・4秒前後。混雑(503)が続く gemini-3.8/3.6-flash より確実なので、
      //  2.5-flash が落ちた日に nemotron（推論で上限を使い切る実績あり）へ行く前の受け皿にする。
      // 2026-11-16: gemini-2.5-flash を外し、gemini-3.5-flash-lite を2番手に繰り上げた（12/1 に 2.5-flash は lite へ自動転送される。
      //  新顔は足さない。3.8-flash・3.6-flash は 503 が多く一発工程に預けられない＝council-lineup.mjs の lite 行の注記）。
      // 2026-11-26: 3番手の cloudflare/nemotron-120b は Cloudflare 側で 11/20 に廃止（410）され名簿から外れた＝findが永久に外れる死に要素。
      //  cloudflare/deepseek-v4.1-flash（推論オフ・max_tokens 2400）に替えた。統合の実測（digest 11000字・4見出し指定）で
      //  2/2 合格・9.2/10.7秒・本文1276/1642字・finish=stop（りんくのPC）。groq と gemini が両方落ちた日の最後の砦。
      // 2026-12-29: 先頭に Claude（API クレジット）を足した。過去の実会議2件の digest で比べ、Opus 5.6 は 2/2 で手順4つ＋4見出し・
      //  根拠の無い主張を「規約違反」と鵜呑みにせず却下し1案に断定した（groq・gemini は鵜呑みにして採用）。groq は大きい digest で 413。
      //  遅さ（25〜44秒）と費用（1回 $0.08〜0.12）は、消えるクレジットで払う。席が無いときは find が外れて次へ進む。
      priority = [CREDIT_LABEL, 'groq/gpt-oss-120b', 'gemini-3.5-flash-lite', 'cloudflare/deepseek-v4.1-flash'];
      synth = priority.map(l => allMembers.find(m => m.label === l && !exhaustedLabels.has(l))).find(Boolean)
        || allMembers.find(m => m.kind === 'cloud' && !exhaustedLabels.has(m.label));
      if (synth) console.error(`[${label}] ②統合役(能力優先): ${synth.label}`);
    }
    if (!synth) synth = members.find(m => m.role === 'lead' && shown.some(r => r.label === m.label && !r.error));
    if (!synth) synth = members.find(m => shown.some(r => r.label === m.label && !r.error));
    if (synth) {
      // 2026-08-13設計（実測対応）: 統合は従来「候補1体を選んで一発・失敗は無言」だった。
      // groq gpt-oss-120bのTPM(分あたり8000)超過による429を実会議で観測しており
      // （"Limit 8000, Used 4520, Requested 7046"）、一発工程のままでは会議の最終成果物が
      // 丸ごと消える。TPMはTPDと違い60秒以内に回復する（isTpdExhaustedErrorのコメント参照）ため:
      //  (1) 筆頭候補がTPM 429のときだけ、エラー文の "try again in Xs" に従い1回だけ待って再試行する
      //      （最強頭脳を安易に手放して統合の質を下げないため。待ちは上限70秒・取れなければ65秒）。
      //  (2) それでも失敗なら priority の次点へ一発ずつフォールバック（別プロバイダ=別TPM枠なので待ち不要）。
      //  縮退入力での再試行はしない: 入力を削った統合を同格の成果物として記録するのは
      //  fail-closed 違反（「全員の回答を読んだ統合」だと後から誤認される）。同一入力でのみ再試行する。
      //  全滅時は「統合なし」を明示ログし、素の回答だけを記録する（司令塔が手動統合する既存運用へ落ちる）。
      //  従来は失敗時に無言で握り潰しており、統合が消えたことに気づけなかった。
      const rawChain = [];
      for (const c of [synth, ...(SYNTH_STRONG ? priority.map(l => allMembers.find(m => m.label === l && !exhaustedLabels.has(l))).filter(Boolean) : [])]) {
        if (c && !rawChain.some(x => x.label === c.label)) rawChain.push(c);
      }
      const tpmWaitMs = (msg) => {
        const m = String(msg || '').match(/try again in ([\d.]+)s/i);
        return Math.min(70000, m ? (Number(m[1]) + 5) * 1000 : 65000);
      };
      const all = digestOf(shown, 900); // 重複を畳んだ後の回答で統合（ノイズ・重複を統括に見せない）
      // 1.3tok/字の見積もり仮説を実会議で校正するための材料（429の Requested 値と突き合わせる）。
      console.error(`[${label}] ②統合digest ${all.length}字`);
      // 2026-10-28: 入力が大きいとき、物理的に受け取れない候補（groq無料枠=1回8000トークン）を後ろへ回す。
      //  全員召集の会議で digest 11686字 → groq が65秒待った末に413で落ちていた。理由は council-synth.mjs 冒頭。
      const { chain, moved, estimatedTokens } = orderSynthChain(rawChain, all.length);
      if (moved.length) {
        console.error(`[${label}] ②統合: 入力見積もり約${estimatedTokens}トークン → 上限の小さい ${moved.join(', ')} を後ろへ回す`);
        noteEvent('synth-reordered', { round: label, moved, estimatedTokens });
      }
      // 2026-11-10: 統合役へ渡す文（system・本文）と、手順が書かれたかの検査は council-synth.mjs に置く。
      //  統合役には「統合役だけの system」と「広げた出力上限」を付けて呼ぶ（モデル名から決まる役割文は使わない）。
      const synthSystem = buildSynthSystem();
      const synthPrompt = () => buildSynthPrompt(all);
      const asSynth = (cand) => ({ ...cand, role: 'lead', systemOverride: synthSystem, minOutTokens: SYNTH_MAX_TOKENS });
      // 手順(1)〜(4)か4見出しが欠けた統合は「成立」にしない。次の候補へ進み、最後まで全部そろわなければ
      // 欠けの最も少ない1件を「手順欠け」と名前に付けて残す（黙って成功扱いにしない・捨てもしない）。
      const incomplete = [];
      let synthDone = false;
      for (let ci = 0; ci < chain.length; ci++) {
        const cand = chain[ci];
        console.error(`[${label}] ②統合: ${cand.label} が1案に束ねる${ci > 0 ? '（次点フォールバック）' : ''}`);
        let sres = await runRound([asSynth(cand)], question, synthPrompt);
        if (sres[0]?.error && ci === 0 && shouldWaitAndRetry(sres[0].error)) {
          const w = tpmWaitMs(sres[0].error);
          console.error(`[${label}] ②統合: 筆頭 ${cand.label} がTPM 429 → ${Math.round(w / 1000)}秒待って同一入力で1回だけ再試行`);
          await new Promise(r => setTimeout(r, w));
          sres = await runRound([asSynth(cand)], question, synthPrompt);
        }
        if (sres[0] && !sres[0].error) {
          const check = checkSynthAnswer(sres[0].answer);
          if (check.ok) {
            shown.push({ ...sres[0], label: cand.label + ' [統合]', role: 'lead', ms: sres[0].ms, synthesis: true });
            synthDone = true;
            break;
          }
          const lacking = [...check.missingSteps, ...check.missingBlocks.map(b => '見出し:' + b)];
          incomplete.push({ cand, res: sres[0], check, lacking });
          noteEvent('synth-steps-missing', { round: label, cand: cand.label, missing: lacking });
          console.error(`[${label}] ②統合: ${cand.label} の統合文に ${lacking.join('・')} が無い`
            + (ci < chain.length - 1 ? ' → 次点へ' : ''));
          continue;
        }
        noteEvent('synth-failed', { round: label, cand: cand.label, error: String(sres[0]?.error || '(no result)').slice(0, 120) });
        console.error(`[${label}] ②統合失敗: ${cand.label}: ${String(sres[0]?.error || '(no result)').slice(0, 120)}`
          + (ci < chain.length - 1 ? ' → 次点へ' : ''));
      }
      if (!synthDone) {
        const best = pickLeastIncomplete(incomplete);
        if (best) {
          console.error(`[${label}] ②統合: 手順がそろった統合は無し。欠けの最も少ない ${best.cand.label} を「手順欠け」として残す（${best.lacking.join('・')} は司令塔が補うこと）`);
          noteEvent('synth-incomplete-kept', { round: label, cand: best.cand.label, missing: best.lacking });
          shown.push({ ...best.res, label: best.cand.label + ' [統合・手順欠け]', role: 'lead', ms: best.res.ms, synthesis: true, stepsMissing: best.lacking });
        } else {
          console.error(`[${label}] ②統合: 全候補失敗。統合なしで素の回答のみ記録する（司令塔が手動で統合すること）`);
          noteEvent('synth-none', { round: label, tried: chain.length });
        }
      }
    }
  }

  // 2026-08-19 追加（計器のみ・挙動は変えない）: 「召集したのに有効回答が返らなかった役割」を数える。
  //  動機: council/*.json 79件を手で掘って初めて「lead不在の会議が45件あった」と分かった。
  //  だが分解すると実害は現行lineupで1件（2026-08-04・nvidia/nemotron-3-ultra-550bのHTTP 503
  //  "Worker local total request limit reached (32/32)"・0ms即死・再発なし）だけで、
  //  残りは(a)不召集39件＝CATEGORIES.codeがleadをwantしない設計/当時leadプールが薄かった歴史、
  //  (b)召集失敗6件のうち5件はEOL撤去済みのnvidia/mistral-large-3-675b、という内訳だった。
  //  ★重要な実測: lead不在45件は**すべて2026-08-16(SYNTH既定ON)より前**。統合はrouted
  //    メンバーと独立に最強クラウドが担うようになったため、leadが1巡目で死んでも会議の
  //    最終成果物は成立する。＝救済機構を今書くのは、測定された問題がゼロの過剰実装。
  //  そこで機構は書かず、計器だけ置く。既存のnoteEvent(record.meta.events)に相乗りするので
  //  新規配線はゼロ。
  //  ★救済を設計してよい条件（これを満たすまで機構は書かない）:
  //    role-gap が missing に 'lead' を含み synthCovered:false で観測されたとき、
  //    または計器導入後に role-gap を3回観測したとき。会議は月数回しか回らないので閾値は率でなく絶対値。
  //  ★救済を書く日の置き場所の注意: runRound(487行)の中に書いてはならない。
  //    runRound は②統合チェーン(860/865行)からも role:'lead' で呼ばれており、
  //    そこに差し替え再試行を入れると統合の429リトライと二重再試行になる。
  //    置くなら council() の1巡目直後(727行の外側)で、swapToCloud(893行)を再利用する。
  //  ★この計器が見ないもの: 「そもそも召集されなかった役割」は members に居ないので missing に出ない
  //    （不召集は選抜段階の話で、現行LINEUPでは design/general/fact/writing に lead が入ることを実行確認済み）。
  //  ★r.synthesis を除外する理由（外すと計器が無意味になる）: ②統合の成功行は
  //    `role:'lead'` を付けて shown に push される(868行)。除外しないと、1巡目のleadが
  //    死んでも統合が成功した瞬間に lead が「回答済み」に見え、2026-08-04の実例が
  //    欠落ゼロと報告される。統合の成否は synthCovered で別に持つ。
  const summonedRoles = new Set(members.map(m => m.role).filter(Boolean));
  const answeredRoles = new Set(shown.filter(r => !r.error && !r.synthesis && String(r.answer || '').trim()).map(r => r.role).filter(Boolean));
  const missingRoles = [...summonedRoles].filter(r => !answeredRoles.has(r));
  if (missingRoles.length) {
    const synthCovered = shown.some(r => r.synthesis && !r.error);
    noteEvent('role-gap', {
      round: label,
      missing: missingRoles,
      failed: shown.filter(r => r.error).map(r => `${r.role || '?'}:${r.label}`),
      synthCovered,
    });
    const heavy = missingRoles.includes('lead') && !synthCovered;
    console.error(`[${label}] ⚠ 役割欠落: ${missingRoles.map(r => ROLE_LABEL[r] || r).join('/')} の有効回答なし`
      + (synthCovered ? '（統合は別頭脳で成立）' : '（統合も無し）')
      + (heavy ? ' ★統括不在かつ統合なし＝救済機構の設計を検討すること' : ''));
  }

  printResults(label, shown);
  record.rounds[key] = shown;
  const ok = shown.filter(r => !r.error).length;
  console.error(`--- [${label}] 成功 ${ok}/${shown.length} ---`);
  return shown;
}

/**
 * routedMembers 内の重いローカル member を、空きクラウドの強モデルに役割を保ったまま差し替える。
 * 空きクラウドが無ければ何もしない（重いローカルのまま＝固まりリスクは残るが会議は成立）。
 */
function swapToCloud(member, routedMembers, allMembers, reason) {
  const idx = routedMembers.indexOf(member);
  if (idx < 0) return;
  const usedLabels = new Set(routedMembers.map((m) => m.label));
  // 同役割で使える空きクラウドを優先、無ければ任意の空きクラウド（役割を引き継がせる）。
  // 2026-07-04 設計: 同点候補が複数ある場合はweight昇順(安定勢優先)で選ぶ。
  // CF予備(weight4)への振替は「他に安定勢が無い」時だけの最後の手段にする。
  const byWeight = (a, b) => weightOf(a.label) - weightOf(b.label);
  const sameRole = allMembers.filter((m) => m.kind === 'cloud' && m.role === member.role && !usedLabels.has(m.label)).sort(byWeight);
  const anyCloud = allMembers.filter((m) => m.kind === 'cloud' && !usedLabels.has(m.label)).sort(byWeight);
  const spare = sameRole[0] || anyCloud[0];
  // ★2026-09-23: 失敗側にも計器を置いた。従来は成功時(下の'swap')だけ記録され、
  //  「振替を諦めた」は画面に出るだけでrecordに残らなかった＝非対称で、後から
  //  「重いローカルがGPUを掴んだまま残った」既知の地雷を数えられなかった。
  if (!spare) {
    console.error(`[振替] ${member.label} の代替クラウドが無く、そのまま残す（${reason}）`);
    noteEvent('swap-none', { from: member.label, role: member.role, reason });
    return;
  }
  routedMembers.splice(idx, 1, { ...spare, role: member.role });
  console.error(`[振替] ${member.label} → ${spare.label}（${ROLE_LABEL[member.role]}・理由:${reason}）`);
  noteEvent('swap', { from: member.label, to: spare.label, role: member.role, reason });
}

if (FULL && !AB) {
  record.mode = 'full';
  record.meta.members = allMembers.map(m => ({ label: m.label, role: m.role })); // routed経路と同様に残す
  await council(allMembers, '全員集合（COUNCIL_FULL）', 'full');
} else {
  const { category, by, raw } = await classify(question);
  record.mode = AB ? 'ab' : 'routed';
  record.category = category;
  record.classifier = by;
  console.error(`\n分類: category=${category}  by=${by}  (${CATEGORIES[category]?.hint || ''})`);
  if (raw) console.error(`  分類器の生出力: ${raw}`);

  // TPD枯渇済み(本セッション中に429で確認済み)のメンバーは選抜候補から外す。
  const availableLabels = allMembers.map(m => m.label).filter(l => !exhaustedLabels.has(l));
  const chosen = selectMembers(category, availableLabels, MAX_MEMBERS);
  const routedMembers = chosen.map(l => allMembers.find(m => m.label === l)).filter(Boolean);

  // COUNCIL_FAST: 批判役が重いローカル(local/)なら、空いている速いクラウドに批判役を兼任させる。
  // deepseek の深い批判より「速く一周する」ことを優先したいとき用。
  if (FAST) {
    const critic = routedMembers.find(m => m.role === 'critic');
    if (critic && critic.kind === 'local') {
      const spareCloud = allMembers.find(m => m.kind === 'cloud' && !routedMembers.includes(m));
      if (spareCloud) {
        routedMembers.splice(routedMembers.indexOf(critic), 1);
        // クラウドメンバーを「批判役」として一時上書き（role を critic に）。
        routedMembers.push({ ...spareCloud, role: 'critic' });
        console.error(`[FAST] 批判役を ${critic.label} → ${spareCloud.label} に差し替え（速度優先）`);
      }
    }
  }
  // 批判役の保証: モデル構成によっては critic が1体も召集されないことがある（例: deepseek を
  // ローカルから外した場合）。批判役は会議の核（褒め合い防止）なので、不在なら空いている
  // 安定クラウドを1体だけ批判役として立てる。クラウドも無ければ諦める（ローカルだけの構成）。
  if (!routedMembers.some(m => m.role === 'critic')) {
    const spare = allMembers.find(m => m.kind === 'cloud' && !routedMembers.includes(m))
               || allMembers.find(m => !routedMembers.includes(m));
    if (spare) {
      if (routedMembers.length >= MAX_MEMBERS) routedMembers.pop(); // 枠を1つ空ける
      routedMembers.push({ ...spare, role: 'critic' });
      console.error(`[補完] 批判役が不在のため ${spare.label} を批判役として追加`);
    } else {
      // ★計器を置かない判断（2026-09-23）: ここに到達するのはほぼローカル単独構成のときだけ。
      //  発生したかどうかは 'env-missing' と record.meta.members（critic が0体）から
      //  再構成できるので、noteEvent を足しても新しい情報が増えない。
      console.error('[警告] 批判役を立てられませんでした（褒め合い防止が働きません）');
    }
  }
  // ③ 批判役を CRITICS 体まで増やす（多視点で穴を拾う）。2体目は「違う頭脳」を狙って、
  // 既に居るメンバーと label が重複しない空きクラウドを critic として追加する。
  // ※ 重複判定は label で行う（補完ブロックが {...spare} のコピーを push するため、
  //   オブジェクト同一性 includes() では元メンバーを「未参加」と誤判定して同一モデルを二重召集する）。
  // 重いローカルは増やさない（TO悪化を避ける）。枠が満杯なら critic/lead 以外を1体落として空ける。
  while (CRITICS > 1 && routedMembers.filter(m => m.role === 'critic').length < CRITICS) {
    const usedLabels = new Set(routedMembers.map(m => m.label));
    // 2026-08-13 修正: 従来は label 重複しか見ておらず、コメントの意図（「違う頭脳を狙って」）に
    // 反して同一プロバイダから2体目を選んでいた。実会議で design カテゴリの召集が
    // groq 3体+nvidia 1体のとき、2体目の批判役に groq/compound（4人目のgroq）が選ばれ、
    // 既存の groq/gpt-oss-120b と同じ TPM 枠（分あたり8000）を食い合って
    // 「429 Rate limit ... Limit 8000, Used 2101, Requested 6981」で丸ごと落ちた。
    // ＝多視点のために足した1体が、レート制限で自滅して視点ゼロになっていた。
    // プロバイダ未使用のクラウドを最優先し、無ければ従来どおり label 重複回避のみで選ぶ
    // （fail-open。候補が尽きて2体目を諦めるより、同一プロバイダでも試す方がまし）。
    const usedProviders = new Set(routedMembers.map(m => m.provider).filter(Boolean));
    // ★2026-09-23 3段目を削除した: 旧 `m.kind !== 'local'` は**2段目と完全に同じ集合**だった。
    //  kind を代入するのは push(:327) の1箇所だけで、呼び出し3箇所がいずれも 'cloud'(:386,:403)
    //  か 'local'(:421) しか渡さない（実測で全数確認）。よって !== 'local' ≡ === 'cloud' で、
    //  2段目が外した候補を3段目が拾うことは原理的に起きない。防御ではなく誤解を生む飾り。
    //  「絶対に当たらない選択肢を候補列に残さない」流儀（cloudflare/glm-5.2・
    //  groq/llama-3.3-70b の撤去で確立）と同型。
    const cand = allMembers.find(m => m.kind === 'cloud' && !usedLabels.has(m.label) && !usedProviders.has(m.provider))
              || allMembers.find(m => m.kind === 'cloud' && !usedLabels.has(m.label));
    // ★計器を置かない判断（2026-09-23・次の人が同じ調査を繰り返さないための記録）:
    //  この見送りは record.meta.members を数えれば critic が何体居るか分かるので再構成可能。
    //  noteEvent を足しても新しい情報が増えない。
    if (!cand) { console.error('[③多視点] 別頭脳の空きクラウドが無いため2体目の批判役は見送り'); break; }
    if (routedMembers.length >= MAX_MEMBERS) {
      const drop = routedMembers.findIndex(m => m.role !== 'critic' && m.role !== 'lead');
      if (drop < 0) break; // 落とせる枠が無い
      routedMembers.splice(drop, 1);
    }
    routedMembers.push({ ...cand, role: 'critic' });
    console.error(`[③多視点] 2体目の批判役として ${cand.label} を追加`);
  }
  // ── 重いローカルの共有スロット適用（並列で固まらせない最後の砦）──────────────
  // 召集メンバーに重いローカル(weight>=9 ≒ deepseek-r1/31b)が居る場合、PC全体のスロットを
  // 確保できたときだけ残す。確保できなければ（=別チャットの会議が既に重いローカルを使用中）、
  // その重いローカルを空きクラウドの強モデルに振り替える。これで2本目以降の会議が
  // VRAMを奪い合わず、能力はクラウド側で確保される。
  const isHeavyLocal = (m) => m.kind === 'local' && weightOf(m.label) >= 9;
  const heavies = routedMembers.filter(isHeavyLocal);
  if (heavies.length) {
    const gotSlot = tryAcquireHeavySlot();
    if (gotSlot) {
      // スロット確保成功。ただし複数の重いローカルが居るなら、1体だけ残して残りはクラウド化
      // （1スロット=重いローカル1体。VRAM 12GB に2体は載らない）。
      for (let i = 1; i < heavies.length; i++) swapToCloud(heavies[i], routedMembers, allMembers, '重いローカル過多');
      console.error(`[スロット] 重いローカル枠を確保（${heavies[0].label} をGPUで実行）`);
    } else {
      // スロット満杯。全ての重いローカルをクラウドへ振り替える。
      for (const h of heavies) swapToCloud(h, routedMembers, allMembers, 'GPUスロット満杯=並列の別会議が使用中');
      console.error('[スロット] 重いローカル枠が空かないため、重いローカルをクラウドに振り替え（固まり回避）');
    }
  }

  console.error(`召集 ${routedMembers.length}体（最大${MAX_MEMBERS}）: ${routedMembers.map(m => `${m.label}[${ROLE_LABEL[m.role]}]`).join(', ')}\n`);
  // 誰が召集されたかは従来stderrにしか出ておらず、JSONだけでは会議を再現できなかった。
  record.meta.members = routedMembers.map(m => ({ label: m.label, role: m.role }));

  await council(routedMembers, `ルーティング選抜・${category}`, 'routed');

  if (AB) {
    console.error('\n[A/B] 比較のため全員集合も実行します...');
    await council(allMembers, '全員集合（A/B比較）', 'full');
  }
}

console.error(`\n=== 完了 ${Date.now() - t0}ms ===`);

if (outPath) {
  writeFileSync(outPath, JSON.stringify(record, null, 2), 'utf8');
  console.error('保存: ' + outPath);
}

// 2026-08-25: --out が無くても council/auto/ に自動保存する。
//  なぜ必要か: 会議記録は --out を付けた実行しか保存されず、COUNCIL-HOWTOの基本形にも
//  FAST/QUALITY例にも --out が無い。結果 council/*.json は最新が2026-08-04で止まり、
//  scoutの「実会議の成績」(直近30日窓)は2026-09-03に**節ごと消える**ところだった。
//  さらに既存84件は meta キー自体を持たない古い形式で、noteEventの計器データは
//  **1件も蓄積されていなかった**（rescue/dedup/synth-failed/role-gap すべて観測ゼロ）。
//  「手順書に --out を書いて人間に打たせる」案は採らない——env一覧がまさに
//  「文書のコピーが腐って気づけなかった」事故で、打ち忘れは観測すらできない。
//  仕組みで担保する。
//  置き場所: 直下(人間が名付けた正式記録84件)と混ぜないため council/auto/ に分ける。
//  .gitignore で除外済み(council/ 自体はgit追跡下なので、除外しないと会議のたびに
//  未コミット差分が出る)。90日超は自動削除＝scoutの30日窓に3倍の余裕。
//  退避弁: COUNCIL_NO_RECORD=1
if (process.env.COUNCIL_NO_RECORD !== '1') {
  try {
    const autoDir = join(REPO_ROOT, 'council', 'auto');
    mkdirSync(autoDir, { recursive: true });
    const stamp = record.at.replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
    const cat = String(record.category || 'unknown').replace(/[^a-z0-9_-]/gi, '');
    const p = join(autoDir, `${stamp}-${cat}.json`);
    writeFileSync(p, JSON.stringify(record, null, 2), 'utf8');
    console.error('自動記録: ' + p);
    // 90日超の掃除。失敗しても会議の成否には関係ないので握りつぶす。
    const limit = Date.now() - 90 * 86400000;
    for (const f of readdirSync(autoDir)) {
      if (!f.endsWith('.json')) continue;
      const fp = join(autoDir, f);
      try { if (statSync(fp).mtimeMs < limit) unlinkSync(fp); } catch { /* 1件の失敗で止めない */ }
    }
  } catch (e) {
    console.error('[記録] 自動保存に失敗（会議結果には影響しません）: ' + String(e?.message || e).slice(0, 100));
  }
}
