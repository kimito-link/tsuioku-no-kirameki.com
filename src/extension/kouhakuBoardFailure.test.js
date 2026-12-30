// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

// 順位を取れないとき、本文だけ「いまは順位を表示できません」に変わり、見出しの下は「読み込み中…」のまま残っていた。
const script = readFileSync('tsuioku-no-kirameki/assets/js/kouhaku-board.js', 'utf8');

async function open(path, page, fetchImpl) {
  window.happyDOM.setURL(`https://example.invalid${path}`);
  const html = readFileSync(`tsuioku-no-kirameki/live/${page}`, 'utf8');
  document.body.innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('</body>')).replace(/<script[\s\S]*?<\/script>/g, '');
  vi.stubGlobal('fetch', vi.fn(fetchImpl));
  new Function(script)();
  await new Promise((r) => setTimeout(r, 0));
  return document.body.textContent;
}
const answer = (body) => async () => ({ json: async () => body });

describe('イベントの順位を出せないとき、「読み込み中」を残さない', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  const cases = [
    ['サーバーが失敗を返す', answer({ ok: false, error: 'unavailable' }), /いまは順位を表示できません/],
    ['通信できない', async () => { throw new TypeError('Failed to fetch'); }, /いまは順位を表示できません/]
  ];
  for (const [name, fetchImpl, want] of cases) {
    for (const [path, page] of [['/live/event/kouhaku-2026/', 'event/index.html'], ['/live/event/kouhaku-2026/u/1/', 'event/u/index.html'], ['/live/', 'index.html']]) {
      it(`${name}: ${path}`, async () => {
        await open(path, page, fetchImpl);
        expect(document.getElementById('kouhaku-root').textContent).toMatch(want);
        expect(document.getElementById('official-meta')?.textContent ?? '').not.toMatch(/読み込み中/);
      });
    }
  }

  it('順位表に載っていない人', async () => {
    await open('/live/event/kouhaku-2026/u/1/', 'event/u/index.html', answer({ ok: true, found: false }));
    expect(document.getElementById('kouhaku-root').textContent).toMatch(/載っていません/);
    expect(document.getElementById('official-meta')).toBeNull();
  });

  it('無いイベント', async () => {
    await open('/live/event/no-such/', 'event/index.html', answer({ ok: false, error: 'unknown-event' }));
    expect(document.getElementById('kouhaku-root').textContent).toBe('このイベントはありません。');
  });

  it('いまの順位表に居ない人は、最後に載った回の順位だと書く', async () => {
    const entry = { userId: '1', displayName: 'A', teamLabel: '紅組', rank: 3, scoreLabel: '1 pt', gapLabel: '', deltaLabel: '' };
    const show = (inLatest) => open('/live/event/kouhaku-2026/u/1/', 'event/u/index.html', answer({ ok: true, found: true, inLatest, entry }));
    expect(await show(false)).toMatch(/最後に載った回の順位です/);
    expect(await show(true)).not.toMatch(/最後に載った回/);
  });

  it('検索向けの正しい URL は、開いているイベントと人のページを指す', async () => {
    for (const [path, page] of [['/live/event/kouhaku-2026/', 'event/index.html'], ['/live/event/kouhaku-2026/u/1/', 'event/u/index.html']]) {
      expect(readFileSync(`tsuioku-no-kirameki/live/${page}`, 'utf8')).not.toMatch(/rel="canonical"|og:url/);
      document.head.innerHTML = '';
      await open(path, page, answer({ ok: false }));
      expect([...document.querySelectorAll('link[rel=canonical]')].map((l) => l.href)).toEqual([`https://tsuioku-no-kirameki.com${path}`]);
    }
  });

  it('答えが来ないまま待ち続けない(15秒で切る)', async () => {
    await open('/live/event/kouhaku-2026/', 'event/index.html', () => new Promise(() => {}));
    expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('順位が取れれば、最終の公式更新を出す', async () => {
    await open('/live/event/kouhaku-2026/', 'event/index.html', answer({ ok: true, officialUpdateLabel: '12月28日', columns: [] }));
    expect(document.getElementById('official-meta').textContent).toMatch(/最終の公式更新 12月28日/);
  });
});
