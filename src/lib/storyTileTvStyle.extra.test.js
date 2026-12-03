import { describe, it, expect } from 'vitest';
import { storyTileUsesYukkuriTvStyle } from './storyTileTvStyle.js';

const TARGET = 'yukkuri-charactore-english';

describe('storyTileUsesYukkuriTvStyle', () => {
  describe('基本的な一致', () => {
    it('requestedSrc がちょうど対象文字列のとき true', () => {
      expect(storyTileUsesYukkuriTvStyle(TARGET, '')).toBe(true);
    });

    it('displaySrc がちょうど対象文字列のとき true', () => {
      expect(storyTileUsesYukkuriTvStyle('', TARGET)).toBe(true);
    });

    it('両方に対象文字列が含まれれば true', () => {
      expect(storyTileUsesYukkuriTvStyle(TARGET, TARGET)).toBe(true);
    });

    it('requestedSrc のみに含まれ displaySrc が無関係でも true', () => {
      expect(
        storyTileUsesYukkuriTvStyle(
          'chrome-extension://synthetic-id/assets/yukkuri-charactore-english/a.png',
          'https://example.invalid/default.png',
        ),
      ).toBe(true);
    });

    it('displaySrc のみに含まれ requestedSrc が無関係でも true', () => {
      expect(
        storyTileUsesYukkuriTvStyle(
          'https://example.invalid/default.png',
          'chrome-extension://synthetic-id/assets/yukkuri-charactore-english/b.png',
        ),
      ).toBe(true);
    });

    it('どちらにも含まれなければ false', () => {
      expect(
        storyTileUsesYukkuriTvStyle(
          'https://example.invalid/a.png',
          'https://example.invalid/b.png',
        ),
      ).toBe(false);
    });
  });

  describe('部分一致（前後に任意の文字）', () => {
    it('前後にパスがあっても true', () => {
      expect(
        storyTileUsesYukkuriTvStyle('/assets/yukkuri-charactore-english/icon.png', null),
      ).toBe(true);
    });

    it('クエリ文字列やフラグメントが後ろにあっても true', () => {
      expect(
        storyTileUsesYukkuriTvStyle(
          null,
          'yukkuri-charactore-english/icon.png?v=1&size=64#frag',
        ),
      ).toBe(true);
    });

    it('chrome-extension:// の URL でも true', () => {
      expect(
        storyTileUsesYukkuriTvStyle(
          'chrome-extension://abcdefghijklmnopqrstuvwxyz012345/yukkuri-charactore-english/x.png',
          undefined,
        ),
      ).toBe(true);
    });

    it('前後に記号・空白・改行・タブがあっても true', () => {
      expect(storyTileUsesYukkuriTvStyle('  \n\t==yukkuri-charactore-english==\r\n ', '')).toBe(
        true,
      );
    });

    it('文字列の先頭に含まれる場合も true', () => {
      expect(storyTileUsesYukkuriTvStyle('yukkuri-charactore-english/rest', '')).toBe(true);
    });

    it('文字列の末尾に含まれる場合も true', () => {
      expect(storyTileUsesYukkuriTvStyle('prefix/yukkuri-charactore-english', '')).toBe(true);
    });

    it('繰り返し現れても true', () => {
      expect(
        storyTileUsesYukkuriTvStyle(
          'yukkuri-charactore-english/yukkuri-charactore-english',
          '',
        ),
      ).toBe(true);
    });
  });

  describe('大文字小文字と綴り（区別する）', () => {
    it('全て大文字の YUKKURI-CHARACTORE-ENGLISH は false', () => {
      expect(storyTileUsesYukkuriTvStyle('YUKKURI-CHARACTORE-ENGLISH', '')).toBe(false);
      expect(storyTileUsesYukkuriTvStyle('', 'YUKKURI-CHARACTORE-ENGLISH')).toBe(false);
    });

    it('先頭だけ大文字の Yukkuri-charactore-english は false', () => {
      expect(storyTileUsesYukkuriTvStyle('Yukkuri-charactore-english', '')).toBe(false);
    });

    it('一部だけ大文字が混ざると false', () => {
      expect(storyTileUsesYukkuriTvStyle('yukkuri-charactore-English', '')).toBe(false);
      expect(storyTileUsesYukkuriTvStyle('yukkuri-Charactore-english', '')).toBe(false);
    });

    it('綴りが1文字違う yukkuri-character-english は false', () => {
      expect(storyTileUsesYukkuriTvStyle('yukkuri-character-english', '')).toBe(false);
      expect(storyTileUsesYukkuriTvStyle('', 'assets/yukkuri-character-english/a.png')).toBe(
        false,
      );
    });

    it('末尾が1文字欠けた yukkuri-charactore-englis は false', () => {
      expect(storyTileUsesYukkuriTvStyle('yukkuri-charactore-englis', '')).toBe(false);
    });

    it('先頭が1文字欠けた ukkuri-charactore-english は false', () => {
      expect(storyTileUsesYukkuriTvStyle('ukkuri-charactore-english', '')).toBe(false);
    });

    it('途中に余分な文字が入った yukkuri-charactore--english は false', () => {
      expect(storyTileUsesYukkuriTvStyle('yukkuri-charactore--english', '')).toBe(false);
    });

    it('ハイフンがアンダースコアの yukkuri_charactore_english は false', () => {
      expect(storyTileUsesYukkuriTvStyle('yukkuri_charactore_english', '')).toBe(false);
    });

    it('断片だけでは false', () => {
      expect(storyTileUsesYukkuriTvStyle('yukkuri', 'charactore')).toBe(false);
      expect(storyTileUsesYukkuriTvStyle('yukkuri-charactore', '')).toBe(false);
      expect(storyTileUsesYukkuriTvStyle('charactore-english', '')).toBe(false);
      expect(storyTileUsesYukkuriTvStyle('english', '')).toBe(false);
    });

    it('2つの引数に分割されて現れても合体して判定されないので false', () => {
      expect(storyTileUsesYukkuriTvStyle('yukkuri-charactore-', 'english')).toBe(false);
      expect(storyTileUsesYukkuriTvStyle('yukkuri-', 'charactore-english')).toBe(false);
    });
  });

  describe('null / undefined / 空文字', () => {
    it('両方 null なら false', () => {
      expect(storyTileUsesYukkuriTvStyle(null, null)).toBe(false);
    });

    it('両方 undefined なら false', () => {
      expect(storyTileUsesYukkuriTvStyle(undefined, undefined)).toBe(false);
    });

    it('引数を省略すると false', () => {
      expect(storyTileUsesYukkuriTvStyle()).toBe(false);
    });

    it('片方だけ省略 / null でももう片方で判定する', () => {
      expect(storyTileUsesYukkuriTvStyle(undefined, TARGET)).toBe(true);
      expect(storyTileUsesYukkuriTvStyle(TARGET, undefined)).toBe(true);
      expect(storyTileUsesYukkuriTvStyle(null, TARGET)).toBe(true);
      expect(storyTileUsesYukkuriTvStyle(TARGET, null)).toBe(true);
    });

    it('両方空文字なら false', () => {
      expect(storyTileUsesYukkuriTvStyle('', '')).toBe(false);
    });

    it('片方が空文字で片方が無関係な文字列なら false', () => {
      expect(storyTileUsesYukkuriTvStyle('', 'default.png')).toBe(false);
      expect(storyTileUsesYukkuriTvStyle('default.png', '')).toBe(false);
    });

    it('空白だけの文字列は false', () => {
      expect(storyTileUsesYukkuriTvStyle(' ', '   ')).toBe(false);
      expect(storyTileUsesYukkuriTvStyle('\n\t\r\n', '　')).toBe(false);
    });

    it('文字列の "null" / "undefined" は対象を含まないので false', () => {
      expect(storyTileUsesYukkuriTvStyle('null', 'undefined')).toBe(false);
    });
  });

  describe('文字列でない入力（String 変換）', () => {
    it('数値は文字列化しても対象を含まないので false', () => {
      expect(storyTileUsesYukkuriTvStyle(0, 0)).toBe(false);
      expect(storyTileUsesYukkuriTvStyle(123, 456)).toBe(false);
      expect(storyTileUsesYukkuriTvStyle(-1, 1.5)).toBe(false);
      expect(storyTileUsesYukkuriTvStyle(NaN, Infinity)).toBe(false);
    });

    it('真偽値は文字列化しても対象を含まないので false', () => {
      expect(storyTileUsesYukkuriTvStyle(true, false)).toBe(false);
    });

    it('toString で対象文字列を返すオブジェクトは true', () => {
      const synthetic = {
        toString() {
          return 'synthetic/yukkuri-charactore-english/obj.png';
        },
      };
      expect(storyTileUsesYukkuriTvStyle(synthetic, '')).toBe(true);
      expect(storyTileUsesYukkuriTvStyle('', synthetic)).toBe(true);
    });

    it('toString で無関係な文字列を返すオブジェクトは false', () => {
      const synthetic = {
        toString() {
          return 'synthetic/default.png';
        },
      };
      expect(storyTileUsesYukkuriTvStyle(synthetic, synthetic)).toBe(false);
    });

    it('通常のオブジェクトは "[object Object]" になるので false', () => {
      expect(storyTileUsesYukkuriTvStyle({}, {})).toBe(false);
      expect(storyTileUsesYukkuriTvStyle({ src: TARGET }, '')).toBe(false);
    });

    it('配列は文字列化して判定される', () => {
      expect(storyTileUsesYukkuriTvStyle([TARGET], '')).toBe(true);
      expect(storyTileUsesYukkuriTvStyle(['a', TARGET, 'b'], '')).toBe(true);
      expect(storyTileUsesYukkuriTvStyle([], [])).toBe(false);
      expect(storyTileUsesYukkuriTvStyle(['default.png'], ['other.png'])).toBe(false);
    });

    it('BigInt は文字列化しても対象を含まないので false', () => {
      expect(storyTileUsesYukkuriTvStyle(10n, 20n)).toBe(false);
    });
  });

  describe('全角文字・絵文字・多言語文字', () => {
    it('前後に全角文字があっても true', () => {
      expect(
        storyTileUsesYukkuriTvStyle('合成テスト用／yukkuri-charactore-english／画像.png', ''),
      ).toBe(true);
    });

    it('前後に絵文字があっても true', () => {
      expect(storyTileUsesYukkuriTvStyle('📺✨yukkuri-charactore-english🎬🍀', '')).toBe(true);
      expect(storyTileUsesYukkuriTvStyle('', '😀yukkuri-charactore-english😀')).toBe(true);
    });

    it('絵文字や全角文字だけでは false', () => {
      expect(storyTileUsesYukkuriTvStyle('📺✨🎬', '合成テスト用画像')).toBe(false);
    });

    it('全角英字で書いた対象文字列は一致しないので false', () => {
      expect(storyTileUsesYukkuriTvStyle('ｙｕｋｋｕｒｉ－ｃｈａｒａｃｔｏｒｅ－ｅｎｇｌｉｓｈ', '')).toBe(
        false,
      );
    });

    it('サロゲートペアや結合文字が前後にあっても true', () => {
      expect(storyTileUsesYukkuriTvStyle('𐮷野家風yukkuri-charactore-english', '')).toBe(true);
      expect(storyTileUsesYukkuriTvStyle('éyukkuri-charactore-english', '')).toBe(true);
    });

    it('ゼロ幅文字が対象文字列の途中に入ると一致しないので false', () => {
      expect(storyTileUsesYukkuriTvStyle('yukkuri-charactore-​english', '')).toBe(false);
    });
  });

  describe('巨大な値', () => {
    it('巨大な文字列の末尾に対象が含まれれば true', () => {
      const huge = 'a'.repeat(100_000) + TARGET;
      expect(storyTileUsesYukkuriTvStyle(huge, '')).toBe(true);
      expect(storyTileUsesYukkuriTvStyle('', huge)).toBe(true);
    });

    it('巨大な文字列の先頭に対象が含まれれば true', () => {
      const huge = TARGET + 'b'.repeat(100_000);
      expect(storyTileUsesYukkuriTvStyle(huge, null)).toBe(true);
    });

    it('巨大な文字列の中央に対象が含まれれば true', () => {
      const huge = 'x'.repeat(50_000) + '/' + TARGET + '/' + 'y'.repeat(50_000);
      expect(storyTileUsesYukkuriTvStyle(huge, '')).toBe(true);
    });

    it('巨大な文字列でも対象が無ければ false', () => {
      const huge = 'z'.repeat(200_000);
      expect(storyTileUsesYukkuriTvStyle(huge, huge)).toBe(false);
    });

    it('巨大な文字列の中に惜しい綴り違いだけなら false', () => {
      const huge = 'a'.repeat(50_000) + 'yukkuri-character-english' + 'a'.repeat(50_000);
      expect(storyTileUsesYukkuriTvStyle(huge, '')).toBe(false);
    });

    it('巨大な繰り返しパターンでも境界を跨いだ一致はしないので false', () => {
      const huge = 'yukkuri-charactore-englis'.repeat(10_000);
      expect(storyTileUsesYukkuriTvStyle(huge, '')).toBe(false);
    });
  });

  describe('境界値', () => {
    it('対象より1文字短い接頭辞は false、対象ちょうどは true', () => {
      expect(storyTileUsesYukkuriTvStyle(TARGET.slice(0, -1), '')).toBe(false);
      expect(storyTileUsesYukkuriTvStyle(TARGET, '')).toBe(true);
      expect(storyTileUsesYukkuriTvStyle(TARGET + 'x', '')).toBe(true);
    });

    it('1文字だけの入力は false', () => {
      expect(storyTileUsesYukkuriTvStyle('y', 'e')).toBe(false);
      expect(storyTileUsesYukkuriTvStyle('-', '/')).toBe(false);
    });

    it('戻り値は常に boolean である', () => {
      expect(typeof storyTileUsesYukkuriTvStyle(TARGET, '')).toBe('boolean');
      expect(typeof storyTileUsesYukkuriTvStyle('', '')).toBe('boolean');
      expect(typeof storyTileUsesYukkuriTvStyle(null, undefined)).toBe('boolean');
      expect(typeof storyTileUsesYukkuriTvStyle(123, {})).toBe('boolean');
    });
  });
});