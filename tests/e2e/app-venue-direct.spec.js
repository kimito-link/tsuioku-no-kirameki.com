/**
 * アプリだけ(PC の拡張なし)の会場: 放送の URL を貼って開くと会場がすぐ開き、アプリが直接受け取ったコメントとギフトが流れる。
 *   ニコニコへの通信は、公開の型どおりのバイト列を返す代役(Capacitor の CapacitorHttp)に差し替える。
 */
import { test, expect } from '@playwright/test';
import { servePhoneDemo, origin } from './helpers/phoneDemoPage.js';

test.use({ isMobile: true, hasTouch: true, serviceWorkers: 'block' });

const LV = 'lv350000001';
const ranker = (rank, name, contribution) => ({ rank, contribution, supporterId: String(9000000 + rank), supporterName: name, thumbnailUrl: '', userPageUrl: `https://www.nicovideo.jp/user/${9000000 + rank}` });

/**
 * @param {import('@playwright/test').Page} page @param {'paste'|'pick'} [how]
 * @param {{ gift?: [number, string, number], past?: boolean, ads?: object[], ended?: boolean, voice?: boolean, rename?: boolean, twins?: boolean }} [live] gift = 届くギフト(送り主・pt)・past = 新しいコメントは来ず、少し前の分だけある・voice = 端末の声がある(1件3秒)・rename = 5人だけが話し、2回目に届く分から名前が変わる・twins = 1回のギフトが本物と同じ2件(アイテム無し→0.12秒後にアイテム付き)で届く
 */
async function openApp(page, how = 'paste', live = {}) {
  await servePhoneDemo(page);
  await page.route('**/api/live-ranking*', (route) => route.fulfill({
    json: { capturedAt: Date.now(), lives: [{ liveId: LV, title: '合成の放送 長い題名でも場の空気のゲージと閉じるボタンに重ならないことを確かめるための、とても長い番組の名前', commentCount: 1234, streamer: { id: '1', name: '配信する人' }, onAir: !live.ended, gift: { rankers: [ranker(1, 'ほしぞら', 1200), ranker(2, 'もちもち', 300)] }, ad: { ranking: live.ads || [] } }] }
  }));
  await page.routeWebSocket('wss://a.example/**', (ws) => {
    ws.onMessage(() => {});
    ws.send(JSON.stringify({ type: 'messageServer', data: { viewUri: 'https://mpn.live.nicovideo.jp/api/view/v4/a' } }));
  });
  await page.addInitScript(({ gift: [giver, giverName, point] = [9000001, 'ほしぞら', 500], past = false, voice = false, rename = false, twins = false }) => {
    const ev = (v) => { const b = []; while (v > 0x7f) { b.push((v & 0x7f) | 0x80); v = Math.floor(v / 128); } b.push(v); return b; };
    const ld = (f, p) => [...ev((f << 3) | 2), ...ev(p.length), ...p];
    const vi = (f, v) => [...ev(f << 3), ...ev(v)];
    const st = (f, x) => ld(f, [...new TextEncoder().encode(x)]);
    const ts = (ms) => [...vi(1, Math.floor(ms / 1000)), ...vi(2, (ms % 1000) * 1e6)];
    const frame = (p) => [...ev(p.length), ...p];
    const message = (id, atMs, body) => frame([...ld(1, [...st(1, id), ...ld(2, ts(atMs))]), ...ld(2, body)]);
    const chat = (no, uid, name, text, atMs) => message(`C${no}`, atMs, ld(1, [...st(1, text), ...st(2, name), ...vi(5, uid), ...vi(8, no)]));
    const gift = (id, atMs) => message(id, atMs, ld(8, [...st(1, 'hanabi'), ...vi(2, giver), ...st(3, giverName), ...vi(4, point), ...st(6, '花火')]));
    // 本物の1回の投げは2件で来る。half = 1件目だけ・2件目だけ(2件が別の区切りに分かれて届く形)
    const twin = (id, uid, name, pt, atMs, half) => [
      ...(half === 2 ? [] : message(`${id}a`, atMs, ld(8, [...(uid ? vi(2, uid) : []), ...st(3, name), ...vi(4, pt)]))),
      ...(half === 1 ? [] : message(`${id}b`, atMs + 120, ld(8, [...st(1, 'shark'), ...(uid ? vi(2, uid) : []), ...st(3, name), ...vi(4, pt), ...st(6, 'ホホジロザメ')])))
    ];
    let segments = 0;
    let splitAt = 0;
    const twinGifts = (now) => {
      segments += 1;
      if (segments === 1) return [...twin('T1', 9000001, 'ほしぞら', 600, now), ...twin('T2', 0, '名無し', 700, now), ...twin('T3', 9000003, 'つづけて', 900, now)];
      if (segments === 2) { splitAt = now; return twin('T4', 9000002, 'もちもち', 800, now, 1); }
      if (segments === 3) return twin('T4', 9000002, 'もちもち', 800, splitAt, 2);
      return segments === 5 ? twin('T5', 9000003, 'つづけて', 900, now) : [];
    };
    const b64 = (arr) => btoa(String.fromCharCode(...arr));
    const props = JSON.stringify({ site: { relive: { webSocketUrl: 'wss://a.example/ws' } } }).replace(/"/g, '&quot;');
    let views = 0;
    let no = 0;
    window.Capacitor = {
      isNativePlatform: () => true,
      isPluginAvailable: (n) => n === 'CapacitorHttp' || (voice && n === 'TextToSpeech'),
      Plugins: { TextToSpeech: {
        getSupportedVoices: async () => ({ voices: [] }), stop: async () => {},
        speak: ({ text }) => { window.spoken ??= text; return new Promise((r) => setTimeout(r, 3000)); }
      }, CapacitorHttp: { get: async ({ url }) => {
        if (url.includes('/watch/')) return { status: 200, data: `<script id="embedded-data" data-props="${props}"></script>` };
        const now = Date.now();
        if (url.includes('/segment/')) {
          const sentAt = past ? now - 60000 : now; // 少し前の分は、開くより前の時刻で届く
          const rows = Array.from({ length: twins ? 1 : 10 }, () => { no += 1; const who = no % (rename ? 5 : 30); return chat(no, 9000001 + who, `${rename && no > 10 ? '本名' : '人'}${who}`, `こんにちは${no}`, sentAt); });
          return { status: 200, data: b64([...rows.flat(), ...(twins ? twinGifts(now) : gift(`G${no}`, sentAt))]) };
        }
        // 本物と同じ形: at=now は next だけ・過ぎた時刻はすぐ返る・これからの時刻は区切りまで待つ。
        const sec = Math.floor(now / 1000);
        const at = new URL(url).searchParams.get('at');
        const next = (n) => frame(ld(4, vi(1, n)));
        if (at === 'now') return { status: 200, data: b64(next(sec)) };
        views += 1;
        const segment = frame(ld(at < sec - 10 ? 3 : 1, [...ld(1, ts(now)), ...ld(2, ts(now + 16000)), ...st(3, `https://mpn.live.nicovideo.jp/data/segment/v4/s${views}`)]));
        if (at < sec - 10) return { status: 200, data: b64([...(past ? segment : []), ...next(Number(at) + 40)]) };
        await new Promise((r) => setTimeout(r, 1000));
        return { status: 200, data: b64([...(past ? [] : segment), ...next(sec + 1)]) };
      } } }
    };
  }, live);
  await page.goto(`${origin}/phone`);
  if (how === 'pick') {
    await page.getByRole('link', { name: '合成の放送' }).click();
  } else {
    await page.locator('#linkInput').fill(`https://live.nicovideo.jp/watch/${LV}`);
    await page.locator('#openBtn').click();
  }
  await expect(page.locator('#lvWebVenue')).toBeVisible();
}

const SIZES = [['iPhone', 390, 844], ['小さいスマホ', 320, 568], ['横にしたスマホ', 844, 390], ['横にした小さいスマホ', 667, 375], ['横にした Android', 640, 360], ['iPad 縦', 834, 1194], ['iPad 横', 1194, 834]];

for (const [name, width, height] of SIZES) {
  test(`${name} ${width}x${height}: URL を貼ると会場が開き、コメントが流れて、画面に収まる`, async ({ page }, info) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width, height });
    await openApp(page);
    const venue = page.locator('#lvWebVenue');
    await expect(venue.locator('.v-title')).toContainText('合成の放送');
    await expect(venue.locator('.v-status')).toContainText('受け取り中');
    await expect(venue.locator('.v-seat').first()).toBeVisible();
    await expect(venue.locator('.v-bubble').first()).toBeVisible();
    await expect(venue.locator('.v-gift.show')).toContainText('花火');
    // 拡張の会場と同じく、場の空気は一番上。数字・いまの話題・公式の順位は、数字の箱に分ける(スマホは押すと出る・幅600px以上はいつも並ぶ)。
    await expect(venue.locator('.v-head .nlsb-atm__thermo')).toBeVisible();
    await expect(venue.locator('.v-close')).toHaveText('✕ 閉じる');
    // 題名が長くても、ゲージはつぶれず、題名・閉じるに重ならない(幅600px以上は同じ行に並ぶ)。
    const gauge = await venue.locator('.v-head').evaluate((head) => {
      const box = (/** @type {string} */ sel) => /** @type {Element} */ (head.querySelector(sel)).getBoundingClientRect();
      const [bar, title, word, close] = ['.nlsb-atm__thermo', '.v-title', '.nlsb-atm__temp', '.v-close'].map(box);
      return { bar: bar.width, wordGap: bar.left - word.right, beside: bar.top < close.bottom, left: word.left - title.right, right: close.left - bar.right };
    });
    expect(gauge.bar).toBeGreaterThanOrEqual(120);
    expect(gauge.wordGap).toBeGreaterThanOrEqual(0);
    expect(gauge.beside).toBe(width >= 600);
    if (gauge.beside) expect(Math.min(gauge.left, gauge.right)).toBeGreaterThanOrEqual(0);
    const numbers = venue.locator('.v-numbers');
    const open = venue.getByRole('button', { name: width < 360 ? '数字' : '数字を見る' });
    if (width < 600) {
      await expect(numbers).toBeHidden();
      await open.click();
    } else {
      await expect(open).toBeHidden();
    }
    await expect(numbers.locator('.nlsb-topics')).toHaveCount(1);
    await expect(numbers.locator('.stats')).toContainText('1,234');
    await expect(numbers.locator('.now')).toBeVisible();
    await expect(numbers.locator('.cols')).toContainText('ギフトで支えた人');
  
    expect(await numbers.evaluate((x) => x.lastElementChild.scrollWidth <= x.clientWidth)).toBe(true);
    // 横に並ぶ画面では、下に送らなくても数字5つが全部見える。
    if (width >= 600) {
      const bottom = (/** @type {import('@playwright/test').Locator} */ x) => x.evaluate((n) => n.getBoundingClientRect().bottom);
      const edge = await bottom(numbers);
      expect(await bottom(numbers.locator('.is-pinned .stats > span:not(.stats-actions)').last())).toBeLessThanOrEqual(edge);
    }
    if (width < 600) {
      await venue.getByRole('button', { name: width < 360 ? '会場' : '閉じる', exact: true }).click();
      await expect(numbers).toBeHidden();
    }
    // 公式の順位(1,200pt・300pt)に、届いた花火(500pt)がその場で足される。
    await expect(venue.locator('[data-kind="gift"] li').first()).toContainText('ほしぞら');
    // 花火は届き続けるので、遅い機械では1発目の 1,700pt を見る前に増えている。
    const topPt = async () => Number((await venue.locator('[data-kind="gift"] li').first().textContent()).match(/([\d,]+)pt/)?.[1].replaceAll(',', ''));
    await expect.poll(async () => { const added = (await topPt()) - 1200; return added > 0 && added % 500 === 0; }, { timeout: 15_000 }).toBe(true);
    await expect(venue.locator('[data-kind="comment"] li').first()).toContainText('件');
    await expect(venue.locator('.v-status')).toContainText('会場参加者');
    // まとめて10件届いても、同時に出る吹き出しは読める数まで。
    expect(await venue.locator('.v-bubble:not(.leaving)').count()).toBeLessThanOrEqual(width >= 740 ? 5 : 3);
    // 30人が書いても、席は操作の帯と画面の幅の中に収まる。
    await expect.poll(() => venue.locator('.v-seat').count(), { timeout: 15000 }).toBeGreaterThanOrEqual(4);
    await page.waitForTimeout(3000);
    const fit = await page.evaluate(() => {
      const box = (sel) => document.querySelector(`#lvWebVenue ${sel}`).getBoundingClientRect();
      const seats = [...document.querySelectorAll('#lvWebVenue .v-seat')].map((x) => x.getBoundingClientRect());
      return {
        bottom: Math.max(...seats.map((r) => r.bottom)), right: Math.max(...seats.map((r) => r.right)), top: Math.min(...seats.map((r) => r.top)),
        bar: box('.v-bar').top, barBottom: box('.v-bar').bottom, barRight: document.querySelector('#lvWebVenue .v-bar').lastElementChild.previousElementSibling.getBoundingClientRect().right, head: box('.v-head').bottom,
        small: [...document.querySelectorAll('#lvWebVenue :is(button,.v-bar a):not(.v-top *)')].filter((b) => b.offsetHeight && (b.offsetHeight < 44 || b.offsetWidth < 44)).length,
        side: document.documentElement.scrollWidth <= innerWidth
      };
    });
    expect(fit.bottom).toBeLessThanOrEqual(fit.bar);
    expect(fit.top).toBeGreaterThanOrEqual(fit.head);
    expect(fit.right).toBeLessThanOrEqual(width);
    expect(fit.barRight).toBeLessThanOrEqual(width);
    expect(fit.barBottom).toBeLessThanOrEqual(height);
    expect(fit.small).toBe(0);
    expect(fit.side).toBe(true);
    await page.screenshot({ path: info.outputPath(`venue-${width}.png`) });
    if (width < 600 || height < 640) {
      await venue.getByRole('button', { name: 'コメント一覧', exact: true }).click();
      await expect(venue.locator('.v-feed')).toContainText('こんにちは');
    }
    await expect(venue.getByRole('link', { name: '映像を開く' })).toHaveAttribute('href', `https://live.nicovideo.jp/watch/${LV}`);
    await venue.getByRole('button', { name: '開始画面へ戻る' }).click();
    await expect(page.locator('#linkInput')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('もちもちがギフトを投げると、応援者トップの1位がその場で入れ替わる。顔を押すと、その人の発言が出る', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 });
  await openApp(page, 'paste', { gift: [9000002, 'もちもち', 2000] });
  const venue = page.locator('#lvWebVenue');
  const top = venue.locator('[data-kind="gift"] li');
  await expect(top.first()).toContainText('もちもち');
  await expect(top.first().locator('.t-rank')).toHaveText('1');
  await expect(top.nth(1)).toContainText('ほしぞら');
  await top.first().getByRole('button').click();
  const who = venue.getByRole('dialog');
  await expect(who.getByRole('link', { name: 'もちもち' })).toHaveAttribute('href', 'https://www.nicovideo.jp/user/9000002');
  await expect(who.locator('ol')).toContainText('花火 (2,000pt)');
  await who.getByRole('button', { name: '閉じる' }).click();
  await expect(who).toBeHidden();
  const seat = venue.locator('.v-seat').nth(1);
  const name = await seat.locator('.s-name').textContent();
  await seat.click();
  await expect(who.getByRole('heading')).toHaveText(name);
  await expect(who.locator('ol')).toContainText('こんにちは');
});

test('1回のギフトが2件で届いても、コメント一覧には1行だけ出る(名前なし・区切りをまたいだ分も・続けて2回なら2行)', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 });
  await openApp(page, 'paste', { twins: true });
  const gifts = page.locator('#lvWebVenue .v-feed .f-gift');
  await expect(gifts.filter({ hasText: '900' })).toHaveCount(2, { timeout: 20_000 });
  await page.waitForTimeout(2500); // 遅れて余分な行が増えないか
  const lines = (await gifts.allTextContents()).map((x) => ({ pt: x.replace(/[^0-9]/g, ''), name: x.split(/[(（\s0-9]/)[0] })).sort((a, b) => a.pt.localeCompare(b.pt));
  expect(lines.map((x) => x.pt)).toEqual(['600', '700', '800', '900', '900']);
  // 区切りをまたいだ 800pt は、先に出た「ギフト」の名前のまま残ることがある(行は1つ・Issue #1367)。ほかは本当のアイテム名
  expect(['ギフト', 'ホホジロザメ']).toContain(lines.find((x) => x.pt === '800')?.name);
  expect(lines.filter((x) => x.pt !== '800').every((x) => x.name === 'ホホジロザメ')).toBe(true);
});

test('★ID の無い「名無し」の広告主が何人いても、1位から全員出る', async ({ page }) => {
  await page.setViewportSize({ width: 1194, height: 834 });
  await openApp(page, 'paste', { ads: [[1, 309636], [2, 67643], [9, 16838]].map(([rank, totalContribution]) => ({ rank, totalContribution, advertiserName: '名無し' })) });
  const ads = page.locator('#lvWebVenue [data-kind="ad"] li');
  await expect(ads).toHaveCount(3);
  await expect(ads.first()).toContainText('309,636pt');
  await expect(ads.last()).toContainText('16,838pt');
});

test('開いた時点で、少し前のコメントで席が埋まっている(吹き出しや読み上げには出さない)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, 'paste', { past: true });
  const venue = page.locator('#lvWebVenue');
  await expect.poll(() => venue.locator('.v-seat').count(), { timeout: 3000 }).toBeGreaterThanOrEqual(8);
  await page.waitForTimeout(1500);
  expect(await venue.locator('.v-bubble').count()).toBe(0);
});

test('隠した人は、席からも新着コメントからも消える', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page);
  const venue = page.locator('#lvWebVenue');
  await expect(venue.locator('.v-seat').first()).toBeVisible();
  await venue.getByRole('button', { name: '隠す・報告' }).click();
  const first = page.locator('#lvWebBlockSheet li').first();
  const who = (await first.locator('.n').textContent()).split('「')[0];
  await expect(venue.locator('.s-name', { hasText: new RegExp(`^${who}$`) })).toHaveCount(1);
  await first.getByRole('button', { name: '隠す' }).click();
  await expect(venue.locator('.s-name', { hasText: new RegExp(`^${who}$`) })).toHaveCount(0);
  await expect(venue.locator('.f-name', { hasText: new RegExp(`^${who}$`) })).toHaveCount(0);
});

test('URL を貼らなくても、放送中の番組を選ぶと会場が開く(開始画面からも、一覧からも)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, 'pick');
  await expect(page.locator('#lvWebVenue .v-status')).toContainText('受け取り中');
  await page.goto(`${origin}/live`);
  // アプリの中では、入れられない拡張と、このサイトに無い順位のページへ誘わない。
  await expect(page.locator('.ext-link, .to-total')).toHaveCount(0);
  await page.getByRole('link', { name: '会場を開く' }).click();
  await expect(page.locator('#lvWebVenue .v-status')).toContainText('受け取り中');
});

test('読み上げの1件目から、読んでいるコメントが PICK UP に出る', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, 'paste', { voice: true });
  const spoken = await (await page.waitForFunction(() => window.spoken)).jsonValue();
  await expect(page.locator('#lvWebVenue .p-text')).toHaveText(spoken, { timeout: 2000 });
});

test('あとから名前が変わって届いても、席はそのままで名前だけ替わる(出ている吹き出しが消えない)', async ({ page }) => {
  await openApp(page, 'paste', { rename: true });
  const seat = page.locator('#lvWebVenue .v-seat', { hasText: '人1' });
  await seat.evaluate((node) => { node.id = 'sameSeat'; });
  await expect(page.locator('#sameSeat .s-name')).toHaveText('本名1');
});

test('終わった番組でもコメント数が出て、放送中の一覧へ行ける', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp(page, 'paste', { ended: true });
  await expect(page.locator('#lvWebVenue .v-strip')).toContainText('コメント1,234');
  await page.getByRole('button', { name: '数字を見る' }).click();
  await page.getByRole('link', { name: 'いま放送中のランキングを見る' }).click();
  await expect(page).toHaveURL(`${origin}/live`);
});

test('会場の数字の箱からも、ギフトの内訳の窓が会場の上に開いて閉じられる', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 1194 });
  await openApp(page);
  await page.locator('#lvWebVenue').getByRole('button', { name: '届いたギフトの内訳を見る' }).click();
  const dialog = page.locator('.gift-dialog');
  await expect(dialog).toContainText('配信する人 に届いたギフト');
  await dialog.getByRole('button', { name: '閉じる' }).click();
  await expect(page.locator('.gift-dialog')).toBeHidden();
  await expect(page.locator('#lvWebVenue')).toBeVisible();

  // 開ける回数の上限に来たときは、いつ開けるかを書く。
  await page.route('**/api/live-ranking?gifts=*', (r) => r.fulfill({ status: 429, json: { ok: false, retryAfterSec: 600 } }));
  await page.locator('#lvWebVenue').getByRole('button', { name: '届いたギフトの内訳を見る' }).click();
  await expect(dialog).toContainText('あと約10分で、また開けます。');
});
