/**
 * POP(横の欄)の顔に付く「+N件」札の正解照合(2026-12-07・退化を止める計器 1)。
 *
 * ■ なぜ要るか
 *   12/7 りんく「散々禁止したはず」「計器いれてないの？」: ニコ生 POP のたぬ姉段で、新しく発言していない人を含む
 *   ほぼ全員に「+N件」札が付き、顔が見えなくなった。札を決める部品(laneHeatTracker・laneTileStats)と描く部品
 *   (renderStoryUserLaneDom)にはそれぞれ単体試験があったが、記録が届いてから POP に描くまでのつなぎを通す試験が無く、
 *   誰も札の数を数えていなかった。
 *
 * ■ この試験が断言すること(正解は製品の集計を使わず、この試験が流した行から作る)
 *   1. 新着が無いまま開いて読み込みが落ち着いたら、札は0
 *   2. 開いたあとに過去のコメントが読み足されても、札は0。ニコ生の過去ログは NDGR の行が時刻を運ばないので、
 *      記録した時刻(capturedAt)は「いま」になる。書いた時刻は vpos(配信の中の位置)でしか分からない。両方の形を流す。
 *   3. 1人だけ新しく発言したら、札はその人にだけ付き、値は流した件数と同じ(札を全部消して緑、の抜け道を塞ぐ)
 *   4. 60秒たったら札は消える
 *   5. 拡張の自己検査(lanePulseProbe・状態ページのカード「札の付け間違い」)が、試験の正解と同じ人数を数える
 *
 * ■ 赤のときに原因の正本を名指しする
 *   顔の 💬件数(data-stats)が流した件数と違えば「集計」、件数は合っていて札が違えば「札の判定」。
 *   名前は機能マップ(scripts/repo-tree-map.mjs の FEATURES)の機能名とそろえる。そこを1か所直せば
 *   会場・別窓も直る(会場は POP の値を鏡で受け取って描くだけ)。
 *
 * 記録は視聴タブと同じ経路(NLS_CDB_APPEND)で入れ、横の欄(sidepanel.html の中の popup.html)を読む。
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LV = 'lv349990077';
const WATCH_URL = `https://live.nicovideo.jp/watch/${LV}`;
const RECENT_MS = 60_000;

/** 崩れた段 → 機能マップの機能名と正本ファイル(機能マップから名前が消えたらこの試験が先に赤になる) */
const CULPRIT = {
  集計: { feature: '応援レーン集約(誰が候補か)', file: 'src/lib/userLaneCandidatesFromStorage.js' },
  札の判定: { feature: '応援レーンのタイル3行目(🎁pt/📣pt/💬件)', file: 'src/lib/laneHeatTracker.js' }
};

test('原因の名指し先が機能マップに今もある', () => {
  const map = readFileSync(path.join(ROOT, 'scripts/repo-tree-map.mjs'), 'utf8');
  for (const { feature, file } of Object.values(CULPRIT)) {
    expect(map, `機能マップに「${feature}」が無い`).toContain(`feature: '${feature}'`);
    expect(map, `機能マップの「${feature}」に ${file} が無い`).toContain(`'${file}'`);
  }
});

async function extensionId(context) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (sw) return new URL(sw.url()).host;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('extension service worker not found');
}

/**
 * この試験が流した行の控え(正解の元)。正解は「書いた時刻」(postedAt)が直近60秒かどうか。
 * vpos は配信開始(startedAt)からの位置(1/100秒)= 書いた時刻から作る(ニコ生の実データと同じ関係)。
 * @param {number} startedAt
 */
function createTruth(startedAt) {
  let no = 1;
  /** @type {Map<string, number[]>} userId → 書いた時刻の並び */
  const byUser = new Map();
  return {
    /**
     * @param {Array<{ userId: string, is184: boolean, n: number }>} rows
     * @param {(i: number) => number} postedOf 書いた時刻
     * @param {(posted: number) => number} [capturedOf] 拡張が受け取った時刻(既定=書いた時刻)
     */
    build(rows, postedOf, capturedOf = (x) => x) {
      const rawRows = [];
      for (const r of rows) {
        for (let i = 0; i < r.n; i += 1) {
          const postedAt = postedOf(rawRows.length);
          const vpos = Math.round((postedAt - startedAt) / 10);
          rawRows.push({ commentNo: no, text: `コメント ${no}`, userId: r.userId, nickname: r.is184 ? '' : `応援${r.userId}`, avatarUrl: '', vpos, is184: r.is184, capturedAt: capturedOf(postedAt) });
          if (!byUser.has(r.userId)) byUser.set(r.userId, []);
          byUser.get(r.userId).push(postedAt);
          no += 1;
        }
      }
      return rawRows;
    },
    total: (uid) => (byUser.get(uid) || []).length,
    recent: (uid, now) => (byUser.get(uid) || []).filter((at) => now - at < RECENT_MS).length
  };
}

async function append(seed, rawRows) {
  await seed.evaluate(async ({ rawRows, LV, WATCH_URL }) => {
    for (let i = 0; i < rawRows.length; i += 300) {
      await chrome.runtime.sendMessage({ type: 'NLS_CDB_APPEND', mode: 'offscreen', liveId: LV, rawRows: rawRows.slice(i, i + 300), watchUrl: WATCH_URL });
    }
  }, { rawRows, LV, WATCH_URL });
}

/** POP の全段の顔と、💬件数・札を読む */
function readTiles(frame) {
  return frame.evaluate(() => {
    const out = [];
    for (const cell of document.querySelectorAll('[id^="sceneStoryUserLane"] .nl-story-userlane-cell')) {
      const el = /** @type {HTMLElement} */ (cell);
      const stats = el.querySelector('.nl-story-userlane-meta')?.getAttribute('data-stats') || '';
      const m = stats.match(/💬([\d,]+)/);
      out.push({
        uid: (el.dataset.userKey || '').replace(/^u:/, ''),
        comments: m ? Number(m[1].replace(/,/g, '')) : null,
        pulse: el.getAttribute('data-pulse') || '',
        hot: el.classList.contains('is-hot')
      });
    }
    return out;
  });
}

/**
 * 画面の札を正解と突き合わせ、崩れた人と段を返す。
 * @returns {Array<{ uid: string, stage: string, want: string, got: string, comments: number|null, total: number }>}
 */
function mismatches(tiles, truth, now) {
  const bad = [];
  for (const t of tiles) {
    if (!t.uid) continue;
    const total = truth.total(t.uid);
    if (!total) continue;
    const recent = truth.recent(t.uid, now);
    const want = recent > 0 ? `+${recent}件` : '';
    if (t.pulse === want && t.hot === Boolean(want)) continue;
    const stage = t.comments != null && t.comments !== total ? '集計' : '札の判定';
    bad.push({ uid: t.uid, stage, want, got: t.pulse, comments: t.comments, total });
  }
  return bad;
}

function explain(step, bad) {
  const stages = [...new Set(bad.map((b) => b.stage))];
  const where = stages.map((s) => `${s} → 機能マップ「${CULPRIT[s].feature}」 ${CULPRIT[s].file}`).join(' / ');
  const sample = bad.slice(0, 4).map((b) => `${b.uid} 札=${b.got || 'なし'} 正解=${b.want || 'なし'} 💬画面${b.comments}/流した${b.total}`).join(', ');
  return `${step}: ${bad.length}人の札が正解と違う。原因の正本: ${where}。例: ${sample}`;
}

test('POP の「+N件」札は、直近60秒に実際に発言した人にだけ付く', async ({ context }) => {
  test.setTimeout(240_000);
  const id = await extensionId(context);
  const seed = await context.newPage();
  await seed.goto(`chrome-extension://${id}/status.html`, { waitUntil: 'domcontentloaded' });
  await seed.evaluate(async (url) => { await chrome.storage.local.set({ nls_last_watch_url: url }); }, WATCH_URL);

  const anon = Array.from({ length: 40 }, (_, i) => `a:Anon${String(i).padStart(4, '0')}xyz`);
  const named = Array.from({ length: 12 }, (_, i) => String(20000000 + i));
  const everyone = (n) => [...anon.map((userId) => ({ userId, is184: true, n })), ...named.map((userId) => ({ userId, is184: false, n }))];
  const openedAt = Date.now();
  const truth = createTruth(openedAt - 3 * 3600_000);
  await append(seed, truth.build(everyone(6), (i) => openedAt - 20 * 60_000 + i * 10));

  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${id}/sidepanel.html`, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => Boolean(panel.frames().find((f) => /popup\.html/.test(f.url()))), { timeout: 30_000 }).toBe(true);
  const pop = panel.frames().find((f) => /popup\.html/.test(f.url()));
  await expect.poll(async () => (await readTiles(pop)).filter((t) => anon.includes(t.uid)).length, { timeout: 60_000 }).toBe(anon.length);

  const holds = async (step, rounds) => {
    for (let i = 0; i < rounds; i += 1) {
      const bad = mismatches(await readTiles(pop), truth, Date.now());
      expect(bad, explain(`${step}(${i + 1}回目)`, bad)).toEqual([]);
      await panel.waitForTimeout(2_000);
    }
  };

  // 1. 新着なし
  await holds('新着なし', 6);

  // 2. 過去のコメントの読み足し(1時間前の行を全員に5件ずつ)
  await append(seed, truth.build(everyone(5), (i) => openedAt - 80 * 60_000 + i * 10));
  await holds('過去のコメントの読み足し', 6);

  // 2b. ニコ生の過去ログの実際の形: 書いたのは1時間半前(vpos)だが、受け取った時刻は「いま」
  await append(seed, truth.build(everyone(4), (i) => openedAt - 90 * 60_000 + i * 10, () => Date.now()));
  await holds('過去ログの読み足し(受け取った時刻はいま)', 6);

  // 拡張の自己検査(状態ページのカード「札の付け間違い」の元)が、試験の正解と同じ人数を数えていること。
  //   札の判定が正しければ両方0、崩れていれば同じ人数=どちらの場合も自己検査が嘘をつかない
  await expect.poll(async () => {
    const wrong = mismatches(await readTiles(pop), truth, Date.now()).filter((b) => !b.want && b.got).length;
    const selfCheck = await seed.evaluate(async () => (await chrome.storage.local.get('nls_lane_diag_v1')).nls_lane_diag_v1?.pulse?.staleNow ?? 0);
    return selfCheck === wrong ? 'same' : `自己検査 ${selfCheck}人 / 試験の正解 ${wrong}人`;
  }, { timeout: 20_000, intervals: [2_000] }).toBe('same');
  // 状態速報の本文(AI が画面なしで読む文)にも、札の検査が人数で出ていること(未測定なら行が無い)
  await expect.poll(async () => {
    const text = await seed.evaluate(() => /** @type {HTMLTextAreaElement|null} */ (document.getElementById('aiShareText'))?.value || '');
    return (/札の検査: [^\n]*/.exec(text) || ['(行が無い)'])[0];
  }, { timeout: 40_000, intervals: [3_000] }).toBe('札の検査: 発言していない人に札 0人(これまでの最大 0人)');

  // 3. 1人だけ新着 3件
  const target = anon[7];
  await append(seed, truth.build([{ userId: target, is184: true, n: 3 }], () => Date.now()));
  await expect.poll(async () => (await readTiles(pop)).find((t) => t.uid === target)?.pulse || '', { timeout: 30_000 }).toBe('+3件');
  await holds('1人だけ新着', 2);

  // 4. 60秒たったら消える
  await expect.poll(async () => (await readTiles(pop)).filter((t) => t.pulse || t.hot).length, { timeout: 90_000, intervals: [5_000] }).toBe(0);
});

// 他サービスの横の欄は同じ popup のコードを ytNicoShim 経由で使う。行の形の違い(ytPostedAt・読み足し)は
// src/lib/laneHeatAllPlatforms.test.js が全10サービス分を確かめる。
