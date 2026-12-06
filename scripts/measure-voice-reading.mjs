// measure-voice-reading.mjs — 読み上げの「読み間違い」を計器で洗い出す(全プラットフォーム共通の正規化が対象)。
//   配信コメントの見本(voice-reading-corpus.mjs)を1行ずつ normalizeVoiceReadingBody に通し、
//   --voicevox を付けると VOICEVOX の audio_query で「エンジンが実際にどう読むか(kana)」を取る。
//   ★audio_query だけ(音は作らない)・1件ずつ間をあけて送る=エンジンに負荷はかけない。
//   ★エンジンが起動していなければ何もしない(起動・停止もしない)。
//
// 使い方:
//   node scripts/measure-voice-reading.mjs                    # 正規化の前後だけ(VOICEVOX なし)
//   node scripts/measure-voice-reading.mjs --voicevox         # 127.0.0.1:50021 で読みも取る
//   オプション: --raw(正規化前の文も audio_query する)/ --speaker 3 / --gap-ms 150 / --host http://127.0.0.1:50021
// 結果: .artifacts/voice-reading/<時刻>.json と .md(表)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeVoiceReadingBody } from '../src/lib/voiceReadingNormalize.js';
import { VOICE_READING_CORPUS } from './voice-reading-corpus.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const flag = (n) => argv.includes(`--${n}`);
const HOST = opt('host', 'http://127.0.0.1:50021');
const SPEAKER = Number(opt('speaker', '3'));
const GAP_MS = Math.max(50, Number(opt('gap-ms', '150')));
const USE_VV = flag('voicevox');
const RAW = flag('raw');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function kanaOf(text) {
  if (!text) return '';
  const r = await fetch(`${HOST}/audio_query?speaker=${SPEAKER}&text=${encodeURIComponent(text)}`, { method: 'POST' });
  if (!r.ok) return `!HTTP ${r.status}`;
  const j = await r.json();
  await sleep(GAP_MS);
  return String(j?.kana ?? '');
}

let version = '';
if (USE_VV) {
  try {
    const r = await fetch(`${HOST}/version`, { signal: AbortSignal.timeout(3000) });
    version = r.ok ? await r.json() : '';
  } catch { /* 下で止める */ }
  if (!version) {
    console.error(`VOICEVOX が ${HOST} で応答しません。起動はしません(正規化の前後だけ測るなら --voicevox を外す)。`);
    process.exit(2);
  }
}

const rows = [];
for (const [cat, raw] of VOICE_READING_CORPUS) {
  const norm = normalizeVoiceReadingBody(raw, { skipSymbols: true });
  const row = { cat, raw, norm, changed: norm !== raw };
  if (USE_VV) {
    if (RAW) row.rawKana = await kanaOf(raw);
    row.kana = await kanaOf(norm);
  }
  rows.push(row);
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const dir = path.join(root, '.artifacts', 'voice-reading');
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, `${stamp}.json`), JSON.stringify({ version, speaker: SPEAKER, rows }, null, 1));
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|');
const head = USE_VV ? (RAW ? '| 分類 | コメント | 元の読み | 正規化後 | 読み |\n|---|---|---|---|---|' : '| 分類 | コメント | 正規化後 | 読み |\n|---|---|---|---|')
  : '| 分類 | コメント | 正規化後 |\n|---|---|---|';
const md = [`# 読み上げの読み(VOICEVOX ${version || 'なし'})`, '', head,
  ...rows.map((r) => USE_VV ? (RAW ? `| ${r.cat} | ${esc(r.raw)} | ${esc(r.rawKana)} | ${esc(r.norm)} | ${esc(r.kana)} |` : `| ${r.cat} | ${esc(r.raw)} | ${esc(r.norm)} | ${esc(r.kana)} |`) : `| ${r.cat} | ${esc(r.raw)} | ${esc(r.norm)} |`)].join('\n');
fs.writeFileSync(path.join(dir, `${stamp}.md`), md);
console.log(md);
console.log(`\n${rows.length} 件・書き換えあり ${rows.filter((r) => r.changed).length} 件 → .artifacts/voice-reading/${stamp}.md`);
