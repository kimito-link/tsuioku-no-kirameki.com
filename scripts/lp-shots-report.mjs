// LP「できること」の feature-report.webp を撮る(マーケ分析レポートの実物の部品にデモの名前とコメントを入れる)。
// 使い方: TZ=Asia/Tokyo node scripts/lp-shots-report.mjs → build/lp-shots/feature-report.png(「コメントが集まった時間」の枠)
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { aggregateMarketingReport } from '../src/lib/marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../src/lib/marketingChartsHtml.js';
const names=['ほしぞら','もちもち','そらいろ','たけのこ','ねこまる','ゆきだるま','こはる','みなと','あおい','ひなた','くるみ','つばさ','れもん','しずく','かえで','いちご','あさひ','のぞみ','ゆず','まめ'];
const texts=['こんばんは','待ってました','いまの面白かった','すごい','かわいい','888','ありがとう','楽しい','歌うまい','おつかれさま','それな','www','初見です','また来ます'];
const T0=Date.UTC(2026,11,19,11,0,0); const comments=[]; let n=0;
for(let m=0;m<60;m++){ const rate = m<5?3: (m>=22&&m<30)?22 : (m>=45&&m<50)?14 : 6;
 for(let k=0;k<rate;k++){ const u=(n*7+k*3)%20; comments.push({id:'d'+n,liveId:'lv348888888',commentNo:String(n+1),text:texts[(n*5+m)%texts.length],userId:'9000'+String(u).padStart(3,'0'),nickname:names[u]+'(デモ)',capturedAt:T0+m*60000+k*(60000/rate),vpos:(m*60+k)*100,is184:false}); n++; } }
const report=aggregateMarketingReport(comments,'lv348888888');
const html=buildMarketingDashboardHtml(report,{platform:'niconico',contentKind:'live',commentsForAnalytics:comments});
const b=await chromium.launch(); const p=await b.newPage({viewport:{width:1100,height:1000},timezoneId:'Asia/Tokyo',deviceScaleFactor:1});
await p.route('**/*',r=>r.abort()); await p.setContent(html);
await p.addStyleTag({content:'*{content-visibility:visible!important}'});
mkdirSync('build/lp-shots',{recursive:true});
const box=p.locator('section,div').filter({has:p.locator('h2',{hasText:'コメントが集まった時間'})}).last();
await box.screenshot({path:'build/lp-shots/feature-report.png'}); await b.close();
