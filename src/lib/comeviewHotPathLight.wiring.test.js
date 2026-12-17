import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');
const comeview = readFileSync(join(root, 'src/extension/comeview-entry.js'), 'utf8');

/** 関数の本体(次のトップレベル function まで)を切り出す */
function body(name) {
  const at = comeview.indexOf(`function ${name}(`);
  expect(at, `${name} が見つかること`).toBeGreaterThan(-1);
  const next = comeview.indexOf('\nfunction ', at + 10);
  const nextAsync = comeview.indexOf('\nasync function ', at + 10);
  const end = [next, nextAsync].filter((i) => i > 0).reduce((a, b) => Math.min(a, b), comeview.length);
  return comeview.slice(at, end);
}

/**
 * ★守っている実害(2026-12-05 遅い PC 計測・scripts/measure-comeview-load.mjs):
 *   (1) 新着を足すたびに一覧の全行の顔を差し替え直し、1枚ごとに画像の幅を読んで配置をやり直させていた。
 *   (2) YouTube 系の記録の知らせはテールとして全件を渡すため、全件を前回と突き合わせ、古い数千行を
 *       「新着」と数えて件数が実際より数千多く出て、数千行を描いてから120行へ削っていた(1回 18秒止まった)。
 */
describe('コメビュの新着の描き足しが軽い', () => {
  it('顔の差し替えは足した行だけ(一覧全体を回らない)', () => {
    const append = body('appendTimelineItems');
    expect(append).toMatch(/upgradeAnonymousAvatarImages\(fragment\)/);
    expect(append).not.toMatch(/upgradeAnonymousAvatarImages\(listEl\)/);
    const render = body('renderFullTimeline');
    expect(render).toMatch(/upgradeAnonymousAvatarImages\(fragment\)/);
  });

  it('新着を探すテールは最新 TAIL_MAX_ROWS 件まで', () => {
    expect(body('capComeviewHotTail')).toMatch(/TAIL_MAX_ROWS/);
    // 2026-12-17: 最新 TAIL_MAX_ROWS 件に絞ってから時刻を直す(fixTailTimes・vposBaseLegacyReaders.test.js)
    expect(body('processHotSnapshots')).toMatch(/const tail = fixTailTimes\(capComeviewHotTail\(nextTail\)\)/);
  });

  it('一度に多く届いても、画面に残る件数(TIMELINE_LIMIT)より多くは作らない・読み上げには全件回す', () => {
    const append = body('appendTimelineItems');
    expect(append).toMatch(/items\.slice\(items\.length - TIMELINE_LIMIT\)/);
    expect(append).toMatch(/enqueueLiveVoiceItems\(items\)/);
  });
});
