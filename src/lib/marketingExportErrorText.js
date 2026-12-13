import { isContextInvalidatedError } from './reportSilentError.js';

/**
 * 分析レポート（マーケ出力）のタブが失敗したとき、画面に出す一文と「もう一度実行」を出すかを返す。
 * 「エラー: Cannot read properties of undefined」のような英語だけだと、配信者は次に何をすればいいか
 * 分からない。先に「次にすること」を日本語で書き、英語の理由は問い合わせ用に後ろへ括弧で残す。
 * @param {string} msg 例外の message（無ければ 'marketing_dl_error'）
 * @returns {{ text: string, retry: boolean }}
 */
export function marketingExportErrorText(msg) {
  if (isContextInvalidatedError(msg)) {
    return { text: '拡張が更新されました。\nこのタブを閉じて、拡張のポップアップから開き直してください。', retry: false };
  }
  if (msg === 'marketing_storage_timeout') {
    return { text: '分析に時間がかかりすぎて止まりました。\n「もう一度実行」を押すとやり直せます。', retry: true };
  }
  return { text: `分析の途中で止まりました。\n「もう一度実行」を押すとやり直せます。\n（くわしい理由: ${msg}）`, retry: true };
}
