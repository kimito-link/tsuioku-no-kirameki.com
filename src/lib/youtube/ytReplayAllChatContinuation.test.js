import { describe, it, expect } from 'vitest';
import { pickYtReplayAllChatContinuation } from './ytReplayAllChatContinuation.js';

// 終わった配信の視聴ページ(https://www.youtube.com/watch?v=…)の HTML を小さく作る。
//   ★リポに本物の視聴ページの HTML は無いので、形は公開の実装(chat-downloader の youtube.py が読む
//   conversationBar.liveChatRenderer.header.liveChatHeaderRenderer.viewSelector.sortFilterSubMenuRenderer.subMenuItems)
//   に合わせて作った。並びは YouTube と同じ「上位(選ばれている)→全部」。
/**
 * @param {{ items?: any[] | null, top?: string, isReplay?: boolean }} [o]
 */
function watchHtml({ items = null, top = 'TOP', isReplay = true } = {}) {
  /** @type {any} */
  const lcr = {
    continuations: [{ reloadContinuationData: { continuation: top, clickTrackingParams: 'CAEQl98BIhMI' } }],
    clientMessages: { reconnectMessage: { runs: [{ text: 'チャットが切断されました。{再接続}' }] } },
    isReplay,
    initialDisplayState: 'LIVE_CHAT_DISPLAY_STATE_EXPANDED',
  };
  if (items) {
    lcr.header = {
      liveChatHeaderRenderer: {
        viewSelector: {
          sortFilterSubMenuRenderer: {
            subMenuItems: items,
            accessibility: { accessibilityData: { label: 'チャットのモードの選択' } },
          },
        },
      },
    };
  }
  const data = {
    contents: { twoColumnWatchNextResults: { conversationBar: { liveChatRenderer: lcr } } },
    // コメント欄の並べ替え(人気順/新しい順)にも subMenuItems がある。これを拾ってはいけない
    engagementPanels: [
      {
        engagementPanelSectionListRenderer: {
          header: {
            engagementPanelTitleHeaderRenderer: {
              menu: {
                sortFilterSubMenuRenderer: {
                  subMenuItems: [
                    { title: '人気順', selected: true, serviceEndpoint: { continuationCommand: { token: 'CMT-TOP' } } },
                    { title: '新しい順', selected: false, serviceEndpoint: { continuationCommand: { token: 'CMT-NEW' } } },
                  ],
                },
              },
            },
          },
        },
      },
    ],
  };
  // ページの初めの方には部品の名前だけの一覧がある(content-chat-entry.js 0.1.43 の注)
  return `<html><script>var names=["liveChatRenderer","liveChatHeaderRenderer"];</script><script nonce="x">var ytInitialData = ${JSON.stringify(data)};</script></html>`;
}

/** @param {string} title @param {boolean} selected @param {string} cont */
const item = (title, selected, cont) => ({
  title,
  selected,
  continuation: { reloadContinuationData: { continuation: cont, clickTrackingParams: 'CAEQxqYCIhMI' } },
  accessibility: { accessibilityData: { label: title } },
  subtitle: selected ? '一部のメッセージ（不適切な可能性があるものなど）を非表示にします' : 'すべてのメッセージが表示されます',
});

describe('pickYtReplayAllChatContinuation: アーカイブの抜け埋めは「チャットのリプレイ」(全部)を読む', () => {
  it('上位(選ばれている)と全部が並んでいれば全部の続きを返す(日本語)', () => {
    const html = watchHtml({ items: [item('上位のチャットのリプレイ', true, 'TOP'), item('チャットのリプレイ', false, 'ALL')] });
    expect(pickYtReplayAllChatContinuation(html)).toBe('ALL');
  });

  it('英語の画面でも全部を返す', () => {
    const html = watchHtml({ items: [item('Top chat replay', true, 'TOP'), item('Live chat replay', false, 'ALL')] });
    expect(pickYtReplayAllChatContinuation(html)).toBe('ALL');
  });

  it('配信中のページ(チャット/Live chat)でも全部を返す', () => {
    expect(pickYtReplayAllChatContinuation(watchHtml({ isReplay: false, items: [item('上位のチャット', true, 'TOP'), item('チャット', false, 'ALL')] }))).toBe('ALL');
    expect(pickYtReplayAllChatContinuation(watchHtml({ isReplay: false, items: [item('Top chat', true, 'TOP'), item('Live chat', false, 'ALL')] }))).toBe('ALL');
  });

  it('全部の方が選ばれていても全部を返す(選ばれている方ではなく名前で決める)', () => {
    const html = watchHtml({ top: 'ALL', items: [item('上位のチャットのリプレイ', false, 'TOP'), item('チャットのリプレイ', true, 'ALL')] });
    expect(pickYtReplayAllChatContinuation(html)).toBe('ALL');
  });

  it('知らない言葉の名前なら、YouTube の並び(上位→全部)の 2 つ目を返す', () => {
    const html = watchHtml({ items: [item('인기 채팅 다시보기', true, 'TOP'), item('실시간 채팅 다시보기', false, 'ALL')] });
    expect(pickYtReplayAllChatContinuation(html)).toBe('ALL');
  });

  it('2 つ目が上位の名前なら 2 つ目は使わない', () => {
    const html = watchHtml({ items: [item('チャットのリプレイ?', true, 'X'), item('上位のチャットのリプレイ', false, 'TOP')] });
    expect(pickYtReplayAllChatContinuation(html)).toBe('TOP');
  });

  it('切り替えの一覧が無ければ今までどおり最初の続き(上位)を返す', () => {
    expect(pickYtReplayAllChatContinuation(watchHtml())).toBe('TOP');
  });

  it('一覧の続きが空なら今までどおり最初の続きを返す', () => {
    const bad = { ...item('チャットのリプレイ', false, ''), continuation: {} };
    expect(pickYtReplayAllChatContinuation(watchHtml({ items: [item('上位のチャットのリプレイ', true, 'TOP'), bad] }))).toBe('TOP');
  });

  it('途中で切れた HTML でも最初の続きは読む(JSON として読めなくても今までの読み方に戻る)', () => {
    const full = watchHtml({ items: [item('上位のチャットのリプレイ', true, 'TOP'), item('チャットのリプレイ', false, 'ALL')] });
    const cut = full.slice(0, full.indexOf('"header"'));
    expect(pickYtReplayAllChatContinuation(cut)).toBe('TOP');
  });

  it('チャットが無いページは空', () => {
    expect(pickYtReplayAllChatContinuation('<html>"liveChatRenderer","x"</html>')).toBe('');
    expect(pickYtReplayAllChatContinuation('')).toBe('');
    expect(pickYtReplayAllChatContinuation(/** @type {any} */ (null))).toBe('');
  });

  it('文字列の中の { } や \\" に惑わされない', () => {
    const html = watchHtml({ items: [item('上位のチャットのリプレイ', true, 'TOP'), item('チャットのリプレイ', false, 'ALL')] }).replace(
      'チャットが切断されました。{再接続}',
      'a}\\"}]{b'
    );
    expect(pickYtReplayAllChatContinuation(html)).toBe('ALL');
  });
});
