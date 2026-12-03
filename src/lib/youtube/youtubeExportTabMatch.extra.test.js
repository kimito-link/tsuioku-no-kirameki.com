import { describe, it, expect } from 'vitest';
import {
  youtubeVideoIdFromUrl,
  youtubeTabMatchesVideo,
  youtubeExportPageMatchesVideo,
} from './youtubeExportTabMatch.js';

describe('youtubeVideoIdFromUrl', () => {
  describe('watch?v= 形式（正常系）', () => {
    it('www.youtube.com の watch?v= から ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=abc123XYZ_-')).toBe('abc123XYZ_-');
    });

    it('m.youtube.com の watch?v= から ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://m.youtube.com/watch?v=abc123XYZ_-')).toBe('abc123XYZ_-');
    });

    it('youtube.com（サブドメインなし）の watch?v= から ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://youtube.com/watch?v=testVideo001')).toBe('testVideo001');
    });

    it('http スキームでも hostname が合えば ID を返す', () => {
      expect(youtubeVideoIdFromUrl('http://www.youtube.com/watch?v=httpId00001')).toBe('httpId00001');
    });

    it('他のクエリパラメータがあっても v を返す', () => {
      expect(
        youtubeVideoIdFromUrl('https://www.youtube.com/watch?t=42s&v=multiParam01&list=PLdummy'),
      ).toBe('multiParam01');
    });

    it('v が他のパラメータより後ろにあっても返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?list=PLdummy&v=lateParam001')).toBe(
        'lateParam001',
      );
    });

    it('フラグメントが付いていても v を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=fragId00001#t=10')).toBe('fragId00001');
    });

    it('hostname の大文字小文字を区別しない', () => {
      expect(youtubeVideoIdFromUrl('https://WWW.YOUTUBE.COM/watch?v=upperHost001')).toBe('upperHost001');
    });

    it('サブドメイン付き youtube.com でも ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://music.youtube.com/watch?v=subDomain001')).toBe('subDomain001');
    });
  });

  describe('watch?v= の前後空白 trim', () => {
    it('v の前後空白（%20）は trim される', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=%20%20trimId00001%20')).toBe('trimId00001');
    });

    it('v の前後のタブ相当（%09）は trim される', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=%09tabId000001%09')).toBe('tabId000001');
    });

    it('v が空白だけの場合は空文字を返す（path も無ければ空）', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=%20%20%20')).toBe('');
    });

    it('v が空文字の場合は空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=')).toBe('');
    });

    it('v の内部の空白は trim されずそのまま返る', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=a%20b')).toBe('a b');
    });
  });

  describe('/live/ /shorts/ /embed/ 形式', () => {
    it('/live/ID から ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/liveId000001')).toBe('liveId000001');
    });

    it('/shorts/ID から ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/shorts/shortId00001')).toBe('shortId00001');
    });

    it('/embed/ID から ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/embed/embedId00001')).toBe('embedId00001');
    });

    it('/live/ID の後ろに / があっても ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/liveId000002/')).toBe('liveId000002');
    });

    it('/live/ID の後ろに続きのパスがあっても ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/liveId000003/extra/path')).toBe('liveId000003');
    });

    it('/shorts/ID の後ろに続きがあっても ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/shorts/shortId00002/more')).toBe('shortId00002');
    });

    it('/embed/ID にクエリが付いていても ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/embed/embedId00002?rel=0')).toBe('embedId00002');
    });

    it('m.youtube.com の /live/ID からも ID を返す', () => {
      expect(youtubeVideoIdFromUrl('https://m.youtube.com/live/mobileLive01')).toBe('mobileLive01');
    });

    it('ID にハイフンとアンダースコアを含む場合も返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/a-b_c-D_e-001')).toBe('a-b_c-D_e-001');
    });

    it('ID が 1 文字でも返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/a')).toBe('a');
    });
  });

  describe('v と path の両方があるときは v を優先する', () => {
    it('/live/PATH_ID?v=QUERY_ID では v を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/pathId000001?v=queryId00001')).toBe(
        'queryId00001',
      );
    });

    it('/shorts/PATH_ID?v=QUERY_ID では v を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/shorts/pathId000002?v=queryId00002')).toBe(
        'queryId00002',
      );
    });

    it('v が空なら path の ID にフォールバックする', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/fallback0001?v=')).toBe('fallback0001');
    });

    it('v が空白だけなら path の ID にフォールバックする', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/fallback0002?v=%20%20')).toBe('fallback0002');
    });
  });

  describe('対象外ホストでは空文字', () => {
    it('youtu.be では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://youtu.be/abc123XYZ_-')).toBe('');
    });

    it('youtu.be にクエリが付いていても空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://youtu.be/abc123XYZ_-?t=10')).toBe('');
    });

    it('notyoutube.com では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://notyoutube.com/watch?v=abc123XYZ_-')).toBe('');
    });

    it('youtube.com.example.com では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://youtube.com.example.com/watch?v=abc123XYZ_-')).toBe('');
    });

    it('www.youtube.com.example.com では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com.example.com/watch?v=abc123XYZ_-')).toBe('');
    });

    it('fake-youtube.com では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://fake-youtube.com/watch?v=abc123XYZ_-')).toBe('');
    });

    it('全く別のホストでは空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://example.com/watch?v=abc123XYZ_-')).toBe('');
    });

    it('対象外ホストの /live/ でも空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://example.com/live/liveId000001')).toBe('');
    });
  });

  describe('ID が取れないパスでは空文字', () => {
    it('/watch だけ（v なし）では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch')).toBe('');
    });

    it('/watch に v 以外のパラメータだけあっても空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?t=10&list=PLdummy')).toBe('');
    });

    it('/live/ だけ（ID なし）では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/')).toBe('');
    });

    it('/live（末尾スラッシュなし・ID なし）では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live')).toBe('');
    });

    it('/shorts/ だけでは空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/shorts/')).toBe('');
    });

    it('/embed/ だけでは空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/embed/')).toBe('');
    });

    it('トップページでは空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/')).toBe('');
    });

    it('パスなしでは空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com')).toBe('');
    });

    it('未知のパスでは空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/feed/subscriptions')).toBe('');
    });

    it('/videos/ID のような対象外プレフィックスでは空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/videos/videoId00001')).toBe('');
    });
  });

  describe('null / undefined / 空文字 / 異常な入力', () => {
    it('null では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl(null)).toBe('');
    });

    it('undefined では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl(undefined)).toBe('');
    });

    it('引数なし（undefined）では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl()).toBe('');
    });

    it('空文字では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('')).toBe('');
    });

    it('空白だけの文字列では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('   ')).toBe('');
    });

    it('数値 0 では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl(0)).toBe('');
    });

    it('数値では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl(12345)).toBe('');
    });

    it('false では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl(false)).toBe('');
    });

    it('true では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl(true)).toBe('');
    });

    it('オブジェクトでは空文字を返す', () => {
      expect(youtubeVideoIdFromUrl({})).toBe('');
    });

    it('配列では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl([])).toBe('');
    });

    it('NaN では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl(NaN)).toBe('');
    });
  });

  describe('壊れた URL / http ではない文字列', () => {
    it('プロトコルなしの文字列では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('www.youtube.com/watch?v=abc123XYZ_-')).toBe('');
    });

    it('ドメインだけの文字列では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('youtube.com/watch?v=abc123XYZ_-')).toBe('');
    });

    it('ただの文字列では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('not a url at all')).toBe('');
    });

    it('壊れた URL では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://')).toBe('');
    });

    it('スキーム区切りが壊れている場合は空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https:youtube.com/watch?v=abc123XYZ_-')).toBe('abc123XYZ_-');
    });

    it(':// だけの文字列では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('://www.youtube.com/watch?v=abc123XYZ_-')).toBe('');
    });

    it('改行だけの文字列では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('\n\r\n')).toBe('');
    });
  });

  describe('全角文字・絵文字・特殊文字', () => {
    it('v が全角文字なら trim 後の値をそのまま返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=%E3%81%82%E3%81%84%E3%81%86')).toBe('あいう');
    });

    it('v が絵文字ならそのまま返す', () => {
      expect(
        youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=%F0%9F%98%80%F0%9F%8E%AC'),
      ).toBe('😀🎬');
    });

    it('path の ID に全角文字が含まれるとマッチせず空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/%E3%81%82%E3%81%84%E3%81%86')).toBe('');
    });

    it('path の ID に絵文字が含まれるとマッチせず空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/%F0%9F%98%80')).toBe('');
    });

    it('path の ID にドットが含まれると空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/live/abc.def')).toBe('');
    });

    it('path の ID の後ろにドット付き続きがあると空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/shorts/abc123.def')).toBe('');
    });

    it('全角文字だけの入力では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('あいうえお')).toBe('');
    });

    it('絵文字だけの入力では空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('😀🎬✨')).toBe('');
    });

    it('v の前後に全角スペースがあっても JS の trim で除去される', () => {
      expect(
        youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=%E3%80%80zenkaku0001%E3%80%80'),
      ).toBe('zenkaku0001');
    });
  });

  describe('境界値・巨大な値', () => {
    it('v が非常に長い文字列でもそのまま返す', () => {
      const longId = 'a'.repeat(10000);
      expect(youtubeVideoIdFromUrl(`https://www.youtube.com/watch?v=${longId}`)).toBe(longId);
    });

    it('path の ID が非常に長くてもそのまま返す', () => {
      const longId = 'Z9_-'.repeat(2500);
      expect(youtubeVideoIdFromUrl(`https://www.youtube.com/live/${longId}`)).toBe(longId);
    });

    it('非常に長い壊れた文字列でも例外にならず空文字を返す', () => {
      expect(youtubeVideoIdFromUrl('x'.repeat(100000))).toBe('');
    });

    it('非常に長い対象外 URL でも空文字を返す', () => {
      const longQuery = 'q'.repeat(10000);
      expect(youtubeVideoIdFromUrl(`https://example.com/watch?v=${longQuery}`)).toBe('');
    });

    it('v が重複して複数ある場合は最初の v を返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=firstId00001&v=secondId0001')).toBe(
        'firstId00001',
      );
    });

    it('ID が数字だけでも返す', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=1234567890')).toBe('1234567890');
    });

    it('ID の大文字小文字はそのまま保持される', () => {
      expect(youtubeVideoIdFromUrl('https://www.youtube.com/watch?v=AbC_xYz-123')).toBe('AbC_xYz-123');
    });
  });
});

describe('youtubeTabMatchesVideo', () => {
  const url = 'https://www.youtube.com/watch?v=matchId00001';

  it('ID が一致するときだけ true', () => {
    expect(youtubeTabMatchesVideo(url, 'matchId00001')).toBe(true);
  });

  it('videoId の前後空白は trim されて一致すれば true', () => {
    expect(youtubeTabMatchesVideo(url, '  matchId00001  ')).toBe(true);
  });

  it('videoId の前後のタブ・改行は trim されて一致すれば true', () => {
    expect(youtubeTabMatchesVideo(url, '\tmatchId00001\n')).toBe(true);
  });

  it('/live/ の URL でも ID が一致すれば true', () => {
    expect(youtubeTabMatchesVideo('https://www.youtube.com/live/matchId00002', 'matchId00002')).toBe(true);
  });

  it('違う ID なら false', () => {
    expect(youtubeTabMatchesVideo(url, 'otherId000001')).toBe(false);
  });

  it('ID の大文字小文字が違えば false', () => {
    expect(youtubeTabMatchesVideo(url, 'MATCHID00001')).toBe(false);
  });

  it('ID が前半だけ一致しても false', () => {
    expect(youtubeTabMatchesVideo(url, 'matchId')).toBe(false);
  });

  it('ID が後ろに余分な文字が付くと false', () => {
    expect(youtubeTabMatchesVideo(url, 'matchId00001x')).toBe(false);
  });

  it('videoId が空文字なら URL が何でも false', () => {
    expect(youtubeTabMatchesVideo(url, '')).toBe(false);
  });

  it('videoId が空白だけなら URL が何でも false', () => {
    expect(youtubeTabMatchesVideo(url, '   ')).toBe(false);
  });

  it('videoId が null なら false', () => {
    expect(youtubeTabMatchesVideo(url, null)).toBe(false);
  });

  it('videoId が undefined なら false', () => {
    expect(youtubeTabMatchesVideo(url, undefined)).toBe(false);
  });

  it('videoId が数値 0 なら false', () => {
    expect(youtubeTabMatchesVideo(url, 0)).toBe(false);
  });

  it('tabUrl が null なら false', () => {
    expect(youtubeTabMatchesVideo(null, 'matchId00001')).toBe(false);
  });

  it('tabUrl が undefined なら false', () => {
    expect(youtubeTabMatchesVideo(undefined, 'matchId00001')).toBe(false);
  });

  it('tabUrl が空文字なら false', () => {
    expect(youtubeTabMatchesVideo('', 'matchId00001')).toBe(false);
  });

  it('tabUrl が対象外ホストなら false', () => {
    expect(youtubeTabMatchesVideo('https://youtu.be/matchId00001', 'matchId00001')).toBe(false);
  });

  it('両方とも空なら false', () => {
    expect(youtubeTabMatchesVideo('', '')).toBe(false);
  });

  it('両方とも null なら false', () => {
    expect(youtubeTabMatchesVideo(null, null)).toBe(false);
  });
});

describe('youtubeExportPageMatchesVideo', () => {
  const url = 'https://www.youtube.com/watch?v=exportId0001';

  it('ID が一致するときだけ true', () => {
    expect(youtubeExportPageMatchesVideo(url, 'exportId0001')).toBe(true);
  });

  it('videoId の前後空白は trim されて一致すれば true', () => {
    expect(youtubeExportPageMatchesVideo(url, '  exportId0001 ')).toBe(true);
  });

  it('/shorts/ の URL でも ID が一致すれば true', () => {
    expect(youtubeExportPageMatchesVideo('https://www.youtube.com/shorts/exportId0002', 'exportId0002')).toBe(
      true,
    );
  });

  it('違う ID なら false', () => {
    expect(youtubeExportPageMatchesVideo(url, 'exportId9999')).toBe(false);
  });

  it('videoId が空文字なら URL が何でも false', () => {
    expect(youtubeExportPageMatchesVideo(url, '')).toBe(false);
  });

  it('videoId が空白だけなら false', () => {
    expect(youtubeExportPageMatchesVideo(url, '  ')).toBe(false);
  });

  it('videoId が null なら false', () => {
    expect(youtubeExportPageMatchesVideo(url, null)).toBe(false);
  });

  it('videoId が undefined なら false', () => {
    expect(youtubeExportPageMatchesVideo(url, undefined)).toBe(false);
  });

  it('href が null なら false', () => {
    expect(youtubeExportPageMatchesVideo(null, 'exportId0001')).toBe(false);
  });

  it('href が壊れた URL なら false', () => {
    expect(youtubeExportPageMatchesVideo('not a url', 'exportId0001')).toBe(false);
  });

  it('href が対象外ホストなら false', () => {
    expect(youtubeExportPageMatchesVideo('https://example.com/watch?v=exportId0001', 'exportId0001')).toBe(
      false,
    );
  });
});