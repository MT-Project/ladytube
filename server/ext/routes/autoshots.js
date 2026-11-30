// =============================================================
// スクリーンショットの自動作成 (v3.19.0)
//   動画の先頭と末尾の 5% を除いた区間から、等間隔に N 枚 (既定 12・4〜30) を撮って screenshots へ入れる (shottimes.js)。
//   スクリーンショットが 0 枚の動画だけが対象で、10 秒以下と長さの分からない動画は飛ばす。自動で作ったものは
//   ext_screenshot_auto に印を付ける (手動で撮ったものと区別するため。本体の screenshots の列は増やさない)。
//   ジョブは全体で1つ (二重に始めると 409)。1本ずつ・1枚ずつ撮り (ffmpeg は1つだけ)、1本分は1つのトランザクションで入れる。
//   中止すると、撮っている途中の動画の分は捨てる。サーバーを止めると、途中の1本だけ失われる (撮り終えた分は残る)。
//   - POST /ext/api/screenshots/auto           { ids, count }  動画 (files.id) の配列。始めたら状況を返す
//   - GET  /ext/api/screenshots/auto/status    ジョブの状況 (終わったあとも、次に始めるまで最後の結果を返す)
//   - POST /ext/api/screenshots/auto/cancel    中止
//   - GET  /ext/api/screenshots/auto-counts    スクショ一覧の絞り込み用 { auto, manual, running }
//   - POST /ext/api/screenshots/auto/remove    自動で作ったスクショをすべて消す (PC からだけ。ジョブの最中は 409)
//   本体の一覧 (routes.js の getScreenshots / getScreenshotGallery) は withAuto を呼ぶ。絞り込みは screenshottags.js の galleryWhere。
// =============================================================
const { db } = require('../db');
const logger = require('../../logger');
const mediaService = require('../../services/mediaService');
const { shotTimes, clampCount, MIN_DURATION } = require('../shottimes');

let job = null;   // 今のジョブか、最後に終わったジョブ { running, total, done, created, failed, skipped, current, cancelled, count, controller, ... }

const hasShots = db.prepare('SELECT 1 FROM screenshots WHERE hash = ? LIMIT 1');
const hashExists = db.prepare('SELECT 1 FROM files WHERE hash = ? LIMIT 1');
const insertShot = db.prepare('INSERT INTO screenshots (hash, timestamp, image_data) VALUES (?, ?, ?)');

const view = () => {
    if (!job) return { running: false, idle: true };
    const { controller, queue, ...rest } = job;
    return rest;
};

// 1枚。撮れなければ1回だけやり直す (ネットワークのドライブなどで一時的に失敗するため)
async function grab(item, t, signal) {
    let buf = await mediaService.captureFrame(item.path, t, signal);
    if (!buf && !signal.aborted) buf = await mediaService.captureFrame(item.path, t, signal);
    return buf;
}

async function runJob(j) {
    // 表は initSchema (index.js) が作る。このファイルを読む時点ではまだ無いので、ここで用意する
    const insertAuto = db.prepare('INSERT INTO ext_screenshot_auto (screenshot_id) VALUES (?)');
    try {
        for (const item of j.queue) {
            if (j.cancelled) break;
            j.current = item.filename;
            try {
                // 始めたあとに手で撮った・別の経路で作られた・ファイルが消えた動画は飛ばす
                if (!hashExists.get(item.hash)) { j.skipped.missing++; j.done++; continue; }
                if (hasShots.get(item.hash)) { j.skipped.has++; j.done++; continue; }

                const shots = [];
                for (const t of shotTimes(item.duration, j.count)) {
                    if (j.cancelled) break;
                    const buf = await grab(item, t, j.controller.signal);
                    if (buf) shots.push({ t, buf });
                }
                if (j.cancelled) break;   // 途中の動画の分は入れない
                if (!shots.length) {
                    j.failed++; j.done++;
                    logger.warn('スクリーンショットの自動作成: 1枚も撮れませんでした', new Error(item.path), item.filename);
                    continue;
                }
                db.transaction(() => {
                    if (hasShots.get(item.hash)) { j.skipped.has++; return; }
                    for (const s of shots) insertAuto.run(insertShot.run(item.hash, s.t, s.buf).lastInsertRowid);
                    j.created += shots.length;
                })();
                j.done++;
            } catch (e) {
                j.failed++; j.done++;
                logger.error('スクリーンショットの自動作成エラー', e, item.filename);
            }
        }
    } finally {
        j.running = false;
        j.current = '';
        j.endedAt = Date.now();
        j.queue = [];
    }
}

// POST { ids, count }
exports.start = (req, res) => {
    try {
        if (job && job.running) return res.status(409).json({ error: 'スクリーンショットの自動作成が進行中です', ...view() });
        const b = req.body || {};
        const ids = [...new Set((Array.isArray(b.ids) ? b.ids : []).map(v => parseInt(v, 10)).filter(Number.isInteger))];
        if (!ids.length) return res.status(400).json({ error: '動画が選ばれていません' });
        if (ids.length > 50000) return res.status(400).json({ error: '一度に選べるのは 50000本までです' });

        const rows = [];
        for (let i = 0; i < ids.length; i += 500) {
            const part = ids.slice(i, i + 500);
            rows.push(...db.prepare(`SELECT f.id, f.hash, f.path, f.filename, m.duration FROM files f JOIN metadata m ON m.hash = f.hash WHERE f.id IN (${part.map(() => '?').join(',')})`).all(...part));
        }
        const order = new Map(ids.map((id, i) => [id, i]));
        rows.sort((a, c) => order.get(a.id) - order.get(c.id));

        // 同じ hash (内容が同じファイル) は1本として数える
        const skipped = { has: 0, short: 0, noDuration: 0, missing: 0 };
        const seen = new Set();
        const queue = [];
        for (const r of rows) {
            if (seen.has(r.hash)) continue;
            seen.add(r.hash);
            if (hasShots.get(r.hash)) skipped.has++;
            else if (!(r.duration > 0)) skipped.noDuration++;
            else if (r.duration <= MIN_DURATION) skipped.short++;
            else queue.push(r);
        }
        skipped.missing = ids.length - rows.length;   // 見つからなかった id

        const count = clampCount(b.count);
        if (!queue.length) return res.json({ started: false, skipped, total: 0, count });

        job = { running: true, total: queue.length, done: 0, created: 0, failed: 0, skipped, current: '', cancelled: false, count, startedAt: Date.now(), endedAt: 0, controller: new AbortController(), queue };
        runJob(job);
        res.json({ started: true, ...view() });
    } catch (e) {
        logger.error('スクリーンショットの自動作成を始められません', e);
        res.status(500).json({ error: e.message });
    }
};

exports.status = (req, res) => res.json(view());

exports.cancel = (req, res) => {
    if (!job || !job.running) return res.json({ success: false, ...view() });
    job.cancelled = true;
    job.controller.abort();
    res.json({ success: true });
};

// スクショ一覧の絞り込み用。スクショ一覧と同じく、動画のファイルが残っているスクショだけを数える
exports.counts = (req, res) => {
    try {
        const r = db.prepare(`
            SELECT COUNT(*) AS total, COALESCE(SUM(a.screenshot_id IS NOT NULL), 0) AS auto
            FROM screenshots s LEFT JOIN ext_screenshot_auto a ON a.screenshot_id = s.id
            WHERE EXISTS (SELECT 1 FROM files f WHERE f.hash = s.hash)
        `).get();
        res.json({ auto: r.auto, manual: r.total - r.auto, running: !!(job && job.running) });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
};

// 自動で作ったスクショをすべて消す (印の行も ON DELETE CASCADE で消える。タグの行も)
exports.removeAll = (req, res) => {
    try {
        if (job && job.running) return res.status(409).json({ error: 'スクリーンショットの自動作成が進行中です。終わるか中止してから消してください' });
        const info = db.prepare('DELETE FROM screenshots WHERE id IN (SELECT screenshot_id FROM ext_screenshot_auto)').run();
        res.json({ success: true, deleted: info.changes });
    } catch (e) {
        logger.error('自動作成のスクリーンショットの削除エラー', e);
        res.status(500).json({ error: e.message });
    }
};

// スクショの行 ({ id, ... }) の並びに auto (自動作成か) を足して返す
exports.withAuto = (rows) => {
    const auto = new Set();
    for (let i = 0; i < rows.length; i += 500) {
        const part = rows.slice(i, i + 500);
        db.prepare(`SELECT screenshot_id AS id FROM ext_screenshot_auto WHERE screenshot_id IN (${part.map(() => '?').join(',')})`)
            .all(...part.map(r => r.id)).forEach(r => auto.add(r.id));
    }
    rows.forEach(r => { r.auto = auto.has(r.id); });
    return rows;
};
