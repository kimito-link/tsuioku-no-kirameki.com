/** 始まりの時刻がこれより後ろへ動いたら、別の配信とみなす */
const RESTART_MS = 60_000;

/**
 * 記録に使う配信の鍵を決める(Twitch・Kick 共通)。
 * 配信の番号が読めないときの鍵は日付から作る仮の物。記録中に番号が読めない回があっても仮の鍵へ移らない
 * (移ると、1つの配信の記録が2つに分かれる)。
 * 番号が読めなくても、始まりの時刻が新しくなっていれば次の配信なので移る。
 * @param {{ key: string, startedAtMs?: number|null }|null} current いま記録している配信(同じチャンネルのときだけ渡す)
 * @param {{ streamId?: unknown, startedAtMs?: number|null }|null|undefined} info 今回読めた配信の番号と始まりの時刻(読めなければ空)
 * @param {() => string} build 鍵を作る
 */
export function stableStreamKey(current, info, build) {
  if (!current?.key || info?.streamId) return build();
  const restarted = Number(current.startedAtMs) > 0 && Number(info?.startedAtMs) > Number(current.startedAtMs) + RESTART_MS;
  return restarted ? build() : current.key;
}
