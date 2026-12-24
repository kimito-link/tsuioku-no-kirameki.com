/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import {
  isWatchProgramEndedInPage,
  isWatchProgramEndedText,
  shouldRunEndedBulkHarvest
} from './watchProgramEndState.js';

describe('isWatchProgramEndedText', () => {
  it('公開終了を含むと true', () => {
    expect(isWatchProgramEndedText('この番組は公開終了しました')).toBe(true);
  });

  it('放送終了系キーワードを含むと true', () => {
    expect(isWatchProgramEndedText('放送は終了しました。次回をお楽しみに')).toBe(true);
  });

  it('通常の視聴中文言だけなら false', () => {
    expect(isWatchProgramEndedText('コメント 1234件 視聴中')).toBe(false);
  });

  it('タイムシフト再生ページ自体のUI文言(単語のみ)なら false(2026-07-17: 単語だけでの誤検知を修正)', () => {
    expect(isWatchProgramEndedText('タイムシフト再生中はコメントできません')).toBe(false);
    expect(isWatchProgramEndedText('タイムシフト機能')).toBe(false);
  });

  it('配信終了→タイムシフト案内の切り替わり文言なら true', () => {
    expect(isWatchProgramEndedText('放送は終了しました。タイムシフトでご覧いただけます')).toBe(true);
    expect(isWatchProgramEndedText('この番組はタイムシフトで見ることができます')).toBe(true);
  });
});

describe('shouldRunEndedBulkHarvest', () => {
  it('終了検知かつ未実行ライブなら true', () => {
    expect(
      shouldRunEndedBulkHarvest({
        recording: true,
        liveId: 'lv1',
        locationAllows: true,
        endedDetected: true,
        lastTriggeredLiveId: ''
      })
    ).toBe(true);
  });

  it('同じ liveId で実行済みなら false', () => {
    expect(
      shouldRunEndedBulkHarvest({
        recording: true,
        liveId: 'lv1',
        locationAllows: true,
        endedDetected: true,
        lastTriggeredLiveId: 'lv1'
      })
    ).toBe(false);
  });

  it('recording/location/liveId 条件を満たさないと false', () => {
    expect(
      shouldRunEndedBulkHarvest({
        recording: false,
        liveId: 'lv1',
        locationAllows: true,
        endedDetected: true,
        lastTriggeredLiveId: ''
      })
    ).toBe(false);
    expect(
      shouldRunEndedBulkHarvest({
        recording: true,
        liveId: '',
        locationAllows: true,
        endedDetected: true,
        lastTriggeredLiveId: ''
      })
    ).toBe(false);
    expect(
      shouldRunEndedBulkHarvest({
        recording: true,
        liveId: 'lv1',
        locationAllows: false,
        endedDetected: true,
        lastTriggeredLiveId: ''
      })
    ).toBe(false);
  });
});

describe('isWatchProgramEndedInPage', () => {
  const page = (/** @type {string} */ html) => new DOMParser().parseFromString(html, 'text/html');

  it('本物のページの終了の案内(main の外)を見つける', () => {
    expect(isWatchProgramEndedInPage(page('<div class="___program-end-guide___x1">この番組は終了しました</div>'))).toBe(true);
  });

  it('コメント欄に同じ言葉が書かれても終了にしない', () => {
    expect(isWatchProgramEndedInPage(page('<div class="comment-text">この番組は終了しました</div>'))).toBe(false);
  });

  it('案内の枠だけあって終了の言葉が無ければ終了にしない', () => {
    expect(isWatchProgramEndedInPage(page('<div class="program-end-guide"></div>'))).toBe(false);
  });
});
