/**
 * 記録に使う配信の鍵を決める(Twitch・Kick 共通)。
 * 配信の番号が読めないときの鍵は日付から作る仮の物。記録中に番号が読めない回があっても仮の鍵へ移らない
 * (移ると、1つの配信の記録が2つに分かれる)。
 * @param {{ key: string }|null} current いま記録している配信(同じチャンネルのときだけ渡す)
 * @param {unknown} streamId サービスの配信の番号(読めなければ空)
 * @param {() => string} build 鍵を作る
 */
export function stableStreamKey(current, streamId, build) {
  return current?.key && !streamId ? current.key : build();
}
