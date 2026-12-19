import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '../..');

/*
 * 2026-12-19 ユーザー報告「まだPOPの部分にサイドバーがない ブラウザのスクロールバーつかわないと上下にスクロールできない」。
 * 横の欄(POP)の中身を動かす箱は .nl-main だけで、2026-07-14 から nl-inline(サイドパネル・ページ内パネル)では
 * その縦スクロールバーを scrollbar-width: none / ::-webkit-scrollbar display:none で消していた。
 * バーが見えないので、POP 自体をつかんで上下できなかった。見える細いバーに戻したことを固定する。
 * 正本は extension/popup.html。extension/yt-sidepanel.html はビルドで popup.html から作る生成物。
 */
function stripComments(css) {
  let out = '';
  let i = 0;
  for (;;) {
    const a = css.indexOf('/*', i);
    if (a < 0) { out += css.slice(i); break; }
    out += css.slice(i, a);
    const b = css.indexOf('*/', a + 2);
    if (b < 0) break;
    i = b + 2;
  }
  return out;
}

/** selector が「単独のセレクタ」として書かれた規則の中身を全部返す(前が selector の一部の文字でないこと)。 */
function ruleBodies(css, selector) {
  const out = [];
  let i = 0;
  for (;;) {
    const a = css.indexOf(selector, i);
    if (a < 0) break;
    i = a + selector.length;
    const prev = a > 0 ? css[a - 1] : '';
    if (prev && !/[\s,{}]/.test(prev) && prev !== '') {
      // 例: 別の接頭辞の一部なら飛ばす
      if (!/[\s]/.test(prev)) continue;
    }
    const rest = css.slice(i);
    const open = rest.search(/\S/);
    if (open < 0 || rest[open] !== '{') continue;
    const close = rest.indexOf('}', open);
    if (close < 0) break;
    out.push(rest.slice(open + 1, close));
  }
  return out;
}

const compact = (s) => s.split(/\s+/).join(' ');

for (const rel of ['extension/popup.html']) {
  describe('横の欄(POP)の内側の縦スクロールバー ' + rel, () => {
    const css = stripComments(readFileSync(join(root, rel), 'utf8'));
    const main = compact(ruleBodies(css, 'html.nl-inline body .nl-main').join(' '));
    const webkit = compact(ruleBodies(css, 'html.nl-inline body .nl-main::-webkit-scrollbar').join(' '));

    it('.nl-main が縦にスクロールできる(overflow-y: auto)', () => {
      expect(main).toMatch(/overflow-y: ?(auto|scroll)/);
      expect(main).toMatch(/min-height: ?0/);
    });

    it('縦スクロールバーを消していない(scrollbar-width: none ではない)', () => {
      expect(main).not.toMatch(/scrollbar-width: ?none/);
      expect(main).toMatch(/scrollbar-width: ?(thin|auto)/);
    });

    it('::-webkit-scrollbar を display:none で消していない', () => {
      expect(webkit.length).toBeGreaterThan(0);
      expect(webkit).not.toMatch(/display: ?none/);
      expect(webkit).toMatch(/width: ?[0-9]+px/);
    });

    it('html はスクロールせず、外側のバーに頼らない', () => {
      const html = compact(ruleBodies(css, 'html.nl-inline').join(' '));
      expect(html).toMatch(/overflow: ?hidden/);
    });
  });
}
