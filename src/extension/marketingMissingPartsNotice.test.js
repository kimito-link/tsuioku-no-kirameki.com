import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// ギフト等の読み込みや章の生成が失敗・打ち切りになったら、欠けたまま成功として黙って出さない。
describe('マーケ分析レポートの欠けを完了の画面で知らせる', () => {
  const src = readFileSync(new URL('./marketing-export-entry.js', import.meta.url), 'utf8');

  it('読み込み・章の失敗を集め、完了の文に出す', () => {
    expect(src).toContain('const missingParts = [];');
    expect(src).toContain("missingParts.push('ギフト・広告・発言・影響力');");
    expect(src).toContain("missingParts.push('メディアキット');");
    expect(src).toContain("missingParts.push('コメント記録');");
    const done = src.indexOf('showDoneStage(\n');
    expect(done).toBeGreaterThan(0);
    expect(src.slice(done, done + 700)).toContain("missingParts.length ? `\\n一部（${missingParts.join('・')}）");
  });

  it('伏せる設定を読めずにコメント記録の章を入れなかったときだけ知らせる', () => {
    const at = src.indexOf('maskShareLabels = normalizeMarketingExportMaskLabels');
    expect(at).toBeGreaterThan(0);
    const block = src.slice(at, at + 420);
    expect(block).toContain("missingParts.push('コメント記録（伏せる設定を読めなかったため）');");
    expect(block.indexOf('catch')).toBeLessThan(block.indexOf('コメント記録（伏せる設定を読めなかったため）'));
  });

  it('ニコ生の番組でギフト履歴の取得が失敗・時間切れ・非OKのときだけ知らせる', () => {
    expect(src).toContain("const wantsKoken = !isPseudoLv && /^lv\\d{1,15}$/.test");
    expect(src).toContain("if (wantsKoken && (!resp || resp.ok !== true)) missingParts.push('ギフト履歴');");
    expect(src).toContain("if (wantsKoken) missingParts.push('ギフト履歴');");
  });

  it('比較・順位・公式イベント・フォロワー標本は、失敗したときだけ知らせる', () => {
    expect(src).toContain("missingParts.push('配信のまとめ');");
    expect(src).toContain("missingParts.push('過去の配信との比較');");
    expect(src).toContain("missingParts.push('イベント順位');");
    expect(src).toContain("officialEventStatus.failed && isBroadcastId(lid)");
    expect(src).not.toContain('officialEventReadFailed');
    expect(src).toContain("missingParts.push('フォロワーの推移');");
    expect(src).toContain('followerSamplesReadFailed && !(Array.isArray(followerReadResult.samples) && followerReadResult.samples.length)');
  });

  it('公式イベントの失敗は、その読み込みの結果と一緒に返す', () => {
    expect(src).toContain('async function readOfficialEventDomBundleFromStorage(liveId, status)');
    expect(src).toContain('if (status) status.failed = true;');
    const html = src.indexOf("setWaitStageText('コメント記録をまとめています…'");
    expect(html).toBeGreaterThan(0);
    expect(src.indexOf("missingParts.push('公式イベント')", html)).toBeGreaterThan(html);
  });

  it('配信者プロフィールは、数値IDがあって取得に失敗したときだけ知らせる', () => {
    expect(src).toContain('if (!api && status) status.fetchFailed = true;');
    expect(src).toContain("if (status.fetchFailed) missingParts.push('配信者プロフィール');");
  });

  it('欠けがある完了画面では作り直しボタンを出す', () => {
    expect(src).toContain('rebuildBtn.hidden = !(reopened || showRebuild);');
    expect(src).toContain('missingParts.length > 0');
  });
});
