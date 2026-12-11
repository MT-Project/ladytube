// LadyTube: ダイアログの中だけを Tab で回す (v3.21.0 に ExtDialog.jsx で作り、v3.23.0 に UIOverlay.jsx の確認と表示設定でも使うので分けた)。
//   box はダイアログの枠 (tabIndex={-1})。中に押せるものが無ければ枠にフォーカスを置く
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
