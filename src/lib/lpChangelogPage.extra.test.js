import { describe, it, expect } from 'vitest';
import { isLpPublishableText } from './lpChangelogPage.js';

describe('isLpPublishableText', () => {
  describe('公開可能な通常の文', () => {
    it('通常の日本語の文は true', () => {
      expect(isLpPublishableText('新機能を追加しました')).toBe(true);
      expect(isLpPublishableText('不具合を修正しました')).toBe(true);
      expect(isLpPublishableText('表示を改善しました')).toBe(true);
    });

    it('前後に空白があっても中身があれば true', () => {
      expect(isLpPublishableText('  新機能を追加しました  ')).toBe(true);
      expect(isLpPublishableText('\n\t新機能を追加しました\n')).toBe(true);
      expect(isLpPublishableText('　新機能を追加しました　')).toBe(true);
    });

    it('数字・英小文字だけの文は true', () => {
      expect(isLpPublishableText('12345')).toBe(true);
      expect(isLpPublishableText('０１２３')).toBe(true);
      expect(isLpPublishableText('version 2 update')).toBe(true);
      expect(isLpPublishableText('v1.2.3')).toBe(true);
    });

    it('全角文字だけの文は true', () => {
      expect(isLpPublishableText('ゼンカクモジ')).toBe(true);
      expect(isLpPublishableText('ＡＢＣＤＥ')).toBe(true);
      expect(isLpPublishableText('あいうえお')).toBe(true);
    });

    it('絵文字を含む文・絵文字だけの文は true', () => {
      expect(isLpPublishableText('🎉 新機能を追加しました ✨')).toBe(true);
      expect(isLpPublishableText('🎉')).toBe(true);
      expect(isLpPublishableText('   🎉   ')).toBe(true);
      expect(isLpPublishableText('👍👍👍')).toBe(true);
    });

    it('「無料」は「有料」を含まないので true', () => {
      expect(isLpPublishableText('無料')).toBe(true);
      expect(isLpPublishableText('無料で使えます')).toBe(true);
    });

    it('禁止語の断片だけでは false にならない', () => {
      expect(isLpPublishableText('有')).toBe(true);
      expect(isLpPublishableText('料')).toBe(true);
      expect(isLpPublishableText('LIN')).toBe(true);
      expect(isLpPublishableText('ＬＩＮ')).toBe(true);
      expect(isLpPublishableText('リファラ')).toBe(true);
      expect(isLpPublishableText('紹介')).toBe(true);
      expect(isLpPublishableText('コード')).toBe(true);
      expect(isLpPublishableText('ハードウェア')).toBe(true);
      expect(isLpPublishableText('グラフィック')).toBe(true);
      expect(isLpPublishableText('アクセラレーション')).toBe(true);
      expect(isLpPublishableText('危険')).toBe(true);
    });

    it('大文字小文字が異なる場合は一致しないものは true', () => {
      expect(isLpPublishableText('line')).toBe(true);
      expect(isLpPublishableText('Line')).toBe(true);
      expect(isLpPublishableText('ｌｉｎｅ')).toBe(true);
      expect(isLpPublishableText('gpu')).toBe(true);
      expect(isLpPublishableText('Gpu')).toBe(true);
      expect(isLpPublishableText('gPu')).toBe(true);
    });

    it('GPU の単語境界が無い場合は true', () => {
      expect(isLpPublishableText('GPUs')).toBe(true);
      expect(isLpPublishableText('XGPU')).toBe(true);
      expect(isLpPublishableText('XGPUY')).toBe(true);
      expect(isLpPublishableText('myGPU')).toBe(true);
    });

    it('ゼロ幅スペースや NUL は trim されないので true', () => {
      expect(isLpPublishableText('​')).toBe(true);
      expect(isLpPublishableText('\0')).toBe(true);
    });
  });

  describe('空・空白のみは false', () => {
    it('空文字は false', () => {
      expect(isLpPublishableText('')).toBe(false);
    });

    it('半角空白のみは false', () => {
      expect(isLpPublishableText(' ')).toBe(false);
      expect(isLpPublishableText('   ')).toBe(false);
      expect(isLpPublishableText(' '.repeat(10000))).toBe(false);
    });

    it('改行・タブ・復帰のみは false', () => {
      expect(isLpPublishableText('\n')).toBe(false);
      expect(isLpPublishableText('\t')).toBe(false);
      expect(isLpPublishableText('\r\n\t ')).toBe(false);
    });

    it('全角空白・ノーブレークスペースのみは false', () => {
      expect(isLpPublishableText('　')).toBe(false);
      expect(isLpPublishableText('　　　')).toBe(false);
      expect(isLpPublishableText(' ')).toBe(false);
      expect(isLpPublishableText('　 \n　')).toBe(false);
    });
  });

  describe('文字列でない入力は false', () => {
    it('null / undefined は false', () => {
      expect(isLpPublishableText(null)).toBe(false);
      expect(isLpPublishableText(undefined)).toBe(false);
      expect(isLpPublishableText()).toBe(false);
    });

    it('数値・真偽値・NaN は false', () => {
      expect(isLpPublishableText(0)).toBe(false);
      expect(isLpPublishableText(1)).toBe(false);
      expect(isLpPublishableText(12345)).toBe(false);
      expect(isLpPublishableText(-1)).toBe(false);
      expect(isLpPublishableText(NaN)).toBe(false);
      expect(isLpPublishableText(Infinity)).toBe(false);
      expect(isLpPublishableText(true)).toBe(false);
      expect(isLpPublishableText(false)).toBe(false);
      expect(isLpPublishableText(123n)).toBe(false);
    });

    it('オブジェクト・配列・String オブジェクトは false', () => {
      expect(isLpPublishableText({})).toBe(false);
      expect(isLpPublishableText({ toString: () => '新機能' })).toBe(false);
      expect(isLpPublishableText([])).toBe(false);
      expect(isLpPublishableText(['新機能'])).toBe(false);
      expect(isLpPublishableText(new String('新機能'))).toBe(false);
      expect(isLpPublishableText(Symbol('test'))).toBe(false);
    });
  });

  describe('禁止語: 有料', () => {
    it('「有料」を含むと false', () => {
      expect(isLpPublishableText('有料')).toBe(false);
      expect(isLpPublishableText('有料プラン')).toBe(false);
      expect(isLpPublishableText('これは有料です')).toBe(false);
      expect(isLpPublishableText('  有料  ')).toBe(false);
    });
  });

  describe('禁止語: LINE / ＬＩＮＥ', () => {
    it('「LINE」を含むと false', () => {
      expect(isLpPublishableText('LINE')).toBe(false);
      expect(isLpPublishableText('LINEで共有')).toBe(false);
      expect(isLpPublishableText('LINEスタンプ')).toBe(false);
    });

    it('全角「ＬＩＮＥ」を含むと false', () => {
      expect(isLpPublishableText('ＬＩＮＥ')).toBe(false);
      expect(isLpPublishableText('ＬＩＮＥで共有')).toBe(false);
    });
  });

  describe('禁止語: リファラル / 紹介コード / referral', () => {
    it('日本語の禁止語を含むと false', () => {
      expect(isLpPublishableText('リファラル')).toBe(false);
      expect(isLpPublishableText('紹介コード')).toBe(false);
      expect(isLpPublishableText('紹介コードを入力')).toBe(false);
    });

    it('referral は大文字小文字を問わず false', () => {
      expect(isLpPublishableText('referral')).toBe(false);
      expect(isLpPublishableText('REFERRAL')).toBe(false);
      expect(isLpPublishableText('Referral')).toBe(false);
      expect(isLpPublishableText('ReFeRrAl')).toBe(false);
      expect(isLpPublishableText('referrals')).toBe(false);
      expect(isLpPublishableText('myreferralcode')).toBe(false);
    });
  });

  describe('禁止語: GPU 案内', () => {
    it('「ハードウェアアクセラレーション」を含むと false', () => {
      expect(isLpPublishableText('ハードウェアアクセラレーション')).toBe(false);
      expect(isLpPublishableText('ハードウェアアクセラレーションを有効化')).toBe(false);
    });

    it('「グラフィックアクセラレーション」は空白の有無を問わず false', () => {
      expect(isLpPublishableText('グラフィックアクセラレーション')).toBe(false);
      expect(isLpPublishableText('グラフィック アクセラレーション')).toBe(false);
      expect(isLpPublishableText('グラフィック　アクセラレーション')).toBe(false);
      expect(isLpPublishableText('グラフィック\nアクセラレーション')).toBe(false);
      expect(isLpPublishableText('グラフィック\tアクセラレーション')).toBe(false);
      expect(isLpPublishableText('グラフィック  アクセラレーション')).toBe(false);
    });

    it('単独の「GPU」は単語境界があれば false', () => {
      expect(isLpPublishableText('GPU')).toBe(false);
      expect(isLpPublishableText(' GPU ')).toBe(false);
      expect(isLpPublishableText('GPU設定')).toBe(false);
      expect(isLpPublishableText('(GPU)')).toBe(false);
      expect(isLpPublishableText('GPU-accelerated')).toBe(false);
    });
  });

  describe('禁止語: 恐れを煽る表現', () => {
    it('対象フレーズを含むと false', () => {
      expect(isLpPublishableText('今すぐやらないと')).toBe(false);
      expect(isLpPublishableText('今すぐやらないと損します')).toBe(false);
      expect(isLpPublishableText('致命的')).toBe(false);
      expect(isLpPublishableText('致命的な不具合')).toBe(false);
      expect(isLpPublishableText('危険です')).toBe(false);
      expect(isLpPublishableText('危険です。')).toBe(false);
    });
  });

  describe('境界値・巨大な値・複合ケース', () => {
    it('巨大な公開可能な文は true', () => {
      expect(isLpPublishableText('あ'.repeat(10000))).toBe(true);
      expect(isLpPublishableText('🎉'.repeat(5000))).toBe(true);
      expect(isLpPublishableText('a'.repeat(100000))).toBe(true);
    });

    it('巨大な文の先頭・中間・末尾に禁止語があると false', () => {
      expect(isLpPublishableText('有料' + 'あ'.repeat(10000))).toBe(false);
      expect(isLpPublishableText('あ'.repeat(5000) + '有料' + 'あ'.repeat(5000))).toBe(false);
      expect(isLpPublishableText('あ'.repeat(10000) + '有料')).toBe(false);
      expect(isLpPublishableText('あ'.repeat(10000) + 'GPU ')).toBe(false);
    });

    it('複数の禁止語のうち1つでも含めば false', () => {
      expect(isLpPublishableText('有料のLINE案内')).toBe(false);
      expect(isLpPublishableText('新機能と有料プランと🎉')).toBe(false);
    });

    it('同じ入力を繰り返し判定しても結果は変わらない', () => {
      expect(isLpPublishableText('有料')).toBe(false);
      expect(isLpPublishableText('有料')).toBe(false);
      expect(isLpPublishableText('新機能を追加しました')).toBe(true);
      expect(isLpPublishableText('新機能を追加しました')).toBe(true);
      expect(isLpPublishableText('GPU')).toBe(false);
      expect(isLpPublishableText('GPU')).toBe(false);
    });

    it('1文字の公開可能な文は true', () => {
      expect(isLpPublishableText('あ')).toBe(true);
      expect(isLpPublishableText('a')).toBe(true);
      expect(isLpPublishableText('1')).toBe(true);
    });
  });
});
