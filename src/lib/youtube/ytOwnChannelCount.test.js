import { describe, expect, it } from 'vitest';
import { ownChannelSubscriberCount, resolveBrowseIdFromYtResolveUrl, ytOwnChannelBrowseBody, ytOwnChannelResolveBody } from './ytOwnChannelCount.js';

const OWN = 'UCownchannelownchannelow';

function page(ownText, otherText) {
  return {
    metadata: { channelMetadataRenderer: { externalId: OWN } },
    header: {
      pageHeaderRenderer: {
        content: {
          pageHeaderViewModel: {
            metadata: {
              contentMetadataViewModel: {
                metadataRows: [
                  { metadataParts: [{ text: { content: ownText } }] },
                ],
              },
            },
          },
        },
      },
    },
    contents: {
      twoColumnBrowseResultsRenderer: {
        tabs: [{ shelfRenderer: { subscriberCountText: { simpleText: otherText } } }],
      },
    },
  };
}

describe('YouTube は聞いたチャンネル自身の登録者数だけ', () => {
  it('ヘッダの1.2万人を使い、棚の9億人は見ない', () => {
    const count = ownChannelSubscriberCount(page('チャンネル登録者数 1.2万人', 'チャンネル登録者数 9億人'), OWN);
    expect(count).toBe(12000);
  });

  it('新しい並び(人のアイコン+数・動画数と文字がつながる)は読み上げ用ラベルから読む', () => {
    const json = page('41.2万164', '');
    const part = json.header.pageHeaderRenderer.content.pageHeaderViewModel.metadata.contentMetadataViewModel.metadataRows[0].metadataParts[0];
    part.accessibilityLabel = 'チャンネル登録者数 41.2万人、164 本の動画';
    expect(ownChannelSubscriberCount(json, OWN)).toBe(412000);
  });

  it('別のチャンネルの応答は使わない', () => {
    const json = page('チャンネル登録者数 1.2万人', 'チャンネル登録者数 9億人');
    json.metadata.channelMetadataRenderer.externalId = 'UCsomeoneelsechannelidxx';
    expect(ownChannelSubscriberCount(json, OWN)).toBeNull();
  });

  it('ヘッダが無ければ、中の大きい数があっても空', () => {
    const json = page('チャンネル登録者数 1.2万人', 'チャンネル登録者数 9億人');
    delete json.header;
    expect(ownChannelSubscriberCount(json, OWN)).toBeNull();
  });

  it('古いヘッダは channelId が本人のときだけ', () => {
    const json = {
      metadata: { channelMetadataRenderer: { externalId: OWN } },
      header: {
        c4TabbedHeaderRenderer: {
          channelId: OWN,
          subscriberCountText: { simpleText: 'チャンネル登録者数 4690万人' },
        },
      },
    };
    expect(ownChannelSubscriberCount(json, OWN)).toBe(46900000);
    json.header.c4TabbedHeaderRenderer.channelId = 'UCotherchannelotherchannel';
    expect(ownChannelSubscriberCount(json, OWN)).toBeNull();
  });

  it('本人の id が無いヘッダは、登録者数が書いてあっても使わない', () => {
    const json = page('チャンネル登録者数 1.2万人', 'チャンネル登録者数 9億人');
    delete json.metadata;
    expect(ownChannelSubscriberCount(json, OWN)).toBeNull();
    const old = {
      header: {
        c4TabbedHeaderRenderer: {
          subscriberCountText: { simpleText: 'チャンネル登録者数 4690万人' },
        },
      },
    };
    expect(ownChannelSubscriberCount(old, OWN)).toBeNull();
  });

  it('問い合わせの本体はチャンネル id だけで、コメントを入れない', () => {
    const body = ytOwnChannelBrowseBody(OWN, '2.20261214.11.00');
    expect(body?.browseId).toBe(OWN);
    const text = JSON.stringify(body);
    expect(text).not.toContain('わこつ');
    expect(text).not.toContain('comment');
    expect(ytOwnChannelBrowseBody('not-a-channel', '2.20261214.11.00')).toBeNull();
  });

  it('動画コメントの @handle を解決する本体と本人の browseId だけを受け取る', () => {
    expect(ytOwnChannelResolveBody('@sample_channel', '2.20261214.11.00')).toEqual({
      context: { client: { clientName: 'WEB', clientVersion: '2.20261214.11.00', hl: 'ja', gl: 'JP' } },
      url: 'https://www.youtube.com/@sample_channel',
    });
    expect(ytOwnChannelResolveBody('bad handle', '2.20261214.11.00')).toBeNull();
    expect(resolveBrowseIdFromYtResolveUrl({ endpoint: { browseEndpoint: { browseId: OWN } } })).toBe(OWN);
    expect(resolveBrowseIdFromYtResolveUrl({ endpoint: { browseEndpoint: { browseId: 'UCbad' } } })).toBe('');
  });
});
