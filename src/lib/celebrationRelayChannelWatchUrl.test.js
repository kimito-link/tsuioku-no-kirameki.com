import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildWatchUrlFromBroadcastId, isNicoLiveWatchUrl } from './broadcastUrl.js';

// watch ページ埋め込みのパネルから親 watch タブへ応援演出を中継するとき、
//   どこにも watch URL が無ければ表示中の配信 ID から組み立てる。チャンネル放送(ch…)でも
//   組み立てられないと、演出が watch 画面に出ずパネル内だけで鳴る。

/** popup-entry.js の関数本体を取り出す(次の関数の手前まで)。 */
function fnBody(code, name) {
  const at = code.search(new RegExp(`(?:async\\s+)?function ${name}\\(`));
  expect(at).toBeGreaterThan(-1);
  const open = code.indexOf('{', at);
  const end = code.indexOf('\n}\n', open);
  return code.slice(open + 1, end);
}

describe('演出中継: watch URL の最後の手段(表示中の配信 ID から)', () => {
  const code = readFileSync('src/extension/popup-entry.js', 'utf8');
  const body = fnBody(code, 'resolveWatchUrlForCelebrationRelay');
  const run = (paintedId) =>
    new Function(
      'INLINE_OWN_WATCH_URL',
      'COMMENT_POST_UI_STATE',
      'watchMetaCache',
      'isNicoLiveWatchUrl',
      'buildWatchUrlFromBroadcastId',
      'watchPopupLastPaintedLiveId',
      body
    )('', { watchUrl: '' }, { snapshot: null }, isNicoLiveWatchUrl, buildWatchUrlFromBroadcastId, paintedId);

  it('チャンネル放送(ch…)でも watch URL を組み立てる', () => {
    expect(run('ch2646436')).toBe('https://live.nicovideo.jp/watch/ch2646436');
    expect(run(' CH2646436 ')).toBe('https://live.nicovideo.jp/watch/ch2646436');
  });

  it('lv は従来どおり・不正な ID や空は空文字', () => {
    expect(run('lv351195145')).toBe('https://live.nicovideo.jp/watch/lv351195145');
    expect(run('')).toBe('');
    expect(run('sm9')).toBe('');
    expect(run('lv12/../x')).toBe('');
  });
});
