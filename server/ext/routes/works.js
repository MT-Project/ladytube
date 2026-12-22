// =============================================================
// 親作品にまとめる
//  元の作品 (親) からパートごとに切り出して配信された作品 (子) を、親の品番でまとめる。
//  ext_video_meta の列:
//    model_no   親の品番 (まとめ表示・次のパート・検索はこれまでどおりこの列で動く)
//    child_no   子の品番 (空なら、親そのもののパートか、親子の無い動画)
//    part_no    親での何番目か (空ならファイル名の _N。filerule.mjs の partNo)
//    child_prev まとめたときに書き換えた項目の [前, 後] (JSON。元に戻すときに使う)
//  メーカー・レーベル・シリーズ・監督・公開日は親の値にそろえる。題名・カバー・出演者・作品紹介・URL・ジャンルは変えない。
//  親子はデータからは決められないので、品番の候補を出すだけで、決めるのは使う人 (client/src/components/ExtWorkGroup.jsx)
// =============================================================
const path = require('path');
const { db, splitList, joinList } = require('../db');
const { nameNo, partNo } = require('../filerule.mjs');
const { parseModelNo } = require('../modelno');
const filemarks = require('../filemarks');
const seriestags = require('./seriestags');

const PARENT_KEYS = ['maker', 'label', 'series', 'directors', 'release_date'];
const str = (v) => String(v == null ? '' : v).trim();
const same = (a, b) => str(a).toLowerCase() === str(b).toLowerCase();
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

// 作品のページの URL (FANZA) から読んだ品番。1zozo00185 → ZOZO-185 / 1dandya00042b → DANDYA-042B。読めなければ ''
function numberFromUrl(url) {
    const id = /[?&/]c?id=([a-z0-9_]+)/i.exec(str(url));
    const m = id && /^(?:h_)?\d*([a-z]+)(\d+)([a-z]?)$/.exec(id[1].toLowerCase());
    return m ? m[1].toUpperCase() + '-' + String(parseInt(m[2], 10)).padStart(3, '0') + m[3].toUpperCase() : '';
}
const letters = (no) => (/^[A-Za-z]+/.exec(str(no)) || [''])[0];
// 末尾の英字を外した品番 (DANDYA-042C・NHDTB-301-C → DANDYA-042・NHDTB-301)。英字が無ければ ''
const withoutLetter = (no) => { const m = /^([A-Za-z]+-\d+)-?[A-Za-z]$/.exec(str(no)); return m ? m[1] : ''; };

// 選んだ動画 (同じ中身のファイルは1本として扱う)
function rowsOf(ids) {
    const get = db.prepare('SELECT f.id, f.filename, f.hash AS file_hash, e.* FROM files f LEFT JOIN ext_video_meta e ON e.hash = f.hash WHERE f.id = ?');
    const seen = new Set();
    return (Array.isArray(ids) ? ids : []).map(id => get.get(id)).filter(r => r && r.file_hash && !seen.has(r.file_hash) && seen.add(r.file_hash));
}

// 子の品番の候補: 今の品番 → ファイル名 → URL の順に、親と違うもの。
// URL は英字の部分も違うときだけ使う (同じ英字の末尾 a・b は、親のパートに付けた分割販売の URL のことがある)
function childOf(r, parent, marks) {
    if (r.child_no) return str(r.child_no);
    if (r.model_no && !same(r.model_no, parent)) return str(r.model_no);
    const byName = parseModelNo(r.filename, marks);
    if (byName && !same(byName, parent)) return byName;
    const byUrl = numberFromUrl(r.url);
    return byUrl && letters(byUrl) !== letters(parent).toUpperCase() ? byUrl : '';
}

// 親の品番の候補 (選んだ動画から。先頭を入力欄の初めの値にする)
function parentsOf(rows, marks) {
    const out = [];
    const add = (no) => { if (no && !out.some(x => same(x, no))) out.push(str(no)); };
    rows.forEach(r => { if (r.child_no) add(r.model_no); });
    rows.forEach(r => { const n = parseModelNo(r.filename, marks); if (r.model_no && n && !same(n, r.model_no)) add(r.model_no); });
    rows.forEach(r => add(withoutLetter(r.model_no)));
    rows.forEach(r => { if (r.model_no && partNo(path.parse(r.filename).name, r.model_no)) add(r.model_no); });
    return out;
}

// 親の値。登録済みの親のパート → 親にまとめてある子 → FANZA の順。source: 'library' | 'fanza' | ''
async function parentValues(parent) {
    const rows = db.prepare(`SELECT e.* FROM ext_video_meta e JOIN files f ON f.hash = e.hash WHERE e.model_no = ? COLLATE NOCASE
        ORDER BY IFNULL(e.child_no,'') <> '', ext_partno(f.filename, e.model_no, e.child_no, e.part_no), ext_namekey(f.filename)`).all(parent);
    const out = Object.fromEntries(PARENT_KEYS.map(k => [k, str((rows.find(r => str(r[k])) || {})[k])]));
    if (rows.length) return { values: out, source: 'library', note: '' };
    try {
        const items = await require('./dmm').searchItems(parent);
        if (!items.length) return { values: out, source: '', note: 'FANZA で見つかりませんでした' };
        // 候補が複数なら (子だけが売られている作品など)、全部の候補で同じ値の項目だけを使う
        const best = items.find(x => x.best);
        const all = (best ? [best] : items).map(it => ({ maker: it.maker, label: it.label, series: it.series, directors: joinList(it.directors) || '', release_date: it.date }));
        const values = Object.fromEntries(PARENT_KEYS.map(k => [k, all.every(x => str(x[k]) === str(all[0][k])) ? str(all[0][k]) : '']));
        return { values, source: 'fanza', note: '' };
    } catch (e) { return { values: out, source: '', note: 'FANZA から取得できませんでした: ' + e.message }; }
}

const fail = (res, e) => { if (!e.status) console.error('[ext works]', e); res.status(e.status || 500).json({ error: e.message }); };

// POST /ext/api/works/plan { ids, parent }   変える前の確認 (何も書かない)。parent が空なら候補の先頭で作る
exports.plan = async (req, res) => {
    try {
        const { ids, parent: given } = req.body || {};
        const rows = rowsOf(ids);
        if (!rows.length) throw bad('動画が見つかりません');
        const marks = filemarks.load();
        const candidates = parentsOf(rows, marks);
        const parent = str(given) || candidates[0] || '';
        const pv = parent ? await parentValues(parent) : { values: Object.fromEntries(PARENT_KEYS.map(k => [k, ''])), source: '', note: '' };
        res.json({
            parent, candidates, source: pv.source, note: pv.note,
            values: { ...pv.values, directors: splitList(pv.values.directors) },
            items: rows.map(r => {
                const child = parent ? childOf(r, parent, marks) : str(r.child_no);
                const stem = path.parse(r.filename).name;
                return {
                    id: r.id, filename: r.filename, model_no: r.model_no || '', grouped: !!r.child_no, child_no: child,
                    // name_part: ファイル名が親の品番_N のときの N (番号の欄が空なら、これを使う)
                    part_no: r.part_no || null, name_part: child && same(nameNo(stem, parent, child), child) ? 0 : partNo(stem, parent),
                };
            }),
        });
    } catch (e) { fail(res, e); }
};

// POST /ext/api/works/apply { parent, items: [{ id, child_no, part_no }], values: { maker, label, series, directors: [], release_date } }
//  values の空の項目は変えない。child_no が空か親と同じなら、親そのもののパートとして品番をそろえ、空の項目だけを values で埋める
exports.apply = (req, res) => {
    try {
        const b = req.body || {};
        const parent = str(b.parent);
        if (!parent) throw bad('親の品番を入れてください');
        const items = Array.isArray(b.items) ? b.items : [];
        const v = b.values || {};
        const next = Object.fromEntries(PARENT_KEYS.map(k => [k, k === 'directors' ? joinList(v[k]) : (str(v[k]) || null)]));
        const byId = new Map(items.map(i => [Number(i.id), i]));
        const rows = rowsOf([...byId.keys()]);
        if (!rows.length) throw bad('動画が見つかりません');
        rows.forEach(r => { const p = str(byId.get(r.id).part_no); if (p && !(/^\d{1,4}$/.test(p) && +p > 0)) throw bad('何番目かは 1〜9999 の数字で入れてください: ' + p); });
        const ensure = db.prepare('INSERT OR IGNORE INTO ext_video_meta (hash) VALUES (?)');
        const update = db.prepare(`UPDATE ext_video_meta SET model_no=@model_no, child_no=@child_no, part_no=@part_no, child_prev=@child_prev,
            maker=@maker, label=@label, series=@series, directors=@directors, release_date=@release_date, updated_at=CURRENT_TIMESTAMP WHERE hash=@hash`);
        let tagged = 0;
        db.transaction(() => rows.forEach(r => {
            const i = byId.get(r.id);
            const child = same(i.child_no, parent) ? '' : str(i.child_no);
            const now = { model_no: parent };
            PARENT_KEYS.forEach(k => { now[k] = (child ? next[k] || r[k] : r[k] || next[k]) || null; });   // 親そのもののパートは、空の項目を埋めるだけ (元に戻せないので上書きしない)
            // 元に戻すための控え。まとめ直したときは、最初にまとめる前の値を持ち続ける
            let prev = {};
            try { prev = JSON.parse(r.child_prev || '{}') || {}; } catch (e) { /* 読めなければ今の値から控え直す */ }
            Object.keys(now).forEach(k => { const first = prev[k] ? prev[k][0] : (r[k] || null); prev[k] = [first, now[k]]; });
            ensure.run(r.file_hash);
            update.run({ ...now, child_no: child || null, part_no: child && str(i.part_no) ? +i.part_no : null, child_prev: child ? JSON.stringify(prev) : null, hash: r.file_hash });
            if (seriestags.onSeries(r.file_hash, r.series, now.series).length) tagged++;
        }))();
        res.json({ success: true, count: rows.length, tags_added: tagged });
    } catch (e) { fail(res, e); }
};

// POST /ext/api/works/undo { ids }   まとめる前に戻す。品番は子の品番へ、ほかの項目はまとめたあとに手で変えていなければ前の値へ
exports.undo = (req, res) => {
    try {
        const rows = rowsOf((req.body || {}).ids).filter(r => r.child_no);
        const update = db.prepare(`UPDATE ext_video_meta SET model_no=@model_no, child_no=NULL, part_no=NULL, child_prev=NULL,
            maker=@maker, label=@label, series=@series, directors=@directors, release_date=@release_date, updated_at=CURRENT_TIMESTAMP WHERE hash=@hash`);
        db.transaction(() => rows.forEach(r => {
            let prev = {};
            try { prev = JSON.parse(r.child_prev || '{}') || {}; } catch (e) { /* 控えが無ければ品番だけ戻す */ }
            const back = { model_no: r.child_no, hash: r.file_hash };
            PARENT_KEYS.forEach(k => { back[k] = prev[k] && str(prev[k][1]) === str(r[k]) ? prev[k][0] : r[k]; });
            // まとめる前から品番が親だった動画 (手で親にそろえてあったもの) は、品番も親のまま
            if (prev.model_no && same(prev.model_no[0], r.model_no)) back.model_no = r.model_no;
            update.run(back);
        }))();
        res.json({ success: true, count: rows.length });
    } catch (e) { fail(res, e); }
};

exports.numberFromUrl = numberFromUrl;
exports.withoutLetter = withoutLetter;
