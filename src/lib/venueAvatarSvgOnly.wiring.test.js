import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 会場に重い顔(1枚約30KBの PNG)を並べない配線の見張り(v0.1.1238)。
 * 2026-12-24 から、アイコンの無い人の顔は横の欄と同じ絵の小さい版(lib/smallFace.js)。軽い SVG は、もらえないときの控え。
 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(path.join(repoRoot, rel), 'utf8');

const venueSrc = read('src/extension/venueBar.js');
const tileSrc = read('src/lib/personTileDom.js');
const hoverSrc = read('src/lib/venueHoverCard.js');

/** venuePersonTileIo の定義ブロックを切り出す。 */
function venueIoBlock() {
  const at = venueSrc.indexOf('const venuePersonTileIo = {');
  if (at < 0) return '';
  return venueSrc.slice(at, venueSrc.indexOf('};', at) + 2);
}

describe('会場の匿名アバターSVG化の配線(メモリ約16MB削減=CI赤)', () => {
  it('★会場の io は upgradeAnonymousAvatarImage を注入しない(PNG合成を席で走らせない)', () => {
    const block = venueIoBlock();
    expect(block).toBeTruthy();
    expect(
      /upgradeAnonymousAvatarImage/.test(block),
      '会場の venuePersonTileIo に upgradeAnonymousAvatarImage が残っている(1件29KBのPNGが復活する)'
    ).toBe(false);
  });

  it('凍結ファイル personTileDom は io の有無で分岐する(触らずに制御できる根拠)', () => {
    // io.upgradeAnonymousAvatarImage が関数でなければアップグレードしない設計。
    expect(tileSrc).toMatch(/typeof io\.upgradeAnonymousAvatarImage === 'function'/);
  });

  it('アイコンの無い人の顔は小さい絵を頼み、もらえなければ SVG を少しずつ入れる', () => {
    expect(venueIoBlock()).toMatch(/if \(faceKey\) venueSmallFaces\.paint\(img, faceKey, \(\) => venueFaceSrcQueue\.set\(img, src\)\);/);
    expect(read('extension/background.js')).toContain("importScripts('dist/small-face-sw.js')");
    expect(read('scripts/build.mjs')).toContain("outfile: 'extension/dist/small-face-sw.js'");
    expect(read('src/lib/youtube/ytMergedIsolation.js')).toMatch(/^ {2}SMALL_FACE_MSG,/m);
  });

  it('ホバーカードは SVG も小さい絵も identicon として扱える', () => {
    expect(hoverSrc).toMatch(/isDrawnFaceSrc\(src\)/);
    expect(hoverSrc).toMatch(/kind = 'identicon'/);
  });

  it('popup の注入は変更しない(会場だけの最適化=他画面の見た目を変えない)', () => {
    const popupSrc = read('src/extension/popup-entry.js');
    expect(popupSrc).toMatch(/upgradeAnonymousAvatarImage/);
  });
});
