/** @vitest-environment happy-dom */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { anonymousDisplayLabel } from '../lib/nicoUserPage.js';
import {
  nativeHttpOf,
  bytesFromNativeData,
  nativeFetchBytes,
  startDirectComments,
  runDirectComments,
  mountDirectComments,
  giftItem,
  createDirectGiftIntake, directGiftLister,
  directGiftKey,
  commentItem,
  freshDirectRows,
  createScreenHold,
  DIRECT_RETRY_DELAYS_MS
} from './liveDirectComments.js';

const nativeCap = (http, { native = true, available = true } = {}) => ({
  isNativePlatform: () => native,
  isPluginAvailable: (n) => (n === 'CapacitorHttp' ? available : false),
  Plugins: { CapacitorHttp: http }
});

describe('nativeHttpOf', () => {
  const http = { get: async () => ({}) };
  it('アプリの中で CapacitorHttp があるときだけ返す', () => {
    expect(nativeHttpOf(nativeCap(http))).toBe(http);
    expect(nativeHttpOf(nativeCap(http, { native: false }))).toBeNull(); // ブラウザ
    expect(nativeHttpOf(nativeCap(http, { available: false }))).toBeNull(); // 古いアプリ
    expect(nativeHttpOf(undefined)).toBeNull();
  });
});

describe('bytesFromNativeData', () => {
  it('base64 の文字列も ArrayBuffer も同じバイト列にする', () => {
    expect([...bytesFromNativeData(btoa('\x01\x02\xff'))]).toEqual([1, 2, 255]);
    expect([...bytesFromNativeData(new Uint8Array([3, 4]).buffer)]).toEqual([3, 4]);
    expect(bytesFromNativeData('###壊れた###').length).toBe(0);
    expect(bytesFromNativeData(null).length).toBe(0);
  });
});

describe('nativeFetchBytes', () => {
  it('arraybuffer で取りに行き、状態とバイト列を返す', async () => {
    const seen = [];
    const http = { get: async (o) => { seen.push(o); return { status: 200, data: btoa('ab') }; } };
    const r = await nativeFetchBytes(http)('https://mpn.example/x');
    expect(r.status).toBe(200);
    expect([...r.bytes]).toEqual([97, 98]);
    expect(seen[0]).toMatchObject({ url: 'https://mpn.example/x', responseType: 'arraybuffer' });
    expect(seen[0].readTimeout).toBeGreaterThanOrEqual(20_000); // view は次の区切りまで待って返る
  });
});

/** watch ページの HTML(embedded-data に視聴の接続先が入っている形)。 */
const watchHtml = (wsUrl) => {
  const props = JSON.stringify({ site: { relive: { webSocketUrl: wsUrl } } }).replace(/"/g, '&quot;');
  return `<script id="embedded-data" data-props="${props}"></script>`;
};

/** 握手で messageServer を返す偽 WebSocket。 */
const fakeWs = (viewUri) =>
  class {
    constructor() {
      this.l = { open: [], message: [], error: [], close: [] };
      queueMicrotask(() => {
        this.l.open.forEach((f) => f());
        this.l.message.forEach((f) => f({ data: JSON.stringify({ type: 'messageServer', data: { viewUri } }) }));
      });
    }
    addEventListener(t, f) { this.l[t].push(f); }
    send() {}
    close() {}
  };

/** 終わった配信の watch ページ(番組の情報はあるが、視聴の接続先が無い)。 */
const ENDED_HTML = watchHtml('');

describe('startDirectComments', () => {
  it('終わった配信(接続先が無い)は ended にして、ニコニコの view を叩かない', async () => {
    const urls = [];
    const http = { get: async (o) => { urls.push(o.url); return { status: 200, data: ENDED_HTML }; } };
    const states = [];
    await startDirectComments({ lv: 'lv1234567', http, signal: new AbortController().signal, onComments: () => {}, onState: (s) => states.push(s) });
    expect(states).toEqual(['connecting', 'ended']);
    expect(urls).toEqual(['https://live.nicovideo.jp/watch/lv1234567']);
  });

  it.each([
    [405, '<html>Human Verification</html>', 'failed'],
    [503, '', 'failed'],
    [200, '<html></html>', 'failed'],
    [404, '<html></html>', 'ended']
  ])('ページが読めないとき(%i)は、終わった配信と決めつけない', async (status, data, last) => {
    const states = [];
    await startDirectComments({ lv: 'lv1234567', http: { get: async () => ({ status, data }) }, signal: new AbortController().signal, onComments: () => {}, onState: (s) => states.push(s) });
    expect(states).toEqual(['connecting', last]);
  });

  it('watch ページは PC の名乗りで取る(Android の名乗りだとスマホ版へ飛ばされ接続先が無い)', async () => {
    const seen = [];
    const http = { get: async (o) => { seen.push(o); return { status: 200, data: '<html></html>' }; } };
    await startDirectComments({ lv: 'lv1234567', http, signal: new AbortController().signal, onComments: () => {}, onState: () => {} });
    expect(seen[0].headers['User-Agent']).toMatch(/Windows NT/);
    expect(seen[0].headers['User-Agent']).not.toMatch(/Mobile|Android|iPhone/);
  });

  it('握手できたら live になり、止めると view を叩くのをやめる', async () => {
    const ac = new AbortController();
    const states = [];
    let views = 0;
    const http = {
      get: async (o) => {
        if (o.url.includes('/watch/')) return { status: 200, data: watchHtml('wss://secret/ws') };
        views += 1;
        ac.abort();
        return { status: 200, data: '' };
      }
    };
    await startDirectComments({
      lv: 'lv1234567', http, signal: ac.signal, onComments: () => {}, onState: (s) => states.push(s),
      WebSocketImpl: fakeWs('https://mpn.example/api/view/v4/a')
    });
    expect(states).toEqual(['connecting', 'live']);
    expect(views).toBe(1);
  });
});

describe('runDirectComments(切れたらつなぎ直す)', () => {
  it('握手に失敗したら間を空けてつなぎ直し、使い切ったら failed で止まる', async () => {
    const states = [];
    const waits = [];
    let watches = 0;
    const http = { get: async () => { watches += 1; return { status: 200, data: watchHtml('wss://secret/ws') }; } };
    const failingWs = class {
      constructor() { this.l = { open: [], message: [], error: [], close: [] }; queueMicrotask(() => this.l.error.forEach((f) => f())); }
      addEventListener(t, f) { this.l[t].push(f); }
      send() {}
      close() {}
    };
    await runDirectComments({
      lv: 'lv1234567', http, signal: new AbortController().signal, onComments: () => {},
      onState: (s) => states.push(s), WebSocketImpl: failingWs,
      sleep: async (ms) => { waits.push(ms); }
    });
    expect(waits).toEqual([...DIRECT_RETRY_DELAYS_MS]);
    expect(watches).toBe(DIRECT_RETRY_DELAYS_MS.length + 1);
    expect(states.filter((s) => s === 'retrying')).toHaveLength(DIRECT_RETRY_DELAYS_MS.length);
    expect(states.at(-1)).toBe('failed');
  });

  it('配信が終わっていたら(ended)つなぎ直さない', async () => {
    const states = [];
    const http = { get: async () => ({ status: 200, data: ENDED_HTML }) };
    await runDirectComments({ lv: 'lv1234567', http, signal: new AbortController().signal, onComments: () => {}, onState: (s) => states.push(s), sleep: async () => { throw new Error('待たない'); } });
    expect(states).toEqual(['connecting', 'ended']);
  });

  it('止めたら(abort)待っている途中でも終わる', async () => {
    const ac = new AbortController();
    const states = [];
    const http = { get: async () => { throw new Error('圏外'); } };
    await runDirectComments({
      lv: 'lv1234567', http, signal: ac.signal, onComments: () => {}, onState: (s) => states.push(s),
      sleep: async () => { ac.abort(); }
    });
    expect(states).toEqual(['connecting', 'retrying']);
  });
});

describe('mountDirectComments', () => {
  it('アプリの外(LP の /live/・ブラウザ)では何も出さない', () => {
    document.body.innerHTML = '<main id="list"></main>';
    const ok = mountDirectComments({ lv: 'lv1234567', mountBefore: document.getElementById('list'), cap: undefined });
    expect(ok).toBeNull();
    expect(document.querySelector('.direct-comments')).toBeNull();
  });

  it('アプリの中で ?lv= があるときだけ「💬 コメントを流す」を出す', () => {
    document.body.innerHTML = '<main id="list"></main>';
    const cap = nativeCap({ get: async () => ({ status: 200, data: '' }) });
    expect(mountDirectComments({ lv: '', mountBefore: document.getElementById('list'), cap })).toBeNull();
    expect(mountDirectComments({ lv: 'lv1234567', mountBefore: document.getElementById('list'), cap })).toBeTruthy();
    expect(document.querySelector('[data-direct-toggle]')?.textContent).toContain('コメントを流す');
  });
});

describe('v0.1.1910: 拡張なしの形でも 🚩 で隠せる', () => {
  const src = readFileSync('src/extension/liveDirectComments.js', 'utf8');
  it('アプリの中では「💬 コメントを流す」の横に 🚩 を出す', () => {
    document.body.innerHTML = '<main id="list"></main>';
    const cap = nativeCap({ get: async () => ({ status: 200, data: '' }) });
    mountDirectComments({ lv: 'lv1234567', mountBefore: document.getElementById('list'), cap });
    expect(document.querySelector('[data-direct-block]')?.textContent).toBe('🚩');
  });
  it('★隠した人は並べないし読まない(並べる前・読み上げに渡す前に抜く)', () => {
    expect(src).toContain('const rows = dropBlockedRows(freshDirectRows(all, seenComments, directCommentKey), readBlocklist());');
    expect(src).toMatch(/dropBlockedRows[\s\S]*if \(voice\) voice\.onRows\(rows\);/);
  });
});

describe('giftItem', () => {
  it('名前・アイテム・ポイントを出し、名前は文字として扱う(タグにしない)', () => {
    const li = giftItem({ name: '<b>x</b>', itemName: 'きらきら', point: 500 });
    expect(li.className).toBe('direct-gift');
    expect(li.textContent).toBe('🎁 <b>x</b> さんが きらきら(500pt)');
    expect(li.querySelector('b')).toBeNull();
    expect(giftItem({ name: '', itemName: '', point: null }).textContent).toBe('🎁 匿名 さんが ギフト');
  });
});

describe('#1334 directGiftLister(live-ranking の「💬 コメントを流す」のギフト行)', () => {
  const src = readFileSync('src/extension/liveDirectComments.js', 'utf8');
  const T = 1_765_700_000_000;
  const itemless = (at, id) => ({ name: '暇人', itemName: '', point: 600, atMs: at, userId: '98765', messageId: id });
  const full = (at, id) => ({ name: '暇人', itemName: 'ホホジロザメ', itemId: 'shark', point: 600, atMs: at, userId: '98765', messageId: id });
  const texts = (list) => Array.from(list.children).map((li) => li.textContent);

  it('★1回の投げの2件(アイテム無し→+50/130/152/217ms でアイテム付き)は、同じ束でも別の束でも1行', () => {
    for (const gap of [50, 130, 152, 217]) {
      for (const batches of [[[itemless(T, 'A'), full(T + gap, 'B')]], [[full(T + gap, 'B'), itemless(T, 'A')]], [[itemless(T, 'A')], [full(T + gap, 'B')]], [[full(T + gap, 'B')], [itemless(T, 'A')]]]) {
        const list = document.createElement('ol');
        const onGifts = directGiftLister(list);
        for (const b of batches) onGifts(b);
        expect(texts(list)).toEqual(['🎁 暇人 さんが ホホジロザメ(600pt)']);
      }
    }
  });

  it('先に出した「ギフト」の行は、片割れが来たらその場で置き換える(並びは動かない)', () => {
    const list = document.createElement('ol');
    const onGifts = directGiftLister(list);
    onGifts([itemless(T, 'A')]);
    onGifts([{ name: '別の人', itemName: 'はなまる', point: 100, atMs: T + 100, userId: '1', messageId: 'C' }]);
    expect(texts(list)).toEqual(['🎁 別の人 さんが はなまる(100pt)', '🎁 暇人 さんが ギフト(600pt)']);
    onGifts([full(T + 152, 'B')]);
    expect(texts(list)).toEqual(['🎁 別の人 さんが はなまる(100pt)', '🎁 暇人 さんが ホホジロザメ(600pt)']);
  });

  it('本当に2回(3秒あけて)なら2行・同じ1件が2回届いても1行・アイテム無ししか来なくても1行', () => {
    const list = document.createElement('ol');
    const onGifts = directGiftLister(list);
    onGifts([itemless(T, 'A'), full(T + 130, 'B'), itemless(T + 3000, 'C'), full(T + 3217, 'D')]);
    onGifts([full(T + 130, 'B')]);
    expect(list.children).toHaveLength(2);
    const list2 = document.createElement('ol');
    directGiftLister(list2)([{ name: '', itemName: '', point: 500, atMs: T, messageId: 'Z' }]);
    expect(texts(list2)).toEqual(['🎁 匿名 さんが ギフト(500pt)']);
  });

  it('★開く前の分と今の分にまたがった2件も1回。ID の無い別人の同額ギフトは、まとめない', () => {
    const take = createDirectGiftIntake();
    expect(take([itemless(T, 'A')]).add).toHaveLength(1);
    const added = [];
    directGiftLister(document.createElement('ol'), (rows) => added.push(...rows), take)([full(T + 152, 'B')]);
    expect(added).toEqual([]);
    const nameless = (name, itemName, id) => ({ name, itemName, point: 100, atMs: T, messageId: id });
    expect(createDirectGiftIntake()([nameless('春', '', 'C'), nameless('夏', '花束', 'D')]).add).toHaveLength(2);
  });

  it('目印はメッセージ番号(無ければ時刻・送り主・アイテム・pt)', () => {
    expect(directGiftKey(full(T, 'B'))).toBe('m:B');
    expect(directGiftKey({ name: 'x', itemName: 'y', point: 1, atMs: 5 })).toBe('5|x|y|1');
  });

  it('★配線: 欄のギフトは directGiftLister を通り、それは共有の決まり(giftItemlessCollapse)を使う', () => {
    expect(src).toContain("import { emptyDirectGiftState, takeDirectGiftRows } from '../lib/giftItemlessCollapse.js';");
    expect(src).toContain('const onGifts = directGiftLister(listEl, ');
    expect(src).toMatch(/runDirectComments\(\{[^}]*onGifts/);
    expect(src).toMatch(/export function createDirectGiftIntake[\s\S]*takeDirectGiftRows\(/);
    expect(src).toContain('takeGifts(past.gifts)');
    const lib = readFileSync('src/lib/giftItemlessCollapse.js', 'utf8');
    expect(lib).toMatch(/import \{[^}]*\bisItemlessGiftTwin\b[^}]*\} from '\.\/giftEventStore\.js'/);
    // live-ranking のページはこの欄を出す(拡張なしの形のギフトはここだけ)。
    const entry = readFileSync('src/extension/live-ranking-entry.js', 'utf8');
    expect(entry).toMatch(/import \{ mountDirectComments\b.*from '\.\/liveDirectComments\.js';/);
  });
});

describe('#1334 配線: live-ranking の欄を実際に動かすと、1回の投げは1行', () => {
  // 公開の型(n-air-app/nicolive-comment-protobuf)どおりの最小の模型。
  const ev = (v) => { const b = []; while (v > 0x7f) { b.push((v & 0x7f) | 0x80); v = Math.floor(v / 128); } b.push(v); return b; };
  const ld = (f, p) => [...ev((f << 3) | 2), ...ev(p.length), ...p];
  const vi = (f, v) => [...ev(f << 3), ...ev(v)];
  const st = (f, x) => ld(f, [...new TextEncoder().encode(x)]);
  const frame = (p) => [...ev(p.length), ...p];
  const ts = (ms) => [...vi(1, Math.floor(ms / 1000)), ...vi(2, (ms % 1000) * 1e6)];
  const gift = ({ id, atMs, itemId, itemName }) =>
    frame([...ld(1, [...st(1, id), ...ld(2, ts(atMs))]), ...ld(2, ld(8, [...(itemId ? st(1, itemId) : []), ...vi(2, 98765), ...st(3, '暇人'), ...vi(4, 600), ...(itemName ? st(6, itemName) : [])]))]);
  const b64 = (arr) => btoa(String.fromCharCode(...arr));
  const SEG = 'https://mpn.live.nicovideo.jp/data/segment/v4/s1';
  const T = 1_765_700_000_000;

  it('アイテム無し→+152ms でアイテム付き、の生の2件が「暇人 さんが ホホジロザメ(600pt)」1行になる', async () => {
    document.body.innerHTML = '<main id="list"></main>';
    const prevWs = globalThis.WebSocket;
    globalThis.WebSocket = fakeWs('https://mpn.live.nicovideo.jp/api/view/v4/a');
    let views = 0;
    let toggle = null;
    const http = {
      get: async (o) => {
        if (o.url.includes('/watch/')) return { status: 200, data: watchHtml('wss://secret/ws') };
        if (o.url === SEG) {
          return { status: 200, data: b64([...gift({ id: 'M1', atMs: T }), ...gift({ id: 'M2', atMs: T + 152, itemId: 'shark', itemName: 'ホホジロザメ' })]) };
        }
        views += 1;
        if (views === 1) {
          const seg = ld(1, [...ld(1, ts(T)), ...ld(2, ts(T + 16_000)), ...st(3, SEG)]);
          return { status: 200, data: b64([...frame(seg), ...frame(ld(4, vi(1, Math.floor(T / 1000) + 16)))]) };
        }
        await new Promise((r) => setTimeout(r, 0));
        toggle.click(); // 止める
        return { status: 200, data: '' };
      }
    };
    try {
      mountDirectComments({ lv: 'lv1234567', mountBefore: document.getElementById('list'), cap: nativeCap(http) });
      toggle = document.querySelector('[data-direct-toggle]');
      toggle.click();
      for (let i = 0; i < 50 && views < 2; i++) await new Promise((r) => setTimeout(r, 0));
      await new Promise((r) => setTimeout(r, 0));
      const rows = Array.from(document.querySelectorAll('.direct-list .direct-gift')).map((li) => li.textContent);
      expect(rows).toEqual(['🎁 暇人 さんが ホホジロザメ(600pt)']);
    } finally {
      globalThis.WebSocket = prevWs;
    }
  });
});

describe('commentItem(サムネ・ID・名前・リンクをそろえる)', () => {
  it('数値 ID は CDN のアイコンと本人ページへのリンク。404 ならゆっくり顔に替える', () => {
    const li = commentItem({ text: '<i>こん</i>', name: 'りんく', userId: '143172392' });
    const img = li.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/s/14317/143172392.jpg');
    expect(li.querySelector('a')?.getAttribute('href')).toBe('https://www.nicovideo.jp/user/143172392');
    expect(li.querySelector('i')).toBeNull();
    img?.dispatchEvent(new Event('error'));
    expect(img?.getAttribute('src')).toMatch(/^data:image\/svg/);
  });

  it('匿名はその人ごとのゆっくり顔で、リンクは付けない', () => {
    const a = commentItem({ text: 'x', name: '', userId: 'a:abcdefgh' });
    const b = commentItem({ text: 'x', name: '', userId: 'a:zzzzzzzz' });
    expect(a.querySelector('img')?.getAttribute('src')).toMatch(/^data:image\/svg/);
    expect(a.querySelector('img')?.getAttribute('src')).not.toBe(b.querySelector('img')?.getAttribute('src'));
    expect(a.querySelector('a')).toBeNull();
    // 2026-12-05: 名前の無い匿名は会場・コメビュと同じ「匿名NNN」(人ごとに一定の番号)。
    expect(a.querySelector('.direct-name')?.textContent).toBe(anonymousDisplayLabel('a:abcdefgh'));
    expect(a.querySelector('.direct-name')?.textContent).toMatch(/^匿名\d+$/);
    expect(commentItem({ text: 'y', name: '', userId: 'a:abcdefgh' }).querySelector('.direct-name')?.textContent)
      .toBe(a.querySelector('.direct-name')?.textContent);
  });
});

describe('freshDirectRows(つなぎ直しで同じコメントを二重に並べない)', () => {
  it('一度通した番号は次から落とし、番号が空の行は通す', () => {
    const seen = new Set();
    const key = (r) => r.no;
    expect(freshDirectRows([{ no: '1' }, { no: '2' }], seen, key).map((r) => r.no)).toEqual(['1', '2']);
    expect(freshDirectRows([{ no: '2' }, { no: '3' }, { no: '' }], seen, key).map((r) => r.no)).toEqual(['3', '']);
  });

  it('覚える件数には上限がある', () => {
    const seen = new Set();
    freshDirectRows(Array.from({ length: 3100 }, (_, i) => ({ no: String(i) })), seen, (r) => r.no);
    expect(seen.size).toBe(3000);
  });
});

describe('createScreenHold(流している間は画面を消さない)', () => {
  const fakeNav = () => {
    const locks = [];
    return {
      locks,
      nav: {
        wakeLock: {
          request: async () => {
            const l = { released: false, on: [], addEventListener(t, f) { this.on.push(f); }, async release() { this.released = true; } };
            locks.push(l);
            return l;
          }
        }
      }
    };
  };

  it('つけたら取り、止めたら手放す。OS が手放したら見える状態に戻ったとき取り直す', async () => {
    const { nav, locks } = fakeNav();
    const doc = { visibilityState: 'visible', l: [], addEventListener(t, f) { this.l.push(f); } };
    const h = createScreenHold({ nav, doc });
    await h.set(true);
    expect(h.held()).toBe(true);
    locks[0].on.forEach((f) => f()); // 画面ロックで OS が手放した
    expect(h.held()).toBe(false);
    doc.l.forEach((f) => f());
    await Promise.resolve();
    await Promise.resolve();
    expect(locks).toHaveLength(2);
    await h.set(false);
    expect(locks[1].released).toBe(true);
    expect(h.held()).toBe(false);
  });

  it('使えない端末では何もしない', async () => {
    const h = createScreenHold({ nav: {}, doc: undefined });
    await h.set(true);
    expect(h.held()).toBe(false);
  });
});
