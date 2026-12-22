#!/usr/bin/env node
// 予備の席の昇格判定（2026-12-22）。
// 恒久ルール3「7日以上空けた実会議2回で FAILED ゼロ」を、毎回手で council/auto を数えずに機械で出す。
// 判定: 最後に失敗した日より後の「成功だけの日」の中で、最初と最後が7日以上離れていれば昇格可。
// 使い方: node scripts/council-promotion-check.mjs --dir <council/auto> [--since 2026-11-01] [--json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// 1つの記録から席ごとの {label, failed} を取り出す。統合役は会議の参加者ではないので外す。
export function seatsOf(record) {
  const rounds = record?.rounds && typeof record.rounds === 'object' ? Object.values(record.rounds) : [];
  return rounds.flat().filter((s) => s && s.label && !String(s.label).includes('統合'))
    .map((s) => ({ label: s.label, failed: !!s.error || !s.answer }));
}

// records: [{date:'YYYY-MM-DD', failed:boolean}]
export function judgePromotion(records, gapDays = 7) {
  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date));
  const failDates = sorted.filter((r) => r.failed).map((r) => r.date);
  const lastFail = failDates.length ? failDates[failDates.length - 1] : null;
  const okDates = [...new Set(sorted.filter((r) => !r.failed && (!lastFail || r.date > lastFail)).map((r) => r.date))];
  let eligible = false;
  let pair = null;
  if (okDates.length >= 2) {
    const first = okDates[0];
    const last = okDates[okDates.length - 1];
    const days = (Date.parse(last) - Date.parse(first)) / 86400000;
    if (days >= gapDays) { eligible = true; pair = [first, last]; }
  }
  return { eligible, pair, lastFail, okDatesAfterFail: okDates, appearances: sorted.length };
}

function collect(dir, since) {
  const byLabel = new Map();
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    let rec;
    try { rec = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    const date = String(rec.at || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (since && date < since)) continue;
    for (const s of seatsOf(rec)) {
      if (!byLabel.has(s.label)) byLabel.set(s.label, []);
      byLabel.get(s.label).push({ date, failed: s.failed });
    }
  }
  return byLabel;
}

async function main() {
  const args = process.argv.slice(2);
  const get = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const dir = get('--dir');
  if (!dir || !fs.existsSync(dir)) { console.error('--dir <council/auto> が要る（実会議の記録の置き場）'); process.exit(2); }
  const since = get('--since');
  const { LINEUP } = await import('./council-lineup.mjs');
  const { weightOf } = await import('./council-roles.mjs');
  const byLabel = collect(dir, since);
  const rows = LINEUP.map((m) => {
    const w = weightOf(m.label);
    const j = judgePromotion(byLabel.get(m.label) || []);
    return { label: m.label, weight: w, ...j };
  });
  if (args.includes('--json')) { console.log(JSON.stringify(rows, null, 2)); return; }
  for (const r of rows) {
    const mark = r.eligible ? '昇格可' : '----';
    console.log(`${mark}  w=${r.weight}  ${r.label}  出番${r.appearances}  最終失敗=${r.lastFail || 'なし'}  成功日=${r.okDatesAfterFail.join(',') || 'なし'}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
