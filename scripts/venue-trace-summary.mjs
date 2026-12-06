export function summarizeTrace(events) {
  // RunTask の最大は GPU プロセスの場合がある。DOM をレイアウトした描画スレッドを選ぶ。
  const busy = new Map();
  for (const e of events) {
    if (e.ph === 'X' && e.name === 'Layout') busy.set(`${e.pid}:${e.tid}`, (busy.get(`${e.pid}:${e.tid}`) || 0) + (e.dur || 0));
  }
  const main = [...busy.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const names = ['UpdateLayoutTree', 'Layout', 'Paint', 'PrePaint', 'Layerize', 'UpdateLayer', 'CompositeLayers', 'Commit',
    'FunctionCall', 'EvaluateScript', 'TimerFire', 'FireAnimationFrame', 'EventDispatch', 'ParseHTML', 'MajorGC', 'MinorGC',
    'V8.GC_SCAVENGER', 'RunTask', 'HitTest', 'IntersectionObserverController::computeIntersections', 'ScheduleStyleRecalculation',
    'InvalidateLayout', 'Decode Image', 'Decode LazyPixelRef', 'ImageDecodeTask', 'PaintImage', 'RasterTask'];
  /** @type {Record<string, {ms:number,n:number}>} */
  const out = {};
  let forcedLayout = 0;
  let forcedStyle = 0;
  for (const e of events) {
    if (e.ph !== 'X' || `${e.pid}:${e.tid}` !== main) continue;
    if (!names.includes(e.name)) continue;
    const o = (out[e.name] ||= { ms: 0, n: 0 });
    o.ms += (e.dur || 0) / 1000;
    o.n += 1;
    if (e.name === 'Layout' && e.args?.beginData?.stackTrace) forcedLayout += (e.dur || 0) / 1000;
    if (e.name === 'UpdateLayoutTree' && e.args?.beginData?.stackTrace) forcedStyle += (e.dur || 0) / 1000;
  }
  for (const k of Object.keys(out)) out[k].ms = Math.round(out[k].ms);
  // 名前を決め打ちしない合計(メインスレッドの全 X イベント・入れ子込み)
  const all = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || `${e.pid}:${e.tid}` !== main) continue;
    all.set(e.name, (all.get(e.name) || 0) + (e.dur || 0) / 1000);
  }
  out.__all = Object.fromEntries([...all.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => [k, Math.round(v)]));
  // 強制レイアウトの呼び出し元(JS の中でレイアウトを読ませた所)
  const forcedBy = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || `${e.pid}:${e.tid}` !== main) continue;
    if (e.name !== 'Layout' && e.name !== 'UpdateLayoutTree') continue;
    const st = e.args?.beginData?.stackTrace;
    if (!Array.isArray(st) || !st.length) continue;
    const top = st[0];
    const k = `${e.name}<-${top.functionName || '(anon)'}`;
    forcedBy.set(k, (forcedBy.get(k) || 0) + (e.dur || 0) / 1000);
  }
  // 上の段の仕事(RunTask)を、どこから頼まれた仕事か(src_func)ごとに合計し、中で何をしたか(子)の内訳を付ける
  const bySrc = new Map();
  for (const e of events) {
    if (e.ph !== 'X' || `${e.pid}:${e.tid}` !== main || e.name !== 'RunTask') continue;
    const a = e.args?.src_func || e.args?.task?.posted_from?.function_name || e.args?.posted_from?.function_name || '';
    const f = e.args?.src_file || e.args?.task?.posted_from?.file_name || '';
    const k = `${String(f).split('/').pop()}#${a}`;
    bySrc.set(k, (bySrc.get(k) || 0) + (e.dur || 0) / 1000);
  }
  out.__bySrc = Object.fromEntries([...bySrc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, Math.round(v)]));
  return {
    thread: main || null,
    hasLayoutStacks: events.some((e) => `${e.pid}:${e.tid}` === main && e.name === 'Layout' && e.args?.beginData?.stackTrace?.length > 0),
    byName: out,
    forcedLayoutMs: Math.round(forcedLayout),
    forcedStyleMs: Math.round(forcedStyle),
    forcedBy: [...forcedBy.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => [k, Math.round(v)]),
  };
}
