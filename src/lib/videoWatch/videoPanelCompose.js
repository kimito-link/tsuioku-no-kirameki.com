/**
 * 【層】L2 画面の印(渡された doc の印と入力欄の上限だけ・通信・storage なし)
 * 横の欄(POP)の発言欄を、公式にコメント欄がある動画だけで出す。書けるサービスの判断は videoCommentPost.js の1か所。
 * 【書けるstorageキー】なし
 */
import { canPostVideoComment, NICO_VIDEO_COMMENT_MAX } from './videoCommentPost.js';

/** 動画のページで発言欄を出す印(動画の印 data-nl-video-watch と一緒に使う) */
export const VIDEO_COMPOSE_ATTR = 'data-nl-video-compose';

/**
 * @param {Document} doc
 * @param {string} service videoIdentity の service。動画でなければ ''
 */
export function applyVideoComposeMark(doc, service) {
  doc.documentElement.toggleAttribute(VIDEO_COMPOSE_ATTR, canPostVideoComment(service));
}

/**
 * 横の欄の入力欄はニコ生の75文字で作ってある。動画のコメントで75文字までなのはニコニコ動画だけ。
 * @param {HTMLTextAreaElement} input
 * @param {string} service 動画でなければ ''
 */
export function applyVideoComposeLimit(input, service) {
  const free = canPostVideoComment(service) && service !== 'niconico';
  if (input.hasAttribute('maxlength') !== free) return;
  if (free) input.removeAttribute('maxlength');
  else input.maxLength = NICO_VIDEO_COMMENT_MAX;
  input.setAttribute('aria-label', free ? 'コメント本文' : `コメント本文（${NICO_VIDEO_COMMENT_MAX}文字まで）`);
}
