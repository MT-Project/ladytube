// LadyTube: スクリーンショットの自動作成のダイアログを開く (v3.19.0)。ダイアログ本体 (components/ExtAutoShots.jsx) は開くときに読む。
// ids = 動画 (files.id) の配列。onDone(状況) は、ダイアログを開いている間に作成が終わったとき (一覧の読み直しに使う)
import { openExtDialog } from './extDialog';

export function openAutoShots(ids, onDone) {
    import('../components/ExtAutoShots').then(m => openExtDialog(m.AutoShotsDialog, { ids, onDone }));
}
