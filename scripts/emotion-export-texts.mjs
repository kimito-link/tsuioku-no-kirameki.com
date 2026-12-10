#!/usr/bin/env node
/**
 * PC に記録されたコメントの文だけを JSONL に書き出す(PC の中だけ・外へ送らない)。
 *
 * 普段の Chrome には触らない。追憶の保存データを一時プロファイルへ読むだけで複製し
 * (scripts/perf-ab/common.mjs の NLS_SEED_EXT_DIR と同じ作法)、headless の拡張から IndexedDB を読む。
 * 名前・ID は書き出さない。同じ文は1つにまとめる。
 * コメントの正本は IndexedDB yt_kirameki_db の comments(本文は text)。nls_comment_db_v1 は空のことがある。
 *
 * 書き出すのは2種類:
 *   top  … よく出る順の上位 --top 文(答え表の候補。12/9 実測: 上位1万文で全コメント量の35%)
 *   tail … それ以外から無作為に --tail 文(判定器が初めて見る文にも効くかを学ぶ分)
 *
 *   NLS_SEED_EXT_DIR="C:/Users/info/AppData/Local/Google/Chrome/User Data/Profile 45" \
 *     node scripts/emotion-export-texts.mjs [--out .artifacts/emotion-teacher/texts.jsonl] [--top 3000] [--tail 3000]
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, launchWithExtension, parseArgs } from './perf-ab/common.mjs';
import { classifyCommentEmotion } from '../src/lib/commentEmotionHeatmap.js';

const args = parseArgs();
const OUT = path.resolve(REPO_ROOT, args.out || '.artifacts/emotion-teacher/texts.jsonl');
const TOP = Number(args.top || 3000);
const TAIL = Number(args.tail || 3000);
const DB = args.db || 'yt_kirameki_db';
const STORE = args.store || 'comments';
if (!process.env.NLS_SEED_EXT_DIR) {
  console.error('NLS_SEED_EXT_DIR に追憶を使っている Chrome プロファイルのフォルダを入れてください。');
  process.exit(2);
}

const { ctx, sw, userDataDir } = await launchWithExtension();
let texts = [];
try {
  texts = await sw.evaluate(
    ([dbName, storeName]) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open(dbName);
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(storeName)) return resolve([]);
          const out = [];
          const cur = db.transaction(storeName).objectStore(storeName).openCursor();
          cur.onerror = () => reject(cur.error);
          cur.onsuccess = () => {
            const c = cur.result;
            if (!c) return resolve(out);
            if (typeof c.value?.text === 'string') {
              out.push([c.value.text, String(c.value.liveId ?? ''), String(c.value.userId ?? '')]);
            }
            c.continue();
          };
        };
      }),
    [DB, STORE],
  );
} finally {
  await ctx.close();
  fs.rmSync(userDataDir, { recursive: true, force: true });
}

const counts = new Map();
for (const [raw] of texts) {
  const t = raw.normalize('NFKC').trim();
  if (!t || t.length > 200) continue;
  counts.set(t, (counts.get(t) || 0) + 1);
}
const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
const rest = sorted.slice(TOP);
let seed = 7;
const rand = () => ((seed = Math.imul(seed, 48271) % 0x7fffffff) & 0x7fffffff) / 0x7fffffff;
for (let i = rest.length - 1; i > 0; i -= 1) {
  const j = Math.floor(rand() * (i + 1));
  [rest[i], rest[j]] = [rest[j], rest[i]];
}
const unique = [
  ...sorted.slice(0, TOP).map((e) => [...e, 'top']),
  ...rest.slice(0, TAIL).map((e) => [...e, 'tail']),
];
// 書き出す文だけ、いくつの配信・何人が書いたかを数える(答え表は多くの配信・多くの人が使う定型文だけにするため)。
// 配信と人の ID はここで数えるだけで、書き出さない。
const spread = new Map(unique.map(([t]) => [t, { lives: new Set(), users: new Set() }]));
for (const [raw, liveId, userId] of texts) {
  const sp = spread.get(raw.normalize('NFKC').trim());
  if (!sp) continue;
  if (sp.lives.size < 1000) sp.lives.add(liveId);
  if (sp.users.size < 1000) sp.users.add(userId);
}
const total = texts.length || 1;
const topShare = sorted.slice(0, TOP).reduce((n, e) => n + e[1], 0) / total;
let gray = 0;
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const lines = unique.map(([text, seen, part]) => {
  const kind = classifyCommentEmotion(text).kind;
  if (kind === 'plain') gray += 1;
  const sp = spread.get(text);
  return JSON.stringify({ text, seen, lives: sp.lives.size, users: sp.users.size, part, dictKind: kind });
});
fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
console.log(`記録 ${texts.length} 件 → 違う文 ${counts.size} 件 → 書き出し ${unique.length} 件(上位 ${Math.min(TOP, sorted.length)} 文で全体の ${(topShare * 100).toFixed(1)}%・辞書で灰 ${gray} 件)`);
console.log(`書き出し先: ${OUT}(リポには入らない)`);
