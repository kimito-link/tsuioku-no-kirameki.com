/** @vitest-environment happy-dom */
/**
 * /live/total/?streamer=<ID> を、配信者の一覧(最近見た200人)に居ない人の URL で開くと、
 *   見出しは「そらの歌枠の応援者」なのに、配信者の選択欄は「ID 91000003」のままだった。
 *   X でシェアされた URL は、何日か経つとその配信者が一覧から外れて、開いた人の多くがこれを見る。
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
/** @param {string} id @param {string} name */
function streamerTotal(id, name) {
  const one = { week: { ...board([['31', '推しの人', 700]]), key: '2026-12-21' }, month: { ...board([['31', '推しの人', 700]]), key: '2026-12' }, all: board([['31', '推しの人', 700]]) };
  const empty = { week: { ...board([]), key: '2026-12-21' }, month: { ...board([]), key: '2026-12' }, all: board([]) };
  return { ok: true, streamer: { id, name, icon: '' }, since: NOW - 3 * 86400000, at: NOW, boards: { gift: one, ad: empty, comment: empty } };
}
const LIST = { ok: true, streamers: [{ id: '91000001', name: '配信者あかね' }, { id: '91000002', name: '配信者みどり' }] };

/** 応答を返す順番を決められる fetch。 @param {Record<string, any>} byStreamer @param {'list-first'|'total-first'} order */
function stubFetch(byStreamer, order) {
  /** @type {() => void} */
  let releaseLater = () => {};
  const later = new Promise((ok) => { releaseLater = () => ok(undefined); });
  vi.stubGlobal('fetch', vi.fn(async (/** @type {string} */ url) => {
    const u = new URL(String(url), 'https://tsuioku-no-kirameki.com');
    const isList = u.searchParams.get('streamers') === '1';
    const waitsForOther = order === 'list-first' ? !isList : isList;
    if (waitsForOther) await later; else setTimeout(releaseLater, 30);
    const sid = u.searchParams.get('streamer');
    const body = isList ? LIST : byStreamer[String(sid)];
    return body
      ? { ok: true, status: 200, json: async () => body }
      : { ok: false, status: 404, json: async () => ({ ok: false }) };
  }));
}

/** @param {string} query @returns {Promise<HTMLSelectElement>} */
async function openPage(query) {
  vi.resetModules();
  document.body.innerHTML = BODY;
  history.replaceState(null, '', `/live/total/${query}`);
  await import('./live-total-entry.js');
  const sel = /** @type {HTMLSelectElement} */ (document.getElementById('streamer'));
  await vi.waitFor(() => {
    expect(document.getElementById('total-root')?.textContent).toContain('推しの人');
    expect(sel.options.length).toBeGreaterThan(1);
  }, { timeout: 3000 });
  await new Promise((ok) => setTimeout(ok, 50));
  return sel;
}

/** @param {HTMLSelectElement} sel */
const selectedText = (sel) => String(sel.options[sel.selectedIndex]?.textContent || '');

afterEach(() => { vi.unstubAllGlobals(); });

describe('総合ランキング: 一覧に居ない配信者の URL で開いても、選択欄にその人の名前が出る', () => {
  it('配信者の一覧が順位より後に届いても、選ばれた欄は「ID …」ではなく名前', async () => {
    stubFetch({ 91000003: streamerTotal('91000003', 'そらの歌枠🎤') }, 'total-first');
    const sel = await openPage('?streamer=91000003');
    expect(sel.value).toBe('91000003');
    expect(document.querySelector('.total-head')?.textContent).toContain('そらの歌枠🎤の応援者');
    expect(selectedText(sel)).toBe('そらの歌枠🎤');
  });

  it('配信者の一覧が順位より先に届いても、順位が届いたら名前に変わる', async () => {
    stubFetch({ 91000003: streamerTotal('91000003', 'そらの歌枠🎤') }, 'list-first');
    const sel = await openPage('?streamer=91000003');
    expect(sel.value).toBe('91000003');
    expect(selectedText(sel)).toBe('そらの歌枠🎤');
  });

  it('名前が届かなかった配信者は、今までどおり「ID …」', async () => {
    stubFetch({ 91000003: streamerTotal('91000003', '') }, 'total-first');
    const sel = await openPage('?streamer=91000003');
    expect(selectedText(sel)).toBe('ID 91000003');
  });

  it('一覧に居る配信者は、一覧の名前のまま(選択肢は増えない)', async () => {
    stubFetch({ 91000001: streamerTotal('91000001', '配信者あかね') }, 'total-first');
    const sel = await openPage('?streamer=91000001');
    expect(selectedText(sel)).toBe('配信者あかね');
    expect([...sel.options].map((o) => o.textContent)).toEqual(['全体（集めた配信の合計）', '配信者あかね', '配信者みどり']);
  });
});
