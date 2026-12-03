import { describe, it, expect } from 'vitest';
import { stripMarkdownCode } from './siteLinkHealth.js';

// siteLinkHealth.extra.test.js — stripMarkdownCode のみ対象
// （extractInternalLinks / resolveRelativeLink / resolveLinkCandidates /
//   findBrokenInternalLinks / findMetaUrlMismatches の既存テストとは重複させない）
// 期待値は実装に基づく:
// - String(text || '') で文字列化する（falsy な入力は ''）
// - ```[\s\S]*?```（非貪欲・改行を含む）を ' ' へ置換する
// - 次に `[^`\n]*`（改行を含まない inline code）を ' ' へ置換する

describe('stripMarkdownCode', () => {
  describe('falsy / 空入力', () => {
    it('null / undefined / 空文字は空文字を返す', () => {
      expect(stripMarkdownCode(null)).toBe('');
      expect(stripMarkdownCode(undefined)).toBe('');
      expect(stripMarkdownCode()).toBe('');
      expect(stripMarkdownCode('')).toBe('');
    });

    it('0 / false / NaN は falsy なので空文字を返す', () => {
      expect(stripMarkdownCode(0)).toBe('');
      expect(stripMarkdownCode(false)).toBe('');
      expect(stripMarkdownCode(NaN)).toBe('');
    });

    it('空白だけの文字列はそのまま返す', () => {
      expect(stripMarkdownCode(' ')).toBe(' ');
      expect(stripMarkdownCode('   ')).toBe('   ');
      expect(stripMarkdownCode('\n')).toBe('\n');
      expect(stripMarkdownCode('\t')).toBe('\t');
      expect(stripMarkdownCode(' \n\t ')).toBe(' \n\t ');
    });
  });

  describe('文字列でない truthy な入力は String 化される', () => {
    it('数値・真偽値は文字列化される', () => {
      expect(stripMarkdownCode(123)).toBe('123');
      expect(stripMarkdownCode(-1)).toBe('-1');
      expect(stripMarkdownCode(1.5)).toBe('1.5');
      expect(stripMarkdownCode(true)).toBe('true');
    });

    it('オブジェクト・配列は String 化された結果が処理される', () => {
      expect(stripMarkdownCode({})).toBe('[object Object]');
      expect(stripMarkdownCode([])).toBe('');
      expect(stripMarkdownCode(['`a`'])).toBe(' ');
      expect(stripMarkdownCode(new String('`a`'))).toBe(' ');
    });
  });

  describe('コードを含まない通常のテキストはそのまま返す', () => {
    it('プレーンテキスト・リンク記法は変更しない', () => {
      expect(stripMarkdownCode('plain text')).toBe('plain text');
      expect(stripMarkdownCode('作り物の文章です。次の行です。')).toBe(
        '作り物の文章です。次の行です。'
      );
      expect(stripMarkdownCode('[link](https://example.com)')).toBe(
        '[link](https://example.com)'
      );
      expect(stripMarkdownCode('# 見出し\n\n- 項目1\n- 項目2')).toBe(
        '# 見出し\n\n- 項目1\n- 項目2'
      );
    });

    it('バッククォートが単独で閉じられていない場合は変更しない', () => {
      expect(stripMarkdownCode('`abc')).toBe('`abc');
      expect(stripMarkdownCode('abc`')).toBe('abc`');
      expect(stripMarkdownCode('`')).toBe('`');
      expect(stripMarkdownCode('\n`\n')).toBe('\n`\n');
    });
  });

  describe('inline code (`...`)', () => {
    it('inline code 全体が空白 1 つになる', () => {
      expect(stripMarkdownCode('`code`')).toBe(' ');
      expect(stripMarkdownCode('`a`')).toBe(' ');
      expect(stripMarkdownCode('``')).toBe(' ');
      expect(stripMarkdownCode('` `')).toBe(' ');
      expect(stripMarkdownCode('`  `')).toBe(' ');
      expect(stripMarkdownCode('`123`')).toBe(' ');
    });

    it('前後の文字と空白は保持され、置換分の空白が加わる', () => {
      expect(stripMarkdownCode('a `code` b')).toBe('a   b');
      expect(stripMarkdownCode('a `` b')).toBe('a   b');
      expect(stripMarkdownCode('\t`x`\t')).toBe('\t \t');
      expect(stripMarkdownCode('[a](`b`)')).toBe('[a]( )');
    });

    it('複数の inline code はそれぞれ空白 1 つになる', () => {
      expect(stripMarkdownCode('`a``b`')).toBe('  ');
      expect(stripMarkdownCode('`a`b`c`')).toBe(' b ');
      expect(stripMarkdownCode('a`b`c`d`e')).toBe('a c e');
      expect(stripMarkdownCode('`a` \n `b`')).toBe('  \n  ');
    });

    it('先頭の空 inline code と後続の余分なバッククォート', () => {
      expect(stripMarkdownCode('``a`')).toBe(' a`');
      expect(stripMarkdownCode('``a``')).toBe(' a ');
      expect(stripMarkdownCode('`a`b`')).toBe(' b`');
    });

    it('改行を含む inline code は置換されない（\\n は対象外）', () => {
      expect(stripMarkdownCode('`a\nb`')).toBe('`a\nb`');
      expect(stripMarkdownCode('`a\r\nb`')).toBe('`a\r\nb`');
    });

    it('\\r のみ（\\n なし）は inline code として置換される', () => {
      expect(stripMarkdownCode('`a\rb`')).toBe(' ');
    });

    it('コード内側のリンク記法ごと潰れ、外側のリンクは残る', () => {
      expect(stripMarkdownCode('`[x](y)` and [z](w)')).toBe('  and [z](w)');
    });
  });

  describe('fenced code block (```...```)', () => {
    it('ブロック全体が空白 1 つになる', () => {
      expect(stripMarkdownCode('```\ncode\n```')).toBe(' ');
      expect(stripMarkdownCode('```\n```')).toBe(' ');
      expect(stripMarkdownCode('``````')).toBe(' ');
      expect(stripMarkdownCode('``` ```')).toBe(' ');
      expect(stripMarkdownCode('```js\r\ncode\r\n```')).toBe(' ');
    });

    it('言語指定やブロック内の inline code を含んでも全体が潰れる', () => {
      expect(stripMarkdownCode('```js\nconst a = 1;\n```')).toBe(' ');
      expect(stripMarkdownCode('```\na `b` c\n```')).toBe(' ');
      expect(stripMarkdownCode('```[x](y)``` [z](w)')).toBe('  [z](w)');
    });

    it('前後の文字は保持される', () => {
      expect(stripMarkdownCode('x```js\ncode\n```y')).toBe('x y');
      expect(stripMarkdownCode('``` ``` extra `x`')).toBe('  extra  ');
    });

    it('複数のブロックはそれぞれ空白 1 つになり、非貪欲に最短で閉じる', () => {
      expect(stripMarkdownCode('```a``` mid ```b```')).toBe('  mid  ');
      expect(stripMarkdownCode('```a```b```c```')).toBe(' b ');
    });

    it('閉じられていない fenced block は fenced としては置換されない', () => {
      // 先頭の ``` は inline 規則で先頭 2 個だけが空白になり、残りが残る
      expect(stripMarkdownCode('```')).toBe(' `');
      expect(stripMarkdownCode('```\ncode')).toBe(' `\ncode');
      expect(stripMarkdownCode('```\ncode\n')).toBe(' `\ncode\n');
      expect(stripMarkdownCode('text```code')).toBe('text `code');
    });

    it('バッククォートが 4 個・5 個だけの場合は inline 規則のみが働く', () => {
      expect(stripMarkdownCode('````')).toBe('  ');
      expect(stripMarkdownCode('`````')).toBe('  `');
      expect(stripMarkdownCode('```a````')).toBe(' `');
      expect(stripMarkdownCode('```a``')).toBe('  `');
      expect(stripMarkdownCode('```a`')).toBe('  ');
    });
  });

  describe('全角文字・絵文字・サロゲートペア', () => {
    it('全角文字はそのまま保持され、コード内だけが潰れる', () => {
      expect(stripMarkdownCode('全角`コード`絵文字😀')).toBe('全角 絵文字😀');
      expect(stripMarkdownCode('`全角`')).toBe(' ');
      expect(stripMarkdownCode('１２３`４５６`７８９')).toBe('１２３ ７８９');
      expect(stripMarkdownCode('```\n全角の作り物コード\n```')).toBe(' ');
    });

    it('絵文字・サロゲートペアを含むコードも潰れる', () => {
      expect(stripMarkdownCode('`😀🎉`')).toBe(' ');
      expect(stripMarkdownCode('`😀`')).toBe(' ');
      expect(stripMarkdownCode('𐮷作り物`𐮷`')).toBe('𐮷作り物 ');
      expect(stripMarkdownCode('😀`a`😀')).toBe('😀 😀');
    });
  });

  describe('巨大な値', () => {
    it('巨大なプレーンテキストはそのまま返す', () => {
      const text = 'a'.repeat(10000);
      expect(stripMarkdownCode(text)).toBe(text);
      expect(stripMarkdownCode(text)).toHaveLength(10000);
    });

    it('巨大な inline code は空白 1 つになる', () => {
      expect(stripMarkdownCode('`' + 'a'.repeat(10000) + '`')).toBe(' ');
      expect(stripMarkdownCode('`' + '😀'.repeat(1000) + '`')).toBe(' ');
    });

    it('巨大な fenced block は空白 1 つになる', () => {
      expect(stripMarkdownCode('```' + 'x\n'.repeat(5000) + '```')).toBe(' ');
    });

    it('閉じられていない巨大な inline code は変更しない', () => {
      const text = '`' + 'a'.repeat(10000);
      expect(stripMarkdownCode(text)).toBe(text);
      expect(stripMarkdownCode(text)).toHaveLength(10001);
    });
  });
});
