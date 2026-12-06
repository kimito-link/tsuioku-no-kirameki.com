import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel) => fs.readFileSync(path.join(repoRoot, rel), 'utf8').replace(/\r\n/g, '\n');

/** CSS ブロック `selector { ... }` の中身を返す(コメントは除く)。見つからなければ null。 */
function ruleBody(css, selector) {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = noComments.match(new RegExp(`(?:^|[\\n}])\\s*${esc}\\s*\\{([^}]*)\\}`));
  return m ? m[1] : null;
}

/**
 * スマホの WEB版(app/)の狭い画面で、文字や行が画面の右の外で切れないための規則(2026-12 fullcheck)。
 * 実機(Playwright・320px / Pixel 7)で再現した切れを、規則が消えたら赤で止める。
 */
describe('app/live-view.html: 狭い画面で右端が切れない', () => {
  const html = read('app/live-view.html');

  it('配信者カードの head(buildChikuranHeaderDom)は縮められる=長いタイトルで🎁の数字が画面外に出ない', () => {
    const body = ruleBody(html, '#casterBanner > div');
    expect(body, '#casterBanner > div の規則が無い').not.toBeNull();
    expect(body).toMatch(/min-width:\s*0/);
  });

  it('応援タイムラインは .nl-stats-bar の行いっぱい(popup.html と同じ)=max-content 列に入って時刻が切れない', () => {
    const body = ruleBody(html, '.nl-stats-bar .nl-support-timeline');
    expect(body, '.nl-stats-bar .nl-support-timeline の規則が無い').not.toBeNull();
    expect(body).toMatch(/grid-column:\s*1\s*\/\s*-1/);
    // 写し元(拡張の popup)も同じ規則を持つ(写しのずれで消えた経緯)。
    expect(ruleBody(read('extension/popup.html'), '.nl-stats-bar .nl-support-timeline')).toMatch(/grid-column:\s*1\s*\/\s*-1/);
  });
});

describe('app/index.html: トークン無しで行き先の無いボタンを出さない', () => {
  it('.live-view-link[hidden] は display:none(display:block が hidden 属性を上書きしない)', () => {
    const html = read('app/index.html');
    expect(html).toMatch(/id="liveViewLink"[^>]*\shidden/);
    const body = ruleBody(html, '.live-view-link[hidden]');
    expect(body, '.live-view-link[hidden] の規則が無い').not.toBeNull();
    expect(body).toMatch(/display:\s*none/);
  });
});
