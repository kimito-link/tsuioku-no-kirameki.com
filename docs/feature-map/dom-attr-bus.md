# DOM属性 データバス図（自動生成）

> `npm run feature-map` で再生成。手で編集しない。
> `<html>` 等に書く `data-*` 属性ごとに「誰が書き(producer)・誰が読むか(consumer)」を示す。

> ★なぜこの図が要るか: 既存の地図は**ファイル単位**で 99.3% 網羅しているのに、
> 2026-08-21 の不具合5件を**1件も検出できなかった**。どれも「書き手↔読み手の対」の
> 破れで、**1ファイルを読んでも見えない**種類だったため。storage キーには既に
> 同じ検出器があり実際に効いていたので、**同じ形を DOM属性へ広げた**。

## ⚠️ 断線（書く人だけ / 読む人だけ）

> 🟠 = 書いているが誰も読まない（書きっぱなし＝消す候補）
> 🔵 = 読んでいるが誰も書かない（★常に空を読む＝バグの可能性が高い）

- 🟠 **data-nl-popup-content-painted** — 書く人だけ: extension/popup-entry.js
- 🟠 **data-nl-score-final** — 書く人だけ: lib/broadcastScoreHtml.js
- 🟠 **data-nl-toolbar-only** — 書く人だけ: extension/popup-entry.js
- 🟠 **data-nl-usage-terms-ack** — 書く人だけ: extension/popup-entry.js, lib/cloakNotForSidePanel.js
- 🟠 **data-nl-yt-comment-count-init** — 書く人だけ: lib/youtube/ytPageViewerReader.js
- 🟠 **data-nl-yt-comment-count-init-video-id** — 書く人だけ: lib/youtube/ytPageViewerReader.js
- 🟠 **data-nl-yt-content-kind** — 書く人だけ: lib/youtube/ytPageViewerReader.js
- 🟠 **data-nl-yt-hype-points** — 書く人だけ: lib/youtube/ytPageViewerReader.js
- 🟠 **data-nl-yt-is-live-content** — 書く人だけ: lib/youtube/ytPageViewerReader.js
- 🟠 **data-nl-yt-length-sec** — 書く人だけ: lib/youtube/ytPageViewerReader.js
- 🟠 **data-nl-yt-like-count** — 書く人だけ: lib/youtube/ytPageViewerReader.js
- 🟠 **data-nl-yt-publish-date** — 書く人だけ: lib/youtube/ytPageViewerReader.js
- 🟠 **data-nls-backfill** — 書く人だけ: extension/content-entry.js
- 🟠 **data-nls-backfill-diag** — 書く人だけ: extension/content-entry.js
- 🟠 **data-nls-hidden-injected** — 書く人だけ: extension/content-entry.js
- 🟠 **data-nls-intercept-visitor-probe** — 書く人だけ: extension/page-intercept-entry.js
- 🟠 **data-nls-ndgr-dedupe** — 書く人だけ: extension/page-intercept-entry.js
- 🟠 **data-nls-ndgr-view-uri-count** — 書く人だけ: extension/page-intercept-entry.js
- 🟠 **data-nls-page-intercept-href** — 書く人だけ: extension/page-intercept-entry.js
- 🟠 **data-nls-page-intercept-referrer** — 書く人だけ: extension/page-intercept-entry.js
- 🟠 **data-nls-warmup-state** — 書く人だけ: extension/content-entry.js
- 🔵 **data-nl-gift-id** — 読む人だけ: lib/youtube/ytChatParse.js
- 🔵 **data-nl-gift-image** — 読む人だけ: lib/youtube/ytChatParse.js
- 🔵 **data-nl-page-count-only** — 読む人だけ: extension/popup-entry.js
- 🔵 **data-nl-src** — 読む人だけ: extension/popScrollKeyForwarders.js, extension/sidepanel-iframe-boot-entry.js
- 🔵 **data-nl-trio-slot** — 読む人だけ: extension/popup-entry.js, lib/platform/platformMetricChrome.js
- 🔵 **data-nl-video-top-stats** — 読む人だけ: extension/popup/wireShareCard.js, extension/viewerBehaviorBoardPaint.js, lib/platform/platformMetricChrome.js

## 全属性

| 属性 | 書く人(producer) | 読む人(consumer) |
|---|---|---|
| `data-nl-acq-mode` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-acq-tier` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-anonymous-avatar-key` | lib/avatarPartsComposer.js<br>lib/supportTimelineHtml.js | lib/avatarPartsComposer.js |
| `data-nl-author-photo` | lib/youtube/ytCommentPhotoTag.js | lib/youtube/ytChatParse.js<br>lib/youtube/ytCommentPhotoTag.js<br>lib/youtube/ytVideoWatchMeta.js |
| `data-nl-bound` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-caster-head` | lib/broadcasterHead.js | extension/popup/wireShareCard.js |
| `data-nl-caster-req` | extension/popup/broadcasterCasterThumb.js | extension/popup/broadcasterCasterThumb.js |
| `data-nl-click-bound` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-concurrent-chara-jump-bound` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-detail-hover-bound` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-early-held` | lib/venueToggleButton.js | lib/venueToggleButton.js |
| `data-nl-early-pressed` | lib/venueToggleButton.js | lib/venueToggleButton.js |
| `data-nl-err-bound` | extension/viewerBehaviorBoardPaint.js | extension/viewerBehaviorBoardPaint.js |
| `data-nl-face` | lib/personTileDom.js | lib/personTileDom.js<br>lib/videoWatch/videoReplyAuthor.js |
| `data-nl-foreign-wording` | lib/platform/platformMetricChrome.js | lib/platform/platformMetricChrome.js |
| `data-nl-from-mirror` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-gauge-subject` | extension/pageCaptureGaugePaint.js | extension/pageCaptureGaugePaint.js |
| `data-nl-gift-has` | lib/platform/platformMetricChrome.js | lib/platform/platformMetricChrome.js |
| `data-nl-gift-id` | — | lib/youtube/ytChatParse.js |
| `data-nl-gift-image` | — | lib/youtube/ytChatParse.js |
| `data-nl-gift-rank-metric` | lib/paintTopSupportRankStyleIntoElement.js | extension/popup-entry.js<br>lib/paintTopSupportRankStyleIntoElement.js |
| `data-nl-hoisted` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-influence-skip` | lib/paintTopSupportRankStyleIntoElement.js | lib/personTileDom.js |
| `data-nl-lane-user-detail-wired` | extension/popup/wireLaneUserDetailOpen.js | extension/popup/wireLaneUserDetailOpen.js |
| `data-nl-loading` | extension/content-entry.js<br>extension/popup/eventLiveBoardPopup.js | extension/popup-entry.js<br>extension/venueLoadingSign.js<br>lib/loadingMark.js |
| `data-nl-metric` | extension/popup/nicoEstimatedSpendChip.js<br>lib/platform/platformMetricChrome.js | extension/popup/nicoEstimatedSpendChip.js<br>lib/platform/platformMetricChrome.js |
| `data-nl-mkt-gate-disabled` | lib/marketingExportGate.js | lib/marketingExportGate.js |
| `data-nl-mkt-gate-lv` | lib/marketingExportGate.js | lib/marketingExportGate.js |
| `data-nl-mkt-gate-panel-lv` | lib/marketingExportGate.js | lib/marketingExportGate.js |
| `data-nl-mkt-title` | lib/marketingExportGate.js | lib/marketingExportGate.js |
| `data-nl-mod` | lib/atmosphereBalanceRender.js | extension/popup/wireModerationActions.js |
| `data-nl-mood` | lib/atmosphereBalanceRender.js | lib/atmosphereBalanceRender.js |
| `data-nl-nvv-bound` | extension/hydrateNicoVideoVenueMore.js | extension/hydrateNicoVideoVenueMore.js |
| `data-nl-nvv-feed` | extension/hydrateNicoVideoVenueMore.js | extension/hydrateNicoVideoVenueMore.js |
| `data-nl-nvv-more` | lib/niconico/nicoVideoVenueHtml.js | extension/hydrateNicoVideoVenueMore.js |
| `data-nl-nvv-sig` | extension/hydrateNicoVideoVenueMore.js | extension/hydrateNicoVideoVenueMore.js |
| `data-nl-on-error-bound` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-orig-label` | lib/platform/platformMetricChrome.js | lib/platform/platformMetricChrome.js |
| `data-nl-orig-sub` | lib/platform/platformMetricChrome.js | lib/platform/platformMetricChrome.js |
| `data-nl-page-count-only` | — | extension/popup-entry.js |
| `data-nl-pickup-avatar` | lib/venuePickupBanner.js | extension/venuePickupDrag.js<br>lib/venuePickupBanner.js |
| `data-nl-pickup-key` | lib/venuePickupBanner.js | extension/venuePickupDrag.js<br>lib/venuePickupBanner.js |
| `data-nl-pickup-name` | lib/venuePickupBanner.js | extension/venuePickupDrag.js<br>lib/venuePickupBanner.js |
| `data-nl-pickup-uid` | lib/venuePickupBanner.js | extension/venuePickupDrag.js<br>lib/venuePickupBanner.js |
| `data-nl-platform-hide` | lib/platform/platformMetricChrome.js | extension/popup-entry.js<br>lib/platform/platformMetricChrome.js |
| `data-nl-platform-ready` | lib/platform/platformMetricChrome.js | lib/platform/platformMetricChrome.js |
| `data-nl-pop-inline-keys` | extension/popScrollKeyForwarders.js | extension/popScrollKeyForwarders.js |
| `data-nl-pop-keys` | extension/popup/wirePopKeyboardScroll.js | extension/popup/wirePopKeyboardScroll.js |
| `data-nl-pop-outer-keys` | extension/popScrollKeyForwarders.js | extension/popScrollKeyForwarders.js |
| `data-nl-pop-venue-msg` | extension/venuePopToggleMessage.js | extension/venuePopToggleMessage.js |
| `data-nl-popup-content-painted` | extension/popup-entry.js | — |
| `data-nl-popup-primary-cloak` | lib/cloakNotForSidePanel.js | extension/sidepanel-entry.js |
| `data-nl-profile-href` | extension/venueVideoGrid.js | extension/venueVideoGrid.js |
| `data-nl-recording` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-replay-hide` | lib/platform/platformMetricChrome.js | lib/platform/platformMetricChrome.js |
| `data-nl-replay-voice-disabled` | lib/platform/platformMetricChrome.js | lib/platform/platformMetricChrome.js<br>lib/voiceButtonLabel.js |
| `data-nl-score-final` | lib/broadcastScoreHtml.js | — |
| `data-nl-scroll-perf-bound` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-set-label` | lib/platform/platformMetricChrome.js | lib/platform/platformMetricChrome.js |
| `data-nl-set-sub` | lib/platform/platformMetricChrome.js | lib/platform/platformMetricChrome.js |
| `data-nl-sidepanel-wiring` | extension/cloak-failsafe-entry.js | extension/cloak-failsafe-entry.js |
| `data-nl-src` | — | extension/popScrollKeyForwarders.js<br>extension/sidepanel-iframe-boot-entry.js |
| `data-nl-status-publisher` | extension/statusPublisherHost.js | extension/statusPublisherHost.js |
| `data-nl-story-growth-bound` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-surface-people` | extension/viewerBehaviorBoardPaint.js | extension/viewerBehaviorBoardPaint.js |
| `data-nl-tag-sig` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-ticker-key` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-timeline-docked` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-timeshift` | lib/replayCompose.js | extension/popup/wirePopHelpers.js<br>lib/replayCompose.js |
| `data-nl-toolbar-only` | extension/popup-entry.js | — |
| `data-nl-trio-overall` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-trio-slot` | — | extension/popup-entry.js<br>lib/platform/platformMetricChrome.js |
| `data-nl-uid` | lib/supportTimelineHtml.js | extension/comeview-entry.js<br>extension/popup-entry.js |
| `data-nl-uname` | lib/supportTimelineHtml.js | extension/comeview-entry.js<br>extension/popup-entry.js |
| `data-nl-usage-terms-ack` | extension/popup-entry.js<br>lib/cloakNotForSidePanel.js | — |
| `data-nl-user-detail-wired` | extension/popup-entry.js | extension/popup-entry.js |
| `data-nl-video-compose` | lib/videoWatch/videoPanelCompose.js | extension/popup/wirePopHelpers.js |
| `data-nl-video-hidden` | extension/vod-video-watch-entry.js | extension/vod-video-watch-entry.js |
| `data-nl-video-metric` | lib/videoWatch/videoTopStats.js | lib/marketingExportGate.js |
| `data-nl-video-page` | extension/popup-entry.js<br>lib/platform/platformMetricChrome.js | extension/popup-entry.js<br>lib/platform/platformMetricChrome.js |
| `data-nl-video-source` | extension/viewerBehaviorBoardPaint.js | extension/viewerBehaviorBoardPaint.js |
| `data-nl-video-top-stats` | — | extension/popup/wireShareCard.js<br>extension/viewerBehaviorBoardPaint.js<br>lib/platform/platformMetricChrome.js |
| `data-nl-video-voice-disabled` | extension/viewerBehaviorBoardPaint.js | extension/viewerBehaviorBoardPaint.js<br>lib/platform/platformMetricChrome.js<br>lib/voiceButtonLabel.js |
| `data-nl-video-watch` | extension/viewerBehaviorBoardPaint.js | extension/popup/wirePanelVoiceReadingButton.js<br>extension/popup/wirePopHelpers.js<br>extension/popup/wireShareCard.js<br>extension/popup-entry.js<br>extension/viewerBehaviorBoardPaint.js<br>lib/marketingExportGate.js<br>lib/panelPresence.js |
| `data-nl-vod-feed` | lib/videoWatch/vodVenueCommentFeed.js | lib/videoWatch/vodVenueCommentFeed.js |
| `data-nl-voice-label` | extension/popup/wirePanelVoiceReadingButton.js | lib/voiceButtonLabel.js |
| `data-nl-whats-new-wired` | extension/whatsNewNoticeUi.js | extension/whatsNewNoticeUi.js |
| `data-nl-wired` | extension/popup/wireInfluenceAnnounce.js<br>extension/popup/wireVoiceChorusToggle.js<br>extension/popup/wireVoiceGpuTip.js<br>extension/popup/wireVoiceNarrowSelect.js<br>extension/popup/wireVoiceNativeToggle.js<br>extension/popup/wireVoiceQualitySelect.js<br>extension/popup/wireVoiceSkipSymbolsToggle.js<br>extension/popup/wireVoiceVolumeSlider.js | extension/popup/wireInfluenceAnnounce.js<br>extension/popup/wireVoiceChorusToggle.js<br>extension/popup/wireVoiceGpuTip.js<br>extension/popup/wireVoiceNarrowSelect.js<br>extension/popup/wireVoiceQualitySelect.js<br>extension/popup/wireVoiceSkipSymbolsToggle.js<br>extension/popup/wireVoiceVolumeSlider.js |
| `data-nl-yt-comment-count-init` | lib/youtube/ytPageViewerReader.js | — |
| `data-nl-yt-comment-count-init-video-id` | lib/youtube/ytPageViewerReader.js | — |
| `data-nl-yt-comment-entities` | lib/youtube/ytCommentPhotoTag.js | lib/youtube/ytCommentPhotoTag.js |
| `data-nl-yt-content-kind` | lib/youtube/ytPageViewerReader.js | — |
| `data-nl-yt-hype-points` | lib/youtube/ytPageViewerReader.js | — |
| `data-nl-yt-hype-rank` | lib/youtube/ytPageViewerReader.js | lib/videoWatch/videoOfficialMetrics.js |
| `data-nl-yt-hype-rank-video-id` | lib/youtube/ytPageViewerReader.js | lib/videoWatch/videoOfficialMetrics.js |
| `data-nl-yt-is-live` | lib/youtube/ytPageViewerReader.js | lib/youtube/ytPageViewerReader.js |
| `data-nl-yt-is-live-content` | lib/youtube/ytPageViewerReader.js | — |
| `data-nl-yt-kind-video-id` | lib/youtube/ytPageViewerReader.js | lib/youtube/ytVideoWatchMeta.js |
| `data-nl-yt-length-sec` | lib/youtube/ytPageViewerReader.js | — |
| `data-nl-yt-like-count` | lib/youtube/ytPageViewerReader.js | — |
| `data-nl-yt-owner-icon` | lib/youtube/ytPageViewerReader.js | lib/youtube/ytPageMeta.js |
| `data-nl-yt-owner-icon-video-id` | lib/youtube/ytPageViewerReader.js | lib/youtube/ytPageMeta.js |
| `data-nl-yt-publish-date` | lib/youtube/ytPageViewerReader.js | — |
| `data-nl-yt-subscribers` | lib/youtube/ytPageViewerReader.js | lib/platform/followerCountSample.js |
| `data-nl-yt-subscribers-video-id` | lib/youtube/ytPageViewerReader.js | lib/platform/followerCountSample.js |
| `data-nl-yt-video-id` | lib/youtube/ytPageViewerReader.js | lib/youtube/ytPageViewerReader.js |
| `data-nl-yt-view-count` | lib/youtube/ytPageViewerReader.js | lib/youtube/ytVideoWatchMeta.js |
| `data-nl-yt-view-count-video-id` | lib/youtube/ytPageViewerReader.js | lib/youtube/ytVideoWatchMeta.js |
| `data-nl-yt-viewers` | lib/youtube/ytPageViewerReader.js | lib/youtube/ytPageViewerReader.js |
| `data-nl-yt-viewers-hook` | lib/youtube/ytPageViewerReader.js | lib/youtube/ytPageViewerReader.js |
| `data-nls-active` | extension/content-entry.js | extension/content-entry.js |
| `data-nls-audition-fetch` | extension/content-entry.js | extension/content-entry.js |
| `data-nls-auto-open` | extension/content-entry.js | extension/content-entry.js |
| `data-nls-backfill` | extension/content-entry.js | — |
| `data-nls-backfill-diag` | extension/content-entry.js | — |
| `data-nls-busy` | lib/venueBusyCalm.js | lib/venueBusyCalm.js |
| `data-nls-comment-av-bound` | extension/content-entry.js | extension/content-entry.js |
| `data-nls-fetch-log` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-fetch-other` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-fiber-attempts` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-fiber-err` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-fiber-found` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-fiber-probe` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-fiber-rows` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-fiber-scans` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-fiber-step` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-first-paint-gate` | extension/content-entry.js | extension/content-entry.js |
| `data-nls-heat` | extension/venueBar.js | extension/venueBar.js |
| `data-nls-hidden` | extension/content-entry.js | extension/content-entry.js<br>lib/inlineHostVisibilityIntent.js |
| `data-nls-hidden-injected` | extension/content-entry.js | — |
| `data-nls-inline-close` | extension/content-entry.js | extension/content-entry.js<br>extension/venuePopToggleMessage.js |
| `data-nls-intercept-visitor-probe` | extension/page-intercept-entry.js | — |
| `data-nls-label` | lib/noPageTranslate.js | lib/pageTranslateProbe.js |
| `data-nls-ld-stream` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-ndgr` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-ndgr-dedupe` | extension/page-intercept-entry.js | — |
| `data-nls-ndgr-dedupe-snapshot` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-ndgr-tags` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-ndgr-unknown-samples` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-ndgr-view-uri` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-ndgr-view-uri-count` | extension/page-intercept-entry.js | — |
| `data-nls-ndgr-view-uri-recent` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-nicoad-fetch` | extension/content-entry.js | extension/content-entry.js |
| `data-nls-page-intercept` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-page-intercept-enqueued` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-page-intercept-fetch` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-page-intercept-href` | extension/page-intercept-entry.js | — |
| `data-nls-page-intercept-member-json` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-page-intercept-posted` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-page-intercept-referrer` | extension/page-intercept-entry.js | — |
| `data-nls-page-intercept-ws` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-page-intercept-xhr` | extension/page-intercept-entry.js<br>lib/ndgrUnknownSamplesBudget.js | extension/content-entry.js |
| `data-nls-page-token` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-pi-phase` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-recv-drop` | extension/page-intercept-entry.js | extension/content-entry.js |
| `data-nls-warmup-state` | extension/content-entry.js | — |
| `data-nlsb-avatar-retry-src` | lib/supportGrowthAvatarLoad.js | lib/supportGrowthAvatarLoad.js |
| `data-nlsb-bound` | extension/viewerBehaviorBoardPaint.js | extension/viewerBehaviorBoardPaint.js |
| `data-nlsb-nico-video-commenters` | extension/page-intercept-entry.js | extension/nico-video-watch-entry.js |
| `data-nlsb-nico-video-comments` | extension/page-intercept-entry.js | extension/nico-video-watch-entry.js |
| `data-nlsb-nico-video-count` | extension/page-intercept-entry.js | extension/nico-video-watch-entry.js<br>extension/page-intercept-entry.js |
| `data-nlsb-nico-video-support` | extension/page-intercept-entry.js | extension/nico-video-watch-entry.js<br>extension/page-intercept-entry.js |
| `data-nlsb-platform` | lib/venueToggleClearance.js | lib/venueToggleClearance.js |
| `data-nlsb-video-detail-wired` | extension/wireVideoLanePersonDetail.js | extension/wireVideoLanePersonDetail.js |
| `data-nlsb-voice-person` | extension/venueVoicePerson.js | extension/venueVoicePerson.js |
