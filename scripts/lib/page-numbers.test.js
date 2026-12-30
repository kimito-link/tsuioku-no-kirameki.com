import { describe, expect, it } from 'vitest';
import { TARGETS } from '../demo-check-targets.mjs';
import { PAGE_NUMBER_ROWS, judgePageNumbers, readCount } from './page-numbers.mjs';

const row = { key: 'likes', label: 'いいね', at: ['#l'], shown: ['高評価'] };
const one = (page, shown, r = row) => judgePageNumbers([r], [{ page: page ? { [r.key]: page } : {}, shown: shown ? { 高評価: shown } : {} }]);

describe('数の読み方', () => {
  it.each([
    ['1,234,567 回視聴', 1234567, 1],
    ['チャンネル登録者数 13.9万人', 139000, 1000],
    ['1万2345', 12345, 1],
    ['12.3K followers', 12300, 100],
    ['3億', 3e8, 1e8],
    ['１２３人', 123, 1],
  ])('%s', (text, value, step) => expect(readCount(text)).toEqual({ value, step }));
  it('数が無い文は null(0 にしない)', () => expect(readCount('—')).toBeNull());
  it('離れて書かれた別の数はつなげない', () => expect(readCount('1.2万 345件')?.value).toBe(12000));
});

describe('ページの数と追憶の数の突き合わせ', () => {
  it('縮めた数と細かい数を同じとみなす', () => {
    expect(one('1.2万', '12,345').mark).toBe('○');
    expect(one('12,345', '1.2万').mark).toBe('○');
  });
  it('違う数は赤', () => {
    const r = one('1.2万', '1,200');
    expect(r.mark).toBe('×');
    expect(r.rows[0].verdict).toBe('differs');
  });
  it('ページにあるのに追憶に出ていなければ赤', () => {
    const r = one('345', '');
    expect(r.mark).toBe('×');
    expect(r.rows[0].verdict).toBe('missing');
    expect(one('345', '—').rows[0].verdict).toBe('missing');
  });
  it('ページにも無い数は赤にしない', () => expect(one('', '').mark).toBe('—'));
  it('必ずある数を読めなければ、計器の読む所が古いと言って赤', () => {
    const r = one('', '345', { ...row, must: true });
    expect(r.mark).toBe('×');
    expect(r.rows[0].verdict).toBe('reader');
  });
  it('0 件も数としてくらべる', () => {
    expect(one('0', '0').mark).toBe('○');
    expect(one('0', '50').mark).toBe('×');
  });
  it('ライブは動く分のずれを許す', () => {
    expect(one('1,000', '1,080', { ...row, live: true }).mark).toBe('○');
    expect(one('1,000', '1,080').mark).toBe('×');
    expect(one('1,000', '1,500', { ...row, live: true }).mark).toBe('×');
  });
  it('片方だけが 0 の録画は違う', () => {
    expect(one('0', '2').mark).toBe('×');
    expect(one('2', '0').mark).toBe('×');
    expect(one('0', '2', { ...row, live: true }).mark).toBe('○');
  });
  it('縮めた数は、切り捨てと四捨五入で説明できる範囲だけを同じにする', () => {
    expect(one('1.2万', '11,500').mark).toBe('○');
    expect(one('1.2万', '12,999').mark).toBe('○');
    expect(one('1.2万', '11,499').mark).toBe('×');
    expect(one('1.2万', '13,000').mark).toBe('×');
    expect(one('1.2万', '1.3万').mark).toBe('×');
    expect(one('1万', '5,000').mark).toBe('○');
    expect(one('1万', '4,999').mark).toBe('×');
    expect(one('1万', '20,000', { ...row, live: true }).mark).toBe('×');
  });
  it('範囲の外は、今のずれ幅だけで決める', () => {
    expect(one('100万', '1,020,000').mark).toBe('○');
    expect(one('100万', '1,030,000').mark).toBe('×');
    expect(one('1.2万', '13,100', { ...row, live: true }).mark).toBe('○');
    expect(one('1.2万', '13,100').mark).toBe('×');
  });
  it('何度か読んで1度でも合えば合っている', () => {
    const r = judgePageNumbers([row], [{ page: { likes: '10' }, shown: {} }, { page: { likes: '10' }, shown: { 高評価: '10' } }]);
    expect(r.mark).toBe('○');
  });
});

describe('くらべる数の表', () => {
  it('ツイキャスの録画は、総視聴者とコメント数をページから必ず読める', () => {
    const rows = Object.fromEntries(PAGE_NUMBER_ROWS['twitcasting-video'].map((r) => [r.key, r.must]));
    expect(rows.views).toBe(true);
    expect(rows.comments).toBe(true);
  });
  it('Instagram 以外のどのサービスにも行がある', () => {
    const none = TARGETS.map((t) => t.id).filter((id) => !id.startsWith('instagram') && !PAGE_NUMBER_ROWS[id]?.length);
    expect(none).toEqual([]);
  });
  it('対象の無い行が残っていない・正規表現が壊れていない', () => {
    // Instagram はログインが要るので自動の対象に無い。ログインした人が投稿を開いて測るときに使う
    const ids = new Set([...TARGETS.map((t) => t.id), 'instagram-video']);
    for (const [id, rows] of Object.entries(PAGE_NUMBER_ROWS)) {
      expect(ids.has(id), id).toBe(true);
      expect(new Set(rows.map((r) => r.key)).size, id).toBe(rows.length);
      for (const r of rows) {
        expect(r.at.length && r.shown.length, `${id} ${r.key}`).toBeTruthy();
        if (r.take) expect(() => new RegExp(r.take)).not.toThrow();
      }
    }
  });
});
