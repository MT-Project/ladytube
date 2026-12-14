// LadyTube: タッチ端末で動画の元ファイルを端末のアプリで開く・端末に保存する (v3.27.0 で ExtWatchParts.jsx から移した。
// 動画ページの「端末に保存 / アプリで開く」と、検索結果の動画の操作メニュー ExtVideoMenu.jsx が使う)。
// Android は intent: でアプリ選択に渡せる。開けなければ元の URL へ戻る (browser_fallback_url)。
// iOS などは別タブで開く (標準プレイヤーで再生し、共有メニューから他アプリへ渡せる)。
export const videoFileUrl = (id) => location.origin + '/ext/api/video/' + id + '/file';   // 常に元ファイル (server/ext/routes/file.js)

export function openInApp(url) {
    if (/Android/i.test(navigator.userAgent)) {
        const scheme = location.protocol.replace(':', '');
        location.href = 'intent://' + url.replace(/^https?:\/\//, '') +
            '#Intent;scheme=' + scheme +
            ';action=android.intent.action.VIEW;type=video/*' +
            ';S.browser_fallback_url=' + encodeURIComponent(url) + ';end';
        return;
    }
    window.open(url, '_blank', 'noopener');
}

// 端末に保存 (?dl=1 で Content-Disposition: attachment)。動画ページの <a download> と同じ
export function saveToDevice(url) {
    const a = document.createElement('a');
    a.href = url + '?dl=1'; a.download = '';
    document.body.appendChild(a); a.click(); a.remove();
}
