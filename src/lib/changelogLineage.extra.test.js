import { describe, it, expect } from 'vitest';
import { tagsForChangelogEntry, buildChangelogLineage } from './changelogLineage.js';

describe('tagsForChangelogEntry: 異常な入力', () => {
  it('null / undefined は []', () => {
    expect(tagsForChangelogEntry(null)).toEqual([]);
    expect(tagsForChangelogEntry(undefined)).toEqual([]);
    expect(tagsForChangelogEntry()).toEqual([]);
  });

  it('オブジェクトでない値は []（文字列にキーワードがあっても見ない）', () => {
    expect(tagsForChangelogEntry('ギフト')).toEqual([]);
    expect(tagsForChangelogEntry('gift')).toEqual([]);
    expect(tagsForChangelogEntry(184)).toEqual([]);
    expect(tagsForChangelogEntry(0)).toEqual([]);
    expect(tagsForChangelogEntry(true)).toEqual([]);
    expect(tagsForChangelogEntry(false)).toEqual([]);
    expect(tagsForChangelogEntry(() => 'ギフト')).toEqual([]);
  });

  it('空オブジェクト・空文字・空配列は []', () => {
    expect(tagsForChangelogEntry({})).toEqual([]);
    expect(tagsForChangelogEntry({ summary: '' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: '', items: [] })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: null, items: null })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: undefined, items: undefined })).toEqual([]);
    expect(tagsForChangelogEntry([])).toEqual([]);
    expect(tagsForChangelogEntry({ summary: '   ', items: ['', '  '] })).toEqual([]);
  });

  it('version / date フィールドは判定材料にしない', () => {
    expect(tagsForChangelogEntry({ version: 'ギフト version', date: 'storage', summary: 'zzz', items: [] })).toEqual([]);
    expect(tagsForChangelogEntry({ version: '1.0', date: '2026-01-01', summary: 'zzz' })).toEqual([]);
  });

  it('summary が数値・真偽値でも文字列化して判定する', () => {
    expect(tagsForChangelogEntry({ summary: 184 })).toEqual(['🙂 匿名(184)']);
    expect(tagsForChangelogEntry({ summary: 0 })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: true })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: {} })).toEqual([]);
  });
});

describe('tagsForChangelogEntry: 各系統のキーワード', () => {
  it.each([
    ['記録件数', ['💾 記録件数']],
    ['記録数', ['💾 記録件数']],
    ['記録0', ['💾 記録件数']],
    ['件数', ['💾 記録件数']],
    ['RECORDEDCOUNT', ['💾 記録件数']],
    ['コメント取得', ['📥 コメント取得']],
    ['BACKFILL', ['📥 コメント取得']],
    ['過去ログ', ['📥 コメント取得']],
    ['取りこぼし', ['📥 コメント取得']],
    ['匿名', ['🙂 匿名(184)']],
    ['184', ['🙂 匿名(184)']],
    ['HASHEDUSERID', ['🙂 匿名(184)']],
    ['会場', ['🏟 会場・席']],
    ['VENUE', ['🏟 会場・席']],
    ['満席', ['🏟 会場・席']],
    ['吹き出し', ['🎈 吹き出し']],
    ['BUBBLE', ['🎈 吹き出し']],
    ['ギフト', ['🎁 ギフト']],
    ['GIFT', ['🎁 ギフト']],
    ['GiFt', ['🎁 ギフト']],
    ['投げ', ['🎁 ギフト']],
    ['読み上げ', ['🔊 読み上げ']],
    ['voicevox', ['🔊 読み上げ']],
    ['音声', ['🔊 読み上げ']],
    ['レーン', ['🪟 応援レーン・タイル']],
    ['タイル', ['🪟 応援レーン・タイル']],
    ['アバター', ['🪟 応援レーン・タイル']],
    ['診断', ['🩺 診断・状態速報']],
    ['STATUS', ['🩺 診断・状態速報']],
    ['StAlE', ['🩺 診断・状態速報']],
    ['地図', ['🗺 地図・ドキュメント']],
    ['マップ', ['🗺 地図・ドキュメント']],
    ['STORAGE', ['🧊 storage安定']],
    ['Timeout', ['🧊 storage安定']],
    ['タイムアウト', ['🧊 storage安定']],
    ['描画', ['⚡ 描画・性能']],
    ['PAINT', ['⚡ 描画・性能']],
    ['重い', ['⚡ 描画・性能']],
    ['自己検証', ['🔁 自己検証・規律']],
    ['VERIFY', ['🔁 自己検証・規律']],
    ['version', ['🔁 自己検証・規律']],
    ['Bump', ['🔁 自己検証・規律']],
  ])('summary %j → %j', (summary, expected) => {
    expect(tagsForChangelogEntry({ summary })).toEqual(expected);
  });

  it('キーワードの断片だけでは当たらない', () => {
    expect(tagsForChangelogEntry({ summary: '記録' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: '記' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: 'ギフ' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: 'gif' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: '18' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: 'zzz' })).toEqual([]);
  });

  it('同じ系統のキーワードが何個あってもタグは1回だけ', () => {
    expect(tagsForChangelogEntry({ summary: '会場 席 満席 venue 来場 参加者' })).toEqual(['🏟 会場・席']);
    expect(tagsForChangelogEntry({ summary: 'ギフト gift ギフト GIFT' })).toEqual(['🎁 ギフト']);
    expect(tagsForChangelogEntry({ summary: 'storage stall timeout spiral' })).toEqual(['🧊 storage安定']);
  });
});

describe('tagsForChangelogEntry: 複数系統と並び順', () => {
  it('仕様の例: 表の順で返す（入力の出現順ではない）', () => {
    expect(
      tagsForChangelogEntry({ summary: 'ギフトの読み上げ', items: ['会場の席'] }),
    ).toEqual(['🏟 会場・席', '🎁 ギフト', '🔊 読み上げ']);
  });

  it('匿名＋記録は取得と匿名の両方、記録件数もあれば先頭から表の順', () => {
    expect(tagsForChangelogEntry({ summary: '匿名の記録' })).toEqual([
      '📥 コメント取得',
      '🙂 匿名(184)',
    ]);
    expect(tagsForChangelogEntry({ summary: '匿名の記録件数' })).toEqual([
      '💾 記録件数',
      '📥 コメント取得',
      '🙂 匿名(184)',
    ]);
  });

  it('マインドマップは診断・状態速報と地図・ドキュメントの両方', () => {
    expect(tagsForChangelogEntry({ summary: 'マインドマップ' })).toEqual([
      '🩺 診断・状態速報',
      '🗺 地図・ドキュメント',
    ]);
  });

  it('全系統に当たる文字列は表の順に13件すべて返す', () => {
    const summary =
      '記録件数 取得 匿名 会場 吹き出し ギフト 読み上げ レーン 診断 地図 storage 描画 verify';
    expect(tagsForChangelogEntry({ summary })).toEqual([
      '💾 記録件数',
      '📥 コメント取得',
      '🙂 匿名(184)',
      '🏟 会場・席',
      '🎈 吹き出し',
      '🎁 ギフト',
      '🔊 読み上げ',
      '🪟 応援レーン・タイル',
      '🩺 診断・状態速報',
      '🗺 地図・ドキュメント',
      '🧊 storage安定',
      '⚡ 描画・性能',
      '🔁 自己検証・規律',
    ]);
  });
});

describe('tagsForChangelogEntry: items の扱い', () => {
  it('items は配列のときだけ " " でつないで判定する', () => {
    expect(tagsForChangelogEntry({ summary: '', items: ['ギフト'] })).toEqual(['🎁 ギフト']);
    expect(tagsForChangelogEntry({ summary: 'zzz', items: ['席', '読み上げ'] })).toEqual([
      '🏟 会場・席',
      '🔊 読み上げ',
    ]);
    expect(tagsForChangelogEntry({ summary: '', items: ['ギ', 'フト'] })).toEqual([]);
  });

  it('items が文字列・数値・オブジェクトなら無視する', () => {
    expect(tagsForChangelogEntry({ summary: 'zzz', items: 'ギフト' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: 'ギフト', items: '読み上げ' })).toEqual(['🎁 ギフト']);
    expect(tagsForChangelogEntry({ summary: '', items: 184 })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: '', items: { 0: 'ギフト', length: 1 } })).toEqual([]);
  });

  it('items の数値・null 要素は join で文字列化／空文字化される', () => {
    expect(tagsForChangelogEntry({ summary: '', items: [184] })).toEqual(['🙂 匿名(184)']);
    expect(tagsForChangelogEntry({ summary: '', items: [null, 'ギフト', undefined] })).toEqual(['🎁 ギフト']);
    expect(tagsForChangelogEntry({ summary: '', items: [null, undefined] })).toEqual([]);
  });

  it('summary が無くても items だけで判定できる', () => {
    expect(tagsForChangelogEntry({ items: ['会場'] })).toEqual(['🏟 会場・席']);
    expect(tagsForChangelogEntry({ summary: null, items: ['会場'] })).toEqual(['🏟 会場・席']);
  });
});

describe('tagsForChangelogEntry: 全角・絵文字・巨大な値', () => {
  it('全角英字・全角数字は大小無視の対象にならない', () => {
    expect(tagsForChangelogEntry({ summary: 'ＧＩＦＴ' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: 'ｇｉｆｔ' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: '１８４' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: 'ＳＴＯＲＡＧＥ' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: 'ＶＥＲＩＦＹ' })).toEqual([]);
  });

  it('絵文字だけでは当たらず、絵文字に挟まれたキーワードは当たる', () => {
    expect(tagsForChangelogEntry({ summary: '🎁🎈🔊🏟' })).toEqual([]);
    expect(tagsForChangelogEntry({ summary: '🎁ギフト🎉' })).toEqual(['🎁 ギフト']);
    expect(tagsForChangelogEntry({ summary: '✨🎈✨' })).toEqual([]);
  });

  it('全角日本語のキーワードは通常どおり当たる', () => {
    expect(tagsForChangelogEntry({ summary: '　ギフト　' })).toEqual(['🎁 ギフト']);
    expect(tagsForChangelogEntry({ summary: 'テスト用の会場メモ' })).toEqual(['🏟 会場・席']);
  });

  it('巨大な summary でも末尾のキーワードを拾い、繰り返してもタグは1回', () => {
    expect(tagsForChangelogEntry({ summary: 'あ'.repeat(10000) + 'ギフト' })).toEqual(['🎁 ギフト']);
    expect(tagsForChangelogEntry({ summary: 'ギフト'.repeat(5000) })).toEqual(['🎁 ギフト']);
    expect(tagsForChangelogEntry({ summary: 'あ'.repeat(10000) })).toEqual([]);
  });

  it('巨大な items でも判定できる', () => {
    const items = Array.from({ length: 1000 }, (_, i) => (i === 999 ? '席' : 'zzz'));
    expect(tagsForChangelogEntry({ summary: '', items })).toEqual(['🏟 会場・席']);
    expect(tagsForChangelogEntry({ summary: '', items: Array(1000).fill('zzz') })).toEqual([]);
  });
});

describe('buildChangelogLineage: 異常な入力', () => {
  it('配列でなければ []', () => {
    expect(buildChangelogLineage(null)).toEqual([]);
    expect(buildChangelogLineage(undefined)).toEqual([]);
    expect(buildChangelogLineage()).toEqual([]);
    expect(buildChangelogLineage('ギフト')).toEqual([]);
    expect(buildChangelogLineage(123)).toEqual([]);
    expect(buildChangelogLineage(true)).toEqual([]);
    expect(buildChangelogLineage({ 0: { version: '1', summary: 'ギフト' }, length: 1 })).toEqual([]);
  });

  it('空配列・捨てられる要素だけの配列は []', () => {
    expect(buildChangelogLineage([])).toEqual([]);
    expect(buildChangelogLineage([null, undefined])).toEqual([]);
    expect(buildChangelogLineage(['ギフト', 184, true, false, 0, ''])).toEqual([]);
    expect(buildChangelogLineage([() => ({ summary: 'ギフト' })])).toEqual([]);
  });

  it('空オブジェクトや配列要素は捨てられず「その他」に入る', () => {
    const empty = { version: '', date: '', summary: '' };
    expect(buildChangelogLineage([{}])).toEqual([{ tag: 'その他', versions: [empty] }]);
    expect(buildChangelogLineage([[]])).toEqual([{ tag: 'その他', versions: [empty] }]);
    expect(buildChangelogLineage([{ version: null, date: undefined, summary: null }])).toEqual([
      { tag: 'その他', versions: [empty] },
    ]);
  });
});

describe('buildChangelogLineage: 振り分けと並び', () => {
  it('仕様の例: 複数系統・その他・null 要素・系統順', () => {
    const v1 = { version: '1', date: '', summary: 'ギフト' };
    const v2 = { version: '2', date: '', summary: 'zzz' };
    const v3 = { version: '3', date: '', summary: 'ギフト 会場' };
    expect(
      buildChangelogLineage([
        { version: '1', summary: 'ギフト' },
        { version: '2', summary: 'zzz' },
        null,
        { version: '3', summary: 'ギフト 会場' },
      ]),
    ).toEqual([
      { tag: '🏟 会場・席', versions: [v3] },
      { tag: '🎁 ギフト', versions: [v1, v3] },
      { tag: 'その他', versions: [v2] },
    ]);
  });

  it('系統の並びは入力順ではなく表の順＋最後に「その他」', () => {
    expect(
      buildChangelogLineage([
        { version: 'a', summary: 'zzz' },
        { version: 'b', summary: 'verify' },
        { version: 'c', summary: '記録件数' },
        { version: 'd', summary: 'ギフト' },
      ]),
    ).toEqual([
      { tag: '💾 記録件数', versions: [{ version: 'c', date: '', summary: '記録件数' }] },
      { tag: '🎁 ギフト', versions: [{ version: 'd', date: '', summary: 'ギフト' }] },
      { tag: '🔁 自己検証・規律', versions: [{ version: 'b', date: '', summary: 'verify' }] },
      { tag: 'その他', versions: [{ version: 'a', date: '', summary: 'zzz' }] },
    ]);
  });

  it('系統内の版の並びは入力の順のまま（ソートしない）・重複も残す', () => {
    const result = buildChangelogLineage([
      { version: '3', summary: 'ギフト' },
      { version: '1', summary: 'ギフト' },
      { version: '3', summary: 'ギフト' },
      { version: '2', summary: 'ギフト' },
    ]);
    expect(result).toEqual([
      {
        tag: '🎁 ギフト',
        versions: [
          { version: '3', date: '', summary: 'ギフト' },
          { version: '1', date: '', summary: 'ギフト' },
          { version: '3', date: '', summary: 'ギフト' },
          { version: '2', date: '', summary: 'ギフト' },
        ],
      },
    ]);
  });

  it('空の系統は出さない', () => {
    expect(buildChangelogLineage([{ version: '1', summary: 'ギフト' }])).toEqual([
      { tag: '🎁 ギフト', versions: [{ version: '1', date: '', summary: 'ギフト' }] },
    ]);
    expect(buildChangelogLineage([{ version: '1', summary: 'zzz' }])).toEqual([
      { tag: 'その他', versions: [{ version: '1', date: '', summary: 'zzz' }] },
    ]);
  });

  it('items は判定に使うが結果には含めない・余分なフィールドも落とす', () => {
    const result = buildChangelogLineage([
      {
        version: '9',
        date: '2026-01-01',
        summary: 'zzz',
        items: ['会場', 'ギフト'],
        extra: 'verify',
      },
    ]);
    const slim = { version: '9', date: '2026-01-01', summary: 'zzz' };
    expect(result).toEqual([
      { tag: '🏟 会場・席', versions: [slim] },
      { tag: '🎁 ギフト', versions: [slim] },
    ]);
    expect(Object.keys(result[0].versions[0]).sort()).toEqual(['date', 'summary', 'version']);
  });

  it('items が文字列なら判定に使わず「その他」に入る', () => {
    expect(
      buildChangelogLineage([{ version: '1', summary: 'zzz', items: 'ギフト' }]),
    ).toEqual([{ tag: 'その他', versions: [{ version: '1', date: '', summary: 'zzz' }] }]);
  });
});

describe('buildChangelogLineage: slim への変換', () => {
  it('version / date / summary は String 化される（0・false も空文字にならない）', () => {
    expect(
      buildChangelogLineage([
        { version: 12, date: 20260101, summary: 'ギフト' },
        { version: 0, date: 0, summary: 0 },
        { version: false, date: true, summary: 'zzz' },
      ]),
    ).toEqual([
      { tag: '🎁 ギフト', versions: [{ version: '12', date: '20260101', summary: 'ギフト' }] },
      {
        tag: 'その他',
        versions: [
          { version: '0', date: '0', summary: '0' },
          { version: 'false', date: 'true', summary: 'zzz' },
        ],
      },
    ]);
  });

  it('数値 summary 184 は匿名系統に入り、summary は文字列になる', () => {
    expect(buildChangelogLineage([{ version: '1', summary: 184 }])).toEqual([
      { tag: '🙂 匿名(184)', versions: [{ version: '1', date: '', summary: '184' }] },
    ]);
  });

  it('入力の配列・要素を変更しない', () => {
    const entry = { version: '1', date: '2026-01-01', summary: 'ギフト', items: ['会場'] };
    const input = [entry];
    buildChangelogLineage(input);
    expect(input).toEqual([
      { version: '1', date: '2026-01-01', summary: 'ギフト', items: ['会場'] },
    ]);
    expect(entry).toEqual({ version: '1', date: '2026-01-01', summary: 'ギフト', items: ['会場'] });
  });
});

describe('buildChangelogLineage: 全角・絵文字・巨大な値', () => {
  it('全角英字と絵文字だけの summary は「その他」', () => {
    expect(
      buildChangelogLineage([
        { version: '1', summary: 'ＧＩＦＴ' },
        { version: '2', summary: '🎁🎈' },
        { version: '3', summary: '１８４' },
      ]),
    ).toEqual([
      {
        tag: 'その他',
        versions: [
          { version: '1', date: '', summary: 'ＧＩＦＴ' },
          { version: '2', date: '', summary: '🎁🎈' },
          { version: '3', date: '', summary: '１８４' },
        ],
      },
    ]);
  });

  it('巨大な summary はそのまま保持され、末尾のキーワードで振り分ける', () => {
    const big = 'あ'.repeat(10000) + 'ギフト';
    const result = buildChangelogLineage([{ version: '1', summary: big }]);
    expect(result).toHaveLength(1);
    expect(result[0].tag).toBe('🎁 ギフト');
    expect(result[0].versions[0].summary).toBe(big);
    expect(result[0].versions[0].summary).toHaveLength(10003);
  });

  it('大量の版でも入力順を保ち、すべて「その他」に集まる', () => {
    const input = Array.from({ length: 500 }, (_, i) => ({
      version: String(i),
      summary: 'zzz',
    }));
    const result = buildChangelogLineage(input);
    expect(result).toHaveLength(1);
    expect(result[0].tag).toBe('その他');
    expect(result[0].versions).toHaveLength(500);
    expect(result[0].versions[0]).toEqual({ version: '0', date: '', summary: 'zzz' });
    expect(result[0].versions[499]).toEqual({ version: '499', date: '', summary: 'zzz' });
  });
});