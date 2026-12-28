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

  it('答えが来ないまま待ち続けない(15秒で切る)', async () => {
    await open('/live/event/kouhaku-2026/', 'event/index.html', () => new Promise(() => {}));
    expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });

  it('順位が取れれば、最終の公式更新を出す', async () => {
    await open('/live/event/kouhaku-2026/', 'event/index.html', answer({ ok: true, officialUpdateLabel: '12月28日', columns: [] }));
    expect(document.getElementById('official-meta').textContent).toMatch(/最終の公式更新 12月28日/);
  });
});
