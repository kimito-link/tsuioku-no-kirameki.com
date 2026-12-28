/** @vitest-environment happy-dom */
/**
 * /live/total/ で「配信者」を別の人に切り替えたとき、前の人の順位表が残っていた。
 *   - 読み込みに失敗すると、選択欄は新しい人・大見出しは「総合ランキング」なのに、
 *     下には「あかねの応援者 ― 今週」の表がそのまま残り、別の人の順位に見えた。
 *   - 失敗しなくても、読み込み中は「読み込み中…」の下に前の人の表が出たままだった。
 *   本物の live/total/index.html と本物の live-total-entry.js を読み、/api/live-ranking と同じ形の応答で確かめる。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PAGE = readFileSync(join(__dirname, '../../tsuioku-no-kirameki/live/total/index.html'), 'utf8');
const BODY = (PAGE.match(/<body>([\s\S]*)<\/body>/) || ['', ''])[1].replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');
const NOW = Date.now();

/** @param {[string, string, number][]} rows */
function board(rows) {
  const r = rows.map(([uid, name, value], i) => ({ rank: i + 1, uid, name, value }));
  return { key: 'all', people: r.length, rows: r };
}
/** @param {string} id @param {string} name @param {string} fan */
function streamerTotal(id, name, fan) {
  const one = { week: { ...board([['31', fan, 700]]), key: '2026-12-21' }, month: { ...board([['31', fan, 700]]), key: '2026-12' }, all: board([['31', fan, 700]]) };
  const empty = { week: { ...board([]), key: '2026-12-21' }, month: { ...board([]), key: '2026-12' }, all: board([]) };
  return { ok: true, streamer: { id, name, icon: '' }, since: NOW - 3 * 86400000, at: NOW, boards: { gift: one, ad: empty, comment: empty } };
}
const LIST = { ok: true, streamers: [{ id: '91000001', name: '配信者あかね' }, { id: '91000002', name: '配信者そら' }, { id: '91000003', name: '配信者ゆき' }] };
const BY_STREAMER = {
  91000001: streamerTotal('91000001', '配信者あかね', 'あかね推し'),
  91000002: streamerTotal('91000002', '配信者そら', 'そら推し'),
  91000003: streamerTotal('91000003', '配信者ゆき', 'ゆき推し')
};

/**
 * 配信者ごとに、どう返すかを決められる fetch。
 * @param {Record<string, 'ok'|'fail'|'http500'|'hold'>} how 書いていない人は 'ok'
 */
function stubFetch(how) {
  /** @type {Record<string, { ok: () => void, fail: () => void }>} */
  const held = {};
  vi.stubGlobal('fetch', vi.fn(async (/** @type {string} */ url) => {
    const u = new URL(String(url), 'https://tsuioku-no-kirameki.com');
    if (u.searchParams.get('streamers') === '1') return { ok: true, status: 200, json: async () => LIST };
    const sid = String(u.searchParams.get('streamer') || '');
    const mode = how[sid] || 'ok';
    if (mode === 'fail') throw new TypeError('Failed to fetch');
    if (mode === 'http500') return { ok: false, status: 500, json: async () => ({ ok: false }) };
    if (mode === 'hold') {
      await new Promise((ok, ng) => { held[sid] = { ok: () => ok(undefined), fail: () => ng(new TypeError('Failed to fetch')) }; });
    }
    const body = /** @type {any} */ (BY_STREAMER)[sid];
    return { ok: true, status: 200, json: async () => body };
  }));
  return held;
}

/** あかねの順位が出るまで開く。 @returns {Promise<HTMLSelectElement>} */
async function openAkane() {
  vi.resetModules();
  document.body.innerHTML = BODY;
  history.replaceState(null, '', '/live/total/?streamer=91000001');
  await import('./live-total-entry.js');
  const sel = /** @type {HTMLSelectElement} */ (document.getElementById('streamer'));
  await vi.waitFor(() => {
    expect(root().textContent).toContain('あかね推し');
    expect(sel.options.length).toBe(4);
  }, { timeout: 3000 });
  return sel;
}

const root = () => /** @type {HTMLElement} */ (document.getElementById('total-root'));
const meta = () => String(document.getElementById('meta')?.textContent || '');
const heading = () => String(document.querySelector('h1')?.firstChild?.nodeValue || '');

/** @param {HTMLSelectElement} sel @param {string} id */
function pick(sel, id) {
  sel.value = id;
  sel.dispatchEvent(new Event('change'));
}
const tick = (ms = 30) => new Promise((ok) => setTimeout(ok, ms));

afterEach(() => { vi.unstubAllGlobals(); });

describe('総合ランキング: 配信者を切り替えたら、前の人の順位表を残さない', () => {
  it('切り替えた先の読み込みに失敗すると、前の人の表は消えて「読み込めませんでした」だけが出る', async () => {
    stubFetch({ 91000002: 'fail' });
    const sel = await openAkane();
    pick(sel, '91000002');
    await vi.waitFor(() => expect(meta()).toBe('読み込めませんでした。少し待ってから開き直してください。'));
    expect(sel.value).toBe('91000002');
    expect(heading()).toBe('総合ランキング');
    expect(root().textContent).not.toContain('あかね');
    expect(root().innerHTML).toBe('');
  });

  it('HTTP 500 でも同じく、前の人の表は残らない', async () => {
    stubFetch({ 91000002: 'http500' });
    const sel = await openAkane();
    pick(sel, '91000002');
    await vi.waitFor(() => expect(meta()).toBe('読み込めませんでした。少し待ってから開き直してください。'));
    expect(root().textContent).not.toContain('あかね推し');
  });

  it('読み込み中は「読み込み中…」だけで、前の人の表は出ていない。届いたら新しい人の表になる', async () => {
    const held = stubFetch({ 91000002: 'hold' });
    const sel = await openAkane();
    const akaneHtml = root().innerHTML;
    pick(sel, '91000002');
    await tick();
    expect(meta()).toBe('読み込み中…');
    expect(root().textContent).not.toContain('あかね');
    expect(root().innerHTML).toBe('');
    held['91000002'].ok();
    await vi.waitFor(() => expect(root().textContent).toContain('そら推し'));
    expect(document.querySelector('.total-head')?.textContent).toContain('配信者そらの応援者');
    expect(heading()).toBe('配信者そらの応援者ランキング');
    // 戻せば、最初と同じ表(描き方は変えていない)。
    pick(sel, '91000001');
    await vi.waitFor(() => expect(root().textContent).toContain('あかね推し'));
    expect(root().innerHTML).toBe(akaneHtml);
  });

  it('遅れて失敗した古い読み込みが、あとから選んだ人の表を消さない', async () => {
    const held = stubFetch({ 91000002: 'hold' });
    const sel = await openAkane();
    pick(sel, '91000002');
    await tick();
    pick(sel, '91000003');
    await vi.waitFor(() => expect(root().textContent).toContain('ゆき推し'));
    held['91000002'].fail();
    await tick();
    expect(root().textContent).toContain('ゆき推し');
    expect(meta()).toContain('から数えています');
    expect(heading()).toBe('配信者ゆきの応援者ランキング');
  });
});
