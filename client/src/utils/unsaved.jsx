// LadyTube: 管理画面の「未保存の変更」(v3.21.0)。項目ごとに、保存していない変更があるかを控え、「未保存」の印と、離れるときの確認に使う。
//   const d = useUnsaved('cover', 'カバー画像');   // 項目ごとに1つ (id は項目で重ならない名前、2つ目は確認に出す項目名)
//   d.dirty … 保存していない変更があるか / d.touch() … 変えた / d.clean() … 保存した / d.bind … 項目の枠 (div) に広げると、入力欄の変更を拾う
//   data-wlext-nodirty を付けた欄 (押すとすぐ保存する欄、保存しない欄) は拾わない。読み込みで値を入れても変更にはならない (change は人が変えたときだけ)。
// confirmLeave(go): 保存していない項目があれば、確かめてから go() (戻るボタンや、ほかのページへ移るボタンで使う)。
// useLeaveWarning(): タブを閉じる・読み直すときに、ブラウザの確認を出す。ブラウザの「戻る」は止められない (BrowserRouter なので)。
import { useEffect, useState } from 'react';
import { ExtConfirm } from '../components/ExtDialog';
import { openExtDialog } from './extDialog';

const items = new Map();   // id → 項目名 (保存していない項目)
const titles = () => [...items.values()];

export function useUnsaved(id, title) {
    const [dirty, setDirty] = useState(false);
    const set = (on) => { if (on) items.set(id, title); else items.delete(id); setDirty(on); };
    useEffect(() => () => { items.delete(id); }, [id]);
    return {
        dirty,
        touch: () => set(true),
        clean: () => set(false),
        bind: { onChange: (e) => { if (!e.target.closest('[data-wlext-nodirty]')) set(true); } },
    };
}

export function useLeaveWarning() {
    useEffect(() => {
        const warn = (e) => { if (items.size) { e.preventDefault(); e.returnValue = ''; } };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, []);
}

export function confirmLeave(go) {
    if (!items.size) { go(); return; }
    openExtDialog(ExtConfirm, {
        title: '保存していない変更があります', saveLabel: '破棄して移る', danger: true,
        body: <div style={{ fontSize: '0.9rem', lineHeight: '1.7' }}>
            <div>次の項目に、保存していない変更があります。移ると、この変更は失われます。</div>
            <div style={{ margin: '0.4rem 0', fontWeight: 'bold' }}>{titles().join('、')}</div>
        </div>,
        onSave: (close) => { close(); go(); },
    });
}
