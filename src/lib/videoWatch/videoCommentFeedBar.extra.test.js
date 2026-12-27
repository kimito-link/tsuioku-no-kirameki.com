import { describe, it, expect } from 'vitest';
import {
  videoCommentFeedProgressText,
  videoUnreadRepliesText,
  videoCommentFeedLine,
  videoCommentFeedMore,
  videoCommentFeedBarHtml,
} from './videoCommentFeedBar.js';

const line = (over = {}) => ({
  loaded: null,
  total: null,
  ratio: null,
  status: '',
  text: '',
  action: 'all',
  actionLabel: '全部読む',
  busy: false,
  ...over,
});

describe('videoCommentFeedProgressText', () => {
  it('全体の件数が無ければ読み込んだ数だけを出す（全体の数を作らない）', () => {
    expect(videoCommentFeedProgressText(10, null)).toBe('10 件 読み込み済み');
    expect(videoCommentFeedProgressText(10, undefined)).toBe('10 件 読み込み済み');
    expect(videoCommentFeedProgressText(0, null)).toBe('0 件 読み込み済み');
  });

  it('全体の件数が 0・負・NaN のときも読み込んだ数だけを出す', () => {
    expect(videoCommentFeedProgressText(10, 0)).toBe('10 件 読み込み済み');
    expect(videoCommentFeedProgressText(10, -5)).toBe('10 件 読み込み済み');
    expect(videoCommentFeedProgressText(10, NaN)).toBe('10 件 読み込み済み');
  });

  it('全体の件数があれば M / N 件で、どちらも 3 桁区切りにする', () => {
    expect(videoCommentFeedProgressText(25, 100)).toBe('25 / 100 件 読み込み済み');
    expect(videoCommentFeedProgressText(1234, 56789)).toBe('1,234 / 56,789 件 読み込み済み');
    expect(videoCommentFeedProgressText(1234567, null)).toBe('1,234,567 件 読み込み済み');
  });

  it('読み込んだ数の小数は切り捨て、負と読めない値は 0 にする', () => {
    expect(videoCommentFeedProgressText(12.9, 100)).toBe('12 / 100 件 読み込み済み');
    expect(videoCommentFeedProgressText(-3, 100)).toBe('0 / 100 件 読み込み済み');
    expect(videoCommentFeedProgressText(NaN, null)).toBe('0 件 読み込み済み');
  });

  it('読み込んだ数が全体を超えてもそのまま出す', () => {
    expect(videoCommentFeedProgressText(150, 100)).toBe('150 / 100 件 読み込み済み');
  });
});

describe('videoUnreadRepliesText', () => {
  it('未読の返信があれば件数を 3 桁区切りで出す', () => {
    expect(videoUnreadRepliesText(3)).toBe('返信 3 件はまだ（開くと読みます）');
    expect(videoUnreadRepliesText(1234)).toBe('返信 1,234 件はまだ（開くと読みます）');
  });

  it('小数は切り捨て、数字の文字列も読む', () => {
    expect(videoUnreadRepliesText(2.9)).toBe('返信 2 件はまだ（開くと読みます）');
    expect(videoUnreadRepliesText('12')).toBe('返信 12 件はまだ（開くと読みます）');
  });

  it('0・負・読めない値は空文字にする', () => {
    for (const v of [0, 0.9, -1, 'abc', '1,000', '', null, undefined, NaN, Infinity]) {
      expect(videoUnreadRepliesText(v)).toBe('');
    }
  });
});

describe('videoCommentFeedLine: state が無い・まだ読んでいない', () => {
  it('state が null・undefined・オブジェクト以外なら null', () => {
    expect(videoCommentFeedLine(null)).toBeNull();
    expect(videoCommentFeedLine(undefined)).toBeNull();
    expect(videoCommentFeedLine('state')).toBeNull();
    expect(videoCommentFeedLine(42)).toBeNull();
    expect(videoCommentFeedLine(true)).toBeNull();
  });

  it('まだ何も読んでいない {} は数を出さず「全部読む」ボタンだけ', () => {
    expect(videoCommentFeedLine({})).toEqual(line());
  });

  it('loaded も total も読めなければ {} と同じくボタンだけ', () => {
    expect(videoCommentFeedLine({ loaded: 'abc', total: -1 })).toEqual(line());
    expect(videoCommentFeedLine({ loaded: NaN, total: Infinity })).toEqual(line());
  });

  it('loaded だけあれば全体を作らず、その件数と「全部読む」を出す', () => {
    expect(videoCommentFeedLine({ loaded: 10 })).toEqual(
      line({ loaded: 10, text: '10 件 読み込み済み' }),
    );
  });

  it('total だけあれば 0 / N 件と出し、ratio は null のまま', () => {
    expect(videoCommentFeedLine({ total: 100 })).toEqual(
      line({ total: 100, text: '0 / 100 件 読み込み済み' }),
    );
  });

  it('loaded 0・total 0 は「まだ読んでいない」ではなく 0 件と出す', () => {
    expect(videoCommentFeedLine({ loaded: 0, total: 0 })).toEqual(
      line({ loaded: 0, total: 0, text: '0 件 読み込み済み' }),
    );
  });

  it('loaded の null は 0 として読む', () => {
    expect(videoCommentFeedLine({ loaded: null, total: 100 })).toEqual(
      line({ loaded: 0, total: 100, ratio: 0, text: '0 / 100 件 読み込み済み' }),
    );
  });

  it('数字の文字列と小数は切り捨てて読む', () => {
    expect(videoCommentFeedLine({ loaded: '12.9', total: '100.9' })).toEqual(
      line({ loaded: 12, total: 100, ratio: 0.12, text: '12 / 100 件 読み込み済み' }),
    );
  });
});

describe('videoCommentFeedLine: pageTotal の補い', () => {
  it('state に total が無ければページの見出しの数を使う', () => {
    expect(videoCommentFeedLine({}, { pageTotal: 1234 })).toEqual(
      line({ total: 1234, text: '0 / 1,234 件 読み込み済み' }),
    );
    expect(videoCommentFeedLine({ loaded: 10, total: 'abc' }, { pageTotal: 100 })).toEqual(
      line({ loaded: 10, total: 100, ratio: 0.1, text: '10 / 100 件 読み込み済み' }),
    );
  });

  it('state の total が 0 なら pageTotal で上書きしない', () => {
    expect(videoCommentFeedLine({ loaded: 10, total: 0 }, { pageTotal: 100 })).toEqual(
      line({ loaded: 10, total: 0, text: '10 件 読み込み済み' }),
    );
  });

  it('pageTotal も読めなければ全体は無いまま', () => {
    expect(videoCommentFeedLine({ loaded: 10 }, { pageTotal: -5 })).toEqual(
      line({ loaded: 10, text: '10 件 読み込み済み' }),
    );
    expect(videoCommentFeedLine({ loaded: 10 }, { pageTotal: 'abc' })).toEqual(
      line({ loaded: 10, text: '10 件 読み込み済み' }),
    );
  });
});

describe('videoCommentFeedLine: ratio', () => {
  it('loaded / total をそのまま返す', () => {
    expect(videoCommentFeedLine({ loaded: 25, total: 100 }).ratio).toBe(0.25);
    expect(videoCommentFeedLine({ loaded: 1, total: 3 }).ratio).toBeCloseTo(1 / 3);
    expect(videoCommentFeedLine({ loaded: 0, total: 100 }).ratio).toBe(0);
  });

  it('loaded が total を超えても 1 に収まる', () => {
    expect(videoCommentFeedLine({ loaded: 150, total: 100 }).ratio).toBe(1);
    expect(videoCommentFeedLine({ loaded: 100, total: 100 }).ratio).toBe(1);
  });

  it('全体が無い・0 のときは ratio を作らない', () => {
    expect(videoCommentFeedLine({ loaded: 10 }).ratio).toBeNull();
    expect(videoCommentFeedLine({ loaded: 10, total: 0 }).ratio).toBeNull();
  });
});

describe('videoCommentFeedLine: 状態ごとの文言とボタン', () => {
  const base = { loaded: 10, total: 100 };
  const text = '10 / 100 件 読み込み済み';

  it('通常は「全部読む」ボタンで、状態の文は無い', () => {
    expect(videoCommentFeedLine({ ...base, hasMore: false })).toEqual(
      line({ loaded: 10, total: 100, ratio: 0.1, text }),
    );
  });

  it('full は上限の文を出し、ボタンは出さない', () => {
    expect(videoCommentFeedLine({ ...base, full: true })).toEqual(
      line({
        loaded: 10, total: 100, ratio: 0.1, text,
        status: '1 本の動画で読み込めるのはここまでです',
        action: '', actionLabel: '',
      }),
    );
  });

  it('full は loading・error・done より先に効く', () => {
    const s = { ...base, full: true, loading: true, mode: 'all', error: 'busy', done: true };
    expect(videoCommentFeedLine(s).status).toBe('1 本の動画で読み込めるのはここまでです');
    expect(videoCommentFeedLine(s).action).toBe('');
  });

  it('full が true 以外（1）なら上限扱いにしない', () => {
    expect(videoCommentFeedLine({ ...base, full: 1 }).action).toBe('all');
  });

  it("loading で mode 'all' なら「止める」ボタンと busy", () => {
    expect(videoCommentFeedLine({ ...base, loading: true, mode: 'all' })).toEqual(
      line({
        loaded: 10, total: 100, ratio: 0.1, text,
        status: '続きを読み込み中', action: 'stop', actionLabel: '止める', busy: true,
      }),
    );
  });

  it("loading でも mode が 'all' 以外ならボタンは無く busy だけ", () => {
    for (const mode of [undefined, 'more', 'ALL']) {
      expect(videoCommentFeedLine({ ...base, loading: true, mode })).toEqual(
        line({
          loaded: 10, total: 100, ratio: 0.1, text,
          status: '続きを読み込み中', action: '', actionLabel: '', busy: true,
        }),
      );
    }
  });

  it('loading は error・done より先に効き、true 以外は読み込み中扱いにしない', () => {
    const s = { ...base, loading: true, error: 'busy', done: true };
    expect(videoCommentFeedLine(s).status).toBe('続きを読み込み中');
    expect(videoCommentFeedLine({ ...base, loading: 1 }).busy).toBe(false);
  });

  it("error 'busy' は混み合いの文と「もう一度読む」", () => {
    expect(videoCommentFeedLine({ ...base, error: 'busy' })).toEqual(
      line({
        loaded: 10, total: 100, ratio: 0.1, text,
        status: 'YouTube が混み合っているので止めました。少し待ってからもう一度押してください',
        actionLabel: 'もう一度読む',
      }),
    );
  });

  it('その他の error は読めなかった文と「もう一度読む」', () => {
    for (const error of ['other', 'Busy', true]) {
      expect(videoCommentFeedLine({ ...base, error })).toEqual(
        line({
          loaded: 10, total: 100, ratio: 0.1, text,
          status: '続きを読めませんでした', actionLabel: 'もう一度読む',
        }),
      );
    }
  });

  it('error が空なら失敗扱いにせず、error は done より先に効く', () => {
    expect(videoCommentFeedLine({ ...base, error: '' }).actionLabel).toBe('全部読む');
    expect(videoCommentFeedLine({ ...base, error: 'other', done: true }).status)
      .toBe('続きを読めませんでした');
  });

  it('done で未読の返信が残っていれば、その文を出しボタンは無い', () => {
    expect(videoCommentFeedLine({ loaded: 100, total: 100, done: true, unreadReplies: 3 })).toEqual(
      line({
        loaded: 100, total: 100, ratio: 1, text: '100 / 100 件 読み込み済み',
        status: '親コメントは最後まで読み込み済み（未読の返信が残っています）',
        action: '', actionLabel: '',
      }),
    );
  });

  it('done の未読件数は opts が state より優先され、0 なら未読なしになる', () => {
    const s = { loaded: 100, total: 100, done: true, unreadReplies: 3 };
    expect(videoCommentFeedLine(s, { unreadReplies: 0 }).status).toBe('続きはもうありません');
    expect(videoCommentFeedLine(s, { unreadReplies: '2' }).status)
      .toBe('親コメントは最後まで読み込み済み（未読の返信が残っています）');
    expect(videoCommentFeedLine(s, { unreadReplies: null }).status)
      .toBe('親コメントは最後まで読み込み済み（未読の返信が残っています）');
  });

  it('done で公開件数より少なければ、差の理由の文を出す', () => {
    expect(videoCommentFeedLine({ ...base, done: true })).toEqual(
      line({
        loaded: 10, total: 100, ratio: 0.1, text,
        status: '一覧の最後まで読み込み済み（公開件数との差は返信や非表示分を含む場合があります）',
        action: '', actionLabel: '',
      }),
    );
  });

  it('done で全体まで読んだ・全体が無いときは「続きはもうありません」', () => {
    expect(videoCommentFeedLine({ loaded: 100, total: 100, done: true }).status)
      .toBe('続きはもうありません');
    expect(videoCommentFeedLine({ loaded: 150, total: 100, done: true }).status)
      .toBe('続きはもうありません');
    expect(videoCommentFeedLine({ loaded: 10, done: true }).status).toBe('続きはもうありません');
    expect(videoCommentFeedLine({ loaded: 10, total: 0, done: true }).status)
      .toBe('続きはもうありません');
  });

  it('done が true 以外（1）なら完了扱いにしない', () => {
    expect(videoCommentFeedLine({ ...base, done: 1 }).actionLabel).toBe('全部読む');
  });
});

describe('videoCommentFeedMore', () => {
  it('state が null・オブジェクト以外なら null', () => {
    expect(videoCommentFeedMore(null)).toBeNull();
    expect(videoCommentFeedMore(undefined)).toBeNull();
    expect(videoCommentFeedMore('state')).toBeNull();
    expect(videoCommentFeedMore(0)).toBeNull();
  });

  it('まだ何も無い {} は「続きを読む」を出す', () => {
    expect(videoCommentFeedMore({})).toEqual({ action: 'more', label: '続きを読む' });
    expect(videoCommentFeedMore({ loaded: 10, hasMore: true }))
      .toEqual({ action: 'more', label: '続きを読む' });
  });

  it('hasMore false でも一度も読んでいなければ出す', () => {
    expect(videoCommentFeedMore({ hasMore: false })).toEqual({ action: 'more', label: '続きを読む' });
    expect(videoCommentFeedMore({ hasMore: false, loaded: 0 }))
      .toEqual({ action: 'more', label: '続きを読む' });
  });

  it('hasMore false で一度読んでいれば出さない', () => {
    expect(videoCommentFeedMore({ hasMore: false, loaded: 1 })).toBeNull();
    expect(videoCommentFeedMore({ hasMore: false, loaded: '5' })).toBeNull();
  });

  it('hasMore が false 以外（0）なら読み込み済みでも出す', () => {
    expect(videoCommentFeedMore({ hasMore: 0, loaded: 5 }))
      .toEqual({ action: 'more', label: '続きを読む' });
  });

  it('loading 中は読み込み中の文言で、hasMore false より先に効く', () => {
    expect(videoCommentFeedMore({ loading: true }))
      .toEqual({ action: 'more', label: '続きを読み込み中…' });
    expect(videoCommentFeedMore({ loading: true, hasMore: false, loaded: 5 }))
      .toEqual({ action: 'more', label: '続きを読み込み中…' });
  });

  it("done・error・full・mode 'all' では出さない", () => {
    expect(videoCommentFeedMore({ done: true })).toBeNull();
    expect(videoCommentFeedMore({ error: 'busy' })).toBeNull();
    expect(videoCommentFeedMore({ error: true })).toBeNull();
    expect(videoCommentFeedMore({ full: true })).toBeNull();
    expect(videoCommentFeedMore({ mode: 'all' })).toBeNull();
    expect(videoCommentFeedMore({ loading: true, mode: 'all' })).toBeNull();
    expect(videoCommentFeedMore({ loading: true, full: true })).toBeNull();
  });

  it('読んでいる間は、前の失敗や読み終わりの印が残っていても「読み込み中」(進捗の行・記録の札と同じ)', () => {
    for (const st of [{ loading: true, error: 'other' }, { loading: true, done: true }]) {
      expect(videoCommentFeedMore(st)?.label).toBe('続きを読み込み中…');
      expect(videoCommentFeedLine(st, { pageTotal: 10 })?.status).toBe('続きを読み込み中');
    }
  });

  it("done・full が true 以外、error が空、mode が 'ALL' なら出す", () => {
    expect(videoCommentFeedMore({ done: 1, full: 1, error: '', mode: 'ALL' }))
      .toEqual({ action: 'more', label: '続きを読む' });
  });
});

describe('videoCommentFeedBarHtml: 空と副ボタンだけ', () => {
  it('state が null で moreLabel も未読も無ければ空文字', () => {
    expect(videoCommentFeedBarHtml(null)).toBe('');
    expect(videoCommentFeedBarHtml(undefined)).toBe('');
    expect(videoCommentFeedBarHtml(null, { moreLabel: '', unreadReplies: 0 })).toBe('');
  });

  it('state が null でも moreLabel があれば副ボタンだけを出す', () => {
    expect(videoCommentFeedBarHtml(null, { moreLabel: '続きを読む' })).toBe(
      '<div class="nlsb-feed-progress" role="group" aria-label="コメントの読み込み">'
      + '<div class="nlsb-feed-progress__actions">'
      + '<button type="button" class="nlsb-feed-progress__btn nlsb-feed-progress__btn--secondary" data-yt-feed="more">続きを読む</button>'
      + '</div></div>',
    );
  });

  it('state が null でも未読の返信があれば注記だけを出す', () => {
    expect(videoCommentFeedBarHtml(null, { unreadReplies: 3 })).toBe(
      '<div class="nlsb-feed-progress" role="group" aria-label="コメントの読み込み">'
      + '<p class="nlsb-feed-progress__unread" data-unread-replies="3">返信 3 件はまだ（開くと読みます）</p>'
      + '</div>',
    );
  });

  it('line が空のオブジェクトで他に何も無ければ空文字', () => {
    expect(videoCommentFeedBarHtml(null, { line: {} })).toBe('');
  });
});

describe('videoCommentFeedBarHtml: 進捗バーとボタン', () => {
  it('{} は数もバーも出さず、主「全部読む」と副「続きを読む」だけ', () => {
    const html = videoCommentFeedBarHtml({});
    expect(html).toContain('data-yt-feed="all"');
    expect(html).toContain('>全部読む</button>');
    expect(html).toContain('data-yt-feed="more"');
    expect(html).toContain('>続きを読む</button>');
    expect(html).not.toContain('role="progressbar"');
    expect(html).not.toContain('nlsb-feed-progress__text');
    expect(html).not.toContain('nlsb-feed-progress__status');
  });

  it('全体の件数があればバー・件数・主副ボタンを出し、主が先に来る', () => {
    const html = videoCommentFeedBarHtml(
      { loaded: 25, total: 100 },
      { videoId: 'sample-video-1' },
    );
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuemax="100"');
    expect(html).toContain('aria-valuenow="25"');
    expect(html).toContain('style="width:25%"');
    expect(html).toContain('>25 / 100 件 読み込み済み</p>');
    expect(html.indexOf('nlsb-feed-progress__btn--primary'))
      .toBeLessThan(html.indexOf('nlsb-feed-progress__btn--secondary'));
    expect(html.split('data-video-id="sample-video-1"')).toHaveLength(3);
  });

  it('バーの幅は割合を小数第1位まで出し、全体を超えても 100% まで', () => {
    expect(videoCommentFeedBarHtml({ loaded: 1, total: 3 })).toContain('style="width:33.3%"');
    expect(videoCommentFeedBarHtml({ loaded: 2, total: 3 })).toContain('style="width:66.7%"');
    expect(videoCommentFeedBarHtml({ loaded: 150, total: 100 })).toContain('style="width:100%"');
    expect(videoCommentFeedBarHtml({ loaded: 0, total: 100 })).toContain('style="width:0%"');
  });

  it('全体の件数が無い・0 のときはバーを出さない', () => {
    const noTotal = videoCommentFeedBarHtml({ loaded: 10 });
    expect(noTotal).not.toContain('role="progressbar"');
    expect(noTotal).toContain('>10 件 読み込み済み</p>');
    expect(videoCommentFeedBarHtml({ loaded: 10, total: 0 })).not.toContain('role="progressbar"');
  });

  it('loaded が読めていないときは全体があってもバーを出さない', () => {
    const html = videoCommentFeedBarHtml({ total: 100 });
    expect(html).not.toContain('role="progressbar"');
    expect(html).toContain('>0 / 100 件 読み込み済み</p>');
  });

  it("loading で mode 'all' のときは「止める」だけで副ボタンは出さない", () => {
    const html = videoCommentFeedBarHtml({ loaded: 10, total: 100, loading: true, mode: 'all' });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('>続きを読み込み中</p>');
    expect(html).toContain('data-yt-feed="stop"');
    expect(html).toContain('>止める</button>');
    expect(html).not.toContain('nlsb-feed-progress__btn--secondary');
    expect(html).not.toContain('続きを読む');
  });

  it('読み込み中（mode が all 以外）は busy で、副ボタンも出さない', () => {
    const html = videoCommentFeedBarHtml({ loaded: 10, total: 100, loading: true });
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('>続きを読み込み中</p>');
    expect(html).not.toContain('<button');
  });

  it('主が「止める」のときは、副ボタンがあっても出さない', () => {
    const html = videoCommentFeedBarHtml({}, {
      line: line({ text: '10 件 読み込み済み', action: 'stop', actionLabel: '止める' }),
    });
    expect(html).toContain('>止める</button>');
    expect(html).not.toContain('nlsb-feed-progress__btn--secondary');
  });

  it('busy のときは、副ボタンがあっても出さない', () => {
    const html = videoCommentFeedBarHtml({}, {
      line: line({ text: '10 件 読み込み済み', action: '', actionLabel: '', busy: true }),
    });
    expect(html).toContain('aria-busy="true"');
    expect(html).not.toContain('<button');
  });

  it('error のときは主「もう一度読む」だけで副ボタンは出さない', () => {
    const html = videoCommentFeedBarHtml({ loaded: 10, total: 100, error: 'busy' });
    expect(html).toContain('>もう一度読む</button>');
    expect(html).not.toContain('nlsb-feed-progress__btn--secondary');
  });

  it('done・full のときはボタンを出さず状態の文だけ', () => {
    const done = videoCommentFeedBarHtml({ loaded: 100, total: 100, done: true });
    expect(done).toContain('>続きはもうありません</p>');
    expect(done).not.toContain('<button');
    const full = videoCommentFeedBarHtml({ loaded: 10, total: 100, full: true });
    expect(full).toContain('>1 本の動画で読み込めるのはここまでです</p>');
    expect(full).not.toContain('<button');
  });

  it('hasMore false で読み込み済みなら主ボタンだけ', () => {
    const html = videoCommentFeedBarHtml({ loaded: 10, total: 100, hasMore: false });
    expect(html).toContain('>全部読む</button>');
    expect(html).not.toContain('nlsb-feed-progress__btn--secondary');
  });

  it('moreLabel は副ボタンの文言を差し替え、空なら既定の文言に戻る', () => {
    const custom = videoCommentFeedBarHtml({ loaded: 10, total: 100 }, { moreLabel: 'もっと読む' });
    expect(custom).toContain('>もっと読む</button>');
    expect(custom).not.toContain('>続きを読む</button>');
    const empty = videoCommentFeedBarHtml({ loaded: 10, total: 100 }, { moreLabel: '' });
    expect(empty).toContain('>続きを読む</button>');
  });

  it('副ボタンが出ない状態では moreLabel を渡しても出さない', () => {
    const html = videoCommentFeedBarHtml(
      { loaded: 100, total: 100, done: true },
      { moreLabel: '続きを読む' },
    );
    expect(html).not.toContain('<button');
  });

  it('line を null で渡すと、moreLabel が無ければ何も出さない', () => {
    expect(videoCommentFeedBarHtml({}, { line: null })).toBe('');
  });

  it('line が null でも moreLabel があれば副ボタンだけになる', () => {
    const html = videoCommentFeedBarHtml({}, { line: null, moreLabel: '続きを読む' });
    expect(html).not.toContain('nlsb-feed-progress__btn--primary');
    expect(html).toContain('>続きを読む</button>');
  });

  it('wrap false なら外側の囲みを付けない', () => {
    const html = videoCommentFeedBarHtml({ loaded: 25, total: 100 }, { wrap: false });
    expect(html.startsWith('<div class="nlsb-feed-progress__bar"')).toBe(true);
    expect(html).not.toContain('role="group"');
  });

  it('未読の返信の注記は件数を属性にも入れ、小数は切り捨てる', () => {
    const html = videoCommentFeedBarHtml(
      { loaded: 10, total: 100 },
      { unreadReplies: 1234.9 },
    );
    expect(html).toContain('data-unread-replies="1234"');
    expect(html).toContain('>返信 1,234 件はまだ（開くと読みます）</p>');
  });

  it('state の未読件数だけでは注記は出ず、done の状態の文にだけ出る', () => {
    const html = videoCommentFeedBarHtml(
      { loaded: 100, total: 100, done: true, unreadReplies: 3 },
    );
    expect(html).toContain('未読の返信が残っています');
    expect(html).not.toContain('data-unread-replies');
  });
});

describe('videoCommentFeedBarHtml: HTML として逃がす', () => {
  it('videoId の " < > & を属性値として逃がす', () => {
    const html = videoCommentFeedBarHtml(
      { loaded: 10, total: 100 },
      { videoId: 'a"b<c>d&e' },
    );
    expect(html.split('data-video-id="a&quot;b&lt;c&gt;d&amp;e"')).toHaveLength(3);
    expect(html).not.toContain('data-video-id="a"b');
  });

  it('videoId が無ければ data-video-id を付けない', () => {
    expect(videoCommentFeedBarHtml({ loaded: 10, total: 100 })).not.toContain('data-video-id');
    expect(videoCommentFeedBarHtml({ loaded: 10, total: 100 }, { videoId: '' }))
      .not.toContain('data-video-id');
  });

  it('moreLabel の HTML を逃がす', () => {
    const html = videoCommentFeedBarHtml(null, { moreLabel: '<b>"続き"&</b>' });
    expect(html).toContain('>&lt;b&gt;&quot;続き&quot;&amp;&lt;/b&gt;</button>');
    expect(html).not.toContain('<b>');
  });

  it('actionAttr を差し替えられ、その値も逃がす', () => {
    const custom = videoCommentFeedBarHtml({ loaded: 10, total: 100 }, { actionAttr: 'data-sample-feed' });
    expect(custom).toContain('data-sample-feed="all"');
    expect(custom).toContain('data-sample-feed="more"');
    const escaped = videoCommentFeedBarHtml(
      { loaded: 10, total: 100 },
      { actionAttr: 'data-x" data-y="z' },
    );
    expect(escaped).toContain('data-x&quot; data-y=&quot;z="all"');
    expect(escaped).not.toContain('data-y="z"');
  });

  it('actionAttr が空なら既定の data-yt-feed に戻る', () => {
    expect(videoCommentFeedBarHtml({}, { actionAttr: '' })).toContain('data-yt-feed="all"');
  });

  it('line の文・状態・ボタンの文言も逃がす', () => {
    const html = videoCommentFeedBarHtml({}, {
      line: line({ text: '<10 & "件">', status: '<状態>', actionLabel: '<読む>' }),
    });
    expect(html).toContain('>&lt;10 &amp; &quot;件&quot;&gt;</p>');
    expect(html).toContain('>&lt;状態&gt;</p>');
    expect(html).toContain('>&lt;読む&gt;</button>');
    expect(html).not.toContain('<状態>');
  });
});
