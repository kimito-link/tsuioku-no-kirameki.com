import { describe, it, expect } from 'vitest';
import {
  normalizeCelebrationDisplayName,
  stripCreatorSuffixFromDisplayName,
} from './viewerCelebrationMatch.js';

describe('normalizeCelebrationDisplayName', () => {
  it('通常の表示名はそのまま返す', () => {
    expect(normalizeCelebrationDisplayName('テスト太郎')).toBe('テスト太郎');
    expect(normalizeCelebrationDisplayName('サンプル花子')).toBe('サンプル花子');
    expect(normalizeCelebrationDisplayName('dummy viewer')).toBe('dummy viewer');
    expect(normalizeCelebrationDisplayName('ダミー視聴者A')).toBe('ダミー視聴者A');
  });

  it('前後の空白を取り除く', () => {
    expect(normalizeCelebrationDisplayName('  テスト太郎  ')).toBe('テスト太郎');
    expect(normalizeCelebrationDisplayName('\tサンプル花子\n')).toBe('サンプル花子');
    expect(normalizeCelebrationDisplayName('　ダミー　')).toBe('ダミー');
  });

  it('連続する空白類を半角スペース1つにまとめる', () => {
    expect(normalizeCelebrationDisplayName('テスト   太郎')).toBe('テスト 太郎');
    expect(normalizeCelebrationDisplayName('テスト\t\t太郎')).toBe('テスト 太郎');
    expect(normalizeCelebrationDisplayName('テスト\n\r\n太郎')).toBe('テスト 太郎');
    expect(normalizeCelebrationDisplayName('a \t\n b')).toBe('a b');
    expect(normalizeCelebrationDisplayName('前\u00A0\u00A0後')).toBe('前 後');
  });

  it('全角スペースも空白としてまとめる', () => {
    expect(normalizeCelebrationDisplayName('テスト　太郎')).toBe('テスト 太郎');
    expect(normalizeCelebrationDisplayName('テスト　　太郎')).toBe('テスト 太郎');
    expect(normalizeCelebrationDisplayName('テスト\u3000\u3000太郎')).toBe('テスト 太郎');
  });

  it('null / undefined / 空文字は空文字を返す', () => {
    expect(normalizeCelebrationDisplayName(null)).toBe('');
    expect(normalizeCelebrationDisplayName(undefined)).toBe('');
    expect(normalizeCelebrationDisplayName('')).toBe('');
  });

  it('空白だけの文字列は空文字を返す', () => {
    expect(normalizeCelebrationDisplayName('   ')).toBe('');
    expect(normalizeCelebrationDisplayName('\t\n\r ')).toBe('');
    expect(normalizeCelebrationDisplayName('　　')).toBe('');
    expect(normalizeCelebrationDisplayName('\u3000')).toBe('');
  });

  it('@ や ＠ のサフィックスは取り除かない', () => {
    expect(normalizeCelebrationDisplayName('テスト太郎@チャンネル')).toBe('テスト太郎@チャンネル');
    expect(normalizeCelebrationDisplayName('テスト太郎＠チャンネル')).toBe('テスト太郎＠チャンネル');
    expect(normalizeCelebrationDisplayName('テスト太郎 @ チャンネル')).toBe('テスト太郎 @ チャンネル');
  });

  it('数値は文字列化する', () => {
    expect(normalizeCelebrationDisplayName(0)).toBe('0');
    expect(normalizeCelebrationDisplayName(123)).toBe('123');
    expect(normalizeCelebrationDisplayName(-1)).toBe('-1');
    expect(normalizeCelebrationDisplayName(1.5)).toBe('1.5');
    expect(normalizeCelebrationDisplayName(NaN)).toBe('NaN');
    expect(normalizeCelebrationDisplayName(Infinity)).toBe('Infinity');
    expect(normalizeCelebrationDisplayName(-Infinity)).toBe('-Infinity');
  });

  it('真偽値は文字列化する', () => {
    expect(normalizeCelebrationDisplayName(true)).toBe('true');
    expect(normalizeCelebrationDisplayName(false)).toBe('false');
  });

  it('オブジェクトや配列は String 化した結果を正規化する', () => {
    expect(normalizeCelebrationDisplayName({})).toBe('[object Object]');
    expect(normalizeCelebrationDisplayName([])).toBe('');
    expect(normalizeCelebrationDisplayName(['ダミー', '花子'])).toBe('ダミー,花子');
    expect(normalizeCelebrationDisplayName(['a', 'b'])).toBe('a,b');
  });

  it('全角文字・絵文字はそのまま保持する', () => {
    expect(normalizeCelebrationDisplayName('テストタロウ')).toBe('テストタロウ');
    expect(normalizeCelebrationDisplayName('😀テスト太郎😀')).toBe('😀テスト太郎😀');
    expect(normalizeCelebrationDisplayName('🎉 サンプル 🎉')).toBe('🎉 サンプル 🎉');
    expect(normalizeCelebrationDisplayName('ダミー😀😀花子')).toBe('ダミー😀😀花子');
  });

  it('ゼロ幅スペースは空白として扱わず保持する', () => {
    expect(normalizeCelebrationDisplayName('a\u200Bb')).toBe('a\u200Bb');
  });

  it('巨大な文字列でも空白を正規化する', () => {
    const body = 'あ'.repeat(10000);
    expect(normalizeCelebrationDisplayName(body)).toBe(body);
    expect(normalizeCelebrationDisplayName(`  ${body}  `)).toBe(body);
    expect(normalizeCelebrationDisplayName(`${'a'.repeat(5000)}   ${'b'.repeat(5000)}`)).toBe(
      `${'a'.repeat(5000)} ${'b'.repeat(5000)}`,
    );
    expect(normalizeCelebrationDisplayName(' '.repeat(10000))).toBe('');
  });
});

describe('stripCreatorSuffixFromDisplayName', () => {
  it('サフィックスがない表示名は正規化してそのまま返す', () => {
    expect(stripCreatorSuffixFromDisplayName('テスト太郎')).toBe('テスト太郎');
    expect(stripCreatorSuffixFromDisplayName('  サンプル花子  ')).toBe('サンプル花子');
    expect(stripCreatorSuffixFromDisplayName('テスト   太郎')).toBe('テスト 太郎');
    expect(stripCreatorSuffixFromDisplayName('ダミー　視聴者')).toBe('ダミー 視聴者');
  });

  it('半角 @ 以降を取り除く', () => {
    expect(stripCreatorSuffixFromDisplayName('テスト太郎@チャンネル')).toBe('テスト太郎');
    expect(stripCreatorSuffixFromDisplayName('テスト太郎@channel')).toBe('テスト太郎');
    expect(stripCreatorSuffixFromDisplayName('テスト太郎 @ チャンネル')).toBe('テスト太郎');
    expect(stripCreatorSuffixFromDisplayName('テスト太郎 @チャンネル')).toBe('テスト太郎');
    expect(stripCreatorSuffixFromDisplayName('dummy@example')).toBe('dummy');
  });

  it('全角 ＠ 以降を取り除く', () => {
    expect(stripCreatorSuffixFromDisplayName('テスト太郎＠チャンネル')).toBe('テスト太郎');
    expect(stripCreatorSuffixFromDisplayName('テスト太郎＠channel')).toBe('テスト太郎');
    expect(stripCreatorSuffixFromDisplayName('テスト太郎 ＠ チャンネル')).toBe('テスト太郎');
    expect(stripCreatorSuffixFromDisplayName('サンプル花子＠配信')).toBe('サンプル花子');
  });

  it('最初に現れた区切り以降をすべて取り除く', () => {
    expect(stripCreatorSuffixFromDisplayName('ダミー＠その1＠その2')).toBe('ダミー');
    expect(stripCreatorSuffixFromDisplayName('ダミー@その1@その2')).toBe('ダミー');
    expect(stripCreatorSuffixFromDisplayName('ダミー＠その1@その2')).toBe('ダミー');
    expect(stripCreatorSuffixFromDisplayName('ダミー@その1＠その2')).toBe('ダミー');
  });

  it('先頭が @ / ＠ の場合は空文字になる', () => {
    expect(stripCreatorSuffixFromDisplayName('@チャンネル')).toBe('');
    expect(stripCreatorSuffixFromDisplayName('＠チャンネル')).toBe('');
    expect(stripCreatorSuffixFromDisplayName('@channel')).toBe('');
    expect(stripCreatorSuffixFromDisplayName(' @ チャンネル ')).toBe('');
  });

  it('@ / ＠ の後ろに何もない場合は区切り文字が残る', () => {
    expect(stripCreatorSuffixFromDisplayName('テスト太郎@')).toBe('テスト太郎@');
    expect(stripCreatorSuffixFromDisplayName('テスト太郎＠')).toBe('テスト太郎＠');
    expect(stripCreatorSuffixFromDisplayName('@')).toBe('@');
    expect(stripCreatorSuffixFromDisplayName('＠')).toBe('＠');
    expect(stripCreatorSuffixFromDisplayName('テスト太郎＠ ')).toBe('テスト太郎＠');
    expect(stripCreatorSuffixFromDisplayName('テスト太郎 @ ')).toBe('テスト太郎 @');
    expect(stripCreatorSuffixFromDisplayName('ダミー ＠')).toBe('ダミー ＠');
  });

  it('サフィックス除去の前に空白を正規化する', () => {
    expect(stripCreatorSuffixFromDisplayName('  テスト   太郎  @  チャンネル  ')).toBe('テスト 太郎');
    expect(stripCreatorSuffixFromDisplayName('テスト\t太郎\n＠\tチャンネル')).toBe('テスト 太郎');
    expect(stripCreatorSuffixFromDisplayName('テスト　太郎＠チャンネル')).toBe('テスト 太郎');
  });

  it('null / undefined / 空文字 / 空白だけは空文字を返す', () => {
    expect(stripCreatorSuffixFromDisplayName(null)).toBe('');
    expect(stripCreatorSuffixFromDisplayName(undefined)).toBe('');
    expect(stripCreatorSuffixFromDisplayName('')).toBe('');
    expect(stripCreatorSuffixFromDisplayName('   ')).toBe('');
    expect(stripCreatorSuffixFromDisplayName('　　')).toBe('');
    expect(stripCreatorSuffixFromDisplayName('\t\n')).toBe('');
  });

  it('数値や真偽値は文字列化してから処理する', () => {
    expect(stripCreatorSuffixFromDisplayName(0)).toBe('0');
    expect(stripCreatorSuffixFromDisplayName(123)).toBe('123');
    expect(stripCreatorSuffixFromDisplayName(NaN)).toBe('NaN');
    expect(stripCreatorSuffixFromDisplayName(Infinity)).toBe('Infinity');
    expect(stripCreatorSuffixFromDisplayName(true)).toBe('true');
    expect(stripCreatorSuffixFromDisplayName(false)).toBe('false');
    expect(stripCreatorSuffixFromDisplayName({})).toBe('[object Object]');
    expect(stripCreatorSuffixFromDisplayName([])).toBe('');
  });

  it('全角文字・絵文字を含む本体は保持し、サフィックス側の絵文字は取り除く', () => {
    expect(stripCreatorSuffixFromDisplayName('😀テスト太郎')).toBe('😀テスト太郎');
    expect(stripCreatorSuffixFromDisplayName('🎉サンプル花子🎉')).toBe('🎉サンプル花子🎉');
    expect(stripCreatorSuffixFromDisplayName('テスト太郎@🎉チャンネル')).toBe('テスト太郎');
    expect(stripCreatorSuffixFromDisplayName('テスト太郎＠😀配信')).toBe('テスト太郎');
    expect(stripCreatorSuffixFromDisplayName('ダミー😀＠😀')).toBe('ダミー😀');
  });

  it('巨大な文字列でもサフィックスを取り除く', () => {
    const body = 'あ'.repeat(10000);
    expect(stripCreatorSuffixFromDisplayName(body)).toBe(body);
    expect(stripCreatorSuffixFromDisplayName(`${body}@${'x'.repeat(10000)}`)).toBe(body);
    expect(stripCreatorSuffixFromDisplayName(`${body}＠${'x'.repeat(10000)}`)).toBe(body);
    expect(stripCreatorSuffixFromDisplayName(`@${'x'.repeat(10000)}`)).toBe('');
  });
});
