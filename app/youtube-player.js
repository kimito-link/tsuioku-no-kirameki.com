// 拡張の別ウィンドウの会場から読む、YouTube 公式の埋め込みだけのページ。
// 拡張の画面に直接置くと参照元(Referer)が付かず、YouTube がエラー 153 で断る。普通のページなら付く。
// 動画の番号は # のうしろで受け取るので、このサイトのサーバーには届かない。
const id = new URLSearchParams(location.hash.slice(1)).get('v') || '';
const tell = (message) => parent.postMessage(message, '*');

if (/^[\w-]{11}$/.test(id)) {
  const frame = document.createElement('iframe');
  frame.id = 'player';
  frame.title = 'YouTube の映像';
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.src = `https://www.youtube.com/embed/${id}?${new URLSearchParams({ enablejsapi: '1', autoplay: '1', mute: '1', playsinline: '1', origin: location.origin })}`;
  document.body.append(frame);
  window.onYouTubeIframeAPIReady = () => new window.YT.Player('player', {
    events: {
      onReady: () => tell({ type: 'ready' }),
      onError: (e) => tell({ type: 'error', code: e.data })
    }
  });
  const api = document.createElement('script');
  api.src = 'https://www.youtube.com/iframe_api';
  document.head.append(api);
} else tell({ type: 'error', code: 2 });
