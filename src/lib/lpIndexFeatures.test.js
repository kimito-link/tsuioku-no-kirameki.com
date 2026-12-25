/**
 * 公式サイトの説明ページ（guide.html・report.html）に主要機能説明が載っていることの契約テスト。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readPage = (name) => readFileSync(path.join(repoRoot, 'tsuioku-no-kirameki', `${name}.html`), 'utf8');

describe('lpIndexFeatures', () => {
  const html = readPage('guide');
  const report = readPage('report');

  it('コメント送信ガイドセクションと data 属性', () => {
    expect(html).toContain('id="lp-comment-compose-guide"');
    expect(html).toContain('data-lp-feature="comment-compose-guide"');
  });

  it('やさしい注意POPの LP 見本と用語アンカー', () => {
    expect(html).toContain('data-lp-feature="kindness-nudge-mock"');
    expect(html).toContain('id="extension-guide-kindness-nudge"');
    expect(html).toMatch(/やさしい注意/);
    expect(html).toContain('立ち止まれる');
  });

  it('やさしい注意の説明は、コメントを止めるとは書かない', () => {
    const slice = (start, end) => {
      const i = html.indexOf(start);
      const j = html.indexOf(end, i + start.length);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(j).toBeGreaterThan(i);
      return html.slice(i, j);
    };
    const chunks = [
      slice('data-lp-feature="kindness-nudge-mock"', 'lp-site-look-mock__comment-roadmap'),
      slice('id="lp-comment-compose-guide"', 'id="lp-voice-comment"'),
      slice('id="extension-guide-comment-voice"', 'id="extension-guide-kindness-nudge"'),
      slice('id="extension-guide-kindness-nudge"', 'id="extension-guide-marketing-export"')
    ];
    for (const chunk of chunks) {
      expect(chunk).toContain('立ち止まれる');
      expect(chunk).not.toMatch(/止める|止めない|ブロックはしない/);
    }
  });

  it('マーケ分析の深掘りと JSON 用語', () => {
    expect(report).toContain('id="marketing-deep-features"');
    expect(html).toContain('id="extension-guide-marketing-export"');
    expect(html).toContain('nl-marketing-export-v1');
    expect(html).toMatch(/四分位/);
    expect(html).toContain('schemaVersion');
    expect(report).toMatch(/5分|5 分/);
    expect(report).toMatch(/koken 公式 API|一括取得/);
    expect(report).toContain('mkt-gift-ledger');
  });

  it('マーケ分析の読み方ブロックと実装に沿った用語', () => {
    expect(report).toContain('id="marketing-what-you-can-do"');
    expect(report).toContain('data-lp-feature="marketing-advice-intro"');
    expect(report).toMatch(/この表がわかると|何ができる/);
    expect(report).toContain('selfPosted');
    expect(report).toContain('is184');
  });

  it('用語⑧がコメント送信の現状説明を含む', () => {
    expect(html).toContain('id="extension-guide-comment-voice"');
    expect(html).toMatch(/#commentInput|コメント送信/);
    expect(html).toMatch(/NLS_POST_COMMENT|ローカル/);
  });

  it('用語⑪が開示請求向け証拠の LP 説明を含む（popup には目立つ UI を置かない方針）', () => {
    expect(html).toContain('id="extension-guide-disclosure-evidence"');
    expect(html).toMatch(/開示請求|プロバイダ責任制限法/);
    expect(html).toMatch(/SHA-256|SHA256/);
    expect(html).toMatch(/ポップアップに目立つスイッチは置かない|萎縮/);
  });

  /**
   * 2026-08-01: LP が HTML 保存のファイル名を旧名(nicolivelog-report-lv...)のまま見せており、
   * それが「HTML ダウンロード機能が無くなった」というユーザーの認識の原因になっていた。
   * 実際の命名は v0.1.590/591 で `YYYY-MM-DD_lvID.html` に変わっており、機能自体は生きている。
   *
   * 生成側は exportDownloadFilename.test.js が既に `not.toContain('nicolivelog')` で
   * 旧名の復活を禁じている。同じ語を LP 側にも張って、対で守る。
   */
  it('HTML 保存の見本ファイル名が現行の命名規則(YYYY-MM-DD_lvID.html)である', () => {
    expect(html).toMatch(/\d{4}-\d{2}-\d{2}_lv\d+\.html/);
  });

  it('旧ファイル名(nicolivelog-)が LP に残っていない', () => {
    expect(html).not.toContain('nicolivelog');
  });
});
