import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// extension/background.js(直書きの SW)から、プロフィール取得の部分だけを切り出して動かす
const here = dirname(fileURLToPath(import.meta.url));
const sw = readFileSync(join(here, '../../extension/background.js'), 'utf8');
const start = sw.indexOf('const NICO_USER_PROFILE_UID_RE');
const end = sw.indexOf('chrome.runtime.onMessage.addListener', start);
const block = sw.slice(start, end);

/**
 * @param {Array<{ ok: boolean, status?: number, json?: unknown } | 'throw'>} replies
 */
function load(replies) {
  const calls = [];
  let now = 1_000_000;
  const fakeFetch = async (url) => {
    calls.push(url);
    const r = replies.shift() ?? { ok: true, status: 200, json: { data: { user: { id: 1 } } } };
    if (r === 'throw') throw new Error('network');
    return { ok: r.ok, status: r.status ?? (r.ok ? 200 : 500), json: async () => r.json ?? null };
  };
  const FakeDate = { now: () => now };
  const fn = new Function('fetch', 'Date', `${block}\nreturn fetchNicoUserProfileJson;`);
  const get = fn(fakeFetch, FakeDate);
  return { get, calls, advance: (ms) => (now += ms) };
}

describe('プロフィール取得(裏方)の10分の間引き', () => {
  it('取れたばかりの人をもう一度聞かれたら、取った中身をそのまま返す(空で返さない)', async () => {
    const { get, calls } = load([{ ok: true, json: { data: { user: { id: 7, nickname: 'a' } } } }]);
    const a = await get('7');
    const b = await get('7');
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(b.json).toEqual(a.json);
    expect(calls).toHaveLength(1); // 取りに行くのは1回だけ
  });

  it('通信が失敗したら、10分待たずに少しあとで取り直せる', async () => {
    const { get, calls, advance } = load(['throw', { ok: true, json: { data: { user: { id: 7 } } } }]);
    expect((await get('7')).ok).toBe(false);
    advance(2 * 60 * 1000);
    const r = await get('7');
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(2);
  });

  it('失敗した直後に何度も聞かれても、すぐには取りに行かない(相手を叩き続けない)', async () => {
    const { get, calls } = load([{ ok: false, status: 429 }]);
    await get('7');
    const r = await get('7');
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('同じ人を同時に聞かれたら、1回だけ取りに行って両方に返す', async () => {
    const { get, calls } = load([{ ok: true, json: { data: { user: { id: 7 } } } }]);
    const [a, b] = await Promise.all([get('7'), get('7')]);
    expect(a.ok && b.ok).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it('10分たったら取り直す', async () => {
    const { get, calls, advance } = load([]);
    await get('7');
    advance(10 * 60 * 1000 + 1);
    await get('7');
    expect(calls).toHaveLength(2);
  });

  it('レポート用(force)は間引かずに取り直す', async () => {
    const { get, calls } = load([]);
    await get('7');
    await get('7', true);
    expect(calls).toHaveLength(2);
  });
});
