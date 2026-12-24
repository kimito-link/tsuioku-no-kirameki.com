/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import { buildGiftQuickStatsHtml } from './giftQuickStatsHtml.js';

// characterization テスト: 抽出前の renderGiftQuickStatsPanel の本体組み立てを固定。

const wrap = (html) => new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
const u = (over = {}) => ({ nickname: 'りんく', userId: '12345', capturedAt: 1000, ...over });

describe('buildGiftQuickStatsHtml', () => {
  it('空配列・非配列は空文字', () => {
    expect(buildGiftQuickStatsHtml([])).toBe('');
    expect(buildGiftQuickStatsHtml(null)).toBe('');
  });

  it('見出しに総数を出し、ul を作る', () => {
    const html = buildGiftQuickStatsHtml([u(), u({ userId: '23456' })]);
    expect(html).toContain('アイテムを投げた人 2 人を記録中（直近順に最大15件）');
    const doc = wrap(html);
    expect(doc.querySelector('ul.nl-gift-quick-list')).not.toBeNull();
    expect(doc.querySelectorAll('li').length).toBe(2);
  });

  it('匿名の送り主がいるときは「うち匿名 N 人」と添える', () => {
    const html = buildGiftQuickStatsHtml([u(), u({ userId: '__anon_ななし' }), u({ userId: 'a:hash' })]);
    expect(html).toContain('アイテムを投げた人 3 人を記録中（うち匿名 2 人・IDの無い人は名前ごとに1人／直近順に最大15件）');
  });

  it('ID の無い人は名前だけを出し、保存用の印(__anon_…)を画面に出さない', () => {
    const items = wrap(buildGiftQuickStatsHtml([u({ nickname: 'ななし', userId: '__anon_ななし' }), u({ capturedAt: 1 })])).querySelectorAll('li');
    expect([...items].map((li) => li.textContent)).toEqual(['ななし', 'りんく 12345']);
  });

  it('個別イベント・公式履歴にしかいない番号IDも人数に入る（マーケと同じ数）', () => {
    const html = buildGiftQuickStatsHtml([u()], {
      giftEvents: [{ userId: '67890' }],
      giftHistoryThrows: [{ userId: '12345' }, { userId: '24680' }]
    });
    expect(html).toContain('アイテムを投げた人 3 人を記録中');
    expect(wrap(html).querySelectorAll('li').length).toBe(1);
  });

  it('capturedAt 降順で並ぶ', () => {
    const html = buildGiftQuickStatsHtml([
      u({ userId: 'old', capturedAt: 1 }),
      u({ userId: 'new', capturedAt: 100 }),
      u({ userId: 'mid', capturedAt: 50 })
    ]);
    const uids = [...wrap(html).querySelectorAll('.nl-gift-uid')].map((c) => c.textContent);
    expect(uids).toEqual(['new', 'mid', 'old']);
  });

  it('top15 まで（総数は全件を表示）', () => {
    const many = Array.from({ length: 20 }, (_, i) => u({ userId: String(10000 + i), capturedAt: i }));
    const html = buildGiftQuickStatsHtml(many);
    expect(html).toContain('20 人を記録中');
    expect(wrap(html).querySelectorAll('li').length).toBe(15);
  });

  it('nickname 欠損は (noname)', () => {
    const html = buildGiftQuickStatsHtml([u({ nickname: '' })]);
    expect(wrap(html).querySelector('.nl-gift-nick').textContent).toBe('(noname)');
  });

  it('XSS: nickname/userId はエスケープされる', () => {
    const doc = wrap(
      buildGiftQuickStatsHtml([u({ nickname: '<script>x</script>', userId: 'a"<>' })])
    );
    expect(doc.querySelector('script')).toBeNull();
    expect(doc.querySelector('.nl-gift-nick').textContent).toBe('<script>x</script>');
  });

  it('元配列を破壊しない（sort はコピーに対して行う）', () => {
    const arr = [u({ capturedAt: 1 }), u({ capturedAt: 9 })];
    const before = arr.map((x) => x.capturedAt);
    buildGiftQuickStatsHtml(arr);
    expect(arr.map((x) => x.capturedAt)).toEqual(before);
  });
});
