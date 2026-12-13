import { describe, expect, it } from 'vitest';
import { isViewerOwnPostedLaneUid } from './storyUserLaneContaminationGuard.js';

const VIEWER = '4046119';
const LIVE = 'lv352008242';

/** @param {Record<string, unknown>} extra */
const row = (extra) => ({ liveId: LIVE, userId: VIEWER, text: 'こんばんは', commentNo: '12', ...extra });

const base = {
  candidateUserId: VIEWER,
  viewerUserId: VIEWER,
  broadcasterUserId: '99999',
  inOwnPostedSet: false,
  liveId: LIVE
};

describe('isViewerOwnPostedLaneUid（応援レーンで自分を本人の投稿として通すか）', () => {
  it('初めての配信: 画面から読んだ行(通信の印なし)に自分の UID が付いているだけでは自分を出さない', () => {
    // 送信欄・ヘッダーの自分のアイコンやリンクから推定された UID が他人の行に付いた形。
    const rows = [row({ avatarUrl: 'https://secure-dcdn.cdn.nimg.jp/nicoaccount/usericon/404/4046119.jpg' })];
    expect(isViewerOwnPostedLaneUid({ ...base, rows })).toBe(false);
  });

  it('ニコ生のページの欄から送った自分のコメント(通信の行・vpos あり)は今までどおり本人扱い', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, rows: [row({ vpos: 123456 })] })).toBe(true);
  });

  it('通信の行の印が accountStatus だけでも本人扱い', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, rows: [row({ accountStatus: 1 })] })).toBe(true);
  });

  it('別の配信の自分のコメントは数えない', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, rows: [row({ liveId: 'lv1', vpos: 100 })] })).toBe(false);
  });

  it('匿名(184)の行に後から付いた数値の自分の UID は信じない', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, rows: [row({ vpos: 100, is184: true })] })).toBe(false);
  });

  it('本文の無い行は数えない', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, rows: [row({ vpos: 100, text: '  ' })] })).toBe(false);
  });

  it('拡張の送信記録(own-posted 集合)に入っていれば行が無くても本人扱い', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, inOwnPostedSet: true, rows: [] })).toBe(true);
  });

  it('配信者として自分の配信を見ているときは UID 一致だけでは本人扱いしない', () => {
    expect(
      isViewerOwnPostedLaneUid({ ...base, broadcasterUserId: VIEWER, rows: [row({ vpos: 100 })] })
    ).toBe(false);
  });

  it('自分以外の UID は own-posted 集合に無ければ false', () => {
    expect(
      isViewerOwnPostedLaneUid({ ...base, candidateUserId: '777777', rows: [row({ userId: '777777', vpos: 1 })] })
    ).toBe(false);
  });

  it('視聴者 UID が分からないときは false', () => {
    expect(isViewerOwnPostedLaneUid({ ...base, viewerUserId: '', rows: [row({ vpos: 1 })] })).toBe(false);
  });
});
