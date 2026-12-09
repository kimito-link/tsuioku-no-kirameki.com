#!/usr/bin/env node
/**
 * PC に記録されたコメントの文だけを JSONL に書き出す(PC の中だけ・外へ送らない)。
 *
 * 普段の Chrome には触らない。追憶の保存データを一時プロファイルへ読むだけで複製し
 * (scripts/perf-ab/common.mjs の NLS_SEED_EXT_DIR と同じ作法)、headless の拡張から IndexedDB を読む。
 * 名前・ID は書き出さない。同じ文は1つにまとめる。
 *
 *   NLS_SEED_EXT_DIR="C:/Users/info/AppData/Local/Google/Chrome/User Data/Profile 45" \
 *     node scripts/emotion-export-texts.mjs [--out .artifacts/emotion-teacher/texts.jsonl] [--max 30000]
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, launchWithExtension, parseArgs } from './perf-ab/common.mjs';
import { classifyCommentEmotion } from '../src/lib/commentEmotionHeatmap.js';

const args = parseArgs();
const OUT = path.resolve(REPO_ROOT, args.out || '.artifacts/emotion-teacher/texts.jsonl');
const MAX = Number(args.max || 30000);
if (!process.env.NLS_SEED_EXT_DIR) {
  console.error('NLS_SEED_EXT_DIR に追憶を使っている Chrome プロファイルのフォルダを入れてください。');
  process.exit(2);
}

const { ctx, sw, userDataDir } = await launchWithExtension();
let texts = [];
try {
  texts = await sw.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('nls_comment_db_v1');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains('comments')) return resolve([]);
          const out = [];
          const cur = db.transaction('comments').objectStore('comments').openCursor();
          cur.onerror = () => reject(cur.error);
          cur.onsuccess = () => {
            const c = cur.result;
            if (!c) return resolve(out);
            if (typeof c.value?.text === 'string') out.push(c.value.text);
            c.continue();
          };
        };
      }),
  );
} finally {
  await ctx.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}

const counts = new Map();
for (const raw of texts) {
  const t = raw.normalize('NFKC').trim();
  if (!t || t.length > 200) continue;
  counts.set(t, (counts.get(t) || 0) + 1);
}
const unique = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX);
let gray = 0;
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const lines = unique.map(([text, seen]) => {
  const kind = classifyCommentEmotion(text).kind;
  if (kind === 'plain') gray += 1;
  return JSON.stringify({ text, seen, dictKind: kind });
});
fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
console.log(`記録 ${texts.length} 件 → 違う文 ${counts.size} 件 → 書き出し ${unique.length} 件(辞書で灰 ${gray} 件)`);
console.log(`書き出し先: ${OUT}(リポには入らない)`);
