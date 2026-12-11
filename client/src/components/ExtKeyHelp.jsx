// LadyTube: キー操作とタッチ操作の一覧 (v3.23.0)。PC で ? を押すか、プレイヤー設定から開く (Player.jsx が lazy で読む)。
//   host は置き場。全画面の間は Player がプレイヤーの枠を渡す (body だと z-index: 9999 の枠の後ろに隠れる)
import { ExtDialog } from './ExtDialog';

const KEYS = [
    ['Space / K', '再生・一時停止'],
    ['← / →', '5秒戻る・進む（ホイールも）'],
    ['J / L', '10秒戻る・進む'],
    ['Shift + ← / →', '前・次のスクリーンショットの位置へ'],
    [', / .', '一時停止して1コマ戻る・進む（Shift + ホイールも）'],
    ['↑ / ↓', '音量'],
    ['M', 'ミュート'],
    ['F', 'フルスクリーン'],
    ['0〜9', 'その割合の位置へ（3 なら 30%）'],
    ['< / >', '再生速度'],
    ['?', 'この一覧'],
];
const TOUCH = [
    ['1回タップ', '操作の表示・非表示'],
    ['左・右を2回タップ', '10秒戻る・進む（続けてタップすると重なる）'],
    ['横にスワイプ', '動かした長さだけ戻る・進む'],
    ['長押し', '押している間だけ2倍速'],
    ['一時停止中の左右のボタン', '1コマ戻る・進む'],
];

function Rows({ head, rows }) {
    return (
        <>
            <tr><th colSpan={2} className="wlext-keyhelp-head">{head}</th></tr>
            {rows.map(([k, v]) => <tr key={k}><td className="wlext-keyhelp-key">{k}</td><td>{v}</td></tr>)}
        </>
    );
}

export default function ExtKeyHelp({ onClose, host }) {
    return (
        <ExtDialog title="キー操作とタッチ操作" onClose={onClose} cancelLabel="閉じる" host={host}>
            <table className="wlext-keyhelp">
                <tbody>
                    <Rows head="キー（PC）" rows={KEYS} />
                    <Rows head="タッチ" rows={TOUCH} />
                </tbody>
            </table>
        </ExtDialog>
    );
}
