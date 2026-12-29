/** 共有を切ったら残りを送らない。上限のあとは、PC の時計がずれていても翌日に再開する。 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPhoneVoiceSender } from './phoneVoiceSender.js';
import { createLiveEventSender, readLiveEventsPostReply } from './liveEventSender.js';
import { utcDay } from './deviceAuth.js';
const MIN = 60_000;
const flush = () => new Promise((r) => setTimeout(r, 5));
afterEach(() => vi.unstubAllGlobals());

// サーバー: その UTC 日の枠。前日は使い切り、翌日は空き
const serverRefuses = (serverNow, d0) => utcDay(serverNow) === d0;

describe('共有を切ったあと・1日の上限のあと', () => {
  for (const skew of [0, 2 * MIN]) {
    it(`voice: PC の時計が ${skew / MIN} 分進んでいても翌日に再開する`, async () => {
      const mid = Date.UTC(2026, 11, 30);
      let server = mid - 10 * MIN; let posts = 0; let okAfter = 0;
      const s = createPhoneVoiceSender({
        now: () => server + skew, quotaId: () => 'd',
        listStyleIds: async () => [3], loadSettings: async () => ({}),
        synth: async () => new ArrayBuffer(8), encode: async () => new Uint8Array([1]),
        post: async () => { posts++; if (serverRefuses(server, '20261229')) return 'quota'; okAfter++; return true; }
      });
      let no = 1; const rows = [];
      const add = () => rows.push({ no: String(no++), userId: '1', text: 'こんにちは', kind: 'comment', at: server + skew, capturedAt: server + skew });
      for (; server < mid + 6 * 60 * MIN; server += MIN) { add(); await s.tick({ wanted: true, liveId: 'lv1', rows: rows.slice(-20) }); }
      expect(posts).toBeGreaterThan(0);
      expect(okAfter).toBeGreaterThan(0);
    });
    it(`events: PC の時計が ${skew / MIN} 分進んでいても翌日に再開する`, async () => {
      const mid = Date.UTC(2026, 11, 30); let server = mid - 10 * MIN; let ok = 0; let posts = 0;
      const s = createLiveEventSender({ newSendId: () => 'x', quotaId: () => 'd', post: async () => {
        posts++;
        if (serverRefuses(server, '20261229')) return readLiveEventsPostReply({ httpOk: false, json: { ok: false, realtime: false } });
        ok++; return { ok: true, realtime: true };
      } });
      const rows = []; let no = 1;
      const add = () => { rows.push({ no: String(no++), userId: '1', text: 'a' + no, kind: 'comment', at: server }); s.ingest({ liveId: 'lv1', rows: rows.slice(-20) }); };
      await s.tick({ enabled: true, nowMs: server + skew }); add();
      for (; server < mid + 6 * 60 * MIN; server += MIN) { add(); await s.tick({ enabled: true, nowMs: server + skew }); }
      expect(posts).toBeGreaterThan(0);
      expect(ok).toBeGreaterThan(0);
    });
  }

  for (const removable of [true, false]) {
    it(`OFF を書けず、${removable ? '消すことはできる → OFF が残る' : '消すこともできない → 知らせのためにカードを作り直す'}。どちらもサーバーの削除へ進む`, async () => {
      const src = readFileSync('src/extension/status-entry.js', 'utf8');
      const body = src.match(/async function setWebPublishOptIn\(next\) \{[\s\S]*?\n\}/)[0];
      const del = vi.fn(async () => true);
      const fail = async () => { throw new Error('IO error'); };
      const store = { k: true };
      const remove = removable ? async (key) => { delete store[key]; } : fail;
      const { set, state } = new Function('chrome', 'KEY_WEB_PUBLISH_OPT_IN', 'disablePhonePost', 'disableFanLink', 'deleteDeviceOnServer', 'getPublishCredentials', 'getUploadConfig',
        `let _webPublishOptIn = true; let _webPublishOffNotSaved = false; let _lastLivesSig = 'x'; ${body}; return { set: setWebPublishOptIn, state: () => [_webPublishOffNotSaved, _lastLivesSig] };`)(
        { storage: { local: { set: fail, remove } } }, 'k', async () => {}, async () => {}, del, () => ({}), () => ({ appOrigin: 'o' }));
      await set(false);
      expect(del).toHaveBeenCalled();
      expect(state()).toEqual(removable ? [false, 'x'] : [true, '']);
      expect('k' in store).toBe(!removable);
    });
  }

  it('relay: 受け取った2件の1件目の投稿中に OFF なら2件目は流さない', async () => {
    vi.stubGlobal('chrome', {});
    const { startPhonePostRelay } = await import('../extension/phonePostRelay.js');
    let on = true; const posted = [];
    const items = [1, 2].map((i) => ({ id: `abcdefgh1234567${i}`, text: `t${i}`, lv: 'lv123', at: Date.now() }));
    const r = startPhonePostRelay({ isOptedIn: () => on, getCreds: () => ({ mode: 'device', appOrigin: 'https://a', viewToken: 'v', headers: {} }),
      readPostKey: async () => 'k', setTimer: () => {}, post: async (t) => { posted.push(t); on = false; return { ok: true, error: '' }; },
      fetchImpl: async () => ({ ok: true, json: async () => ({ items, active: true }) }) });
    await r.tickNow();
    expect(posted).toEqual(['t1']);
  });

  it('鍵の発行中に OFF → 返事が後から届いても鍵を残さない', async () => {
    vi.resetModules();
    const store = { nls_web_publish_opt_in: true }; let release;
    vi.stubGlobal('chrome', { storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => Object.assign(store, o), remove: async (k) => { delete store[k]; } } } });
    vi.stubGlobal('fetch', async (_u, init) => { if (init.method === 'POST') await new Promise((r) => { release = r; }); return { ok: true, status: 200, json: async () => ({ deviceId: 'd'.repeat(22), writeKey: 'w'.repeat(43), viewToken: 'v'.repeat(32) }) }; });
    const m = await import('../extension/statusDeviceCred.js');
    void m.maybeRegisterDevice({ optedIn: true, uploadCfg: { appOrigin: 'https://a' } });
    await flush();
    store.nls_web_publish_opt_in = false;
    await m.deleteDeviceOnServer('https://a');
    release(); await flush();
    expect(store.nls_status_device_cred_v1).toBeUndefined();
  });

  for (const [name, brokenGet, offDuringSet] of [['鍵を保存している最中に OFF', false, true], ['同意を読めない', true, false]]) {
    it(`${name} → 発行された鍵をサーバーからも消す`, async () => {
      vi.resetModules();
      const store = { nls_web_publish_opt_in: true }; const calls = [];
      let m;
      vi.stubGlobal('chrome', { storage: { local: {
        get: async (k) => { if (brokenGet && k === 'nls_web_publish_opt_in') throw new Error('timeout'); return { [k]: store[k] }; },
        set: async (o) => {
          if (offDuringSet) { store.nls_web_publish_opt_in = false; await m.deleteDeviceOnServer('https://a'); }
          Object.assign(store, o);
        },
        remove: async (k) => { delete store[k]; }
      } } });
      vi.stubGlobal('fetch', async (_u, init) => { calls.push(init.method); return { ok: true, status: 200, json: async () => ({ deviceId: 'd'.repeat(22), writeKey: 'w'.repeat(43), viewToken: 'v'.repeat(32) }) }; });
      m = await import('../extension/statusDeviceCred.js');
      const ask = () => m.maybeRegisterDevice({ optedIn: true, uploadCfg: { appOrigin: 'https://a' } });
      await ask(); await flush();
      expect(calls).toContain('DELETE');
      expect(store.nls_status_device_cred_v1).toBeUndefined();
      expect(m.getPublishCredentials({ appOrigin: 'https://a' })).toBeNull();
      expect(ask()).toBeUndefined();
    });
  }

  /** 本物と同じく、変更を知らせる保存先とサーバー */
  async function shareWorld() {
    vi.resetModules();
    const OPT = 'nls_web_publish_opt_in'; const CRED = 'nls_status_device_cred_v1';
    const store = { [OPT]: true }; const listeners = []; const held = []; const alive = new Set(); let n = 0;
    const put = (k, v) => { if (v === undefined) delete store[k]; else store[k] = v; for (const l of listeners) l({ [k]: { newValue: v } }, 'local'); };
    vi.stubGlobal('chrome', { storage: { onChanged: { addListener: (l) => listeners.push(l) }, local: {
      get: async (k) => ({ [k]: store[k] }), set: async (o) => { for (const k of Object.keys(o)) put(k, o[k]); }, remove: async (k) => put(k, undefined) } } });
    vi.stubGlobal('fetch', async (_u, init) => {
      if (init.method === 'DELETE') { await new Promise((r) => held.push(r)); alive.delete(init.headers['x-device-id']); return { ok: true, status: 200 }; }
      const deviceId = String((n += 1)).padStart(22, 'd'); alive.add(deviceId);
      return { ok: true, status: 200, json: async () => ({ deviceId, writeKey: 'w'.repeat(43), viewToken: 'v'.repeat(32) }) };
    });
    const m = await import('../extension/statusDeviceCred.js');
    m.followPublishSettings({ getDefaultOrigin: () => 'https://a', onOptIn: () => {}, onUploadConfig: () => {} });
    const ask = () => m.maybeRegisterDevice({ optedIn: true, uploadCfg: { appOrigin: 'https://a' } });
    return { m, ask, put, store, held, alive, OPT, CRED };
  }

  it('OFF→ON→OFF→ON と続けて押し、削除が2つ重なっても、新しくもらった鍵は消さない', async () => {
    const w = await shareWorld();
    await w.ask();
    const a = w.m.deleteDeviceOnServer('https://a'); const b = w.m.deleteDeviceOnServer('https://a');
    await flush(); w.held[0](); await a;
    await w.ask();
    const fresh = w.store[w.CRED].deviceId;
    w.held[1](); await b;
    expect(w.store[w.CRED]?.deviceId).toBe(fresh);
    expect([...w.alive]).toEqual([fresh]);
    expect(w.m.getPublishCredentials({ appOrigin: 'https://a' })).not.toBeNull();
  });

  it('鍵の発行中に OFF→ON と押したら、15分待たずに鍵をもらい直す', async () => {
    const w = await shareWorld();
    w.put(w.OPT, false);
    const first = w.ask(); await flush(); // 届いた鍵を消している最中
    w.put(w.OPT, true);
    w.held[0](); await first;
    await w.ask();
    expect(w.store[w.CRED]?.deviceId).toBe([...w.alive][0]);
    expect(w.alive.size).toBe(1);
  });
});
