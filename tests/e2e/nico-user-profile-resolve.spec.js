// nico-user-profile-resolve.spec.js — 記名 uid → ニコニコのプロフィール(名前・サムネ)を SW が引く経路の確認。
//
// ★2026-12-05: 以前は本物の nvapi.nicovideo.jp に毎回つないでいたため、ニコ側の都合
//   (落ちている・CI の場所からは弾かれる・混んでいて遅い)で master でも赤くなっていた。
//   しかも試験の中で fetch を自分で書いていたので、拡張の SW のコード(background.js の
//   fetchNicoUserProfileJson)は1行も通っていなかった=本当に確かめたい所を確かめていなかった。
//
//   いまは Playwright の context.route で nvapi への通信だけを手元の応答に差し替え、
//   拡張の画面 → chrome.runtime.sendMessage → SW の本物の処理 → fetch → 応答 → 正規化 の
//   全部を本物のコードで通す。外に出ないので、いつ走らせても同じ結果になる。
//   確かめること:
//     1. SW が固定の URL(https://nvapi.nicovideo.jp/v1/users/<uid>)だけを叩く
//     2. X-Frontend-Id ヘッダを付ける(無いと nvapi は 400 を返す・v0.1.1670 の実測)
//     3. Cookie を送らない(credentials: 'omit')
//     4. 応答を content へそのまま返し、lib の正規化で名前とサムネが取れる
//     5. 壊れた uid は外へ出さずに断る / API が落ちても SW は落ちずに ok:false を返す
//   応答の形は src/lib/nicoUserProfileApi.test.js の実測(2026-10)と同じ形にそろえている。
import { test, expect } from './fixtures.js';
import { normalizeNicoUserProfileResponse } from '../../src/lib/nicoUserProfileApi.js';

const UID = '5428353';
const NVAPI_USERS = 'https://nvapi.nicovideo.jp/v1/users/';

/** nvapi /v1/users/<uid> の応答（実測の形） */
function profileBody(uid) {
  return {
    meta: { status: 200 },
    data: {
      user: {
        id: Number(uid),
        nickname: 'テスト応援者',
        icons: {
          small: `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/${Math.floor(Number(uid) / 10000)}/${uid}.jpg?1`,
          large: `https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/${Math.floor(Number(uid) / 10000)}/${uid}.jpg?1`
        },
        userLevel: { currentLevel: 12 },
        isPremium: false,
        followeeCount: 3,
        followerCount: 45,
        description: ''
      }
    }
  };
}

async function extensionIdOf(context) {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  return new URL(sw.url()).host;
}

/** 拡張の画面から、content と同じメッセージを SW へ送る */
async function askSw(page, uid) {
  return page.evaluate(
    (u) =>
      new Promise((resolve) => {
        chrome.runtime.sendMessage({ type: 'NLS_NICO_USER_PROFILE_FETCH', uid: u, force: true }, (res) => {
          resolve(chrome.runtime.lastError ? { lastError: chrome.runtime.lastError.message } : res);
        });
      }),
    uid
  );
}

test('nvapi: SW が本物の処理でプロフィールを引き、名前とサムネが取れる（外部に頼らない）', async ({ context }) => {
  /** @type {{ url: string, headers: Record<string,string> }[]} */
  const seen = [];
  /** @type {'ok' | 'down'} */
  let mode = 'ok';
  await context.route(`${NVAPI_USERS}**`, async (route) => {
    const req = route.request();
    seen.push({ url: req.url(), headers: await req.allHeaders() });
    if (mode === 'down') {
      await route.fulfill({ status: 503, contentType: 'text/html', body: '<html>maintenance</html>' });
      return;
    }
    const uid = decodeURIComponent(req.url().slice(NVAPI_USERS.length).split(/[?#]/)[0]);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(profileBody(uid)) });
  });

  const extId = await extensionIdOf(context);
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extId}/popup.html`);

  // 1〜4: 正常な uid
  const res = await askSw(page, UID);
  expect(res, JSON.stringify(res)).toMatchObject({ ok: true, status: 200 });
  expect(seen).toHaveLength(1);
  expect(seen[0].url).toBe(`${NVAPI_USERS}${UID}`);
  expect(seen[0].headers['x-frontend-id']).toBe('6');
  expect(seen[0].headers.cookie).toBeUndefined();

  const profile = normalizeNicoUserProfileResponse(res.json);
  expect(profile?.userId).toBe(UID);
  expect(profile?.nickname).toBe('テスト応援者');
  expect(profile?.avatarUrl).toMatch(/^https:\/\//);
  expect(profile?.avatarUrl).toContain(UID);

  // 5a: 壊れた uid は外へ出さない
  const bad = await askSw(page, '../evil');
  expect(bad).toMatchObject({ ok: false });
  expect(seen).toHaveLength(1);

  // 5b: API が落ちても SW は落ちず ok:false（正規化は null＝呼び手は代わりの顔を出す）
  mode = 'down';
  const down = await askSw(page, '1234567');
  expect(down).toMatchObject({ ok: false, status: 503 });
  expect(normalizeNicoUserProfileResponse(down.json)).toBeNull();
  expect(seen).toHaveLength(2);
});
