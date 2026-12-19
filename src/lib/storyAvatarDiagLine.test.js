import { describe, expect, it } from 'vitest';
import {
  captureStoryDiagBreakdown,
  buildStoryAvatarDiagHtml,
  buildStoryAvatarDiagVerboseHtml,
  formatStoryAvatarDiagLine,
  interceptExportCodeUserLabel
} from './storyAvatarDiagLine.js';

const base = {
  total: 10,
  withUid: 10,
  withAvatar: 2,
  uniqueAvatar: 2,
  resolvedAvatar: 3,
  resolvedUniqueAvatar: 2,
  selfShown: 0,
  selfSaved: 0,
  selfPending: 0,
  selfPendingMatched: 0,
  interceptItems: 5,
  interceptWithUid: 5,
  interceptWithAvatar: 0,
  mergedPatched: 0,
  mergedUidReplaced: 0,
  stripped: 0
};

base.breakdown = captureStoryDiagBreakdown(base.total, base);

describe('interceptExportCodeUserLabel', () => {
  it('ok_empty は平易な日本語', () => {
    expect(interceptExportCodeUserLabel('ok_empty')).toContain('まだ行がありません');
  });
});

describe('formatStoryAvatarDiagLine', () => {
  it('total が 0 以下なら null', () => {
    expect(formatStoryAvatarDiagLine({ ...base, total: 0 })).toBeNull();
    expect(formatStoryAvatarDiagLine({ ...base, total: -1 })).toBeNull();
  });

  it('技術用1行を返す', () => {
    const line = formatStoryAvatarDiagLine(base);
    expect(line).toContain('診断(技術):');
    expect(line).toContain('保存アイコンURL 2/10');
    expect(line).toContain('表示用アイコン候補 3/10');
    expect(line).toContain('ページから拾った補助 5件');
    expect(line).toContain('後から補完 0件');
    expect(line).not.toContain('ID差し替え');
    expect(line).not.toContain('不整合除去');
  });

  it('ID差し替えと不整合除去', () => {
    const line = formatStoryAvatarDiagLine({
      ...base,
      mergedUidReplaced: 2,
      stripped: 1
    });
    expect(line).toContain('（ID差し替え 2）');
    expect(line).toContain('不整合除去 1件');
  });

  it('一時対応表・取り込みのサフィックス', () => {
    const line = formatStoryAvatarDiagLine({
      ...base,
      interceptMapOnPage: 12,
      interceptExportRows: 0,
      interceptExportCode: 'ok_empty',
      interceptExportDetail: 'test'
    });
    expect(line).toContain('ページ内の一時対応表 12件');
    expect(line).toContain('直近の取り込み 0行');
    expect(line).toContain('[ok_empty]');
    expect(line).toContain('(test)');
  });

  it('ユーザーレーン候補の集計サフィックス', () => {
    const line = formatStoryAvatarDiagLine({
      ...base,
      userLaneDeduped: 8,
      userLaneTier3: 1,
      userLaneTier2: 2,
      userLaneTier1: 5,
      userLaneStrongNick: 3,
      userLanePersonalThumb: 4
    });
    expect(line).toContain('レーン候補8（り1/こ2/た5・強名3/個サ4）');
  });

  it('diagRegressions=0(既定)では表示ゆらぎ補正サフィックスを出さない', () => {
    const line = formatStoryAvatarDiagLine(base);
    expect(line).not.toContain('表示ゆらぎ補正');
  });

  it('diagRegressions>0なら表示ゆらぎ補正N回を出す(2026-07-14 churn根治C-3)', () => {
    const line = formatStoryAvatarDiagLine({ ...base, diagRegressions: 3 });
    expect(line).toContain('表示ゆらぎ補正3回');
  });
});

describe('buildStoryAvatarDiagHtml', () => {
  it('total が 0 なら 0 件を明示する', () => {
    const html = buildStoryAvatarDiagHtml({ ...base, total: 0 });
    expect(html).not.toBeNull();
    expect(html).toContain('nl-story-diag--compact');
    expect(html).toContain('記録している応援コメント');
    expect(html).toContain('0</strong> 件です');
  });

  it('コンパクト表示に件数だけを出し、内訳・用語の開閉 UI は出さない', () => {
    const h = buildStoryAvatarDiagHtml(base);
    expect(h).toContain('nl-story-diag__lead');
    expect(h).toContain('nl-story-diag--compact');
    expect(h).toContain('記録している応援コメント');
    expect(h).toContain('<strong>10</strong> 件です');
    expect(h).not.toContain('<details');
    expect(h).not.toContain('内訳・用語（詳しく見る）');
    expect(h).not.toContain('保存アイコン');
    expect(h).not.toContain('視聴ページの通信から拾った利用者情報');
  });

  it('verbose に長い内訳を含む', () => {
    const v = buildStoryAvatarDiagVerboseHtml(base);
    expect(v).toContain('視聴ページの通信から拾った利用者情報');
    expect(v).toContain('記録している応援コメント');
  });

  it('verbose は total 0 でもリードを返す', () => {
    const v = buildStoryAvatarDiagVerboseHtml({ ...base, total: 0 });
    expect(v).toContain('nl-story-diag--verbose');
    expect(v).toContain('<strong>0</strong> 件です');
    expect(v).toContain('内訳の確認対象は未確認');
    expect(v).not.toContain('ユーザーIDが付いているのは');
  });

  it('ユーザーレーンの段の説明は verbose 側', () => {
    const lane = {
      ...base,
      userLaneDeduped: 6,
      userLaneTier3: 0,
      userLaneTier2: 1,
      userLaneTier1: 5,
      userLaneStrongNick: 2,
      userLanePersonalThumb: 2
    };
    const h = buildStoryAvatarDiagHtml(lane);
    expect(h).not.toContain('ユーザーレーンの候補');
    expect(h).not.toContain('ユーザーレーンの段');
    const v = buildStoryAvatarDiagVerboseHtml(lane);
    expect(v).toContain('ユーザーレーンの候補');
    expect(v).toContain('りんく列相当 <strong>0</strong>');
  });
});


describe('内訳の確認対象と記録合計を混ぜない', () => {
  const breakdown = { total: 1, withUid: 1, withAvatar: 0, uniqueAvatar: 0, resolvedAvatar: 0, resolvedUniqueAvatar: 0 };
  it('記録12894件でも、確認対象1件のID/アイコンを全件の内訳にしない', () => {
    const snap = { ...base, total: 12894, withUid: 99, breakdown };
    const html = buildStoryAvatarDiagVerboseHtml(snap);
    expect(html).toContain('<strong>12894</strong> 件です');
    expect(html).toContain('今回確認した <strong>1</strong> 件');
    expect(html).not.toContain('<strong>12894</strong> 件のうち');
    const technical = formatStoryAvatarDiagLine(snap);
    expect(technical).toContain('保存アイコンURL 0/1');
    expect(technical).toContain('ユーザーID 1/1');
    expect(technical).not.toContain('99/12894');
  });
  it('対象件数のない旧い診断から全件の内訳を推測しない', () => {
    const html = buildStoryAvatarDiagVerboseHtml({ ...base, total: 12894, breakdown: undefined });
    expect(html).toContain('内訳の確認対象は未確認');
    expect(html).not.toContain('ユーザーIDが付いているのは');
  });
});

it('内訳は後からの単調化に影響されない独立した数値とする', () => {
  const counters = { ...base, withUid: 1, withAvatar: 0, uniqueAvatar: 0, resolvedAvatar: 0, resolvedUniqueAvatar: 0 };
  const sample = captureStoryDiagBreakdown(1, counters);
  counters.withUid = 99;
  expect(sample.withUid).toBe(1);
  expect(captureStoryDiagBreakdown(1, counters)).toBeNull();
});
