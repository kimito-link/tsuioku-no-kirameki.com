/** @vitest-environment happy-dom */
import { expect, it } from 'vitest';
import { exportCommentsFromStoredRows } from '../youtube/exportStoredComments.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
it('YouTube 合計カード',async()=>{
 const T0=Date.parse('2026-12-28T12:00:00Z');
 const mk=(i,amount,currency)=>({id:`s${i}`,channelId:`UC${i}`,name:`n${i}`,text:'thx',kind:'superchat',platform:'youtube',amount,currency,recordedAt:T0+i*1000});
 const c=await exportCommentsFromStoredRows([mk(1,4.99,'USD'),mk(2,4.99,'USD'),mk(3,4.99,'USD'),mk(4,5000,'JPY'),mk(5,5000,'JPY')],'yt.x.981429131600');
 document.body.innerHTML=buildMarketingDashboardHtml(aggregateMarketingReport(c,'yt.x.981429131600'),{platform:'youtube',commentsForAnalytics:c});
 const cards=[...document.querySelectorAll('.mkt-kpi')].map(e=>e.textContent).filter(t=>/合計（記録）/.test(t));
 expect(cards).toEqual(['14.97USD の合計（記録）','10,000円の合計（記録）']);
});
