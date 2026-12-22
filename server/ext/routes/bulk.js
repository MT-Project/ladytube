// =============================================================
// 一括操作 (検索結果で選択した複数動画への処理)
//  ・タグ追加(union) / 詳細メタの編集(変えた項目だけ) / ブックマーク一括追加 / 削除
// =============================================================
const fs = require('fs');
const path = require('path');
const { db, splitList, joinList, getSetting, addTags, IMG_EXTS } = require('../db');
const seriestags = require('./seriestags');
const { expandPerformers } = require('./meta');
const trash = require('../trash');
const { normalizeUrl } = require('../perfurl.mjs');

// 選択 id 群を hash 単位(重複排除)で処理するためのヘルパ
function eachHash(ids, fn) {
    const getHash = db.prepare('SELECT hash FROM files WHERE id = ?');
    const seen = new Set();
    let n = 0;
    (ids || []).forEach(id => {
        const r = getHash.get(id);
        if (r && r.hash && !seen.has(r.hash)) { seen.add(r.hash); fn(r.hash); n++; }
    });
    return n;
}

// POST /ext/api/bulk/tags  { ids, tags }  既存タグは保持・重複は無視して追加
exports.tags = (req, res) => {
    try {
        const { ids, tags } = req.body || {};
        const add = (Array.isArray(tags) ? tags : []).map(t => String(t).trim()).filter(Boolean);
        if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: 'ids が必要です' });

        let count = 0;
        db.transaction(() => { count = eachHash(ids, (hash) => { addTags(hash, add); }); })();
        res.json({ success: true, count });
    } catch (e) { console.error('[ext bulk tags]', e); res.status(500).json({ error: e.message }); }
};

// 一括編集で扱う項目。表示動画名と作品紹介は動画ごとに違うので扱わない
const TEXT_KEYS = ['model_no', 'release_date', 'series', 'maker', 'label', 'url'];
const LIST_KEYS = ['directors', 'genres', 'performers'];

// POST /ext/api/bulk/meta/common  { ids }
//  選んだ動画すべてに共通する値 (一括編集の初めの値)。1つの値の項目は全部同じときだけ、複数の値の項目は全部の動画にある値だけ。
//  違う項目と、1本でも空の項目は空
exports.metaCommon = (req, res) => {
    try {
        const { ids } = req.body || {};
        if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: 'ids が必要です' });
        const getMeta = db.prepare('SELECT * FROM ext_video_meta WHERE hash = ?');
        let c = null;
        eachHash(ids, (hash) => {
            const row = getMeta.get(hash) || {};
            const m = { rating: row.rating || 0 };
            TEXT_KEYS.forEach(k => { m[k] = String(row[k] || '').trim(); });
            LIST_KEYS.forEach(k => { m[k] = splitList(row[k]); });
            if (!c) { c = m; return; }
            if (c.rating !== m.rating) c.rating = 0;
            TEXT_KEYS.forEach(k => { if (c[k] !== m[k]) c[k] = ''; });
            LIST_KEYS.forEach(k => { const have = new Set(m[k]); c[k] = c[k].filter(x => have.has(x)); });
        });
        if (!c) return res.status(404).json({ error: '動画が見つかりません' });
        res.json({ ...c, performers: expandPerformers(joinList(c.performers)) });
    } catch (e) { console.error('[ext bulk meta common]', e); res.status(500).json({ error: e.message }); }
};

// POST /ext/api/bulk/meta  { ids, set, add, remove }
//  変えた項目だけを受け取る (送られてこない項目は変えない)。表示動画名と作品紹介は不変。
//   set: { rating, model_no, … url } 1つの値の項目。空は全部の動画から消す
//   add / remove: { genres, directors, performers } 複数の値の項目。足す値と外す値だけで、動画ごとに違うほかの値は残す
//  URL は http/https でなければ何も書かずに 400
exports.meta = (req, res) => {
    try {
        const { ids, set, add, remove } = req.body || {};
        if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: 'ids が必要です' });
        // 更新する前から開いていた画面は、全部の項目を meta で送ってくる (空欄は「変えない」の意味だった)
        if (!set || !add || !remove) return res.status(400).json({ error: '画面が古いため保存できません。ページを読み直してください' });

        const next = {};
        TEXT_KEYS.forEach(k => { if (k in set) next[k] = String(set[k] == null ? '' : set[k]).trim() || null; });
        if (next.url && !(next.url = normalizeUrl(next.url))) return res.status(400).json({ error: 'URL は http か https で始まるものだけです' });
        if ('rating' in set) next.rating = Math.max(0, Math.min(5, parseInt(set.rating, 10) || 0));
        const strs = (v) => (Array.isArray(v) ? v : []).map(x => String(x).trim()).filter(Boolean);
        const lists = LIST_KEYS.map(k => ({ k, add: strs(add[k]), remove: new Set(strs(remove[k])) })).filter(l => l.add.length || l.remove.size);

        const getMeta = db.prepare('SELECT * FROM ext_video_meta WHERE hash = ?');
        const ensure = db.prepare('INSERT OR IGNORE INTO ext_video_meta (hash) VALUES (?)');
        const cols = [...Object.keys(next), ...lists.map(l => l.k)];
        if (!cols.length) return res.json({ success: true, count: 0, tags_added: 0 });
        const update = db.prepare('UPDATE ext_video_meta SET ' + cols.map(k => k + ' = @' + k).join(', ') + ', updated_at = CURRENT_TIMESTAMP WHERE hash = @hash');

        let count = 0, tagged = 0;
        db.transaction(() => {
            count = eachHash(ids, (hash) => {
                const cur = getMeta.get(hash) || {};
                const row = { ...next, hash };
                lists.forEach(l => {
                    const kept = splitList(cur[l.k]).filter(x => !l.remove.has(x));
                    row[l.k] = joinList([...new Set([...kept, ...l.add])]);
                });
                ensure.run(hash);
                update.run(row);
                // シリーズが変わった動画には、そのシリーズのルールのタグを足す (seriestags.js)
                if ('series' in next && seriestags.onSeries(hash, cur.series, next.series).length) tagged++;
            });
        })();
        res.json({ success: true, count, tags_added: tagged });
    } catch (e) { console.error('[ext bulk meta]', e); res.status(500).json({ error: e.message }); }
};

// POST /ext/api/bulk/bookmark  { ids, folderId }
exports.bookmark = (req, res) => {
    try {
        const { ids, folderId } = req.body || {};
        if (!folderId) return res.status(400).json({ error: 'folderId が必要です' });
        if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: 'ids が必要です' });
        const ins = db.prepare('INSERT OR IGNORE INTO ext_bookmarks (folder_id, hash) VALUES (?, ?)');
        let count = 0;
        db.transaction(() => { count = eachHash(ids, (hash) => { ins.run(folderId, hash); }); })();
        res.json({ success: true, count });
    } catch (e) { console.error('[ext bulk bookmark]', e); res.status(500).json({ error: e.message }); }
};

// POST /ext/api/bulk/delete/check  { ids }
//  削除の確認画面用: ごみ箱が使えない場所にある (= 完全に消える) 動画の本数
exports.deleteCheck = (req, res) => {
    try {
        const { ids } = req.body || {};
        const getPath = db.prepare('SELECT path FROM files WHERE id = ?');
        const noTrash = (Array.isArray(ids) ? ids : []).map(id => getPath.get(id)).filter(f => f && f.path && !trash.canRecycle(f.path)).length;
        res.json({ noTrash });
    } catch (e) { console.error('[ext bulk delete check]', e); res.status(500).json({ error: e.message }); }
};

// POST /ext/api/bulk/delete  { ids }
//  元ファイルをごみ箱へ送り (v3.4.0 までは即削除)、関連(スクリーンショット/カバー/メタ/ブックマーク)を削除。
//  ファイルを消せなかった動画は DB も残す (fileErrors に数える)
exports.delete = (req, res) => {
    try {
        const { ids } = req.body || {};
        if (!Array.isArray(ids) || !ids.length) return res.status(400).json({ error: 'ids が必要です' });

        const coverFolder = getSetting('ext_cover_folder', '');
        const getFile = db.prepare('SELECT id, path, hash, filename FROM files WHERE id = ?');
        const delFile = db.prepare('DELETE FROM files WHERE id = ?');
        const countHash = db.prepare('SELECT COUNT(*) AS c FROM files WHERE hash = ?');
        const delScr = db.prepare('DELETE FROM screenshots WHERE hash = ?');
        const delMeta = db.prepare('DELETE FROM metadata WHERE hash = ?');
        const delExtMeta = db.prepare('DELETE FROM ext_video_meta WHERE hash = ?');
        const delExtCover = db.prepare('DELETE FROM ext_video_cover WHERE hash = ?');
        const delBm = db.prepare('DELETE FROM ext_bookmarks WHERE hash = ?');
        const delExtRelated = db.prepare('DELETE FROM ext_related WHERE src_hash = ? OR rel_hash = ?');

        // このファイル名のカバー画像 (フォルダ側)
        function folderCovers(filename, filePath) {
            if (!coverFolder) return [];
            const base = path.parse(filename || path.basename(filePath || '')).name;
            if (!base) return [];
            return IMG_EXTS.map(ext => path.join(coverFolder, base + ext)).filter(p => fs.existsSync(p));
        }

        const files = ids.map(id => getFile.get(id)).filter(Boolean);
        // 1) 動画ファイルをごみ箱へ。残ったものは消せなかった
        const left = trash.removeFiles(files.map(f => f.path).filter(p => p && fs.existsSync(p)));
        const gone = files.filter(f => !left.has(f.path));
        // 2) 消せた動画のカバー画像 (フォルダ側) もごみ箱へ (best-effort)
        const covers = gone.flatMap(f => folderCovers(f.filename, f.path));
        if (covers.length) trash.removeFiles(covers);

        let deleted = 0;
        const fileErrors = files.length - gone.length;
        gone.forEach(f => {
            const id = f.id;
            // 3) DB 整理 (この hash を参照するファイルが無くなったら関連も削除)
            db.transaction(() => {
                delFile.run(id);
                const remaining = countHash.get(f.hash).c;
                if (remaining === 0) {
                    delScr.run(f.hash);
                    delMeta.run(f.hash);
                    delExtMeta.run(f.hash);
                    delExtCover.run(f.hash);
                    delBm.run(f.hash);
                    delExtRelated.run(f.hash, f.hash);
                }
            })();
            deleted++;
        });
        res.json({ success: true, deleted, fileErrors });
    } catch (e) { console.error('[ext bulk delete]', e); res.status(500).json({ error: e.message }); }
};
