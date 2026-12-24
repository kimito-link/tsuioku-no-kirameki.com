import { describe, it, expect } from 'vitest';
import { commentPostErrorWarrantsFrameDiscovery, commentPostMayHaveLanded } from './commentPostRetriable.js';

describe('commentPostErrorWarrantsFrameDiscovery', () => {
  it('別フレーム探索が必要なエラー', () => {
    expect(
      commentPostErrorWarrantsFrameDiscovery('このフレームにはコメント欄がありません。')
    ).toBe(true);
    expect(
      commentPostErrorWarrantsFrameDiscovery('Receiving end does not exist.')
    ).toBe(true);
  });

  it('全フレーム走査しても改善しにくいエラー', () => {
    expect(
      commentPostErrorWarrantsFrameDiscovery(
        'コメント送信を確認できませんでした。watchページを前面に出し、必要なら再読み込みしてから再試行してください。'
      )
    ).toBe(false);
    expect(
      commentPostErrorWarrantsFrameDiscovery(
        '公式の送信ボタンを見つけられませんでした。watchページを再読み込みし、コメント欄が見える状態で再試行してください。'
      )
    ).toBe(false);
  });
});

describe('commentPostMayHaveLanded', () => {
  it('押したあとの失敗だけ true(送り直すと二重に流れる)', () => {
    expect(commentPostMayHaveLanded({ ok: false, pressed: true, error: 'x' })).toBe(true);
    expect(commentPostMayHaveLanded({ ok: false, error: 'コメント送信を確認できませんでした。watchページを…' })).toBe(true);
    expect(commentPostMayHaveLanded({ ok: false, error: 'このフレームにはコメント欄がありません。' })).toBe(false);
    expect(commentPostMayHaveLanded({ ok: true })).toBe(false);
    expect(commentPostMayHaveLanded(null)).toBe(false);
  });

  it('コメント欄のあるフレームが受け取ったまま時間切れ(pending)も true・受け手がいない時間切れは false', () => {
    expect(commentPostMayHaveLanded({ ok: false, error: 'timeout', pending: true })).toBe(true);
    expect(commentPostMayHaveLanded({ ok: false, error: 'timeout' })).toBe(false);
  });
});
