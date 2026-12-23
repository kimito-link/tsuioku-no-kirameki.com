(()=>{var KEY_RECORDING="nls_recording_enabled",KEY_RECORDING_CONSENT="nls_recording_consent_v1";var KEY_SELF_POSTED_RECENTS="nls_self_posted_recents",KEY_USER_COMMENT_PROFILE_CACHE="nls_user_comment_profile_v1";var KEY_COMMENTER_FOLLOW_CACHE="nls_commenter_follow_v1";var KEY_YT_VIDEO_WATCH_CARD="yt_video_watch_card_v1",KEY_NICO_CHANNEL_COMMENTERS="nls_nico_channel_commenters_v1",KEY_NICO_VIDEO_WATCH_CARD="nls_nico_video_watch_card_v1",KEY_VOD_VIDEO_WATCH_CARD="nls_vod_video_watch_card_v1",VIDEO_WATCH_CARD_KEYS=Object.freeze([KEY_YT_VIDEO_WATCH_CARD,KEY_NICO_VIDEO_WATCH_CARD,KEY_VOD_VIDEO_WATCH_CARD]);var KEY_COMMENTER_FOLLOWING_LIST_CACHE="nls_commenter_following_list_v1";var EXTENSION_SOFT_CACHE_STORAGE_KEYS=Object.freeze([KEY_USER_COMMENT_PROFILE_CACHE,KEY_COMMENTER_FOLLOW_CACHE,KEY_COMMENTER_FOLLOWING_LIST_CACHE]);var KEY_VENUE_PICKUP_SCALE="nls_venue_pickup_scale_v1";var SELF_POSTED_OPS_RETRY_DELAYS_MS=Object.freeze([250,1e3]);var LICENSE_PUBLIC_KEYS=Object.freeze({k2026b:"0C-kZWHtV_HITatoflirRwKlbfZ02hp2MzXwB4THxLc"});var DEVICE_RESET_INTERVAL_MS=720*60*60*1e3;var LICENSE_REFRESH_BEFORE_MS=14400*60*1e3;var SUPPORTER_SHARED_KEY_PREFIX="nls_supporter_";var INFLUENCE_CACHE_KEY="nls_influence_v1",INFLUENCE_ANNOUNCE_KEY="nls_influence_announce";var INFLUENCE_PLATFORM_CODES=Object.freeze(["nico","yt","tw","ww","sr","mx","kk","tc","tt"]),PLATFORMS=new Set(INFLUENCE_PLATFORM_CODES);var PERSON_IDENTITY_FIELDS=Object.freeze(["ytChannelId","channelId","login","handle","ytKind","ytPlatform"]);var JA_NUMBER_FORMAT=typeof Intl<"u"&&typeof Intl.NumberFormat=="function"?new Intl.NumberFormat("ja-JP"):null;var SPEECH_STORAGE_PREFIX="nls_speech_",SPEECH_STATE_KEY=`${SPEECH_STORAGE_PREFIX}state`;var SPEECH_BUCKET_MS=5*6e4;var VENUE_SCALE_STEPS=Object.freeze([{id:"s",label:"\u5C0F",zoom:.85},{id:"m",label:"\u666E\u901A",zoom:1},{id:"l",label:"\u5927",zoom:1.2},{id:"xl",label:"\u7279\u5927",zoom:1.4}]);var KEY_POP_USER_SCALE="nls_pop_user_scale_v1",KEY_POP_KEEP_ALL="nls_pop_keep_all_v1";var POP_SCALE_IDS=Object.freeze(["s","m","l"]);var KEY_VENUE_WINDOW_GEOMETRY="nls_venue_window_geometry_v1",VENUE_WINDOW_DEFAULT=Object.freeze({width:1e3,height:720}),VENUE_WINDOW_GRAB=Object.freeze({x:120,y:90});var PANEL_OPEN_CLASS="nlsb-panel-open",VENUE_PANEL_OPEN_CSS=`
  .${PANEL_OPEN_CLASS} .nlsb-seating > .nlsb-atm,
  .${PANEL_OPEN_CLASS} .nlsb-seating > .nlsb-header > .nlsb-stat-strip,
  .${PANEL_OPEN_CLASS} .nlsb-seating > .nlsb-header > .nlsb-note,
  .${PANEL_OPEN_CLASS} .nlsb-topbar-official {
    display: none;
  }
  /* \u5834\u306E\u7A7A\u6C17\u306E\u884C\u304C\u629C\u3051\u308B\u3068\u3001\u5FDC\u63F4\u8005\u30C8\u30C3\u30D7\u3068\u5E2D\u306E\u9593\u306E\u3059\u304D\u9593\u304B\u3089\u6620\u50CF\u306E\u64CD\u4F5C\u30DC\u30BF\u30F3\u304C\u306E\u305E\u304F\u3002 */
  .${PANEL_OPEN_CLASS} .nlsb-seats {
    padding-block: 4px;
  }
  /* \u6BB5\u306E\u8AAC\u660E\u306F\u4EBA\u6570\u3068\u6BB5\u306E\u533A\u5207\u308A\u3068\u3057\u3066\u6B8B\u3057\u3001\u7D30\u30441\u884C\u306B\u3059\u308B(\u5168\u6587\u306F POP \u306E\u540C\u3058\u6BB5\u306B\u3042\u308B)\u3002 */
  .${PANEL_OPEN_CLASS} .nlsb-venue-lane-stack .nl-story-userlane-guide__line {
    padding: 1px 8px;
  }
  .${PANEL_OPEN_CLASS} .nlsb-venue-lane-stack .nl-story-userlane-guide__face {
    width: 18px;
    height: 18px;
  }
  .${PANEL_OPEN_CLASS} .nlsb-venue-lane-stack .nl-story-userlane-guide__text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* \u6570\u5B57\u304C\u3069\u3053\u3078\u884C\u3063\u305F\u304B\u3092\u3001\u516C\u5F0F\u306E\u9806\u4F4D\u304C\u7A7A\u3051\u305F\u5834\u6240\u306B\u5C11\u3057\u306E\u9593\u3060\u3051\u51FA\u3059(\u5E2D\u306E\u9AD8\u3055\u306F\u5909\u3048\u306A\u3044)\u3002 */
  .nlsb-panel-note {
    flex: none;
    margin-left: auto;
    color: #cfe6ff;
    font-size: 12px;
  }
`,VENUE_ABSENT=Object.freeze({open:!1,live:"",compose:!1});var POP_SPLIT_CLASS="nl-venue-split",POP_SPLIT_COMPOSE_CLASS="nl-venue-split-compose",POP_SPLIT_ROW_ID="nlVenueSplitRow",LIVE_POP=`html.${POP_SPLIT_CLASS}:not([data-nl-video-watch="1"])`,LIVE_POP_COMPOSE=`html.${POP_SPLIT_CLASS}.${POP_SPLIT_COMPOSE_CLASS}:not([data-nl-video-watch="1"])`,NO_DRAFT=":has(#commentInput:placeholder-shown)",POP_SPLIT_CSS=`
  ${LIVE_POP} :is(#topSupportRankStrip, #sceneStoryUserLaneGuideTop, #sceneStoryUserLaneStack, #sceneStoryUserLaneGuideBottom),
  ${LIVE_POP_COMPOSE} .nl-comment-compose--primary${NO_DRAFT} :is(.nl-comment-compose__field, .nl-cheer-palette-wrapper, #postCommentBtn),
  ${LIVE_POP_COMPOSE}${NO_DRAFT} #composeQuickOpenBtn {
    display: none !important;
  }
  /* \u925B\u7B46\u304C\u7121\u3044\u9593\u3001\u300CTOP\u3078\u300D\u306F\u53F3\u4E0B\u306E\u89D2\u3078\u3002 */
  ${LIVE_POP_COMPOSE}${NO_DRAFT} .nl-pop-top {
    bottom: calc(var(--lv-dock-h, 0px) + 16px);
  }
  #${POP_SPLIT_ROW_ID} {
    margin-bottom: 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    border: 1px solid var(--nl-border, #cbdde8);
    border-radius: 8px;
    font-size: 12px;
  }
  #${POP_SPLIT_ROW_ID}[hidden],
  html[data-nl-video-watch="1"] #${POP_SPLIT_ROW_ID} {
    display: none;
  }
  #${POP_SPLIT_ROW_ID} button {
    flex: none;
    min-height: 30px;
    padding: 4px 10px;
    border: 1px solid var(--nl-border, #cbdde8);
    border-radius: 8px;
    background: var(--nl-bg-soft, #fff);
    color: var(--nl-text, inherit);
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
  }
`;var YT_MERGED_KEY_PREFIX="ytm:";var YT_MERGED_PAGES=Object.freeze({"sidepanel.html":"yt-sidepanel.html","comeview.html":"yt-comeview.html","venue.html":"yt-venue.html","marketing-export.html":"yt-marketing-export.html","offscreen.html":"yt-offscreen.html"});var YT_MERGED_RENAMED_MESSAGES=Object.freeze({NLS_OPEN_COMEVIEW:"YT_OPEN_COMEVIEW",NLS_OPEN_VENUE:"YT_OPEN_VENUE"}),YT_MERGED_SHARED_KEY_PREFIXES=Object.freeze([SUPPORTER_SHARED_KEY_PREFIX,SPEECH_STORAGE_PREFIX]),YT_MERGED_SHARED_KEYS=Object.freeze([KEY_RECORDING_CONSENT,KEY_NICO_VIDEO_WATCH_CARD,KEY_VOD_VIDEO_WATCH_CARD,KEY_NICO_CHANNEL_COMMENTERS,INFLUENCE_CACHE_KEY,INFLUENCE_ANNOUNCE_KEY,KEY_POP_USER_SCALE,KEY_POP_KEEP_ALL,KEY_VENUE_PICKUP_SCALE,KEY_VENUE_WINDOW_GEOMETRY,KEY_SELF_POSTED_RECENTS]);function isSharedKey(s){return YT_MERGED_SHARED_KEY_PREFIXES.some(p=>s.startsWith(p))||YT_MERGED_SHARED_KEYS.includes(s)}function ytMergedStorageKey(k){let s=String(k);return s.startsWith("yt_")||isSharedKey(s)||s.startsWith(YT_MERGED_KEY_PREFIX)?s:YT_MERGED_KEY_PREFIX+s}var RECORDING_KEYS=Object.freeze([KEY_RECORDING,ytMergedStorageKey(KEY_RECORDING)]),RECORDING_CONSENT_TEXT=Object.freeze({pending:{title:"\u8A18\u9332\u3092\u59CB\u3081\u308B\u524D\u306B",body:["\u958B\u3044\u305F\u914D\u4FE1\u3084\u52D5\u753B\u306E\u30B3\u30E1\u30F3\u30C8\u30FB\u30AE\u30D5\u30C8\u3068\u3001\u30B3\u30E1\u30F3\u30C8\u3057\u305F\u4EBA\u306E\u516C\u958B\u306E\u540D\u524D\u30FBID\u30FB\u30A2\u30A4\u30B3\u30F3\u30FB\u30D5\u30A9\u30ED\u30EF\u30FC\u6570\u3092\u3001\u3053\u306EPC\u306E\u4E2D\u3060\u3051\u306B\u8A18\u9332\u3057\u307E\u3059\u3002\u5FDC\u63F4\u3057\u3066\u304F\u308C\u305F\u4EBA\u3092\u9806\u4F4D\u3084\u4F1A\u5834\u3067\u898B\u305B\u308B\u305F\u3081\u3067\u3059\u3002","\u3053\u306EPC\u306E\u5916\u3078\u9001\u308B\u306E\u306F\u3001\u30B9\u30DE\u30DB\u3067\u898B\u308B\u30FB\u97F3\u58F0\u306E\u6587\u5B57\u8D77\u3053\u3057\u306A\u3069\u3092\u81EA\u5206\u3067\u4F7F\u3063\u305F\u3068\u304D\u3068\u3001\u516C\u5F0F\u30A4\u30D9\u30F3\u30C8\u306E\u9806\u4F4D\u3092\u8ABF\u3079\u308B\u3068\u304D(\u30A4\u30D9\u30F3\u30C8\u306E\u756A\u53F7\u3060\u3051)\u3067\u3059\u3002","\u8A18\u9332\u306F\u6A2A\u306E\u6B04\u306E\u30B9\u30A4\u30C3\u30C1\u3067\u3044\u3064\u3067\u3082\u6B62\u3081\u3089\u308C\u307E\u3059\u3002"],button:"\u540C\u610F\u3057\u3066\u59CB\u3081\u308B"},notice:{title:"\u8A18\u9332\u3059\u308B\u3082\u306E\u304C\u5897\u3048\u307E\u3057\u305F",body:["\u30B3\u30E1\u30F3\u30C8\u3057\u305F\u4EBA\u306E\u516C\u958B\u306E\u30D5\u30A9\u30ED\u30EF\u30FC\u6570\u3082\u3001\u3053\u306EPC\u306E\u4E2D\u306B\u8A18\u9332\u3059\u308B\u3088\u3046\u306B\u306A\u308A\u307E\u3057\u305F\u3002\u9854\u306E\u6A2A\u306B\u51FA\u3059\u305F\u3081\u3067\u3001\u5916\u3078\u306F\u9001\u308A\u307E\u305B\u3093\u3002"],button:"\u308F\u304B\u308A\u307E\u3057\u305F"}});function createRecordingConsentOwner(storage){let setRecording=on=>Object.fromEntries(RECORDING_KEYS.map(k=>[k,on]));return{begin:()=>storage.set({[KEY_RECORDING_CONSENT]:"pending",...setRecording(!1)}),async noticeOnUpdate(){(await storage.get([KEY_RECORDING_CONSENT]))[KEY_RECORDING_CONSENT]===void 0&&await storage.set({[KEY_RECORDING_CONSENT]:"notice"})},async onChanged(changes){let consent=changes[KEY_RECORDING_CONSENT];if(consent?.oldValue==="pending"&&consent.newValue==="agreed")return storage.set(setRecording(!0));if(RECORDING_KEYS.some(k=>changes[k]?.newValue===!0)&&(await storage.get([KEY_RECORDING_CONSENT]))[KEY_RECORDING_CONSENT]==="pending")return storage.set({[KEY_RECORDING_CONSENT]:"agreed"})}}}var owner=createRecordingConsentOwner({get:keys=>chrome.storage.local.get(keys),set:items=>chrome.storage.local.set(items)});chrome.storage.onChanged.addListener((changes,area)=>{area==="local"&&owner.onChanged(changes).catch(e=>console.warn("[NLS] recording consent",e))});globalThis.__nlsRecordingConsent=owner;})();
