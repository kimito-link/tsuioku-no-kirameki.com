/**
 * コメビュの全機能を全サービスで確かめる(2026-12-05 りんく「全部の機能がちゃんと動くようになってから動画・申請」)。
 *
 * ニコ生(comeview.html)と、ニコ生以外の9サービス(yt-comeview.html = ニコ生版の完全コピー+ytNicoShim)で、
 * 同じ手順を同じ物差しで当てる。1つでも欠けたら、そのサービスの名前つきで赤になる。
 *   1. 表示: コメント3件とギフト1件が出る・見出しがサービスの配信名(内部の lv9… を出さない)
 *   2. 話題の札: 同じ話題の2行の両方に付く(先に描いた行だけ抜けない)
 *   3. 人の詳細: 内部の数字ID(8…)を出さない・ニコ生以外でニコニコのユーザーページへ飛ばさない
 *   4. 人ごとの設定: ニックネーム(名前の上書き)とラベル(札)が一覧の行に出る・この人の読み上げ(読まない)を保存
 *   5. 非表示(NG)→ 一覧から消える → NG 管理に名前つきで出る → 解除で戻る
 *   6. コメピタ(ピン)が上に出る
 *   7. 読み上げ: ON → 新しいコメントを VOICEVOX へ送る・「読まない」の人は送らない
 *   8. 別窓(?lv= 固定窓)でも同じ配信が出て、見出しも配信名
 *
 * VOICEVOX は 127.0.0.1:50021 に本物と同じ形で答える小さな偽物を立てる(使えないときは読み上げの段だけ飛ばす)。
 * データの入れ方は本物と同じ口: ニコ生は storage(nls_comments_ / nls_ctail_)、ほかは記録の口(YT_CHAT_ITEMS)。
 */
import http from 'node:http';
import { test, expect } from './fixtures.js';

/** @type {string[]} */
const voiceHits = [];
/** @type {http.Server | null} */
let fakeVoicevox = null;
let voicevoxUp = false;

function tinyWav() {
  const n = 2400;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24);
  b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
}

test.beforeAll(async () => {
  fakeVoicevox = http.createServer((req, res) => {
    const u = new URL(String(req.url), 'http://x');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    if (req.method === 'OPTIONS') return void res.end();
    req.resume();
    req.on('end', () => {
      const p = u.pathname;
      if (p === '/audio_query') voiceHits.push(String(u.searchParams.get('text') || ''));
      if (p === '/version') return void res.end('"0.26.0"');
      if (p === '/speakers') return void res.end(JSON.stringify([{ name: 'ずんだもん', speaker_uuid: 'a', styles: [{ name: 'ノーマル', id: 3 }] }]));
      if (p === '/supported_devices') return void res.end(JSON.stringify({ cpu: true, cuda: false, dml: false }));
      if (p === '/is_initialized_speaker') return void res.end('true');
      if (p === '/initialize_speaker') { res.statusCode = 204; return void res.end(); }
      if (p === '/audio_query') return void res.end(JSON.stringify({ accent_phrases: [], speedScale: 1, pitchScale: 0, intonationScale: 1, volumeScale: 1, prePhonemeLength: 0.1, postPhonemeLength: 0.1, outputSamplingRate: 24000, outputStereo: false, kana: '' }));
      if (p === '/synthesis' || p === '/cancellable_synthesis') { res.setHeader('Content-Type', 'audio/wav'); return void res.end(tinyWav()); }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  voicevoxUp = await new Promise((resolve) => {
    fakeVoicevox?.once('error', () => resolve(false));
    fakeVoicevox?.listen(50021, '127.0.0.1', () => resolve(true));
  });
});

test.afterAll(async () => {
  await new Promise((r) => (fakeVoicevox ? fakeVoicevox.close(() => r(null)) : r(null)));
});

/** [サービス, 配信キー, 配信ページ URL, 人のキーの頭, 見出しに出る言葉] */
const FOREIGN = [
  ['youtube', 'abcdEFGH123', 'https://www.youtube.com/watch?v=abcdEFGH123', 'UCtestpersonaaaaaaaaaa', ''],
  ['twitch', 'tw.testchan.41234567890', 'https://www.twitch.tv/testchan', 'tw:@fan', 'Twitchの配信'],
  ['kick', 'kk.testkick.9001', 'https://kick.com/testkick', 'kk:@fan', 'Kickの配信'],
  ['tiktok', 'tt.some.user.7571234567890123456', 'https://www.tiktok.com/@some.user/live', 'tt:@fan', 'TikTokの配信'],
  ['whowatch', 'ww.24680.42', 'https://whowatch.tv/viewer/24680', 'ww:w:fan', 'ふわっちの配信'],
  ['showroom', 'sr.test_room.98765', 'https://www.showroom-live.com/r/test_room', 'sr:', 'SHOWROOMの配信'],
  ['mixch', 'mx.1234567.888001', 'https://mixch.tv/u/1234567/live', 'mx:', 'ミクチャの配信'],
  ['twitcasting', 'tc.c:hostuser.842841215', 'https://twitcasting.tv/c:hostuser', 'tc:c:fan', 'ツイキャスの配信'],
  ['abema', 'ab.n-abema-news.slot1', 'https://abema.tv/now-on-air/abema-news', 'ab:', 'ABEMAの配信'],
];

/** @param {import('@playwright/test').BrowserContext} context */
async function extWorker(context) {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  return sw;
}

/** @param {import('@playwright/test').Page} page */
const rowsOf = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('#cvList .nl-tl-row, #cvList .nl-tl-gift')].map((e) => ({
      gift: e.classList.contains('nl-tl-gift'),
      name: (e.querySelector('.nl-tl-row__name, .nl-tl-gift__name')?.textContent || '').trim(),
      label: (e.querySelector('.nl-tl-note-label')?.textContent || '').trim(),
      text: (e.querySelector('.nl-tl-row__text')?.textContent || '').trim(),
      topic: !!e.querySelector('[data-topic-tag]'),
    })),
  );

/**
 * 行にマウスを載せて出るボタンを押す。
 * 仮想画面には本物の矢印も居て、窓が出た直後に「一覧から出た」知らせが割り込みボタンが消えることがある。載せ直して押す。
 * @param {import('@playwright/test').Page} page @param {string} text @param {string} action @param {() => Promise<void>} worked 押した結果が画面に出たか
 */
const clickRowAction = (page, text, action, worked) =>
  expect(async () => {
    await page.locator('#cvList .nl-tl-row', { hasText: text }).hover({ timeout: 2000 });
    await page.locator(`.cv-hover-actions button[data-cv-action="${action}"]`).click({ timeout: 1000 });
    await worked();
  }).toPass({ timeout: 30_000 });

/**
 * 1 サービスぶんの通し確認。データを入れたあとの画面(page)で呼ぶ。
 * @param {{ page: import('@playwright/test').Page, sw: any, service: string, nico: boolean, addComment: (who: string, name: string, text: string) => Promise<void> }} o
 */
async function exerciseComeview({ page, sw, service, nico, addComment }) {
  const tag = `[${service}]`;
  // 1. 表示
  await expect.poll(async () => (await rowsOf(page)).filter((r) => !r.gift).length, { timeout: 30_000, message: `${tag} コメント3件` }).toBe(3);
  expect((await rowsOf(page)).filter((r) => r.gift).length, `${tag} ギフトのカード`).toBeGreaterThanOrEqual(1);
  // ギフトのカード: ニコ生は pt、ほかはそのサービス本来の単位だけ(pt を重ねない)
  const giftText = await page.locator('#cvList .nl-tl-gift').first().innerText();
  if (nico) expect(giftText, `${tag} ギフトの pt`).toContain('1,200pt');
  else expect(giftText, `${tag} ニコ生の pt を出さない`).not.toMatch(/\d\s*pt\b/);
  const meta = await page.locator('#cvLiveMeta').textContent();
  expect(meta, `${tag} 見出しに内部の番号を出さない`).not.toMatch(/lv9\d{11}/);

  // 2. 話題の札: 「ゲーム」の2行の両方に付く
  const wakotsu = (await rowsOf(page)).filter((r) => /ゲーム/.test(r.text));
  expect(wakotsu.length, `${tag} ゲームの行`).toBe(2);
  expect(wakotsu.every((r) => r.topic), `${tag} 同じ話題の行すべてに札`).toBe(true);

  // 3. 人の詳細(ひと1)
  await page.locator('#cvList .nl-tl-row', { hasText: 'ゲーム楽しい' }).locator('.nl-tl-row__name').click();
  await expect(page.locator('#cvPanelTitle')).toContainText('ひと1');
  // 発言一覧は本体アーカイブを非同期で読んでから出る=出るまで待つ
  await expect(page.locator('#cvPanelBody'), `${tag} 発言一覧`).toContainText('この配信での発言 全 2 件', { timeout: 10_000 });
  const panelText = await page.locator('#cvPanelBody').innerText();
  if (!nico) {
    expect(panelText, `${tag} 内部の数字IDを出さない`).not.toMatch(/(?<!\d)8\d{9}(?!\d)/);
    const titles = await page.locator('#cvPanelBody button').evaluateAll((bs) => bs.map((b) => b.getAttribute('title') || ''));
    expect(titles.join('|'), `${tag} ニコニコへ飛ばさない`).not.toContain('ニコニコ');
  } else {
    expect(panelText).toContain('ID: 10000001');
  }

  // 4. 人ごとの設定: ニックネーム・ラベル・この人の読み上げ
  const inputs = page.locator('#cvPanelBody input[type=text]');
  await inputs.nth(0).fill('じょうれんさん');
  await inputs.nth(0).dispatchEvent('change');
  await inputs.nth(1).fill('常連');
  await inputs.nth(1).dispatchEvent('change');
  const voice = page.locator('#cvPanelBody .nlsb-voice-person');
  await expect(voice, `${tag} この人の読み上げ`).toBeVisible();
  await expect(voice.locator('.is-on')).toHaveText('ふつう');
  await page.locator('#cvPanelClose').click();
  await expect
    .poll(async () => (await rowsOf(page)).filter((r) => r.name.startsWith('じょうれんさん') && r.label === '常連').length, { message: `${tag} 一覧の名前と札` })
    .toBe(2);

  // ひと2 を「読まない」に
  await page.locator('#cvList .nl-tl-row', { hasText: 'はじめまして' }).locator('.nl-tl-row__name').click();
  await expect(page.locator('#cvPanelTitle')).toContainText('ひと2');
  await page.locator('#cvPanelBody [data-voice-person-mode="mute"]').click();
  await expect(page.locator('#cvPanelBody .nlsb-voice-person .is-on')).toHaveText('読まない');
  // ニコ生以外の画面の保存は「ytm:」付きのキー(ytMergedIsolation.js・同じサービスの会場と同じ場所)
  const modesKey = `${nico ? '' : 'ytm:'}nls_voice_person_modes_v1`;
  await expect
    .poll(async () => Object.values((await sw.evaluate((k) => chrome.storage.local.get(k), modesKey))[modesKey] || {}).map((/** @type {any} */ v) => v.mode))
    .toEqual(['mute']);
  await page.locator('#cvPanelClose').click();

  // 5. 非表示 → NG 管理 → 解除
  await clickRowAction(page, 'はじめまして', 'block', () =>
    expect(page.locator('#cvList .nl-tl-row', { hasText: 'はじめまして' }), `${tag} 非表示で消える`).toHaveCount(0));
  await page.locator('#cvBtnNg').click();
  const ngText = await page.locator('#cvPanelBody').innerText();
  expect(ngText, `${tag} NG 管理に名前`).toContain('ひと2');
  if (!nico) expect(ngText, `${tag} NG 管理に内部の数字IDを出さない`).not.toMatch(/(?<!\d)8\d{9}(?!\d)/);
  await page.locator('#cvPanelBody button', { hasText: '解除' }).click();
  await page.locator('#cvPanelClose').click();
  await expect(page.locator('#cvList .nl-tl-row', { hasText: 'はじめまして' }), `${tag} 解除で戻る`).toHaveCount(1);

  // 6. コメピタ
  await clickRowAction(page, 'ゲーム楽しい', 'pin', () =>
    expect(page.locator('#cvPinBar'), `${tag} コメピタ`).toContainText('ゲーム楽しい'));

  // 7. 読み上げ
  if (voicevoxUp) {
    await page.locator('#cvBtnVoice').click();
    await expect(page.locator('#cvBtnVoice')).toContainText('ON');
    await page.waitForTimeout(1500);
    const before = voiceHits.length;
    await addComment('p2', 'ひと2', `よまないで${service}`);
    await addComment('p9', 'あたらしい', `よみあげて${service}`);
    await expect.poll(() => voiceHits.slice(before).some((t) => t.includes(`よみあげて${service}`)), { timeout: 30_000, message: `${tag} 新しいコメントを読む` }).toBe(true);
    expect(voiceHits.slice(before).some((t) => t.includes(`よまないで${service}`)), `${tag} 読まない人は読まない`).toBe(false);
    await page.locator('#cvBtnVoice').click();
  }
}

test('コメビュ(ニコ生): 表示・匿名番号・人の詳細・人ごとの設定・非表示・コメピタ・読み上げ', async ({ context }) => {
  const sw = await extWorker(context);
  const base = sw.url().replace(/\/[^/]*$/, '');
  const LV = 'lv348888888';
  const now = Date.now();
  const rows = [
    { id: 'c1', commentNo: 1, no: 1, text: 'ゲーム楽しい', userId: '10000001', nickname: 'ひと1', liveId: LV, capturedAt: now - 9000 },
    { id: 'c2', commentNo: 2, no: 2, text: 'はじめまして', userId: '10000002', nickname: 'ひと2', liveId: LV, capturedAt: now - 8000 },
    { id: 'c3', commentNo: 3, no: 3, text: 'ゲームうまい', userId: '10000001', nickname: 'ひと1', liveId: LV, capturedAt: now - 7000 },
    { id: 'c4', commentNo: 4, no: 4, text: '匿名からこんにちは', userId: 'a:AbCdEfGh12345678', nickname: '', liveId: LV, capturedAt: now - 6500 },
  ];
  await sw.evaluate(async ({ LV, rows, now }) => chrome.storage.local.set({
    [`nls_comments_${LV}`]: rows,
    nls_last_watch_url: `https://live.nicovideo.jp/watch/${LV}`,
    [`nls_gift_events_${LV}`]: [{ userId: '10000003', nickname: 'おくりぬし', itemId: 'g1', itemName: 'かしわもち', point: 1200, message: '', capturedAt: now - 5000 }],
  }), { LV, rows, now });
  const page = await context.newPage();
  await page.goto(`${base}/comeview.html?lv=${LV}`);
  // 匿名は「匿名NNNN」(ID 全体から決まる番号)
  await expect.poll(async () => (await rowsOf(page)).find((r) => /匿名から/.test(r.text))?.name || '', { timeout: 30_000 }).toMatch(/^匿名\d{1,4}$/);
  // ここから共通の手順は匿名を除く3件で数えるため、匿名の行を隠す(行を隠すの確認も兼ねる)
  await clickRowAction(page, '匿名から', 'trash', () =>
    expect(page.locator('#cvList .nl-tl-row', { hasText: '匿名から' })).toHaveCount(0));

  let n = 10;
  await exerciseComeview({
    page, sw, service: 'niconico', nico: true,
    addComment: async (who, name, text) => {
      n += 1;
      const uid = who === 'p2' ? '10000002' : '10000009';
      await sw.evaluate(async ({ LV, row }) => {
        const k = `nls_ctail_${LV}`;
        const cur = (await chrome.storage.local.get(k))[k] || [];
        await chrome.storage.local.set({ [k]: [...cur, row] });
      }, { LV, row: { id: `c${n}`, commentNo: n, no: n, text, userId: uid, nickname: name, liveId: LV, capturedAt: Date.now() } });
    },
  });
});

for (const [service, key, url, personHead, metaWord] of FOREIGN) {
  test(`コメビュ(${service}): 表示・人の詳細・人ごとの設定・非表示・コメピタ・読み上げ・別窓`, async ({ context }) => {
    const sw = await extWorker(context);
    const base = sw.url().replace(/\/[^/]*$/, '');
    const page = await context.newPage();
    await page.goto(`${base}/yt-comeview.html`);
    const now = Date.now();
    const person = (/** @type {string} */ n) => (personHead.endsWith(':') ? `${personHead}${n}00${n}` : `${personHead}${n}`);
    const item = (/** @type {string} */ id, /** @type {string} */ who, /** @type {string} */ name, /** @type {string} */ text, /** @type {number} */ at, extra = {}) => ({
      id: `${service}-${id}`, channelId: person(who), name, text, kind: 'text', amount: 0, currency: '', postedAtMs: at, iconUrl: '', ...extra,
    });
    const send = (/** @type {any[]} */ items) => page.evaluate(([k, its]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: k, items: its } }), /** @type {const} */ ([key, items]));
    await page.evaluate(([k, u]) => chrome.storage.local.set({ yt_last_stream_url: { url: u, key: k, at: Date.now() } }), [key, url]);
    const res = await send([
      item('c1', '1', 'ひと1', 'ゲーム楽しい', now - 9000),
      item('c2', '2', 'ひと2', 'はじめまして', now - 8000),
      item('c3', '1', 'ひと1', 'ゲームうまい', now - 7000),
      item('g1', '3', 'おくりぬし', '', now - 6000, { kind: 'superchat', amount: 500, currency: 'JPY', amountText: '￥500' }),
    ]);
    expect(res).toMatchObject({ ok: true });
    await page.reload();
    if (metaWord) await expect(page.locator('#cvLiveMeta')).toHaveText(metaWord, { timeout: 30_000 });
    let n = 10;
    await exerciseComeview({
      page, sw, service, nico: false,
      addComment: async (who, name, text) => {
        n += 1;
        await send([item(`c${n}`, who === 'p2' ? '2' : '9', name, text, Date.now())]);
      },
    });

    // 8. 別窓(?lv= で固定した窓)も同じ配信・見出しは配信名
    const [win] = await Promise.all([context.waitForEvent('page'), page.locator('#cvBtnWindow').click()]);
    await expect.poll(() => win.url()).toMatch(/\/yt-comeview\.html\?lv=lv9\d{11}$/);
    await expect.poll(async () => (await rowsOf(win)).filter((r) => !r.gift).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
    await expect.poll(async () => (await win.locator('#cvLiveMeta').textContent()) || '', { timeout: 15_000, message: `[${service}] 別窓の見出し` }).not.toMatch(/lv9\d{11}/);
    if (metaWord) await expect(win.locator('#cvLiveMeta')).toHaveText(metaWord);
  });
}

// 2026-12-06 実ページ(ふわっち・TikTok)で1回目だけ起きた件の再現: 記録が混んで全量の読み直しが止まる間も、
//   非表示はその場で消え、解除でその場で戻り、人の詳細は「読み込み中…」のまま止まらない。
//   記録の読み直しは IndexedDB を開く所で止める(返事が来ない)=時間切れ(8秒)まで待たされる状態を作る。
for (const service of ['tiktok', 'whowatch']) {
  test(`コメビュ(${service}): 記録の読み直しが止まっても非表示・解除・人の詳細が動く`, async ({ context }) => {
    const [, key, url, personHead] = /** @type {string[]} */ (FOREIGN.find((f) => f[0] === service));
    const sw = await extWorker(context);
    const base = sw.url().replace(/\/[^/]*$/, '');
    const page = await context.newPage();
    await page.goto(`${base}/yt-comeview.html`);
    const now = Date.now();
    const item = (/** @type {string} */ id, /** @type {string} */ who, /** @type {string} */ name, /** @type {string} */ text, /** @type {number} */ at) => ({
      id: `${service}-${id}`, channelId: `${personHead}${who}`, name, text, kind: 'text', amount: 0, currency: '', postedAtMs: at, iconUrl: '',
    });
    await page.evaluate(([k, u]) => chrome.storage.local.set({ yt_last_stream_url: { url: u, key: k, at: Date.now() } }), [key, url]);
    await page.evaluate(([k, its]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: k, items: its } }), /** @type {const} */ ([key, [
      item('s1', '1', 'ひと1', 'こんばんは', now - 9000),
      item('s2', '2', 'ひと2', 'はじめまして', now - 8000),
      item('s3', '2', 'ひと2', 'またきたよ', now - 7000),
    ]]));
    await page.reload();
    await expect.poll(async () => (await rowsOf(page)).filter((r) => !r.gift).length, { timeout: 30_000 }).toBe(3);

    // ここから記録の読み直しが止まる(IndexedDB を開いても返事が来ない)
    await page.evaluate(() => {
      // @ts-ignore
      indexedDB.open = () => ({});
    });

    const nameRows = page.locator('#cvList .nl-tl-row', { hasText: 'ひと2' });
    await clickRowAction(page, 'はじめまして', 'block', () =>
      expect(nameRows, `[${service}] 混んでいても非表示はその場で消える`).toHaveCount(0, { timeout: 3000 }));
    await page.locator('#cvBtnNg').click();
    await page.locator('#cvPanelBody button', { hasText: '解除' }).click();
    await page.locator('#cvPanelClose').click();
    await expect(nameRows, `[${service}] 混んでいても解除でその場で戻る`).toHaveCount(2, { timeout: 3000 });

    await page.locator('#cvList .nl-tl-row', { hasText: 'またきたよ' }).locator('.nl-tl-row__name').click();
    await expect(page.locator('#cvPanelBody'), `[${service}] 人の詳細が読み込み中のまま止まらない`).toContainText('読み込めた発言のうち 2 件を表示しています', { timeout: 12_000 });
    await expect(page.locator('#cvPanelBody')).not.toContainText('アーカイブから読み込み中');
  });
}
