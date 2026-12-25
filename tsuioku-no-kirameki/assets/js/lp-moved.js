/* トップにあった説明を別のページへ移したので、前からある「/#venue」のようなリンクを移した先へ送る。
   拡張のポップアップや SNS に貼られたリンクも来るため、消さずに残す。src/lib/lpPages.test.js が行き先の有無を見る。 */
/* global location */
(function () {
  'use strict';
  var MOVED = {
    'features.html': [
      'lp-sb-all', 'supported-platforms', 'pf-panel-niconico', 'pf-panel-youtube', 'pf-panel-twitch', 'pf-panel-kick',
      'pf-panel-showroom', 'pf-panel-whowatch', 'pf-panel-mixch', 'pf-panel-tiktok', 'pf-panel-twitcasting',
      'pf-panel-abema', 'pf-panel-instagram', 'venue', 'lp-feat-1890', 'lp-feat-1916', 'lp-feat-2087', 'lp-perf-2228', 'lp-feat-2158',
      'lp-feat-2230', 'lp-feat-2291', 'lp-feat-2229', 'lp-feat-2289', 'lp-feat-2322', 'lp-feat-2323', 'lp-feat-2338',
      'lp-feat-2348', 'lp-feat-2345', 'lp-fix-1684', 'lp-fix-1702', 'lp-feat-1620', 'lp-feat-1562', 'lp-fix-1509',
      'lp-fix-1475', 'comeview', 'voice-reading', 'voice-reading-speed', 'yukkuri-face-avatar', 'lp-support-counting',
      'supporter-power', 'status-share', 'lp-fix-1728', 'lp-fix-1789', 'difference'
    ],
    'guide.html': [
      'extension-guide', 'extension-guide-comment-voice', 'extension-guide-kindness-nudge',
      'extension-guide-marketing-export', 'extension-guide-disclosure-evidence', 'extension-visual',
      'lp-extension-pseudo-flow', 'lp-extension-live-scene', 'extension-site-look', 'lp-anonymous-identicon',
      'lp-commenter-activity', 'lp-top-commenters', 'lp-comment-compose-guide', 'lp-nameplate-block',
      'lp-voice-comment', 'lp-voice-konta-userpage-mock', 'html-save', 'algorithm'
    ],
    'report.html': [
      'marketing-features', 'lp-feat-1709', 'marketing-html-preview', 'marketing-html-preview-cap',
      'marketing-pricing-plan', 'marketing-what-you-can-do', 'marketing-deep-features', 'media-kit', 'lp-feat-1714'
    ],
    'records.html': [
      'trust-privacy', 'record-foundation', 'record-results', 'record-transparency', 'backfill-instant',
      'commenter-record-quality', 'unified-snapshot-overview', 'snapshot-gift-detail', 'snapshot-ranking',
      'north-star-mirror-lanes', 'snapshot-multi-tab-safety', 'snapshot-observability', 'lp-fix-1473',
      'snapshot-future-comparison', 'record-cta'
    ],
    'story.html': [
      'worldview', 'kindness-in-dark', 'tanabata-preview', 'voices', 'multi-live', 'context-scale', 'problem',
      'impact', 'comments', 'solution', 'product-policy', 'similar-tools'
    ]
  };
  var id = location.hash.slice(1);
  if (!id) return;
  for (var page in MOVED) {
    if (MOVED[page].indexOf(id) >= 0) {
      location.replace(page + location.search + '#' + id);
      return;
    }
  }
})();
