// =============================================================
// スクリーンショットのタグ (v3.18.0)
//   ext_screenshot_tags (screenshot_id, tag)。タグの名前は動画のタグと同じ (タグの置換・削除でも一緒に変わる)。
//   スクショが消えれば ON DELETE CASCADE で一緒に消える (動画ページ・動画の削除・整理のどの経路でも)。
//   - POST /ext/api/screenshots/tags        { ids, tags, mode: 'set'|'add'|'remove' }
//   - GET  /ext/api/screenshots/tag-counts  スクショ一覧の絞り込み用 { tags: [{ tag, count }], untagged, total }
//   本体の一覧 (routes.js の getScreenshots / getScreenshotGallery) は withTags / galleryWhere を呼ぶ。
//   タグ画像の候補 (タグ付きを先に) は routes/tags.js の screenshots。
// =============================================================
const { db } = require('../db');
const { nameKey } = require('../namekey.mjs');

// タグ名の並び。前後の空白と改行を整え、大文字小文字を区別せず重ねない (列が NOCASE のため)
const cleanTags = (v) => {
    const seen = new Set();
    return (Array.isArray(v) ? v : []).map(s => String(s == null ? '' : s).replace(/\s*[\r\n]+\s*/g, ' ').trim())
        .filter(t => { const k = t.toLowerCase(); if (!t || seen.has(k)) return false; seen.add(k); return true; });
};

const tagsOf = (id) => db.prepare('SELECT tag FROM ext_screenshot_tags WHERE screenshot_id = ? ORDER BY rowid').all(id).map(r => r.tag);

// スクショの行 ({ id, ... }) の並びに tags (付けた順) を足して返す
exports.withTags = (rows) => {
    const by = new Map();
    for (let i = 0; i < rows.length; i += 500) {
        const part = rows.slice(i, i + 500);
        db.prepare(`SELECT screenshot_id AS id, tag FROM ext_screenshot_tags WHERE screenshot_id IN (${part.map(() => '?').join(',')}) ORDER BY rowid`)
            .all(...part.map(r => r.id))
            .forEach(r => { if (!by.has(r.id)) by.set(r.id, []); by.get(r.id).push(r.tag); });
    }
    rows.forEach(r => { r.tags = by.get(r.id) || []; });
    return rows;
};

// スクショ一覧 (本体の /api/screenshots/gallery) の絞り込み。足し合わせる (tag と auto は同時に使える)。
//   tag = そのタグを付けたスクショだけ、untagged=1 = タグの無いスクショだけ
//   auto=1 = 自動作成のスクショだけ、auto=0 = 手動で撮ったスクショだけ (v3.19.0。表は routes/autoshots.js)
// 返すのは WHERE の後ろに足す文 (s = screenshots) とその値
exports.galleryWhere = (query) => {
    let sql = '';
    const params = [];
    const tag = String(query.tag || '').trim();
    if (tag) { sql += ' AND EXISTS (SELECT 1 FROM ext_screenshot_tags t WHERE t.screenshot_id = s.id AND t.tag = ?)'; params.push(tag); }
    else if (query.untagged === '1') sql += ' AND NOT EXISTS (SELECT 1 FROM ext_screenshot_tags t WHERE t.screenshot_id = s.id)';
    if (query.auto === '1') sql += ' AND EXISTS (SELECT 1 FROM ext_screenshot_auto a WHERE a.screenshot_id = s.id)';
    else if (query.auto === '0') sql += ' AND NOT EXISTS (SELECT 1 FROM ext_screenshot_auto a WHERE a.screenshot_id = s.id)';
    return { sql, params };
};

// POST /ext/api/screenshots/tags  { ids, tags, mode }
//   set    = ids それぞれのタグを tags にそろえる (外す・足す。ids が1つのときは今のタグを返す)
//   add    = tags を足す (あるものはそのまま)
//   remove = tags を外す
exports.update = (req, res) => {
    try {
        const b = req.body || {};
        const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(v => parseInt(v, 10)).filter(Number.isInteger))];
        const tags = cleanTags(b.tags);
        const mode = b.mode === 'add' || b.mode === 'remove' ? b.mode : 'set';
        if (!ids.length) return res.status(400).json({ error: 'スクリーンショットが選ばれていません' });
        if (ids.length > 5000) return res.status(400).json({ error: '一度に変えられるのは 5000枚までです' });
        if (mode !== 'set' && !tags.length) return res.status(400).json({ error: 'タグを選んでください' });

        const ins = db.prepare('INSERT OR IGNORE INTO ext_screenshot_tags (screenshot_id, tag) SELECT id, ? FROM screenshots WHERE id = ?');
        const del = db.prepare('DELETE FROM ext_screenshot_tags WHERE screenshot_id = ? AND tag = ?');
        let changed = 0;
        db.transaction(() => {
            for (const id of ids) {
                if (mode === 'remove') { tags.forEach(t => { changed += del.run(id, t).changes; }); continue; }
                if (mode === 'set') {
                    const keep = new Set(tags.map(t => t.toLowerCase()));
                    tagsOf(id).filter(t => !keep.has(t.toLowerCase())).forEach(t => { changed += del.run(id, t).changes; });
                }
                tags.forEach(t => { changed += ins.run(t, id).changes; });
            }
        })();
        res.json({ success: true, changed, tags: ids.length === 1 ? tagsOf(ids[0]) : undefined });
    } catch (e) {
        console.error('[ext screenshot tags]', e);
        res.status(500).json({ error: e.message });
    }
};

// GET /ext/api/screenshots/tag-counts  一覧に出るスクショ (動画のファイルがあるもの) のタグごとの枚数
exports.counts = (req, res) => {
    try {
        const tags = db.prepare(`
            SELECT t.tag AS tag, COUNT(DISTINCT t.screenshot_id) AS count
            FROM ext_screenshot_tags t
            JOIN screenshots s ON s.id = t.screenshot_id
            JOIN files f ON f.hash = s.hash
            GROUP BY t.tag
        `).all().sort((a, b) => b.count - a.count || (nameKey(a.tag) < nameKey(b.tag) ? -1 : 1));
        const total = db.prepare('SELECT COUNT(DISTINCT s.id) AS n FROM screenshots s JOIN files f ON f.hash = s.hash').get().n;
        const untagged = db.prepare(`
            SELECT COUNT(DISTINCT s.id) AS n FROM screenshots s JOIN files f ON f.hash = s.hash
            WHERE NOT EXISTS (SELECT 1 FROM ext_screenshot_tags t WHERE t.screenshot_id = s.id)
        `).get().n;
        res.json({ tags, total, untagged });
    } catch (e) {
        console.error('[ext screenshot tag counts]', e);
        res.status(500).json({ error: e.message });
    }
};

// タグの置換・削除 (routes/replace.js から。動画のタグと同じ名前で追う)
exports.renameTag = (before, after) => {
    // 大文字小文字だけの違いは、同じ行の書き換え (下の残りの削除は NOCASE で新しい名前も消してしまう)
    if (before.toLowerCase() === after.toLowerCase()) return db.prepare('UPDATE ext_screenshot_tags SET tag = ? WHERE tag = ?').run(after, before).changes;
    const n = db.prepare('UPDATE OR IGNORE ext_screenshot_tags SET tag = ? WHERE tag = ?').run(after, before).changes;
    db.prepare('DELETE FROM ext_screenshot_tags WHERE tag = ?').run(before);   // 置換先のタグが既にあったスクショの残り
    return n;
};
exports.dropTag = (name) => db.prepare('DELETE FROM ext_screenshot_tags WHERE tag = ?').run(name).changes;
