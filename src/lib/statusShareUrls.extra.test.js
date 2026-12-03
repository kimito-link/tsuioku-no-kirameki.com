import { describe, it, expect } from 'vitest';
import { buildStatusShareUrls } from './statusShareUrls.js';

describe('buildStatusShareUrls', () => {
  describe('基本形', () => {
    it('末尾スラッシュなしのオリジンと通常トークンで3つのURLを組み立てる', () => {
      const result = buildStatusShareUrls('https://example.test', 'tok-abc');
      expect(result).toEqual({
        statusUrl: 'https://example.test/?v=tok-abc',
        liveViewUrl: 'https://example.test/live-view?v=tok-abc',
        ingestUrl: 'https://example.test/api/status',
      });
    });

    it('戻り値は statusUrl / liveViewUrl / ingestUrl の3キーのみを持つ', () => {
      const result = buildStatusShareUrls('https://example.test', 'tok-abc');
      expect(Object.keys(result).sort()).toEqual(['ingestUrl', 'liveViewUrl', 'statusUrl']);
    });

    it('ingestUrl にはトークンが含まれない', () => {
      const result = buildStatusShareUrls('https://example.test', 'tok-secret-xyz');
      expect(result.ingestUrl).toBe('https://example.test/api/status');
      expect(result.ingestUrl).not.toContain('tok-secret-xyz');
      expect(result.ingestUrl).not.toContain('?v=');
    });

    it('ハイフン・アンダースコア・ドットを含むトークンはそのまま残る', () => {
      const result = buildStatusShareUrls('https://example.test', 'tok_abc-123.def');
      expect(result.statusUrl).toBe('https://example.test/?v=tok_abc-123.def');
      expect(result.liveViewUrl).toBe('https://example.test/live-view?v=tok_abc-123.def');
    });
  });

  describe('appOrigin の末尾スラッシュ正規化', () => {
    it('末尾スラッシュ0個', () => {
      const result = buildStatusShareUrls('https://example.test', 'tok-abc');
      expect(result.statusUrl).toBe('https://example.test/?v=tok-abc');
      expect(result.liveViewUrl).toBe('https://example.test/live-view?v=tok-abc');
      expect(result.ingestUrl).toBe('https://example.test/api/status');
    });

    it('末尾スラッシュ1個は落とされる', () => {
      const result = buildStatusShareUrls('https://example.test/', 'tok-abc');
      expect(result).toEqual({
        statusUrl: 'https://example.test/?v=tok-abc',
        liveViewUrl: 'https://example.test/live-view?v=tok-abc',
        ingestUrl: 'https://example.test/api/status',
      });
    });

    it('末尾スラッシュ2個はすべて落とされる', () => {
      const result = buildStatusShareUrls('https://example.test//', 'tok-abc');
      expect(result.statusUrl).toBe('https://example.test/?v=tok-abc');
      expect(result.liveViewUrl).toBe('https://example.test/live-view?v=tok-abc');
      expect(result.ingestUrl).toBe('https://example.test/api/status');
    });

    it('末尾スラッシュ多数はすべて落とされる', () => {
      const result = buildStatusShareUrls('https://example.test/////', 'tok-abc');
      expect(result.statusUrl).toBe('https://example.test/?v=tok-abc');
      expect(result.liveViewUrl).toBe('https://example.test/live-view?v=tok-abc');
      expect(result.ingestUrl).toBe('https://example.test/api/status');
    });

    it('パスを含むオリジンの末尾スラッシュも落とされる', () => {
      const result = buildStatusShareUrls('https://example.test/app/', 'tok-abc');
      expect(result.statusUrl).toBe('https://example.test/app/?v=tok-abc');
      expect(result.liveViewUrl).toBe('https://example.test/app/live-view?v=tok-abc');
      expect(result.ingestUrl).toBe('https://example.test/app/api/status');
    });

    it('パスを含むオリジンで末尾スラッシュなしはそのまま', () => {
      const result = buildStatusShareUrls('https://example.test/app', 'tok-abc');
      expect(result.statusUrl).toBe('https://example.test/app/?v=tok-abc');
      expect(result.ingestUrl).toBe('https://example.test/app/api/status');
    });

    it('オリジンがスラッシュのみの場合は空文字になる', () => {
      const result = buildStatusShareUrls('///', 'tok-abc');
      expect(result).toEqual({
        statusUrl: '/?v=tok-abc',
        liveViewUrl: '/live-view?v=tok-abc',
        ingestUrl: '/api/status',
      });
    });

    it('オリジンがスラッシュ1つの場合は空文字になる', () => {
      const result = buildStatusShareUrls('/', 'tok-abc');
      expect(result.statusUrl).toBe('/?v=tok-abc');
      expect(result.liveViewUrl).toBe('/live-view?v=tok-abc');
      expect(result.ingestUrl).toBe('/api/status');
    });
  });

  describe('appOrigin が空文字 / null / undefined / 数値', () => {
    it('appOrigin が空文字', () => {
      const result = buildStatusShareUrls('', 'tok-abc');
      expect(result).toEqual({
        statusUrl: '/?v=tok-abc',
        liveViewUrl: '/live-view?v=tok-abc',
        ingestUrl: '/api/status',
      });
    });

    it('appOrigin が null', () => {
      const result = buildStatusShareUrls(null, 'tok-abc');
      expect(result).toEqual({
        statusUrl: '/?v=tok-abc',
        liveViewUrl: '/live-view?v=tok-abc',
        ingestUrl: '/api/status',
      });
    });

    it('appOrigin が undefined', () => {
      const result = buildStatusShareUrls(undefined, 'tok-abc');
      expect(result).toEqual({
        statusUrl: '/?v=tok-abc',
        liveViewUrl: '/live-view?v=tok-abc',
        ingestUrl: '/api/status',
      });
    });

    it('appOrigin を省略した場合は undefined と同じ', () => {
      const result = buildStatusShareUrls();
      expect(result).toEqual({
        statusUrl: '/?v=',
        liveViewUrl: '/live-view?v=',
        ingestUrl: '/api/status',
      });
    });

    it('appOrigin が数値 123 は文字列化される', () => {
      const result = buildStatusShareUrls(123, 'tok-abc');
      expect(result).toEqual({
        statusUrl: '123/?v=tok-abc',
        liveViewUrl: '123/live-view?v=tok-abc',
        ingestUrl: '123/api/status',
      });
    });

    it('appOrigin が数値 0 は文字列 "0" になる（nullish ではない）', () => {
      const result = buildStatusShareUrls(0, 'tok-abc');
      expect(result).toEqual({
        statusUrl: '0/?v=tok-abc',
        liveViewUrl: '0/live-view?v=tok-abc',
        ingestUrl: '0/api/status',
      });
    });

    it('appOrigin が真偽値 false は文字列化される', () => {
      const result = buildStatusShareUrls(false, 'tok-abc');
      expect(result.statusUrl).toBe('false/?v=tok-abc');
      expect(result.ingestUrl).toBe('false/api/status');
    });
  });

  describe('viewToken が空文字 / null / undefined / 数値', () => {
    it('viewToken が空文字', () => {
      const result = buildStatusShareUrls('https://example.test', '');
      expect(result).toEqual({
        statusUrl: 'https://example.test/?v=',
        liveViewUrl: 'https://example.test/live-view?v=',
        ingestUrl: 'https://example.test/api/status',
      });
    });

    it('viewToken が null', () => {
      const result = buildStatusShareUrls('https://example.test', null);
      expect(result.statusUrl).toBe('https://example.test/?v=');
      expect(result.liveViewUrl).toBe('https://example.test/live-view?v=');
      expect(result.ingestUrl).toBe('https://example.test/api/status');
    });

    it('viewToken が undefined', () => {
      const result = buildStatusShareUrls('https://example.test', undefined);
      expect(result.statusUrl).toBe('https://example.test/?v=');
      expect(result.liveViewUrl).toBe('https://example.test/live-view?v=');
    });

    it('viewToken が数値 123 は文字列化される', () => {
      const result = buildStatusShareUrls('https://example.test', 123);
      expect(result.statusUrl).toBe('https://example.test/?v=123');
      expect(result.liveViewUrl).toBe('https://example.test/live-view?v=123');
    });

    it('viewToken が数値 0 は文字列 "0" になる（nullish ではない）', () => {
      const result = buildStatusShareUrls('https://example.test', 0);
      expect(result.statusUrl).toBe('https://example.test/?v=0');
      expect(result.liveViewUrl).toBe('https://example.test/live-view?v=0');
    });

    it('viewToken が負数は文字列化される', () => {
      const result = buildStatusShareUrls('https://example.test', -1);
      expect(result.statusUrl).toBe('https://example.test/?v=-1');
    });

    it('両方 null の場合', () => {
      const result = buildStatusShareUrls(null, null);
      expect(result).toEqual({
        statusUrl: '/?v=',
        liveViewUrl: '/live-view?v=',
        ingestUrl: '/api/status',
      });
    });

    it('両方 undefined の場合', () => {
      const result = buildStatusShareUrls(undefined, undefined);
      expect(result).toEqual({
        statusUrl: '/?v=',
        liveViewUrl: '/live-view?v=',
        ingestUrl: '/api/status',
      });
    });
  });

  describe('viewToken の encodeURIComponent', () => {
    it('& は %26 になる', () => {
      const result = buildStatusShareUrls('https://example.test', 'a&b');
      expect(result.statusUrl).toBe('https://example.test/?v=a%26b');
      expect(result.liveViewUrl).toBe('https://example.test/live-view?v=a%26b');
    });

    it('= は %3D になる', () => {
      const result = buildStatusShareUrls('https://example.test', 'a=b');
      expect(result.statusUrl).toBe('https://example.test/?v=a%3Db');
    });

    it('? は %3F になる', () => {
      const result = buildStatusShareUrls('https://example.test', 'a?b');
      expect(result.statusUrl).toBe('https://example.test/?v=a%3Fb');
    });

    it('# は %23 になる', () => {
      const result = buildStatusShareUrls('https://example.test', 'a#b');
      expect(result.statusUrl).toBe('https://example.test/?v=a%23b');
    });

    it('/ は %2F になる', () => {
      const result = buildStatusShareUrls('https://example.test', 'a/b');
      expect(result.statusUrl).toBe('https://example.test/?v=a%2Fb');
      expect(result.liveViewUrl).toBe('https://example.test/live-view?v=a%2Fb');
    });

    it('半角スペースは %20 になる', () => {
      const result = buildStatusShareUrls('https://example.test', 'a b');
      expect(result.statusUrl).toBe('https://example.test/?v=a%20b');
    });

    it('スペースのみのトークンは %20 になる', () => {
      const result = buildStatusShareUrls('https://example.test', ' ');
      expect(result.statusUrl).toBe('https://example.test/?v=%20');
    });

    it('+ は %2B になる', () => {
      const result = buildStatusShareUrls('https://example.test', 'a+b');
      expect(result.statusUrl).toBe('https://example.test/?v=a%2Bb');
    });

    it('% は %25 になり、%20 のような既存エスケープも二重にエンコードされる', () => {
      expect(buildStatusShareUrls('https://example.test', '%').statusUrl).toBe(
        'https://example.test/?v=%25',
      );
      expect(buildStatusShareUrls('https://example.test', '%20').statusUrl).toBe(
        'https://example.test/?v=%2520',
      );
    });

    it('特殊文字を組み合わせたトークン', () => {
      const result = buildStatusShareUrls('https://example.test', 'tok & = ? # / test');
      expect(result.statusUrl).toBe(
        'https://example.test/?v=tok%20%26%20%3D%20%3F%20%23%20%2F%20test',
      );
      expect(result.liveViewUrl).toBe(
        'https://example.test/live-view?v=tok%20%26%20%3D%20%3F%20%23%20%2F%20test',
      );
    });

    it("encodeURIComponent がエンコードしない文字 ~!*'() はそのまま残る", () => {
      const result = buildStatusShareUrls('https://example.test', "~!*'()");
      expect(result.statusUrl).toBe("https://example.test/?v=~!*'()");
    });

    it('タブや改行を含むトークンもエンコードされる', () => {
      expect(buildStatusShareUrls('https://example.test', 'a\tb').statusUrl).toBe(
        'https://example.test/?v=a%09b',
      );
      expect(buildStatusShareUrls('https://example.test', 'a\nb').statusUrl).toBe(
        'https://example.test/?v=a%0Ab',
      );
    });
  });

  describe('全角文字・絵文字', () => {
    it('ひらがなは UTF-8 パーセントエンコードされる', () => {
      const result = buildStatusShareUrls('https://example.test', 'あ');
      expect(result.statusUrl).toBe('https://example.test/?v=%E3%81%82');
    });

    it('全角英字 Ａ はエンコードされる', () => {
      const result = buildStatusShareUrls('https://example.test', 'Ａ');
      expect(result.statusUrl).toBe('https://example.test/?v=%EF%BC%A1');
    });

    it('全角スペースは %E3%80%80 になる', () => {
      const result = buildStatusShareUrls('https://example.test', '　');
      expect(result.statusUrl).toBe('https://example.test/?v=%E3%80%80');
    });

    it('全角文字列全体がエンコードされる', () => {
      const token = 'あいう';
      const result = buildStatusShareUrls('https://example.test', token);
      expect(result.statusUrl).toBe(
        `https://example.test/?v=${encodeURIComponent('あいう')}`,
      );
      expect(result.statusUrl).toBe(
        'https://example.test/?v=%E3%81%82%E3%81%84%E3%81%86',
      );
    });

    it('絵文字 😀 はエンコードされる', () => {
      const result = buildStatusShareUrls('https://example.test', '😀');
      expect(result.statusUrl).toBe('https://example.test/?v=%F0%9F%98%80');
      expect(result.liveViewUrl).toBe('https://example.test/live-view?v=%F0%9F%98%80');
    });

    it('絵文字 🎉 はエンコードされる', () => {
      const result = buildStatusShareUrls('https://example.test', '🎉');
      expect(result.statusUrl).toBe('https://example.test/?v=%F0%9F%8E%89');
    });

    it('英字と絵文字と全角の混在トークン', () => {
      const result = buildStatusShareUrls('https://example.test', 'tok😀あ');
      expect(result.statusUrl).toBe(
        'https://example.test/?v=tok%F0%9F%98%80%E3%81%82',
      );
    });
  });

  describe('巨大な値', () => {
    it('巨大なトークンでも切り捨てずにそのまま載せる', () => {
      const token = 'a'.repeat(10000);
      const result = buildStatusShareUrls('https://example.test', token);
      expect(result.statusUrl).toBe(`https://example.test/?v=${token}`);
      expect(result.statusUrl.length).toBe('https://example.test/?v='.length + 10000);
      expect(result.liveViewUrl).toBe(`https://example.test/live-view?v=${token}`);
      expect(result.ingestUrl).toBe('https://example.test/api/status');
    });

    it('巨大な特殊文字トークンはすべてエンコードされる', () => {
      const token = '&'.repeat(1000);
      const result = buildStatusShareUrls('https://example.test', token);
      expect(result.statusUrl).toBe(
        `https://example.test/?v=${'%26'.repeat(1000)}`,
      );
    });

    it('巨大なオリジンでも末尾スラッシュだけ落とされる', () => {
      const origin = `https://${'a'.repeat(1000)}.example.test`;
      const result = buildStatusShareUrls(`${origin}///`, 'tok-abc');
      expect(result.statusUrl).toBe(`${origin}/?v=tok-abc`);
      expect(result.liveViewUrl).toBe(`${origin}/live-view?v=tok-abc`);
      expect(result.ingestUrl).toBe(`${origin}/api/status`);
    });

    it('巨大な絵文字トークン', () => {
      const token = '😀'.repeat(500);
      const result = buildStatusShareUrls('https://example.test', token);
      expect(result.statusUrl).toBe(
        `https://example.test/?v=${'%F0%9F%98%80'.repeat(500)}`,
      );
    });
  });

  describe('3つのURLの形の整合', () => {
    it('statusUrl は /?v= 、liveViewUrl は /live-view?v= 、ingestUrl は /api/status で終わる', () => {
      const result = buildStatusShareUrls('https://example.test/', 'tok-xyz');
      expect(result.statusUrl.startsWith('https://example.test/?v=')).toBe(true);
      expect(result.liveViewUrl.startsWith('https://example.test/live-view?v=')).toBe(true);
      expect(result.ingestUrl).toBe('https://example.test/api/status');
    });

    it('statusUrl と liveViewUrl のトークン部分は同一である', () => {
      const result = buildStatusShareUrls('https://example.test', 'a&b c');
      const fromStatus = result.statusUrl.split('?v=')[1];
      const fromLive = result.liveViewUrl.split('?v=')[1];
      expect(fromStatus).toBe('a%26b%20c');
      expect(fromLive).toBe(fromStatus);
    });

    it('呼び出しごとに新しいオブジェクトを返す', () => {
      const a = buildStatusShareUrls('https://example.test', 'tok-abc');
      const b = buildStatusShareUrls('https://example.test', 'tok-abc');
      expect(a).toEqual(b);
      expect(a).not.toBe(b);
    });
  });
});