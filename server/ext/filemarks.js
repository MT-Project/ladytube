// =============================================================
// ファイル名のカスタム (v3.22.0)。ジャンルやタグに応じてファイル名に足す文字と、その逆引き。
// (画面の名前は「カスタム」。ファイル・設定・API の名前は、最初に付けた「印」のまま = filemarks / ext_rename_marks / rename_marks)
//  設定 ext_rename_marks = [{ no, kind: 'genre' | 'tag', value, mark }] (no はカスタムの番号。無ければ1。全ライブラリ共通。library.js の SHARED_KEYS。ext_ なのでバックアップに入る)。
//  ・順方向 (名前を作る): ファイル名のルールの {カスタムN} (filerule.mjs)。番号ごとに別の表。
//    rename.js の valuesOf が、同じ品番のパートすべてのジャンルとタグ (groupValues) から文字を作る
//    (パートの文字をそろえる。検索の次のパート @play:next は、同じ品番のパートをファイル名の自然順で前後に並べるため)
//  ・逆方向 (名前 → ジャンル・タグ): applyTo。名前に表の文字があれば、その行のジャンルかタグを足す。番号は見ず、全行を使う
//    (足すだけで外さない。手で外したものを戻さないため、スキャンのあとは増えた動画だけ。ほかは、一括操作のメニューと管理画面の「全動画に適用」から。routes は index.js)
//  ・メタデータ置換・削除でジャンルやタグの名前が変わったら、表も追う (replace.js が rename / drop を呼ぶ)
// 画面は client/src/components/ExtSettingsSections.jsx (ファイル名のルール) と ExtVideoMenu.jsx
// =============================================================
const path = require('path');
const { db, getSetting, setSetting, splitList, addTags, addGenres } = require('./db');
const { cleanMarks, rowError, matchMarks, nameNo } = require('./filerule.mjs');

const KEY = 'ext_rename_marks';

// 今の表 (使えない行は除く。保存のときに check で断るので、普通は残らない)
const load = () => cleanMarks(getSetting(KEY, [])).filter(r => !rowError(r));

// 保存する前に確かめる: 整えた表を返し、使えない行があれば理由を 400 で投げる
function check(rows) {
    const list = cleanMarks(rows);
    const bad = list.map(rowError).find(Boolean);
    if (bad) { const e = new Error(bad); e.status = 400; throw e; }
    return list;
}
const save = (rows) => setSetting(KEY, rows);

// 同じ品番 (大文字小文字は区別しない) の全パートのジャンルとタグ。品番が無ければこの動画だけ。
// 子の品番の名前のファイル (親作品にまとめた動画。routes/works.js) は、ほかのパートと名前をそろえないので、その動画だけで決め、ほかのパートの分にも入れない
const ownName = (filename, modelNo, childNo) => !!childNo && nameNo(path.parse(String(filename || '')).name, modelNo, childNo) === childNo;
function groupValues(hash, modelNo, childNo, filename) {
    if (ownName(filename, modelNo, childNo)) modelNo = '';
    const rows = modelNo
        ? db.prepare(`SELECT e.genres, m.tags, e.child_no, f.filename FROM ext_video_meta e JOIN files f ON f.hash = e.hash LEFT JOIN metadata m ON m.hash = e.hash
            WHERE e.model_no = ? COLLATE NOCASE`).all(modelNo).filter(r => !ownName(r.filename, modelNo, r.child_no))
        : db.prepare(`SELECT e.genres, m.tags FROM files f LEFT JOIN ext_video_meta e ON e.hash = f.hash LEFT JOIN metadata m ON m.hash = f.hash
            WHERE f.hash = ?`).all(hash);
    return { genres: rows.flatMap(r => splitList(r.genres)), tags: rows.flatMap(r => splitList(r.tags)) };
}

// 名前に表の文字がある動画へ、その行のジャンルとタグを足す。ids: 動画の id の配列 / null = 全動画 (配列でないものは何もしない)
// 戻りは { files: 表の文字のある名前の動画の数, genres: 足したジャンルの数, tags: 足したタグの数 }
function applyTo(ids) {
    const out = { files: 0, genres: 0, tags: 0 };
    const rows = load();
    if (!rows.length) return out;
    let files;
    if (ids === null) files = db.prepare('SELECT filename, hash FROM files').all();
    else {
        const list = (Array.isArray(ids) ? ids : []).map(n => parseInt(n, 10)).filter(n => !isNaN(n));
        files = list.length ? db.prepare(`SELECT filename, hash FROM files WHERE id IN (${list.map(() => '?').join(',')})`).all(...list) : [];
    }
    const done = new Set();   // 同じ中身 (hash) のファイルは1本として数える
    db.transaction(() => files.forEach(f => {
        if (!f.hash || done.has(f.hash)) return;
        const hit = matchMarks(path.parse(f.filename).name, rows);
        if (!hit.length) return;
        done.add(f.hash);
        out.files++;
        out.genres += addGenres(f.hash, hit.filter(r => r.kind === 'genre').map(r => r.value)).length;
        out.tags += addTags(f.hash, hit.filter(r => r.kind === 'tag').map(r => r.value)).length;
    }))();
    return out;
}

// スキャンのあと: スキャン前の最大の id (afterId) より後の、増えた動画だけ
const applyToNew = (afterId) => applyTo(db.prepare('SELECT id FROM files WHERE id > ?').all(afterId).map(r => r.id));

// ジャンル・タグの置換と削除に表を合わせる (replace.js の、動画を直す処理と同じ transaction から呼ぶ)。保存のない表には何もしない
const edit = (fn) => { const rows = cleanMarks(getSetting(KEY, [])); if (rows.length) save(cleanMarks(fn(rows))); };
const rename = (kind, before, after) => edit(rows => rows.map(r => (r.kind === kind && r.value === before ? { ...r, value: after } : r)));
const drop = (kind, value) => edit(rows => rows.filter(r => !(r.kind === kind && r.value === value)));

module.exports = { load, check, save, groupValues, applyTo, applyToNew, rename, drop };
