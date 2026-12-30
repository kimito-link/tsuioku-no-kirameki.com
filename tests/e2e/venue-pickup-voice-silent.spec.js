/**
 * 読み上げ ON でも、会場を開いたとき・開き直したとき・声が鳴らないときに PICK UP が出ることを全サービスで確かめる。
 * (2026-12-22 りんく「ピックアップもでていないような」: 読み上げ ON だと、次の声が鳴るまで枠が空のままだった)
 * VOICEVOX は動かさず、PC の声は呼ばれても鳴らない。声が鳴るほうは voice-all-platforms.spec.js が見る。
 */
import { test, expect } from './fixtures.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';

const PLATFORMS = [
  { id: 'niconico', key: '', person: (n) => String(10000000 + n) },
  { id: 'youtube', key: 'vAbCdEfGh13', person: (n) => `UCtestchannel0000000000${n}` },
  { id: 'twitch', key: 'tw.testlogin.4242424243', person: (n) => `tw:${5000 + n}` },
  { id: 'kick', key: 'kk.testkick.9002', person: (n) => `kk:${1000 + n}` },
  { id: 'whowatch', key: 'ww.24680.13580', person: (n) => `ww:${300 + n}` },
  { id: 'showroom', key: 'sr.test_room.555667', person: (n) => `sr:${700 + n}` },
  { id: 'mixch', key: 'mx.123456.7778', person: (n) => `mx:${800 + n}` },
  { id: 'tiktok', key: 'tt.testtok.7300000002', person: (n) => `tt:${900 + n}` },
  { id: 'twitcasting', key: 'tc.testcaster.8889', person: (n) => `tc:${600 + n}` },
  { id: 'abema', key: 'ab.testabema.sess02', person: (n) => `ab:${400 + n}` }
];

// 会場の作りはニコ生用とそれ以外の2つだけ。声を待つ動き(15秒)と開き直しは、その2つの代表で見る。
const FULL = new Set(['niconico', 'youtube']);

for (const p of PLATFORMS) {
  const full = FULL.has(p.id);
  test(`${p.id}: 読み上げ ON で PICK UP が開いてすぐ出る${full ? '・声がなくても切り替わる・開き直しても出る' : ''}`, async ({ context }) => {
    test.setTimeout(120_000);
    await context.addInitScript(() => {
      const ss = window.speechSynthesis;
      if (!ss) return;
      const ja = [{ name: 'Test Japanese', lang: 'ja-JP', localService: true, voiceURI: 'test-ja', default: true }];
      ss.getVoices = () => /** @type {any} */ (ja);
      ss.speak = () => {};
      Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', { configurable: true, get() { return ja[0]; }, set() {} });
    });
    let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
    const id = new URL(sw.url()).hostname;
    const nico = p.id === 'niconico';
    const lv = nico ? 'lv348877002' : computePseudoLvForVideoId(p.key);

    const helper = await context.newPage();
    await helper.goto(`chrome-extension://${id}/status.html`, { waitUntil: 'domcontentloaded' });
    /** @type {any[]} */
    const rows = [];
    let no = 0;
    const send = async (/** @type {string[]} */ texts) => {
      const items = texts.map((text) => {
        no += 1;
        return { no, n: no % 3, text };
      });
      if (nico) {
        rows.push(...items.map((c) => ({ id: `c${c.no}`, no: c.no, commentNo: c.no, text: c.text, userId: p.person(c.n), nickname: `ファン${c.n}`, liveId: lv, capturedAt: Date.now() })));
        await helper.evaluate(({ lv, rows }) => chrome.storage.local.set({ [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows }), { lv, rows });
        return;
      }
      const res = await helper.evaluate(({ key, items }) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: key, chatFilterLabel: '', items, claimActive: false } }), {
        key: p.key,
        items: items.map((c) => ({ id: `${p.id}-m-${c.no}`, channelId: p.person(c.n), name: `ファン${c.n}`, login: `fan${c.n}`, iconUrl: '', badges: [], ts: '', text: c.text, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now() }))
      });
      expect(res?.ok).toBe(true);
    };
    await send(['むかしのコメント1', 'むかしのコメント2', '最後にあったコメント']);
    await helper.waitForTimeout(2500); // 記録が保存されるまで

    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    const url = `chrome-extension://${id}/${nico ? '' : 'yt-'}venue.html?lv=${lv}`;
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.mouse.click(640, 400).catch(() => {});
    const pickup = page.locator('.nlsb-pickup');
    const body = page.locator('.nlsb-pickup__body');
    await expect(page.locator('.nlsb-voice-btn')).toContainText('読み上げ: ON', { timeout: 30_000 });
    await expect(pickup, `${p.id}: 開いたのに PICK UP が出ない`).toBeVisible({ timeout: 10_000 });
    await expect(body).toHaveText('最後にあったコメント');
    if (!full) return;

    await send(['つぎに届いた一言です']);
    await expect(page.locator('.nlsb-bubble', { hasText: 'つぎに届いた一言です' }).first(), `${p.id}: 吹き出しが出ない`).toBeVisible();
    expect(await body.textContent(), `${p.id}: 声の用意を待たずに PICK UP が先へ進んだ`).toBe('最後にあったコメント');
    await expect(body).toHaveText('つぎに届いた一言です', { timeout: 40_000 });
    await send(['あたらしく届いた一言']);
    await expect(body, `${p.id}: 声が鳴らないと PICK UP が古いまま`).toHaveText('あたらしく届いた一言', { timeout: 40_000 });
    if (process.env.PICKUP_SHOTS) await page.screenshot({ path: `${process.env.PICKUP_SHOTS}/${p.id}.png` });

    await page.waitForTimeout(2000);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(pickup, `${p.id}: 開き直すと PICK UP が消える`).toBeVisible({ timeout: 15_000 });
  });
}

test('声を待っている発言は、見守り機能を ON にしたあと PICK UP に戻ってこない', async ({ context }) => {
  test.setTimeout(120_000);
  const HARSH = 'この配信きもい消えろ';
  await context.addInitScript(() => { if (window.speechSynthesis) window.speechSynthesis.speak = () => {}; });
  const sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://')) || await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const lv = 'lv348877003';
  const rows = ['むかしのコメント', HARSH].map((text, i) => ({ id: `c${i + 1}`, no: i + 1, commentNo: i + 1, text, userId: String(10000001 + i), nickname: `ファン${i}`, liveId: lv }));
  const save = (n) => sw.evaluate(({ lv, rows }) => chrome.storage.local.set({ [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows }), { lv, rows: rows.slice(0, n).map((r) => ({ ...r, capturedAt: Date.now() })) });
  await save(1);
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${new URL(sw.url()).hostname}/venue.html?lv=${lv}`, { waitUntil: 'domcontentloaded' });
  await page.mouse.click(640, 400);
  const body = page.locator('.nlsb-pickup__body');
  await expect(body).toHaveText('むかしのコメント', { timeout: 30_000 });
  await save(2);
  await expect(page.locator('.nlsb-bubble', { hasText: HARSH }).first()).toBeVisible();
  await sw.evaluate(() => chrome.storage.local.set({ nls_mood_show_negative_comments_v1: false }));
  await expect(page.locator('.nlsb-bubble', { hasText: HARSH })).toHaveCount(0);
  await page.waitForTimeout(17_000); // 声が鳴らないまま待ち終わる 15 秒を過ぎる
  await expect(body).toHaveText('むかしのコメント');
});
