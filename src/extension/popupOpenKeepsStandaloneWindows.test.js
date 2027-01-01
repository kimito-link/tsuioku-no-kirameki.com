import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 裏方の窓の掃除(extension/background.js)を、そのまま切り出して動かす。
const src = readFileSync('extension/background.js', 'utf8');
function cut(name) {
  const start = src.indexOf(`async function ${name}(`);
  if (start < 0) throw new Error(`no ${name}`);
  return src.slice(start, src.indexOf('\n}\n', start) + 3);
}
const ID = 'abcdefghijklmnopabcdefghijklmnop';
const url = (page) => `chrome-extension://${ID}/${page}`;

async function run(name, pages) {
  const removed = [];
  const chrome = {
    runtime: { id: ID, getURL: (p) => url(p) },
    windows: {
      getAll: async () => pages.map((p, i) => ({ id: i + 1, type: 'popup', tabs: [{ url: `${url(p)}?tab=5` }] })),
      update: async () => {},
      remove: async (id) => { removed.push(id); }
    }
  };
  const fn = new Function('chrome', 'POPUP_WINDOW_WIDTH', 'POPUP_WINDOW_HEIGHT', `${cut(name)}; return ${name};`)(chrome, 400, 600);
  await fn();
  return pages.filter((_, i) => removed.includes(i + 1));
}

const STANDALONE = ['venue.html', 'comeview.html', 'status.html', 'pickup.html', 'yt-venue.html', 'yt-comeview.html'];

describe('POP を開いても、PICK UP とニコ生以外の別窓の会場・コメビュは閉じない', () => {
  it('POP を開くときの掃除で、独立ウィンドウは残る', async () => {
    expect(await run('focusOurExtensionPopupOrCleanupOrphans', STANDALONE)).toEqual([]);
  });

  it('POP を開けずに掃除するときも、独立ウィンドウは残る', async () => {
    expect(await run('closeAllOurExtensionPopupWindows', STANDALONE)).toEqual([]);
  });

  it('popup.html ではない孤児の窓は、今までどおり閉じる', async () => {
    expect(await run('focusOurExtensionPopupOrCleanupOrphans', ['popup.html', 'orphan.html'])).toEqual(['orphan.html']);
    expect(await run('closeAllOurExtensionPopupWindows', ['popup.html', 'orphan.html'])).toEqual(['popup.html', 'orphan.html']);
  });
});
