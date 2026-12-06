// LadyTube: スクリーンショットのタグ付けの小さなダイアログ (v3.18.0)。開くのは utils/screenshotTags.js (openExtDialog で開く)。
//  ShotBulkMenu: スクショ一覧の選択モードの「N枚を一括操作」のメニュー (右下)。onAdd / onRemove は項目を押したとき
//  RemoveTagsDialog: 選んだスクショのどれかに付いているタグ (used) から、外すものを選ぶ
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { ExtDialog } from './ExtDialog';
import { Icon } from './ExtIcon';
import { toast } from '../utils/toast';
import { pressable } from '../utils/pressable';
import { extApi } from '../services/extApi';

export function ShotBulkMenu({ count, used, onAdd, onRemove, onClose }) {
    return createPortal(
        <>
            <div className="wlext-sel-menu-backdrop" onClick={onClose} />
            <div className="wlext-sel-menu">
                <div className="wlext-sel-menu-head">{count + '枚を一括操作'}</div>
                <div className="wlext-sel-menu-item" onClick={() => { onClose(); onAdd(); }} {...pressable()}>
                    <Icon name="tag" size={15} /><span>タグを付ける</span>
                </div>
                <div className={'wlext-sel-menu-item' + (used.length ? '' : ' disabled')} title={used.length ? undefined : '選んだスクリーンショットにはタグがありません'}
                    onClick={() => { if (!used.length) return; onClose(); onRemove(); }} {...pressable()}>
                    <Icon name="x" size={15} /><span>タグを外す</span>
                </div>
            </div>
        </>,
        document.body
    );
}

export function RemoveTagsDialog({ ids, used, done, onClose }) {
    const [picked, setPicked] = useState([]);
    const toggle = (t) => setPicked(p => (p.includes(t) ? p.filter(x => x !== t) : [...p, t]));
    const save = async () => {
        if (!picked.length) { toast('外すタグを選んでください', 'error'); return; }
        try {
            const r = await extApi.setScreenshotTags(ids, picked, 'remove');
            toast(r.changed + '件のタグを外しました', 'success');
            onClose();
            if (done) done();
        } catch (e) { toast('失敗: ' + e.message, 'error'); }
    };
    return (
        <ExtDialog title={'タグを外す（' + ids.length + '枚）'} onClose={onClose} onSave={save} saveLabel="外す" danger>
            <div style={{ color: 'var(--text-secondary,#888)', fontSize: '0.8rem', lineHeight: 1.6, marginBottom: '0.6rem' }}>
                選んだスクリーンショットから、選んだタグを外します（動画のタグは変わりません）。
            </div>
            <div className="wlext-tagselect-row">
                {used.map(t => <div key={t} className={'wlext-tagselect-item' + (picked.includes(t) ? ' on' : '')} onClick={() => toggle(t)}>{t}</div>)}
            </div>
        </ExtDialog>
    );
}
