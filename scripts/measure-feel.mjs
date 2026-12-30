// 体感の数4つを、遅い PC(CPU を N 倍遅く)の横の欄で測る計器(2026-12-07)。
//
// ■ 何を測るか(Core Web Vitals にならって、利用者に見える症状だけ)
//   1. 新着が札に出るまで … 行を流してから、その人の顔に「+N件」が出るまで(p75)
//   2. 押してから反応まで … 折りたたみを押してから次の描画まで(Event Timing の duration・p75)
//   3. 意味のない変化     … 新着が無い間に、顔の札・枠・画像・並びが変わった回数(60秒あたり)
//   4. 正解と違う表示     … 流した行から作った正解と、画面の札が違う人数
//
// ■ 線(追憶用の仮の値。業界で保証された値ではない。最初は知らせるだけで、実測を見てから止める線に上げる)
//   1: 1秒以下 良 / 3秒超 悪   2: 200ms 以下 良 / 500ms 超 悪   3: 0回 良 / 1回以上 悪   4: 0人 良 / 1人以上 悪
//
// ■ 読み方の注意
//   CPU を遅くするだけでは 8GB の PC は再現できない(メモリの少なさは入らない)。実利用の p75 でもない。
//   同じ条件で3回測った中央値を、前の版と比べるための数として使う。
//
// 使い方(クラウドは画面が無いので xvfb-run を付ける):
//   CPU_THROTTLE=4 FEEL_RUNS=3 xvfb-run -a node scripts/measure-feel.mjs
// 主な環境変数: EXT_DIR(既定 extension)・CPU_THROTTLE(既定 4)・FEEL_RUNS(既定 3)・FEEL_TRIALS(新着の回数・既定 8)・
//   FEEL_IDLE_MS(変化を数える時間・既定 30000)・FEEL_OUT(既定 .artifacts/feel.json)・
//   FEEL_PARALLEL=1(各回を同時に走らせる。待ち時間が大半なので全体が1回分の時間で済む。版上げのときに使う)
// 終了コード: 0=測れた(線を超えても知らせるだけ)・2=測れなかった数がある。FEEL_STRICT=1 のときだけ、悪の線を超えたら 1。
// 測れなかった数は良い数で埋めない(押せなかった・顔が出なかった・見張る欄が無かった は「未測定」)。
import { chromium } from 'playwright';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { browserWindow } from './lib/browser-window.mjs';

const extDir = resolve(process.env.EXT_DIR || 'extension');
const throttle = Number(process.env.CPU_THROTTLE || 4);
const runs = Number(process.env.FEEL_RUNS || 3);
const trials = Number(process.env.FEEL_TRIALS || 8);
const idleMs = Number(process.env.FEEL_IDLE_MS || 30_000);
const outPath = resolve(process.env.FEEL_OUT || '.artifacts/feel.json');
const LV = 'lv349990002';
const WATCH_URL = `https://live.nicovideo.jp/watch/${LV}`;
const RECENT_MS = 60_000;
/** 計器の版。測り方を変えたら上げる(台帳で、違う測り方の数を比べないため)。 */
export const FEEL_INSTRUMENT = 'measure-feel/4';

/** 線の正本。good 以下が良、bad を超えたら悪、その間は注意。 */
export const FEEL_BUDGET = Object.freeze({
  newToBadgeMs: { label: '新着が札に出るまで', unit: 'ms', good: 1_000, bad: 3_000 },
  pressToPaintMs: { label: '押してから反応まで', unit: 'ms', good: 200, bad: 500 },
  idleChangesPerMin: { label: '意味のない変化(60秒あたり)', unit: '回', good: 0, bad: 0 },
  wrongPeople: { label: '正解と違う表示', unit: '人', good: 0, bad: 0 },
  // 動画の面。0 が合格。未測定(null)の版は known-good にしない(knownGoodVerdict が na を拒否する)。
  videoSurfaceMiss: { label: '記録・会場が0の場面', unit: '件', good: 0, bad: 0 },
  videoScrollMiss: { label: 'スクロールで増えない場面', unit: '件', good: 0, bad: 0 },
  marketingRepaints: { label: 'マーケHTMLの点滅', unit: '回', good: 0, bad: 0 },
  receiveDropped: { label: '届いたのに読まずに捨てた通信', unit: '件', good: 0, bad: 0 },
  // 全サービスで一番遅いもの。良い版より遅いかは、マージの前に open-speed-gate.mjs がサービスごとに見る。
  venueOpenMs: { label: '会場が開くまで(一番遅いサービス)', unit: 'ms', good: 1_000, bad: 5_000 },
  popOpenMs: { label: '横の欄の中身が見えるまで(一番遅いサービス)', unit: 'ms', good: 2_000, bad: 5_000 },
});

export function percentile(values, p) {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  return v[Math.min(v.length - 1, Math.ceil((p / 100) * v.length) - 1)];
}

export function median(values) {
  return percentile(values, 50);
}

/** 各回の値の中央値。1回でも測れなかった回があれば、中央値も未測定(null)にする。 */
export function medianOfRuns(values) {
  return values.every((x) => Number.isFinite(x)) ? median(values) : null;
}

/**
 * 押した反応の標本。Event Timing は 16ms 未満の操作を載せないので、実際に開閉できた回数に足りない分だけ 16ms と数える。
 * 1回も開閉できなかったら標本なし(未測定)。
 * @param {number[]} durations Event Timing の duration
 * @param {number} toggled 押して実際に開閉が切り替わった回数
 */
export function pressSamples(durations, toggled) {
  if (!(toggled > 0)) return [];
  const seen = durations.filter((x) => Number.isFinite(x));
  return [...seen, ...Array(Math.max(0, toggled - seen.length)).fill(16)];
}

/**
 * 正解と違う顔。行を流したのに画面に顔が無い人も「違う」に数える(顔が出ないのを 0人 と読まない)。
 * @param {{uid:string, pulse:string, hot:boolean}[]} tiles
 * @param {Map<string, number[]>} posted uid→流した時刻
 * @param {number} now
 * @param {number} recentMs
 */
export function wrongTiles(tiles, posted, now, recentMs) {
  const byUid = new Map(tiles.map((t) => [t.uid, t]));
  const out = [];
  for (const [uid, times] of posted) {
    const t = byUid.get(uid);
    if (!t) { out.push({ uid, pulse: '(顔が無い)', hot: false }); continue; }
    const recent = times.filter((at) => now - at < recentMs).length;
    const want = recent > 0 ? `+${recent}件` : '';
    if (t.pulse !== want || t.hot !== Boolean(want)) out.push(t);
  }
  return out;
}

/**
 * 「新着が札に出るまで」の内訳(2026-12-11)。数そのものは変えず、どこで時間を使ったかを分けて見せる。
 *   送る→放送       … offscreen が行を書き終え、横の欄へ BroadcastChannel で件数を知らせるまで
 *   送る→保存済み   … 裏方(service worker と offscreen)が行を保存し、返事をするまで
 *   保存済み→欄が知る … 横の欄に chrome.storage の変更の知らせが届くまで(先に届いたら 0)
 *   欄が知る→札     … 横の欄が読み直して札を描くまで
 *   知らせ→描き直し開始 … 横の欄が最初の知らせ(放送か保存の知らせの早いほう)を受けてから、札を描いた描き直しが始まるまで(間引きの待ち)
 *   描き直し開始→札   … 札を描いた描き直しが始まってから札が出るまで(描き直しそのものの重さ)
 * 札が出なかった回・知らせが来なかった回は、その区間を数えない(良い数で埋めない)。
 * @param {{ sent: number, bcAt?: number|null, savedAt: number|null, storeAt: number|null, seenAt: number|null, refreshAt?: number|null }[]} trials
 */
export function newToBadgeSplit(trials) {
  const toBroadcast = [];
  const toSaved = [];
  const savedToStore = [];
  const storeToBadge = [];
  const noticeToRefresh = [];
  const refreshToBadge = [];
  for (const t of trials) {
    const notices = [t.bcAt, t.storeAt].filter((v) => Number.isFinite(v)).map(Number);
    const knowAt = notices.length ? Math.min(...notices) : null;
    if (knowAt != null && Number.isFinite(t.refreshAt)) noticeToRefresh.push(Math.max(0, /** @type {number} */ (t.refreshAt) - knowAt));
    if (Number.isFinite(t.refreshAt) && Number.isFinite(t.seenAt)) refreshToBadge.push(Math.max(0, /** @type {number} */ (t.seenAt) - /** @type {number} */ (t.refreshAt)));
    if (Number.isFinite(t.bcAt)) toBroadcast.push(/** @type {number} */ (t.bcAt) - t.sent);
    if (Number.isFinite(t.savedAt)) toSaved.push(t.savedAt - t.sent);
    if (Number.isFinite(t.savedAt) && Number.isFinite(t.storeAt)) savedToStore.push(Math.max(0, t.storeAt - t.savedAt));
    if (Number.isFinite(t.storeAt) && Number.isFinite(t.seenAt)) storeToBadge.push(Math.max(0, t.seenAt - t.storeAt));
  }
  return {
    toBroadcastMs: percentile(toBroadcast, 75),
    toSavedMs: percentile(toSaved, 75),
    savedToStoreMs: percentile(savedToStore, 75),
    storeToBadgeMs: percentile(storeToBadge, 75),
    noticeToRefreshMs: percentile(noticeToRefresh, 75),
    refreshToBadgeMs: percentile(refreshToBadge, 75),
  };
}

/**
 * 札を描いた描き直しの、重かった段の上位3つ(段ごとの p75・2026-12-11)。段の名前は横の欄の段の計器(refreshStageClock)のもの。
 * @param {{ stages?: Record<string, number>|null }[]|undefined} trials
 * @returns {string} 例 "paint 320ms・read 210ms・merge 90ms"(段の記録が無ければ空)
 */
export function slowStages(trials) {
  /** @type {Map<string, number[]>} */
  const byStage = new Map();
  for (const t of trials || []) {
    for (const [name, ms] of Object.entries(t?.stages || {})) {
      if (!Number.isFinite(ms)) continue;
      if (!byStage.has(name)) byStage.set(name, []);
      /** @type {number[]} */ (byStage.get(name)).push(ms);
    }
  }
  return [...byStage].map(([name, list]) => [name, Math.round(/** @type {number} */ (percentile(list, 75)))])
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, 3)
    .map(([name, ms]) => `${name} ${ms}ms`)
    .join('・');
}

/** @returns {'good'|'warn'|'bad'|'na'} */
export function judge(key, value) {
  const b = FEEL_BUDGET[key];
  if (value == null || !Number.isFinite(value)) return 'na';
  if (value <= b.good) return 'good';
  return value > b.bad ? 'bad' : 'warn';
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function extensionId(context) {
  for (let i = 0; i < 100; i += 1) {
    const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (sw) return new URL(sw.url()).host;
    await sleep(100);
  }
  throw new Error('extension service worker not found');
}

async function append(seed, rawRows) {
  await seed.evaluate(async ({ rawRows, LV, WATCH_URL }) => {
    for (let i = 0; i < rawRows.length; i += 300) {
      await chrome.runtime.sendMessage({ type: 'NLS_CDB_APPEND', mode: 'offscreen', liveId: LV, rawRows: rawRows.slice(i, i + 300), watchUrl: WATCH_URL });
    }
  }, { rawRows, LV, WATCH_URL });
}

const readTiles = (frame) => frame.evaluate(() => [...document.querySelectorAll('[id^="sceneStoryUserLane"] .nl-story-userlane-cell')].map((cell) => {
  const el = /** @type {HTMLElement} */ (cell);
  return { uid: (el.dataset.userKey || '').replace(/^u:/, ''), pulse: el.getAttribute('data-pulse') || '', hot: el.classList.contains('is-hot') };
}));

async function oneRun(runNo) {
  const context = await chromium.launchPersistentContext('', {
    ...browserWindow(),
    viewport: { width: 420, height: 900 },
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`, '--disable-features=DisableLoadExtensionCommandLineSwitch', '--no-first-run', '--no-default-browser-check'],
  });
  try {
    const id = await extensionId(context);
    const seed = await context.newPage();
    await seed.goto(`chrome-extension://${id}/status.html`, { waitUntil: 'domcontentloaded' });
    await seed.evaluate(async (url) => { await chrome.storage.local.set({ nls_last_watch_url: url }); }, WATCH_URL);

    // 正解の元: 流した行の「書いた時刻」を人ごとに控える
    const startedAt = Date.now() - 3 * 3600_000;
    let no = 1;
    /** @type {Map<string, number[]>} */
    const posted = new Map();
    const rowsFor = (userId, n, postedOf) => Array.from({ length: n }, (_, i) => {
      const at = postedOf(i);
      if (!posted.has(userId)) posted.set(userId, []);
      posted.get(userId).push(at);
      const row = { commentNo: no, text: `コメント ${no}`, userId, nickname: '', avatarUrl: '', vpos: Math.round((at - startedAt) / 10), is184: true, capturedAt: at };
      no += 1;
      return row;
    });
    const users = Array.from({ length: 40 }, (_, i) => `a:Feel${String(i).padStart(4, '0')}xyz`);
    const t0 = Date.now();
    await append(seed, users.flatMap((u, k) => rowsFor(u, 6, (i) => t0 - 20 * 60_000 + k * 100 + i * 10)));

    const panel = await context.newPage();
    const cdp = await context.newCDPSession(panel);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    await panel.goto(`chrome-extension://${id}/sidepanel.html`, { waitUntil: 'domcontentloaded' });
    let pop;
    for (let i = 0; i < 300 && !pop; i += 1) { pop = panel.frames().find((f) => /popup\.html/.test(f.url())); if (!pop) await sleep(100); }
    if (!pop) throw new Error('popup frame not found');
    for (let i = 0; i < 600; i += 1) {
      if ((await readTiles(pop)).filter((t) => users.includes(t.uid)).length === users.length) break;
      await sleep(200);
    }

    // 2 の準備: 押した操作の Event Timing を控える
    await pop.evaluate(() => {
      /** @type {any} */ (window).__feelEvents = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) if (e.name === 'click' || e.name === 'pointerup') /** @type {any} */ (window).__feelEvents.push(e.duration);
      }).observe({ type: 'event', durationThreshold: 16, buffered: false });
    });

    // 1. 新着が札に出るまで(内訳のため、横の欄に届いた保存の知らせの時刻も控える。測る数は変えない)
    await pop.evaluate(() => {
      const w = /** @type {any} */ (window);
      w.__feelStore = [];
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local') w.__feelStore.push({ at: Date.now(), keys: Object.keys(changes) });
      });
      w.__feelBc = [];
      try {
        w.__feelBcCh = new BroadcastChannel('nls_cdb_summary_channel_v1'); // 消されないよう窓に持たせる
        w.__feelBcCh.addEventListener('message', () => w.__feelBc.push(Date.now()));
      } catch { /* 無ければ放送の区間は未測定 */ }
    });
    const newToBadge = [];
    /** @type {{ sent: number, bcAt: number|null, savedAt: number|null, storeAt: number|null, seenAt: number|null, refreshAt: number|null, stages: Record<string, number>|null, keys: string[] }[]} */
    const splitTrials = [];
    for (let i = 0; i < trials; i += 1) {
      const uid = users[i];
      const sent = Date.now();
      await append(seed, rowsFor(uid, 1, () => Date.now()));
      const savedAt = Date.now();
      let seen = null;
      /** 札を描いた描き直しが始まった時刻(横の欄の段の計器 __refreshStageDiag。無ければ未測定) */
      let refreshAt = null;
      let refreshRuns = null;
      while (Date.now() - sent < 15_000) {
        const hit = await pop.evaluate((u) => {
          const el = document.querySelector(`[id^="sceneStoryUserLane"] .nl-story-userlane-cell[data-user-key="u:${u}"]`);
          const d = /** @type {any} */ (globalThis).__refreshStageDiag;
          return { on: Boolean(el && (el.getAttribute('data-pulse') || '').startsWith('+')), startedAtMs: d ? Number(d.startedAtMs) || null : null, runs: d ? d.runs : null };
        }, uid);
        if (hit.on) { seen = Date.now() - sent; refreshAt = hit.startedAtMs != null && hit.startedAtMs >= sent ? hit.startedAtMs : null; refreshRuns = hit.runs; break; }
        await sleep(50);
      }
      // 札を描いた描き直しが終わるのを待って、段ごとの時間を控える(3秒まで。別の描き直しが始まったら控えない)
      let stages = null;
      for (let k = 0; refreshAt != null && k < 60; k += 1) {
        const d = await pop.evaluate(() => { const x = /** @type {any} */ (globalThis).__refreshStageDiag; return x ? { stage: x.stage, runs: x.runs, totals: { ...x.lastTotals } } : null; });
        if (!d || d.runs !== refreshRuns) break;
        if (d.stage === 'idle') { stages = d.totals; break; }
        await sleep(50);
      }
      newToBadge.push(seen == null ? 15_000 : seen);
      const { notes, bcs } = await pop.evaluate(() => { const w = /** @type {any} */ (window); return { notes: w.__feelStore.splice(0), bcs: w.__feelBc.splice(0) }; });
      const first = notes.find((n) => n.at >= sent && n.keys.some((k) => k.startsWith('nls_'))) || null;
      const bcAt = bcs.find((at) => at >= sent) ?? null;
      splitTrials.push({ sent, bcAt, savedAt, storeAt: first ? first.at : null, seenAt: seen == null ? null : sent + seen, refreshAt, stages, keys: first ? first.keys : [] });
      await sleep(400);
    }
    const newToBadgeParts = newToBadgeSplit(splitTrials);

    // 2. 押してから反応まで(設定の折りたたみを開いて閉じる。記録や設定は変えない)
    const isOpen = () => pop.evaluate(() => Boolean(/** @type {HTMLDetailsElement|null} */ (document.querySelector('#nlPopupSettings'))?.open));
    let toggled = 0;
    for (let i = 0; i < 6; i += 1) {
      const summary = pop.locator('#nlPopupSettings > summary');
      if (!(await summary.count())) break;
      await summary.scrollIntoViewIfNeeded().catch(() => {});
      const before = await isOpen();
      await summary.click({ timeout: 10_000 }).catch(() => {});
      await sleep(600);
      if ((await isOpen()) !== before) toggled += 1;
    }
    const pressDurations = await pop.evaluate(() => /** @type {any} */ (window).__feelEvents || []);
    const presses = pressSamples(pressDurations, toggled);

    // 札が全部消えるまで待つ(60秒の窓)
    await sleep(RECENT_MS + 6_000);

    // 3. 新着が無い間の、顔の札・枠・画像・並びの変化
    await pop.evaluate(() => {
      const w = /** @type {any} */ (window);
      w.__feelChanges = { attrs: 0, cells: 0, roots: 0, samples: [] };
      const isCell = (n) => n instanceof Element && n.classList.contains('nl-story-userlane-cell');
      w.__feelObs = new MutationObserver((list) => {
        for (const m of list) {
          if (m.type === 'attributes') {
            const t = /** @type {Element} */ (m.target);
            const now = t.getAttribute(m.attributeName || '');
            if (now === m.oldValue) continue;
            if (!t.closest('.nl-story-userlane-cell')) continue;
            w.__feelChanges.attrs += 1;
            if (w.__feelChanges.samples.length < 5) w.__feelChanges.samples.push(`${m.attributeName}: ${String(m.oldValue).slice(0, 40)} → ${String(now).slice(0, 40)}`);
          } else {
            const n = [...m.addedNodes, ...m.removedNodes].filter(isCell).length;
            if (n) { w.__feelChanges.cells += n; if (w.__feelChanges.samples.length < 5) w.__feelChanges.samples.push(`顔の付け外し ${n}`); }
          }
        }
      });
      for (const root of document.querySelectorAll('[id^="sceneStoryUserLane"]')) {
        w.__feelChanges.roots += 1;
        w.__feelObs.observe(root, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-pulse', 'data-pulse-tier', 'class', 'src'] });
      }
    });
    await sleep(idleMs);
    const changes = await pop.evaluate(() => { const w = /** @type {any} */ (window); w.__feelObs.disconnect(); return w.__feelChanges; });

    // 4. 正解と違う表示
    const wrong = wrongTiles(await readTiles(pop), posted, Date.now(), RECENT_MS);

    return {
      run: runNo,
      newToBadgeMs: percentile(newToBadge, 75),
      pressToPaintMs: percentile(presses, 75),
      // 見張る欄が1つも無ければ「変化0回」ではなく未測定
      idleChangesPerMin: changes.roots > 0 ? Math.round(((changes.attrs + changes.cells) * 60_000) / idleMs) : null,
      wrongPeople: posted.size > 0 ? wrong.length : null,
      newToBadgeParts,
      detail: { newToBadge, newToBadgeTrials: splitTrials.map(({ sent, ...t }) => ({ bcMs: t.bcAt == null ? null : t.bcAt - sent, savedMs: t.savedAt == null ? null : t.savedAt - sent, storeMs: t.storeAt == null ? null : t.storeAt - sent, seenMs: t.seenAt == null ? null : t.seenAt - sent, refreshMs: t.refreshAt == null ? null : t.refreshAt - sent, stages: t.stages, keys: t.keys })), presses, toggled, changes, wrong: wrong.slice(0, 5) },
    };
  } finally {
    await context.close();
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const parallel = process.env.FEEL_PARALLEL === '1';
  const results = parallel
    ? await Promise.all(Array.from({ length: runs }, (_, i) => oneRun(i + 1)))
    : [];
  for (let i = 1; i <= runs; i += 1) {
    const r = parallel ? results[i - 1] : await oneRun(i);
    if (!parallel) results.push(r);
    console.log(`[feel] ${i}回目: 新着→札 ${r.newToBadgeMs}ms・押す→反応 ${r.pressToPaintMs}ms・変化 ${r.idleChangesPerMin}回/60秒・違う人 ${r.wrongPeople}人`);
    const np = r.newToBadgeParts || {};
    console.log(`[feel] ${i}回目の内訳(p75): 送る→放送 ${np.toBroadcastMs ?? '—'}ms・送る→保存済み ${np.toSavedMs ?? '—'}ms・保存済み→欄が知る ${np.savedToStoreMs ?? '—'}ms・欄が知る→札 ${np.storeToBadgeMs ?? '—'}ms`);
    console.log(`[feel] ${i}回目の内訳(p75): 知らせ→描き直し開始 ${np.noticeToRefreshMs ?? '—'}ms・描き直し開始→札 ${np.refreshToBadgeMs ?? '—'}ms・重い段 ${slowStages(r.detail?.newToBadgeTrials) || '—'}`);
  }
  let surface = { videoSurfaceMiss: null, videoScrollMiss: null, marketingRepaints: null };
  try {
    const { measureVideoSurface } = await import('./video-surface-gate.mjs');
    surface = await measureVideoSurface();
  } catch (err) {
    console.log(`[feel] 動画の面を測れなかった: ${err instanceof Error ? err.message : err}`);
  }
  let receiveDropped = null;
  try {
    const { measureReceiveDrop } = await import('./receive-drop-gate.mjs');
    const r = await measureReceiveDrop();
    receiveDropped = r.receiveDropped;
    console.log(`[feel] 捨てた通信 ${receiveDropped ?? '未測定'} ${JSON.stringify(r.detail)}`);
  } catch (err) {
    console.log(`[feel] 捨てた通信を測れなかった: ${err instanceof Error ? err.message : err}`);
  }
  let open = { venueOpenMs: null, popOpenMs: null };
  try {
    const { measureOpenSpeed, slowestOpenMs } = await import('./open-speed-gate.mjs');
    const rows = await measureOpenSpeed(extDir);
    open = slowestOpenMs(rows);
    console.log(`[feel] 開く速さ ${JSON.stringify(rows)}`);
  } catch (err) {
    console.log(`[feel] 開く速さを測れなかった: ${err instanceof Error ? err.message : err}`);
  }
  for (const r of results) {
    Object.assign(r, open);
    r.receiveDropped = receiveDropped;
    r.videoSurfaceMiss = surface.videoSurfaceMiss;
    r.videoScrollMiss = surface.videoScrollMiss;
    r.marketingRepaints = surface.marketingRepaints;
  }
  const summary = {};
  for (const key of Object.keys(FEEL_BUDGET)) {
    const value = medianOfRuns(results.map((r) => r[key]));
    summary[key] = { value, verdict: judge(key, value), runs: results.map((r) => r[key]) };
  }
  const out = { at: new Date().toISOString(), instrument: FEEL_INSTRUMENT, throttle, runs, parallel, trials, idleMs, budget: FEEL_BUDGET, summary, results };
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(out, null, 2));

  const mark = { good: '良', warn: '注意', bad: '悪', na: '未測定' };
  const lines = [`### 体感の数(CPU ${throttle}倍遅い条件・${runs}回の中央値)`, '', '| 体感 | 中央値 | 各回 | 判定 | 線 |', '|---|---|---|---|---|'];
  for (const [key, b] of Object.entries(FEEL_BUDGET)) {
    const s = summary[key];
    const line = b.good === b.bad ? `${b.good}${b.unit} が良・それより多ければ悪` : `${b.good}${b.unit} 以下が良・${b.bad}${b.unit} 超が悪`;
    lines.push(`| ${b.label} | ${s.value == null ? '—' : `${s.value}${b.unit}`} | ${s.runs.map((x) => (x == null ? '—' : x)).join(' / ')} | ${mark[s.verdict]} | ${line} |`);
  }
  lines.push('', '線は追憶用の仮の値。いまは知らせるだけで、マージは止めない。');
  const text = lines.join('\n');
  console.log(`\n${text}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  const bad = Object.entries(summary).filter(([, s]) => s.verdict === 'bad').map(([k]) => FEEL_BUDGET[k].label);
  if (bad.length) console.log(`::warning::体感の線を超えた: ${bad.join('・')}`);
  const unmeasured = Object.entries(summary).filter(([, s]) => s.verdict === 'na').map(([k]) => FEEL_BUDGET[k].label);
  if (unmeasured.length) console.log(`::error::体感の数を測れなかった: ${unmeasured.join('・')}`);
  if (process.env.FEEL_STRICT === '1' && bad.length) process.exit(1);
  process.exit(unmeasured.length ? 2 : 0);
}
