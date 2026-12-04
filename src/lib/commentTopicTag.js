/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】コメント 1 件の「話題」を示す小さな印の HTML(会場の発言パネル・横の欄・POP・コメビュで同じ見た目)
 * 【この箱に入らないもの】話題を決める処理(commentTopicLabel.js)
 * 【書けるstorageキー】なし
 * 見た目は属性に持たせる(画面ごとの CSS に頼らず、明るい画面・暗い画面のどちらでも読める)。
 */

/** 小さな印の見た目。色は文字色を引き継ぎ、背景と枠だけ薄い琥珀 */
export const COMMENT_TOPIC_TAG_STYLE = 'display:inline-block;margin-right:6px;padding:0 6px;border-radius:999px;font-size:10px;line-height:16px;font-weight:700;letter-spacing:0;color:inherit;background:rgba(214,160,40,.22);border:1px solid rgba(214,160,40,.5);vertical-align:baseline;white-space:nowrap;max-width:12em;overflow:hidden;text-overflow:ellipsis;';

/**
 * @param {unknown} word 話題の語(無ければ '')
 * @returns {string} HTML(語が無ければ '')
 */
export function commentTopicTagHtml(word) {
  const w = String(word ?? '').trim();
  if (!w) return '';
  const esc = w.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return `<span class="nlsb-topic-tag" data-topic-tag="1" title="話題" style="${COMMENT_TOPIC_TAG_STYLE}">${esc}</span>`;
}
