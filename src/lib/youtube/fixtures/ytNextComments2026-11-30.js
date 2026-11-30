// @ts-nocheck
// 2026-11-30 PC 実測(REOL ヒビカセ・ログインなし)の /youtubei/v1/next 応答を、記録用の値を消して縮めたもの。
//   入れ子の形は本物のまま。トークンは短くしてある。ytCommentNextPage.test.js が使う。

const author = (channelId, handle, avatar) => ({
  channelId,
  displayName: handle,
  avatarThumbnailUrl: avatar,
  isVerified: false,
  isCurrentUser: false,
  isCreator: false,
  channelCommand: { innertubeCommand: { browseEndpoint: { browseId: channelId, canonicalBaseUrl: `/${encodeURIComponent(handle).replace(/^%40/, '@')}` } } },
  isArtist: false,
});
const entity = (key, commentId, text, time, a, like, replies, stateKey) => ({
  entityKey: key,
  type: 'ENTITY_MUTATION_TYPE_REPLACE',
  payload: {
    commentEntityPayload: {
      key,
      properties: { commentId, content: { content: text }, publishedTime: time, replyLevel: 0, authorButtonA11y: a.displayName, toolbarStateKey: stateKey },
      author: a,
      toolbar: {
        likeCountLiked: String(like + 1),
        likeCountNotliked: String(like),
        replyCount: replies ? String(replies) : '',
        likeCountA11y: `${like} 件の高評価`,
        replyCountA11y: `${replies} 件の返信`,
        heartActiveTooltip: '@reolch さんが ❤ をつけました',
      },
    },
  },
});
const thread = (key, commentId, replies) => ({
  commentThreadRenderer: {
    ...(replies
      ? { replies: { commentRepliesRenderer: { targetId: `comment-replies-item-${commentId}`, subThreads: [{ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: `REPLYTOKEN-${commentId}`, request: 'CONTINUATION_REQUEST_TYPE_WATCH_NEXT' } } } }] } } }
      : {}),
    renderingPriority: 'RENDERING_PRIORITY_UNKNOWN',
    commentViewModel: { commentViewModel: { commentKey: key, commentId, toolbarStateKey: `ST-${commentId}` } },
  },
});
const cont = (token) => ({
  continuationItemRenderer: {
    trigger: 'CONTINUATION_TRIGGER_ON_ITEM_SHOWN',
    continuationEndpoint: { continuationCommand: { token, request: 'CONTINUATION_REQUEST_TYPE_WATCH_NEXT' } },
  },
});
const heart = (stateKey, hearted) => ({
  entityKey: stateKey,
  type: 'ENTITY_MUTATION_TYPE_REPLACE',
  payload: { engagementToolbarStateEntityPayload: { key: stateKey, likeState: 'TOOLBAR_LIKE_STATE_INDIFFERENT', heartState: hearted ? 'TOOLBAR_HEART_STATE_HEARTED' : 'TOOLBAR_HEART_STATE_UNHEARTED' } },
});

const A1 = author('UC4uARFAceVMBgBz7Y23uiCg', '@rascal_7932', 'https://yt3.ggpht.com/ytc/AIdro_lIkl-qLUA3X6pElthSvWj0Pp058bqx5OmQj-gykRs5xg=s88');
const A2 = author('UC8nqH3oRND3zS3cR08P1HDQ', '@coffee-oujithe2nd', 'https://yt3.ggpht.com/u93rpOJ03cVs41X7GgRgK2ObYvLBR_AUA8mUVVcPg-E8d-RRDBSWAXy7Ba');
const A3 = author('UCQDcg5yEnkUQonoHH_SUK2g', '@珠江-z7y', 'https://yt3.ggpht.com/JQk9HIWtS7FFNhlkVsuM2wJCvDu-Vn9cAXqa93OHCExWPBEEwifM7UtwXA');
const A4 = author('UC0MioAWozAPzGexBw9RcpZw', '@ホンドテン-r9g', 'https://yt3.ggpht.com/ytc/AIdro_momETopgsp9d-PKzlFliju4viaqnrRgjT2Fy51STbvZvg=s88');
const A5 = author('UCu98sbsMwrN8I7dPkYrOAWw', '@h_m6073', 'https://yt3.ggpht.com/2TfNg6bX5L5mSd_rRaM6K9qbfijODgoCyfpFjbmI7X1A51dI9fPcyHn9VT');
const A6 = author('UC1TkH_uv5R_PtaAR17zVjaQ', '@Horn_S', 'https://yt3.ggpht.com/LakJjo3XM3OXwbrFrbNNZy0kthX37d2rjKYuXGQJLR_RROErMErNfZS8dw');

/** 最初の1回(コメント欄まで下に送ったとき・reloadContinuationItemsCommand・件数の見出しつき) */
export const YT_NEXT_FIRST = {
  onResponseReceivedEndpoints: [
    {
      reloadContinuationItemsCommand: {
        targetId: 'comments-section',
        continuationItems: [{ commentsHeaderRenderer: { countText: { runs: [{ text: '7,496' }, { text: ' 件のコメント' }] }, commentsCount: { runs: [{ text: '7496' }] } } }],
        slot: 'RELOAD_CONTINUATION_SLOT_HEADER',
      },
    },
    {
      reloadContinuationItemsCommand: {
        targetId: 'comments-section',
        continuationItems: [
          thread('K1', 'UgyMols1Mm0W4gQjL594AaABAg', 10),
          thread('K2', 'Ugy_JyWlaQVtZA1V7Pl4AaABAg', 69),
          thread('K3', 'UgzrHbaUOUWBG4askgl4AaABAg', 4),
          cont('TOKEN-PAGE-2'),
        ],
        slot: 'RELOAD_CONTINUATION_SLOT_BODY',
      },
    },
  ],
  frameworkUpdates: {
    entityBatchUpdate: {
      mutations: [
        { entityKey: 'EgAgKygB', type: 'ENTITY_MUTATION_TYPE_REPLACE', payload: { commentSharedEntityPayload: { key: 'EgAgKygB', strings: { expandText: '詳細' } } } },
        // ★本物も並びと mutation の順は違うことがある想定で、わざと 2 → 1 → 3 の順にしてある
        entity('K2', 'Ugy_JyWlaQVtZA1V7Pl4AaABAg', "How i remembered Hibikase:\nA love song of a virtual device expressing it's feeli", '7 年前', A2, 7121, 69, 'ST2'),
        entity('K1', 'UgyMols1Mm0W4gQjL594AaABAg', 'Twitterで本人が「いつまでも初音ミクのための曲です」って言ってたのジーンときた。', '7 年前', A1, 9812, 10, 'ST1'),
        heart('ST1', true),
        heart('ST2', false),
        { entityKey: 'TRI', type: 'ENTITY_MUTATION_TYPE_REPLACE', payload: { triStateButtonStateEntityPayload: { key: 'TRI', stateIdentifier: 'TRI_STATE_IDENTIFIER_UNTOGGLED_STATE' } } },
        entity('K3', 'UgzrHbaUOUWBG4askgl4AaABAg', 'これ11年前の曲なの…？', '9 か月前（編集済み）', A3, 704, 4, 'ST3'),
        heart('ST3', false),
      ],
    },
  },
};

/** 2 回目以降(appendContinuationItemsAction・件数の見出しなし) */
export const YT_NEXT_APPEND = {
  onResponseReceivedEndpoints: [
    {
      appendContinuationItemsAction: {
        continuationItems: [
          thread('K4', 'UgwlBnxzj4owWkr4fKF4AaABAg', 9),
          thread('K5', 'UgzWmaIgCinTGc3MeJd4AaABAg', 1),
          thread('K6', 'UgzJMi6xw1HfllXxvH54AaABAg', 0),
          cont('TOKEN-PAGE-3'),
        ],
        targetId: 'comments-section',
      },
    },
  ],
  frameworkUpdates: {
    entityBatchUpdate: {
      mutations: [
        entity('K4', 'UgwlBnxzj4owWkr4fKF4AaABAg', 'れをるちゃんがどんどん世界に羽ばたいていって、嬉しいような寂しいような', '6 年前', A4, 1944, 9, 'ST4'),
        entity('K5', 'UgzWmaIgCinTGc3MeJd4AaABAg', 'イントロがTT兄弟', '2 年前', A5, 35, 1, 'ST5'),
        entity('K6', 'UgzJMi6xw1HfllXxvH54AaABAg', 'コメを絶やすな！コメントをヒビカセろ！', '3 年前', A6, 33, 0, 'ST6'),
      ],
    },
  },
};

/** 関連動画の続き(同じ /next・コメントではない) */
export const YT_NEXT_RELATED = {
  onResponseReceivedEndpoints: [
    { appendContinuationItemsAction: { targetId: 'watch-next-feed', continuationItems: [{ compactVideoRenderer: { videoId: 'abcdefghijk' } }, cont('RELATED-TOKEN')] } },
  ],
};

/** 最後のページ(続きが無い・想定の形) */
export const YT_NEXT_LAST = {
  onResponseReceivedEndpoints: [
    { appendContinuationItemsAction: { targetId: 'comments-section', continuationItems: [thread('K7', 'UgzLASTLASTLASTLAST4AaABAg', 0)] } },
  ],
  frameworkUpdates: {
    entityBatchUpdate: {
      mutations: [entity('K7', 'UgzLASTLASTLASTLAST4AaABAg', 'さいご', '1 日前', A1, 0, 0, 'ST7')],
    },
  },
};

/** ytInitialData のコメント欄の入れ物(最初のトークン) */
export const YT_INITIAL_DATA_WITH_COMMENTS = {
  contents: {
    twoColumnWatchNextResults: {
      results: {
        results: {
          contents: [
            { videoPrimaryInfoRenderer: {} },
            { itemSectionRenderer: { sectionIdentifier: 'comment-item-section', targetId: 'comments-section', contents: [cont('FIRST-COMMENT-TOKEN')] } },
          ],
        },
      },
    },
  },
};
