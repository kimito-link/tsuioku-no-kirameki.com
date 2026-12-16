import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { TW_GQL_URL, TW_WEB_CLIENT_ID, parseTwUsersIcons } from './twGql.js';
import { TW_LIVE_ICONS_KEY } from '../videoWatch/twVodLiveIcons.js';
import {
  planTwUsersIconQuery,
  twVodLoginsMissingIcons,
  postTwGql,
  fetchTwUsersIcons,
  rememberTwUsersIcons,
  createTwVodIconLookup,
  TW_LIVE_ICONS_MAX,
} from './twUsersIconLookup.js';

const ROOT = join(__dirname, '../..');
const U = (n) => `https://static-cdn.jtvnw.net/jtv_user_pictures/${n}-profile_image-70x70.png`;

describe('twUsersIconLookup（Twitch ライブと録画で同じ公開顔取得）', () => {
  it('未キャッシュの tw:login だけ集め、表示名だけ・他サービス・既にある顔は外す', () => {
    const icons = { bob: U('b') };
    const logins = twVodLoginsMissingIcons([
      { id: 'tw:Alice', avatarUrl: '' },
      { id: 'tw:alice', avatarUrl: '' },
      { id: 'tw:bob', avatarUrl: '' },
      { id: 'tw:carol', avatarUrl: U('c') },
      { id: 'twname:みんみんついっち', avatarUrl: '' },
      { id: 'kk:@alice', avatarUrl: '' },
      { id: 'tw:ok_1', avatarUrl: '  ' },
    ], icons);
    expect(logins).toEqual(['alice', 'ok_1']);
  });

  it('計画は skip（キャッシュ済み・待ち）と不正な login を外し、最大 100 人', () => {
    const pending = new Set(['bob']);
    const q = planTwUsersIconQuery(['AAA', 'aaa', 'bob', 'b"c', 'ok_1'], (l) => pending.has(l));
    expect(q.logins).toEqual(['aaa', 'ok_1']);
    const many = planTwUsersIconQuery(Array.from({ length: 120 }, (_, i) => `u${String(i).padStart(3, '0')}`));
    expect(many.logins).toHaveLength(100);
  });

  it('公開 GQL の応答から顔を読み、既定画像・壊れた URL・退会は入れない', async () => {
    const gqlFn = vi.fn(async (body) => {
      expect(body.query).toContain('profileImageURL(width:70)');
      expect(body.query).toContain('aaa');
      return {
        data: {
          users: [
            { login: 'aaa', profileImageURL: U('a') },
            null,
            { login: 'bbb', profileImageURL: 'https://static-cdn.jtvnw.net/user-default-pictures-uv/x-70x70.png' },
            { login: 'ccc', profileImageURL: 'https://evil.example/a.png' },
          ],
        },
      };
    });
    const found = await fetchTwUsersIcons(['AAA', 'bbb', 'ccc'], gqlFn);
    expect([...found.entries()]).toEqual([['aaa', U('a')]]);
    const store = {};
    expect(rememberTwUsersIcons(store, found)).toBe(1);
    expect(store).toEqual({ aaa: U('a') });
  });

  it('postTwGql は公開 Client-ID・credentials omit・成功時だけ JSON を返す', async () => {
    const fetchFn = vi.fn(async (url, init) => {
      expect(url).toBe(TW_GQL_URL);
      expect(init.method).toBe('POST');
      expect(init.credentials).toBe('omit');
      expect(init.headers['Client-Id']).toBe(TW_WEB_CLIENT_ID);
      expect(String(init.body)).not.toMatch(/authorization/i);
      return { ok: true, json: async () => ({ data: { users: [] } }) };
    });
    await expect(postTwGql({ query: 'query{users{login}}' }, fetchFn)).resolves.toEqual({ data: { users: [] } });
    const failFn = vi.fn(async () => ({ ok: false, status: 429 }));
    await expect(postTwGql({ query: 'q' }, failFn)).rejects.toThrow('gql_429');
  });

  it('未キャッシュの login を1回取得して yt_tw_icons に保存し、同じ login は再取得しない', async () => {
    const gqlFn = vi.fn(async () => ({
      data: { users: [{ login: 'minto_vtuber', profileImageURL: U('m') }] },
    }));
    /** @type {Record<string, string> | null} */
    let saved = {};
    const applied = [];
    const lookup = createTwVodIconLookup({
      gqlFn,
      getStore: async () => saved,
      setStore: async (merged) => { saved = merged; },
      onApplied: (merged) => { applied.push(merged); },
    });
    const authors = [{ id: 'tw:minto_vtuber', name: 'みんみんついっち', avatarUrl: '' }];
    const first = await lookup.request(authors);
    expect(first).toEqual({ started: true, filled: 1 });
    expect(gqlFn).toHaveBeenCalledTimes(1);
    expect(saved).toEqual({ minto_vtuber: U('m') });
    expect(applied[0]).toEqual(saved);
    lookup.setIcons(saved);
    const second = await lookup.request([{ ...authors[0], avatarUrl: '' }]);
    expect(second).toEqual({ started: false, filled: 0 });
    expect(gqlFn).toHaveBeenCalledTimes(1);
  });

  it('失敗・オフライン・既定画像は静かにフォールバックし、同じ login を重ねて叩かない', async () => {
    const failFn = vi.fn(async () => { throw new Error('offline'); });
    const lookupFail = createTwVodIconLookup({ gqlFn: failFn, setStore: vi.fn() });
    const authors = [{ id: 'tw:alice', avatarUrl: '' }];
    expect(await lookupFail.request(authors)).toEqual({ started: true, filled: 0 });
    expect(await lookupFail.request(authors)).toEqual({ started: false, filled: 0 });
    expect(failFn).toHaveBeenCalledTimes(1);

    const defFn = vi.fn(async () => ({
      data: { users: [{ login: 'bob', profileImageURL: 'https://static-cdn.jtvnw.net/user-default-pictures/x.png' }] },
    }));
    const setStore = vi.fn();
    const lookupDef = createTwVodIconLookup({ gqlFn: defFn, setStore });
    expect(await lookupDef.request([{ id: 'tw:bob', avatarUrl: '' }])).toEqual({ started: true, filled: 0 });
    expect(setStore).not.toHaveBeenCalled();
    expect(await lookupDef.request([{ id: 'tw:bob', avatarUrl: '' }])).toEqual({ started: false, filled: 0 });
    expect(parseTwUsersIcons((await defFn.mock.results[0].value))).toEqual(new Map());
  });

  it('取得中の重ねがけは始めず、終わったら次の未取得バッチを取れる（タイマーなし）', async () => {
    /** @type {((v: any) => void)[]} */
    const gates = [];
    const gqlFn = vi.fn(() => new Promise((resolve) => { gates.push(resolve); }));
    const lookup = createTwVodIconLookup({ gqlFn });
    const first = lookup.request([{ id: 'tw:aaa', avatarUrl: '' }]);
    await Promise.resolve();
    expect(gqlFn).toHaveBeenCalledTimes(1);
    expect(gates).toHaveLength(1);
    const overlapped = await lookup.request([{ id: 'tw:bbb', avatarUrl: '' }]);
    expect(overlapped).toEqual({ started: false, filled: 0 });
    gates[0]({ data: { users: [{ login: 'aaa', profileImageURL: U('a') }] } });
    expect(await first).toEqual({ started: true, filled: 1 });
    const next = lookup.request([{ id: 'tw:bbb', avatarUrl: '' }]);
    await Promise.resolve();
    expect(gates).toHaveLength(2);
    gates[1]({ data: { users: [{ login: 'bbb', profileImageURL: U('b') }] } });
    expect(await next).toEqual({ started: true, filled: 1 });
    expect(gqlFn).toHaveBeenCalledTimes(2);
  });

  it('上限は 3000・モジュールと入口に新しいタイマーや見張りは無い', () => {
    expect(TW_LIVE_ICONS_MAX).toBe(3000);
    const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const lib = strip(readFileSync(join(ROOT, 'lib/twitch/twUsersIconLookup.js'), 'utf8'));
    expect(lib).not.toMatch(/\bMutationObserver\b|\bsetInterval\b|\bsetTimeout\b/);
    expect(lib).toContain('credentials: \'omit\'');
    const entry = readFileSync(join(ROOT, 'extension/vod-video-watch-entry.js'), 'utf8');
    expect(entry).toContain('createTwVodIconLookup');
    expect(entry).toContain('twVodIconLookup.request');
    expect(entry).not.toMatch(/fetch\(|XMLHttpRequest|MutationObserver|setInterval|setTimeout/);
    const tw = readFileSync(join(ROOT, '../extension-youtube/src/tw-content-entry.js'), 'utf8');
    expect(tw).toContain('fetchTwUsersFaceBundle');
    expect(tw).toContain('bundle.icons');
    expect(tw).toContain(`const TW_LATE_ICONS_KEY = '${TW_LIVE_ICONS_KEY}';`);
    expect(tw).toMatch(/if \(rememberLiveIcon\(lateIcons, l, url\)\) saveLateIconsSoon\(late \? TW_LATE_SAVE_MS : TW_KEEP_SAVE_MS\)/);
    const manifest = readFileSync(join(ROOT, '../extension/manifest.json'), 'utf8');
    expect(manifest).not.toContain('gql.twitch.tv');
  });
});
