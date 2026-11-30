// LadyTube: スクリーンショットのタグ付け (v3.18.0)。動画ページのスクショのメニュー (editShotTags) と、
// スクショ一覧の選択モードの一括操作 (openShotBulkMenu) から開く。API は server/ext/routes/screenshottags.js。
// タグは動画のタグと同じ一覧 (プリセット) から選ぶ。保存はスクショごとの付け外しで、動画のタグは変えない。
// 小さなダイアログ (一括操作のメニュー・外すタグの選択) は components/ExtShotTags.jsx。
import ExtPresetTagDialog from '../components/ExtPresetTagDialog';
import { ShotBulkMenu, RemoveTagsDialog } from '../components/ExtShotTags';
import { openExtDialog } from './extDialog';
import { loadVideoTagPresets, saveVideoTagPresets } from './tagPresets';
import { toast } from './toast';
import { extApi } from '../services/extApi';

// 1枚のスクショのタグを決める。videoTags (その動画のタグ) はプリセットの上に先に出す。
// 保存したら onSaved(スクショの id, 今のタグの配列)
export function editShotTags(shot, { videoTags = [], onSaved } = {}) {
    openExtDialog(ExtPresetTagDialog, {
        title: 'スクリーンショットのタグ',
        note: 'このスクリーンショットだけに付けます（動画のタグは変わりません）。タグ一覧でタグ画像を選ぶとき、タグを付けたスクリーンショットが先に出ます。',
        current: shot.tags || [],
        lead: { label: 'この動画のタグ', tags: videoTags },
        loadPresets: loadVideoTagPresets,
        savePresets: saveVideoTagPresets,
        onSave: async (tags) => {
            try {
                const r = await extApi.setScreenshotTags([shot.id], tags, 'set');
                if (onSaved) onSaved(shot.id, r.tags || []);
                toast(tags.length ? 'タグを保存しました' : 'タグを外しました', 'success');
            } catch (e) { toast('保存に失敗: ' + e.message, 'error'); }
        },
    });
}

function addTags(ids, done) {
    openExtDialog(ExtPresetTagDialog, {
        title: 'タグを付ける（' + ids.length + '枚）',
        note: '選んだタグを、選んだスクリーンショットに足します（今のタグは残ります）。',
        current: [],
        loadPresets: loadVideoTagPresets,
        savePresets: saveVideoTagPresets,
        onSave: async (tags) => {
            if (!tags.length) { toast('付けるタグを選んでください', 'error'); return; }
            try {
                const r = await extApi.setScreenshotTags(ids, tags, 'add');
                toast(r.changed ? r.changed + '件のタグを付けました' : '選んだタグは、すべて付いていました', 'success');
                if (done) done();
            } catch (e) { toast('失敗: ' + e.message, 'error'); }
        },
    });
}

// 選んだスクショ (Map: id -> { tags, ... }) の一括操作のメニュー。タグを付ける・外すが済んだら done()
export function openShotBulkMenu({ shots, done }) {
    const ids = [...shots.keys()];
    const used = [...new Set([...shots.values()].flatMap(s => s.tags || []))];
    openExtDialog(ShotBulkMenu, {
        count: ids.length, used,
        onAdd: () => addTags(ids, done),
        onRemove: () => openExtDialog(RemoveTagsDialog, { ids, used, done }),
    });
}
