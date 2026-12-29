import { describe, expect, it } from 'vitest';
import {
  igCommentPagesIn,
  igCommentPageFromApi,
  igCommentPageFromGraphql,
  igCommentsApiOf,
  igMediaIdFromGraphqlBody,
  igMediaIdFromShortcode,
  igPostsIn,
  igProfileUrl,
  igShortcodeFromUrl,
  isIgGraphqlUrl,
  isIgReelsUrl,
  mergeIgPost,
  safeIgImageUrl,
} from './igParse.js';

// 形は 2026-12-24 の本物のページから。値は作りもの
const CODE = 'DSampleAb1_';
const MEDIA_ID = igMediaIdFromShortcode(CODE);
const user = (username, over = {}) => ({ pk: '51000001', id: '51000001', username, full_name: '', is_verified: false, profile_pic_url: 'https://scontent-nrt1-1.cdninstagram.com/v/a.jpg?x=1', ...over });
const row = (pk, username, text, over = {}) => ({ pk, text, created_at: 1_798_000_000, comment_like_count: 3, child_comment_count: 0, user: user(username), ...over });

describe('投稿の番号', () => {
  it('shortcode と応答の番号は同じ投稿を指す(64進・非公開の投稿は後ろの28文字を外す)', () => {
    expect(igMediaIdFromShortcode('BAAAAAAAAAA')).toBe(String(64n ** 10n));
    expect(igMediaIdFromShortcode(`${CODE}${'x'.repeat(28)}`)).toBe(MEDIA_ID);
    expect(igMediaIdFromShortcode('だめ')).toBe('');
  });

  it('投稿とリールの URL だけから shortcode を取る', () => {
    for (const path of [`/p/${CODE}/`, `/sample.user/p/${CODE}/`, `/reel/${CODE}/`, `/reels/${CODE}/?x=1`, `/sample.user/reel/${CODE}`, `/tv/${CODE}/`]) {
      expect(igShortcodeFromUrl(`https://www.instagram.com${path}`)).toBe(CODE);
    }
    for (const url of ['https://www.instagram.com/', 'https://www.instagram.com/sample.user/', 'https://www.instagram.com/sample.user/reels/', 'https://www.instagram.com/sample.user/live/', 'https://www.instagram.com/direct/inbox/', `https://example.com/p/${CODE}/`, '']) {
      expect(igShortcodeFromUrl(url)).toBe('');
    }
    expect(isIgReelsUrl(`https://www.instagram.com/reels/${CODE}/`)).toBe(true);
    expect(isIgReelsUrl(`https://www.instagram.com/p/${CODE}/`)).toBe(false);
  });

  it('コメントの口と graphql だけを見る', () => {
    expect(igCommentsApiOf(`/api/v1/media/${MEDIA_ID}/comments/?can_support_threading=true`)).toEqual({ mediaId: MEDIA_ID, parentId: '' });
    expect(igCommentsApiOf(`https://www.instagram.com/api/v1/media/${MEDIA_ID}/comments/18000001/child_comments/?max_id=`)).toEqual({ mediaId: MEDIA_ID, parentId: '18000001' });
    expect(igCommentsApiOf('/api/v1/direct_v2/inbox/')).toBeNull();
    expect(igCommentsApiOf(`https://example.com/api/v1/media/${MEDIA_ID}/comments/`)).toBeNull();
    expect(isIgGraphqlUrl('/api/graphql')).toBe(true);
    expect(isIgGraphqlUrl('https://www.instagram.com/graphql/query')).toBe(true);
    expect(isIgGraphqlUrl('https://example.com/graphql')).toBe(false);
  });

  it('要求の本文から投稿の番号を取る(文字でも FormData でも)', () => {
    const variables = JSON.stringify({ media_id: MEDIA_ID, first: 10 });
    expect(igMediaIdFromGraphqlBody(new URLSearchParams({ variables }).toString())).toBe(MEDIA_ID);
    const form = new FormData();
    form.set('variables', variables);
    expect(igMediaIdFromGraphqlBody(form)).toBe(MEDIA_ID);
    expect(igMediaIdFromGraphqlBody(null)).toBe('');
    expect(igMediaIdFromGraphqlBody('variables={こわれた')).toBe('');
  });
});

describe('コメントの応答', () => {
  it('投稿のページ: 親と、いっしょに届いた返信を読み、説明文はコメントにしない', () => {
    const json = {
      comment_count: 12, has_more_comments: false, has_more_headload_comments: true,
      caption: row('17900000', 'owner.san', '投稿の説明'),
      comments: [
        row('18000001', 'aoi.sample', 'きれいですね', { child_comment_count: 1, preview_child_comments: [row('18000002', 'owner.san', 'ありがとう')] }),
        row('18000003', 'midori_sample', '行ってみたい', { user: user('midori_sample', { full_name: 'みどり', is_verified: true }) }),
      ],
    };
    const page = igCommentPageFromApi(json, { mediaId: MEDIA_ID, parentId: '' });
    expect(page).toMatchObject({ mediaId: MEDIA_ID, hasMore: true, total: 12 });
    expect(page?.rows.map((r) => [r.commentId, r.parentId, r.username, r.text])).toEqual([
      ['18000001', '', 'aoi.sample', 'きれいですね'],
      ['18000002', '18000001', 'owner.san', 'ありがとう'],
      ['18000003', '', 'midori_sample', '行ってみたい'],
    ]);
    expect(page?.rows[2]).toMatchObject({ name: 'みどり', verified: true, likeCount: 3, replyCount: 0, postedAtMs: 1_798_000_000_000 });
  });

  it('返信の口は、続きと総数を親の分に混ぜない', () => {
    const page = igCommentPageFromApi({ child_comments: [row('18000005', 'a.sample', '返信です')] }, { mediaId: MEDIA_ID, parentId: '18000001' });
    expect(page).toMatchObject({ hasMore: null, total: null, rows: [{ commentId: '18000005', parentId: '18000001' }] });
  });

  it('リール: graphql の一覧を読み、続きは page_info で決める', () => {
    const json = { data: { comments_media: { id: 'x', comments_connection: { edges: [{ node: row('18000001', 'aoi.sample', 'いい') }, { node: row('18000006', 'b.sample', 'うん', { parent_comment_id: '18000001' }) }], page_info: { has_next_page: true, end_cursor: 'c' } } } } };
    expect(igCommentPageFromGraphql(json, MEDIA_ID)).toMatchObject({ mediaId: MEDIA_ID, hasMore: true, rows: [{ parentId: '' }, { parentId: '18000001' }] });
    expect(igCommentPageFromGraphql({ data: { viewer: {} } }, '')).toBeNull();
  });

  it('graphql: 返信だけの一覧の終わりを、投稿の終わりにしない', () => {
    const reply = row('18000006', 'b.sample', 'うん', { parent_comment_id: '18000001' });
    const page = (node, id) => igCommentPageFromGraphql({ data: { comments_media: { comments_connection: { edges: [{ node }], page_info: { has_next_page: false } } } } }, id);
    expect(page(reply, MEDIA_ID)?.hasMore).toBeNull();
    expect(page(reply, '')?.hasMore).toBeNull();
    expect(page(row('18000001', 'aoi.sample', 'いい'), MEDIA_ID)?.hasMore).toBe(false);
  });

  it('投稿を直接開いたとき、最初のコメントは埋め込みの JSON にある(番号は comments_media.id)', () => {
    const json = { require: [[{ __bbox: { result: { data: { comments_media: { id: `POLARIS_${MEDIA_ID}`, comments_connection: { edges: [{ node: row('18000001', 'aoi.sample', 'いい') }], page_info: { has_next_page: true } } } } } } }]] };
    expect(igCommentPagesIn(json)).toMatchObject([{ mediaId: MEDIA_ID, hasMore: true, rows: [{ commentId: '18000001' }] }]);
  });

  it('ログインしていないときの置き場所(xig_polaris_media)からも読む', () => {
    const conn = { edges: [{ node: row('18000001', 'aoi.sample', 'いい') }], page_info: { has_next_page: true } };
    for (const id of [{ id: `${MEDIA_ID}_123456` }, { pk: MEDIA_ID, id: 'x' }]) {
      expect(igCommentPagesIn({ result: { data: { xig_polaris_media: { ...id, comments_connection: conn } } } })).toMatchObject([{ mediaId: MEDIA_ID, rows: [{ commentId: '18000001' }] }]);
    }
  });

  it('GIF や写真だけのコメントも人が消えないように [GIF]・[写真] で出す。コメントの形でない行は捨てる', () => {
    const json = { child_comments: [row('18000001', 'gif.sample', '', { giphy_media_info: { first_party_cdn_proxied_images: {} } }), row('18000002', 'photo.sample', '', { child_comment_count: 3 }), { ...row('18000003', 'empty.sample', ''), text: null }] };
    expect(igCommentPageFromApi(json, { mediaId: MEDIA_ID, parentId: '18000009' }).rows.map((r) => r.text)).toEqual(['[GIF]', '[写真]']);
  });

  it('graphql: 一覧でない応答の、ほかの投稿の見出しのコメントは入れない', () => {
    const json = { data: { feed: [{ code: 'x', comment_count: 2, preview_comments: [row('18000071', 'c.sample', 'よその投稿')] }], replies: [row('18000072', 'd.sample', '返信', { parent_comment_id: '18000001' })] } };
    expect(igCommentPageFromGraphql(json, MEDIA_ID)).toMatchObject({ mediaId: '', hasMore: null, rows: [{ commentId: '18000072' }] });
  });

  it('形の違う応答・壊れた1件は捨てて、残りを読む', () => {
    expect(igCommentPageFromApi({ status: 'fail', message: 'login_required' }, { mediaId: MEDIA_ID, parentId: '' })).toBeNull();
    const page = igCommentPageFromApi({ comments: [null, { pk: '18000001' }, row('18000002', '../x', 'だめ'), row('18000003', 'ok.sample', 'よし')] }, { mediaId: MEDIA_ID, parentId: '' });
    expect(page?.rows.map((r) => r.commentId)).toEqual(['18000003']);
    expect(page?.total).toBeNull();
  });
});

describe('投稿の情報', () => {
  const media = { code: CODE, pk: MEDIA_ID, taken_at: 1_798_000_000, like_count: 1200, comment_count: 12, view_count: null, caption: { text: '夕方の海\n二行目' }, user: user('owner.san', { full_name: 'おーなー' }) };

  it('応答のどこにあっても、番号と shortcode が合う物だけを読む', () => {
    const posts = igPostsIn({ data: { xdt: { items: [media, { ...media, pk: '99999' }] } } });
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ code: CODE, mediaId: MEDIA_ID, caption: '夕方の海\n二行目', likes: 1200, comments: 12, views: null, username: 'owner.san', name: 'おーなー' });
  });

  it('いいねを隠している投稿では、いいねの数を出さない。再生数はページにも出ているので出す', () => {
    expect(igPostsIn([{ ...media, like_and_view_counts_disabled: true, like_count: 3, play_count: 5 }])[0]).toMatchObject({ likes: null, views: 5, comments: 12 });
    expect(igPostsIn([{ ...media, reshare_count: 2134, media_repost_count: 312, fb_comment_count: 8 }])[0]).toMatchObject({ shares: 2134, reposts: 312, fbComments: 8 });
    expect(igPostsIn([{ ...media, reshare_count: 7, share_count_disabled: true }])[0]).toMatchObject({ shares: null, reposts: null, fbComments: null });
  });

  it('あとの応答に無い項目は、前に分かったものを残す', () => {
    const [first] = igPostsIn([media]);
    const [second] = igPostsIn([{ ...media, like_count: undefined, caption: null, play_count: 900 }]);
    expect(mergeIgPost(first, second)).toMatchObject({ likes: 1200, caption: '夕方の海\n二行目', views: 900 });
  });
});

it('人のページと顔の画像は、Instagram の住所だけ', () => {
  expect(igProfileUrl('@Aoi.Sample')).toBe('https://www.instagram.com/aoi.sample/');
  expect(igProfileUrl('a/b')).toBe('');
  expect(safeIgImageUrl('https://scontent.fbcdn.net/a.jpg')).toBe('https://scontent.fbcdn.net/a.jpg');
  expect(safeIgImageUrl('https://example.com/a.jpg')).toBe('');
  expect(safeIgImageUrl('javascript:alert(1)')).toBe('');
});

it('人とフォロワー数を、案内・プロフィール・埋め込みの形から取り出す', async () => {
  const { igFollowersIn, isIgUsersApiUrl } = await import('./igParse.js');
  expect(igFollowersIn({ data: { user: { username: 'Hana', follower_count: 12 }, other: [{ username: 'taro', edge_followed_by: { count: 0 } }, { username: 'jiro' }] } }))
    .toEqual([{ username: 'hana', count: 12 }, { username: 'taro', count: 0 }]);
  expect(isIgUsersApiUrl('/api/v1/users/web_profile_info/?username=a')).toBe(true);
  expect(isIgUsersApiUrl('https://example.com/api/v1/users/1/')).toBe(false);
});
