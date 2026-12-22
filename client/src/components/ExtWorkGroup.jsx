// LadyTube: 「親作品にまとめる」の画面 (ExtVideoMenu.jsx が開くときに読む。サーバーは server/ext/routes/works.js)。
// 元の作品 (親) からパートごとに切り出して配信された作品 (子) を、親の品番で1つにまとめる。
//  ・親の品番を入れると、登録済みの親のパート (無ければ FANZA) から、メーカー・レーベル・シリーズ・監督・公開日を読んで出す。直してから適用できる
//  ・動画ごとの子の品番と、親での何番目かを直せる。子の品番が空なら、親そのもののパート
//  ・まとめてある動画があれば「元に戻す」が出る。見た目は womanlive-ext.css の .wlext-work-*
import { useCallback, useEffect, useRef, useState } from 'react';
import { ExtDialog } from './ExtDialog';
import { extSend } from '../services/extApi';
import { toDateInput } from '../utils/videoMeta';
import { toast } from '../utils/toast';

const muted = { fontSize: '0.8rem', color: 'var(--text-secondary,#888)' };
const Field = ({ label, children }) => <div className="wlext-field"><label>{label}</label>{children}</div>;
const SOURCE = { library: '登録済みの同じ品番の動画の値です。', fanza: 'FANZA から取得した値です。' };
// 監督は「、」区切りで1つの欄に出す
const toForm = (v) => ({ ...v, directors: (v.directors || []).join('、'), release_date: toDateInput(v.release_date) });

export function ExtWorkGroupDialog({ ids, onDone, onClose }) {
    const [parent, setParent] = useState('');
    const [plan, setPlan] = useState(null);     // plan の戻り。plan.parent は読んだときの親の品番
    const [values, setValues] = useState({});
    const [items, setItems] = useState([]);
    const [busy, setBusy] = useState(true);
    const seq = useRef(0);   // 続けて読んだとき、最後の結果だけを使う
    // 読み終わったら画面に入れる。no が空ならサーバーが候補から選ぶ
    const load = useCallback((no) => {
        const n = ++seq.current;
        return extSend('POST', '/ext/api/works/plan', { ids, parent: no }).then(r => {
            if (n !== seq.current) return;
            setPlan(r); setParent(r.parent); setValues(toForm(r.values)); setItems(r.items); setBusy(false);
        }, e => { if (n === seq.current) { setBusy(false); toast('読み込みに失敗: ' + e.message, 'error'); } });
    }, [ids]);
    useEffect(() => { load(''); }, [load]);
    const reload = (no) => { if (no.trim() && no.trim() !== plan?.parent) { setBusy(true); load(no.trim()); } };

    const setItem = (id, key) => (e) => { const x = e.target.value; setItems(l => l.map(i => (i.id === id ? { ...i, [key]: x } : i))); };
    const text = (key, type) => <input className="wlext-input" type={type} value={values[key] || ''} onChange={e => { const x = e.target.value; setValues(v => ({ ...v, [key]: x })); }} />;
    const ready = !busy && plan && parent.trim() && parent.trim() === plan.parent;
    const grouped = items.filter(i => i.grouped);

    const save = async () => {
        setBusy(true);
        try {
            const r = await extSend('POST', '/ext/api/works/apply', {
                parent: plan.parent, items: items.map(i => ({ id: i.id, child_no: i.child_no, part_no: i.part_no })),
                values: { ...values, directors: String(values.directors || '').split(/[、,]/).map(s => s.trim()).filter(Boolean) },
            });
            toast(r.count + '本を「' + plan.parent + '」にまとめました' + (r.tags_added ? '（シリーズのタグを ' + r.tags_added + '本に追加）' : ''), 'success');
            onClose(); onDone();
        } catch (e) { setBusy(false); toast('まとめられませんでした: ' + e.message, 'error'); }
    };
    const undo = async () => {
        setBusy(true);
        try {
            const r = await extSend('POST', '/ext/api/works/undo', { ids: grouped.map(i => i.id) });
            toast(r.count + '本をまとめる前に戻しました', 'success');
            onClose(); onDone();
        } catch (e) { setBusy(false); toast('元に戻せませんでした: ' + e.message, 'error'); }
    };
    return (
        <ExtDialog title={'親作品にまとめる（' + ids.length + '本）'} onClose={onClose} onSave={ready ? save : null} saveLabel="まとめる">
            <div>
                <div style={{ ...muted, marginBottom: '0.6rem' }}>元の作品（親）から切り出して配信された作品（子）を、親の品番でまとめます。題名・カバー・出演者・ジャンル・作品紹介・URL は変えません。</div>
                <Field label="親の品番">
                    <div className="wlext-inline">
                        <input className="wlext-input" style={{ flex: 1, minWidth: 0 }} value={parent} placeholder="SVDVD-840" list="wlext-work-parents" autoFocus
                            onChange={e => setParent(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); reload(parent); } }} />
                        <datalist id="wlext-work-parents">{(plan?.candidates || []).map(c => <option key={c} value={c} />)}</datalist>
                        <button type="button" className="wlext-btn" style={{ flexShrink: 0 }} disabled={busy || !parent.trim() || ready} onClick={() => reload(parent)}>読み込む</button>
                    </div>
                </Field>
                {busy ? <div style={muted}>確かめています...</div> : !ready ? <div style={muted}>親の品番を入れて「読み込む」を押すと、親の情報と動画の一覧を出します。</div> : <>
                    <div style={{ ...muted, margin: '0.4rem 0' }}>{(SOURCE[plan.source] || plan.note + '。') + '空の項目は、動画の今の値のままにします。'}</div>
                    <div className="wlext-row2"><Field label="メーカー">{text('maker')}</Field><Field label="レーベル">{text('label')}</Field></div>
                    <div className="wlext-row2"><Field label="シリーズ名">{text('series')}</Field><Field label="作品監督（「、」区切り）">{text('directors')}</Field></div>
                    <Field label="公開日">{text('release_date', 'date')}</Field>
                    <div className="wlext-work-list">
                        <div className="wlext-work-row head"><span className="name">ファイル名</span><span>子の品番</span><span>何番目</span></div>
                        {items.map(i => (
                            <div key={i.id} className="wlext-work-row">
                                <span className="name" title={i.filename}>{i.filename}</span>
                                <input className="wlext-input" value={i.child_no} placeholder="（親のパート）" aria-label={i.filename + ' の子の品番'} onChange={setItem(i.id, 'child_no')} />
                                <input className="wlext-input" type="number" min="1" max="9999" value={i.part_no || ''} placeholder={i.name_part ? String(i.name_part) : i.child_no.trim() ? '最後' : ''}
                                    disabled={!i.child_no.trim()} aria-label={i.filename + ' は親の何番目か'} onChange={setItem(i.id, 'part_no')} />
                            </div>
                        ))}
                    </div>
                </>}
                {!busy && grouped.length > 0 && <div className="wlext-inline" style={{ marginTop: '0.8rem' }}>
                    <button type="button" className="wlext-btn" style={{ flexShrink: 0 }} onClick={undo}>元に戻す（{grouped.length}本）</button>
                    <span style={muted}>品番と、親にそろえた項目をまとめる前に戻します。そのあとに手で変えた項目は残します。</span>
                </div>}
            </div>
        </ExtDialog>
    );
}
