// LadyTube: ダイアログの中だけを Tab で回す (v3.21.0 に ExtDialog.jsx で作り、v3.23.0 に UIOverlay.jsx の確認と表示設定でも使うので分けた)。
//   box はダイアログの枠 (tabIndex={-1})。中に押せるものが無ければ枠にフォーカスを置く
// v3.25.0: 開いている間の背面のスクロール止めとフォーカスの出し入れ (useDialogLock) も、クイックビュー (ExtQuickView.jsx) と共用するので、ExtDialog.jsx からここへ移した
import { useEffect, useState } from 'react';

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function trapTab(e, box) {
    if (e.key !== 'Tab' || !box) return;
    const a = document.activeElement;
    const items = [...box.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null);
    if (!items.length) { e.preventDefault(); box.focus(); return; }
    const first = items[0], last = items[items.length - 1];
    if (!box.contains(a)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && (a === first || a === box)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
}

// 開いている間: 背面のスクロールを止め (html が縦スクロールなので html を止め、消えたスクロールバーの幅は body の余白で埋めて
// 背面をずらさない)、中へフォーカスを移す (最初の入力欄が自分で取っていればそのまま)。閉じたら開いた要素へ戻す。
// 開いた要素は、枠の最初の描画で控える (子の最初の入力欄が自分でフォーカスを取る前)
export function useDialogLock(boxRef) {
    const [opener] = useState(() => document.activeElement);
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
    }, [opener, boxRef]);
}
