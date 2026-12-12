// LadyTube: クイックビュー (v3.25.0) を開く。シートの本体 (components/ExtQuickView.jsx) は開くときに読む。
// video は一覧のカードの動画。play(opts) は一覧が動画を開く関数 (一覧の onPlay) を包んだもので、opts は { t: 開始位置の秒, replace }。
// 開いたシートが戻るボタンで閉じられるよう、シートは履歴に目印を1つ積む。再生に移るときは、その目印を置き換える (replace: true を渡す)
import { openExtDialog } from './extDialog';

export function openQuickView(video, play) {
    import('../components/ExtQuickView').then(m => openExtDialog(m.default, { video, play }));
}
