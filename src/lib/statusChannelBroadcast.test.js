import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolveCurrentLiveId } from './currentLiveIdOrigin.js';
import { pickSnapshotLiveId, pickLiveForCard, isLiveSwitched } from './liveviewCurrentLive.js';

// 状態ページ(status.html)で、チャンネル放送(watch/ch…)だけを開いているときも
//   「視聴中」の一覧に載り、埋め込みのポップアップ・会場が出る。
const CH_URL = 'https://live.nicovideo.jp/watch/ch2646436';
const LV_URL = 'https://live.nicovideo.jp/watch/lv351195145';

/** status-entry.js の関数本体を取り出す(次の関数の手前まで)。 */
function fnBody(code, name) {
  const at = code.search(new RegExp(`(?:async\\s+)?function ${name}\\(`));
  expect(at).toBeGreaterThan(-1);
  const next = code.indexOf('\nfunction ', at + 10);
  const nextAsync = code.indexOf('\nasync function ', at + 10);
  const ends = [next, nextAsync].filter((i) => i > -1);
  return code.slice(at, ends.length ? Math.min(...ends) : undefined);
}

/** 本体の中の url.match(/…/) の正規表現を全部取り出して作り直す。 */
function urlMatchRegexes(body) {
  return [...body.matchAll(/\.match\((\/(?:\\\/|[^/\n])+\/[a-z]*)\)/g)].map(
    (m) => new Function(`return ${m[1]}`)()
  );
}

describe('状態ページ: チャンネル放送(ch…)', () => {
  const code = readFileSync('src/extension/status-entry.js', 'utf8');

  it('開いている watch タブ・最後の watch URL から ch ID を拾う', () => {
    const res = urlMatchRegexes(fnBody(code, 'enumerateActiveLives'));
    expect(res.length).toBeGreaterThanOrEqual(2);
    for (const re of res) {
      const m = CH_URL.match(re);
      expect(m && (m[1] || m[0]).toLowerCase()).toBe('ch2646436');
      const l = LV_URL.match(re);
      expect(l && (l[1] || l[0]).toLowerCase()).toBe('lv351195145');
    }
    // 視聴中タブ由来のキャッシュ(fastDiag.lives)も ch を通す
    expect(fnBody(code, 'enumerateActiveLives')).toContain('if (isBroadcastId(lv)) lvList.push(lv);');
  });

  it('放送への切り替えボタン用のタブ一覧も ch を拾う', () => {
    const res = urlMatchRegexes(fnBody(code, 'queryWatchTabMap'));
    expect(res.length).toBe(1);
    expect(CH_URL.match(res[0])?.[1]).toBe('ch2646436');
  });

  it('埋め込みのポップアップ・会場は ch の配信でも出す', () => {
    for (const name of ['ensureStatusPopupIframe', 'ensureStatusVenueIframe']) {
      const body = fnBody(code, name);
      expect(body).toContain('.find(isBroadcastId)');
      expect(body).toContain('isBroadcastId(fromMirror) ? fromMirror');
      expect(body.includes('/^lv')).toBe(false);
    }
  });

  it('「いま視聴中の配信」に ch を選ぶ', () => {
    expect(resolveCurrentLiveId({ lives: [{ liveId: 'ch2646436' }], laneMirror: { liveId: 'lv1' } }))
      .toEqual({ liveId: 'ch2646436', origin: 'watch' });
    expect(resolveCurrentLiveId({ lives: [], laneMirror: { liveId: 'CH2646436' } }))
      .toEqual({ liveId: 'ch2646436', origin: 'mirror' });
  });

  it('スマホの WEB版も、鏡が指す ch の配信を映す', () => {
    const blob = { laneMirror: { liveId: 'ch2646436' }, lives: [{ liveId: 'lv9' }, { liveId: 'ch2646436', title: 'c' }] };
    expect(pickSnapshotLiveId(blob)).toBe('ch2646436');
    expect(pickLiveForCard(blob)?.title).toBe('c');
    expect(isLiveSwitched('lv9', 'ch2646436')).toBe(true);
  });
});
