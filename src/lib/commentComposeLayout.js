export const COMMENT_COMPOSE_LAYOUT_CSS = `
.nl-comment-compose,
.nl-compose-send-row,
.nl-compose-send-actions,
.nl-compose-quick-toolbar,
.nl-compose-primary-more {
  box-sizing: border-box;
  min-width: 0;
  max-width: 100%;
}
.nl-comment-compose {
  width: 100%;
}
.nl-comment-compose__field {
  position: relative;
  width: 100%;
  min-width: 0;
}
.nl-comment-compose__field #commentInput {
  display: block;
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  max-width: 100%;
  padding-bottom: 24px;
  /*
   * 2026-12-30 POP inner scrollbar: bottom padding 24px for the counter plus one line
   * did not fit under the ~52px max-height, so an empty field showed a vertical scrollbar.
   * Keep at least one line plus paddings and borders. If min-height exceeds max-height, min-height wins.
   */
  min-height: calc(1lh + 36px);
}
.nl-comment-compose__counter,
.nlsb-compose-counter {
  position: absolute;
  right: 12px;
  bottom: 7px;
  z-index: 1;
  background: rgb(255 255 255 / 96%);
  color: #5b6475;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  pointer-events: none;
}
/* 会場の1行の欄は「ここから発言」と残り文字を縦の中央にそろえる(2026-12-20 りんく「中央がみやすい」) */
.nlsb-compose-counter {
  top: 50%;
  bottom: auto;
  transform: translateY(-50%);
}
.nl-compose-send-row,
.nl-compose-send-actions {
  width: 100%;
}
.nl-compose-send-row {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
}
.nl-compose-send-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 8px;
}
.nl-compose-send-row #postCommentBtn {
  flex: 1 1 132px;
  min-width: min(100%, 112px);
  max-width: 100%;
  box-sizing: border-box;
}
.nl-compose-send-actions .nl-compose-quick-toolbar {
  flex: 1 1 220px;
  min-width: min(100%, 160px);
  max-width: 100%;
  box-sizing: border-box;
  margin-top: 0;
}
.nl-compose-primary-more {
  width: 100%;
}
.nl-compose-primary-more > summary {
  overflow-wrap: anywhere;
}
.nlsb-compose {
  display: flex;
  align-items: stretch;
  justify-content: center;
  gap: 6px;
  width: min(100%, 520px);
  max-width: 100%;
  min-width: 0;
  margin: 0 auto;
  box-sizing: border-box;
}
.nlsb-compose[hidden] { display: none; }
.nlsb-compose-field {
  position: relative;
  display: flex;
  flex: 1 1 240px;
  min-width: 0;
}
.nlsb-compose-input {
  width: 100%;
  min-width: 0;
  height: 40px;
  box-sizing: border-box;
  padding: 0 70px 0 14px;
  border: 1px solid rgb(0 0 0 / 25%);
  border-radius: 17px;
  background: rgb(255 255 255 / 96%);
  color: #1f2328;
  font-size: 14px;
}
.nlsb-compose-send {
  flex: 0 0 auto;
  min-width: 62px;
  max-width: 100%;
  min-height: 40px;
  box-sizing: border-box;
  padding: 8px 14px;
  white-space: nowrap;
}
.nlsb-compose-status {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  box-sizing: border-box;
  padding: 0 14px;
  border: 1px solid currentColor;
  border-radius: 17px;
  background: #fff;
  overflow: hidden;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.3;
  white-space: normal;
  pointer-events: none;
}
.nlsb-compose-status[hidden] {
  display: none;
}
@media (width <= 420px) {
  .nl-compose-send-actions {
    gap: 6px;
  }
  .nl-compose-send-row #postCommentBtn {
    flex-basis: 124px;
  }
  .nl-compose-send-actions .nl-compose-quick-toolbar {
    flex-basis: 100%;
  }
  .nl-compose-primary-more {
    margin-top: 4px;
  }
  .nlsb-compose {
    flex-wrap: wrap;
    justify-content: stretch;
  }
  .nlsb-compose-field {
    flex-basis: calc(100% - 72px);
  }
}
@media (width <= 290px) {
  .nlsb-compose-field,
  .nlsb-compose-send {
    flex-basis: 100%;
  }
}
`;

/**
 * @param {Document} doc
 * @returns {HTMLStyleElement}
 */
export function installCommentComposeLayoutStyles(doc) {
  const existing = doc.getElementById('nl-comment-compose-layout');
  if (existing instanceof HTMLStyleElement) return existing;
  const style = doc.createElement('style');
  style.id = 'nl-comment-compose-layout';
  style.textContent = COMMENT_COMPOSE_LAYOUT_CSS;
  (doc.head || doc.documentElement).appendChild(style);
  return style;
}
