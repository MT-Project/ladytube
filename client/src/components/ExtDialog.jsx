// LadyTube: 拡張と同じ見た目のダイアログ (拡張の core.js の WL.dialog と同じ形。見た目は womanlive-ext.css の .wlext-dialog)。
// 外側・✕・「キャンセル」・Esc で閉じる。ExtDialogHost は utils/extDialog.js の openExtDialog で開いたものを置く (App.jsx)。
// v3.21.0: 入力したあとに外側・Esc で閉じようとしたら「破棄しますか」を出す (✕ と「キャンセル」は押した本人の意思なのでそのまま閉じる)。
//   role="dialog"・aria-modal・見出しとの対応、開いたときに中へフォーカス、Tab を中に閉じる、閉じたら開いた要素へフォーカスを戻す、
//   開いている間は背面をスクロールさせない。✕ は button。
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { closeExtDialog, extDialogSnapshot, subscribeExtDialog } from '../utils/extDialog';
import { Icon } from './ExtIcon';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

// onSave を渡すと「キャンセル」の右に saveLabel (既定「保存」) のボタンを置き、終わるまで押せなくする。danger は赤いボタン。
// cancelLabel は「キャンセル」の文字を替える (一括取得の「中止」「閉じる」)
export function ExtDialog({ title, onClose, onSave, saveLabel, cancelLabel, danger, children }) {
    const [busy, setBusy] = useState(false);
    const [asking, setAsking] = useState(false);   // 入力があるまま閉じようとしたときの「破棄しますか」
    const titleId = useId();
    const boxRef = useRef(null), backRef = useRef(null);
    // 開いたときにフォーカスのあった要素 (閉じたら戻す)。子の最初の入力欄が自分でフォーカスを取る前の、最初の描画で控える
    const [opener] = useState(() => document.activeElement);
    // 入力したか。タイトルごとに持つ (同じ ExtDialog が読み込み中 → 入力 → 進行のように見出しを替えて続くとき、前の段階の入力を持ち越さない)
    const touched = useRef({ title, v: false });
    const touch = () => { touched.current = { title, v: true }; };
    // 文字・選択・チェックは input/change で、タグやフォルダを押して選ぶ部品は「押せる見た目 (cursor: pointer) の要素を押した」で入力とみなす
    const touchByClick = (e) => { if (getComputedStyle(e.target).cursor === 'pointer') touch(); };
    const save = async () => { setBusy(true); try { await onSave(); } finally { setBusy(false); } };
    // 外側・Esc: 入力があれば確かめる
    const tryClose = useCallback(() => {
        if (touched.current.v && touched.current.title === title) setAsking(true); else onClose();
    }, [onClose, title]);
    useEffect(() => {
        const onKey = (e) => {
            if (e.key !== 'Escape') return;
            if (asking) setAsking(false); else tryClose();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [tryClose, asking]);
    // 開いている間: 背面のスクロールを止め (html が縦スクロールなので html を止め、消えたスクロールバーの幅は body の余白で埋めて
    // 背面をずらさない)、中へフォーカスを移す (最初の入力欄が自分で取っていればそのまま)。閉じたら開いた要素へ戻す
    useEffect(() => {
        const root = document.documentElement, body = document.body;
        const was = { o: root.style.overflow, p: body.style.paddingRight };
        const gap = window.innerWidth - root.clientWidth;
        root.style.overflow = 'hidden';
        if (gap > 0) body.style.paddingRight = gap + 'px';
        const box = boxRef.current;
        if (box && !box.contains(document.activeElement)) box.focus({ preventScroll: true });
        return () => {
            root.style.overflow = was.o;
            body.style.paddingRight = was.p;
            if (opener && opener !== body && opener.isConnected) opener.focus({ preventScroll: true });
        };
    }, [opener]);
    // 「破棄しますか」を出したら「編集に戻る」へ
    useEffect(() => { if (asking) backRef.current?.focus(); }, [asking]);
    // Tab は中だけを回す
    const onKeyDown = (e) => {
        if (e.key !== 'Tab') return;
        const box = boxRef.current, a = document.activeElement;
        const items = [...box.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null);
        if (!items.length) { e.preventDefault(); box.focus(); return; }
        const first = items[0], last = items[items.length - 1];
        if (!box.contains(a)) { e.preventDefault(); first.focus(); }
        else if (e.shiftKey && (a === first || a === box)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    };
    return createPortal(
        <div className="wlext-overlay" onClick={(e) => { if (e.target === e.currentTarget) tryClose(); }} onKeyDown={onKeyDown}>
            <div className="wlext-dialog" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
                <div className="wlext-dialog-header">
                    <span className="wlext-dialog-title" id={titleId}>{title}</span>
                    <button type="button" className="wlext-close-x" title="閉じる" aria-label="閉じる" onClick={onClose}><Icon name="x" size={18} /></button>
                </div>
                <div className="wlext-dialog-body" onInput={touch} onChange={touch} onClick={touchByClick}>{children}</div>
                {asking ? (
                    <div className="wlext-dialog-footer wlext-dialog-discard">
                        <span role="alert">入力した内容は保存されません。閉じますか？</span>
                        <button className="wlext-btn" ref={backRef} onClick={() => setAsking(false)}>編集に戻る</button>
                        <button className="wlext-btn wlext-btn-danger" onClick={onClose}>破棄して閉じる</button>
                    </div>
                ) : (
                    <div className="wlext-dialog-footer"><button className="wlext-btn" onClick={onClose}>{cancelLabel || 'キャンセル'}</button>
                        {onSave && <button className={'wlext-btn ' + (danger ? 'wlext-btn-danger' : 'wlext-btn-primary')} disabled={busy} onClick={save}>{saveLabel || '保存'}</button>}
                    </div>
                )}
            </div>
        </div>,
        document.body
    );
}

// 確かめるだけのダイアログ (拡張の WL.dialog(title, body, { onSave, saveLabel, danger }) と同じ使い方)。
// openExtDialog(ExtConfirm, { title, body, saveLabel, danger, onSave: async (close) => ... }) で開く
export function ExtConfirm({ title, body, saveLabel, danger, onSave, onClose }) {
    return <ExtDialog title={title} onClose={onClose} onSave={() => onSave(onClose)} saveLabel={saveLabel} danger={danger}>{body}</ExtDialog>;
}

export function ExtDialogHost() {
    const cur = useSyncExternalStore(subscribeExtDialog, extDialogSnapshot);
    if (!cur) return null;
    const { Component, props } = cur;
    return <Component {...props} onClose={closeExtDialog} />;
}
