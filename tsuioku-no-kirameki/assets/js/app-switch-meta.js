/* global document, location */
/*
 * Web からアプリへ渡す <meta> を、いま見ているページの URL に合わせる。
 * トップ以外で app-argument をトップのままにすると、アプリを開いても同じ画面に着かない。
 * 決まり: web-ios-android docs/ai-rules/15_APP_LINK_FROM_WEB.md §2.5
 * 対象の <meta> は各ページの <head> に static で置いてある(JS が動かなくても既定値の URL は残る)。
 */
(function () {
  'use strict';
  var url = location.origin + location.pathname + location.search;
  var targets = [
    ['meta[name="apple-itunes-app"]', function (el) {
      el.setAttribute('content', el.getAttribute('content').replace(/app-argument=[^,]*/, 'app-argument=' + url));
    }],
    ['meta[property="al:ios:url"]', function (el) { el.setAttribute('content', url); }],
    ['meta[property="al:android:url"]', function (el) { el.setAttribute('content', url); }]
  ];
  targets.forEach(function (t) {
    var el = document.querySelector(t[0]);
    if (el) t[1](el);
  });
})();
