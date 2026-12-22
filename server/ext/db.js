// =============================================================
// WomanLive 拡張機能 - データベーススキーマ
// 既存の videos.db に「新しいテーブルだけ」を追加します。
// 既存テーブル(metadata/files/settings/screenshots)は一切変更しません。
// 不要になった場合はこれらのテーブルを DROP すれば元に戻ります。
// =============================================================
const db = require('../db');
const path = require('path');
const { partNo } = require('./filerule.mjs');
const { nameKey } = require('./namekey.mjs');   // 本体の画面 (client/src/utils/namekey.js) と同じもの
const library = require('./library');

let initialized = false;

function initSchema() {
    if (initialized) return;

    // 名前ソート用のカスタム関数 (クライアント各一覧と同じ並び順にする)
    // ORDER BY ext_namekey(列) で「かな種別を無視・数字は桁順・頭記号は無視」のソートになる。
    db.function('ext_namekey', { deterministic: true }, (v) => nameKey(v));
    // 同じ品番の中で何番目か (filerule.mjs の partNo)。パートの並びは ext_partno(ファイル名, 品番, 子の品番, 番号), ext_namekey(ファイル名), id
    db.function('ext_partno', { deterministic: true }, (filename, modelNo, childNo, part) => partNo(path.parse(String(filename || '')).name, modelNo, childNo, part));

    // 追加ライブラリの main に出演者表が残っていたら、共通の出演者へまとめてから作る
    library.beforeSchema(db);

    db.exec(`
        -- 動画ごとの拡張メタデータ (hash をキーに既存 metadata と対応)
        CREATE TABLE IF NOT EXISTS ext_video_meta (
            hash         TEXT PRIMARY KEY,
            rating       INTEGER DEFAULT 0,   -- 0〜5 (★の数)
            display_name TEXT,                -- 表示動画名 (タイトル置換用)
            model_no     TEXT,                -- 品番
            release_date TEXT,                -- 公開日 (YYYY-MM-DD)
            series       TEXT,                -- シリーズ名
            maker        TEXT,                -- メーカー
            label        TEXT,                -- レーベル
            directors    TEXT,                -- 作品監督 (改行区切りで複数)
            genres       TEXT,                -- ジャンル   (改行区切りで複数)
            performers   TEXT,                -- 出演者     (改行区切りの performer id)
            summary      TEXT,                -- 作品紹介 (v3.13.0。改行や一部のタグを含む。表示は ExtWatchMeta.jsx が許可したタグだけにする)
            url          TEXT,                -- 作品のページの URL (v3.15.0。1つだけ。http/https。動画ページのタイトルの後ろにリンク)
            child_no     TEXT,                -- 子の品番 (親作品にまとめた動画だけ。model_no は親の品番。routes/works.js)
            part_no      INTEGER,             -- 親での何番目か (空ならファイル名の _N)
            child_prev   TEXT,                -- まとめる前の値 (JSON。元に戻すとき用)
            updated_at   DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- ダウンロードしたカバー画像 (フォルダ未設定でも保持できる保存先)
        CREATE TABLE IF NOT EXISTS ext_video_cover (
            hash       TEXT PRIMARY KEY,
            image      BLOB,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- タグ一覧ページ用のカスタムサムネイル (タグ名をキーに保存)
        CREATE TABLE IF NOT EXISTS ext_tag_thumb (
            name       TEXT PRIMARY KEY COLLATE NOCASE,
            image      BLOB,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- スクリーンショットのタグ (v3.18.0。名前は動画のタグと同じ。スクショが消えれば ON DELETE CASCADE で一緒に消える)
        CREATE TABLE IF NOT EXISTS ext_screenshot_tags (
            screenshot_id INTEGER NOT NULL REFERENCES screenshots(id) ON DELETE CASCADE,
            tag           TEXT NOT NULL COLLATE NOCASE,
            PRIMARY KEY (screenshot_id, tag)
        );
        CREATE INDEX IF NOT EXISTS idx_ext_screenshot_tags_tag ON ext_screenshot_tags(tag);

        -- 自動作成したスクリーンショットの印 (v3.19.0。手動で撮ったものと区別する。本体の screenshots の列は増やさない。ON DELETE CASCADE)
        CREATE TABLE IF NOT EXISTS ext_screenshot_auto (
            screenshot_id INTEGER PRIMARY KEY REFERENCES screenshots(id) ON DELETE CASCADE
        );

        -- ブックマーク フォルダ
        CREATE TABLE IF NOT EXISTS ext_bookmark_folders (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            name       TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        -- ブックマーク (フォルダ×動画hash)
        CREATE TABLE IF NOT EXISTS ext_bookmarks (
            folder_id  INTEGER,
            hash       TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (folder_id, hash)
        );

        -- 関連動画の事前計算キャッシュ (src_hash ごとに上位 N 件の rel_hash を保持)
        -- rel_hash が NULL の行は「計算済みだが該当なし」のマーカー。
        CREATE TABLE IF NOT EXISTS ext_related (
            src_hash    TEXT,
            rank        INTEGER,
            rel_hash    TEXT,
            score       REAL,
            computed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (src_hash, rank)
        );
        CREATE INDEX IF NOT EXISTS idx_ext_related_rel ON ext_related(rel_hash);
    `);

    // 全ライブラリ共通の表。追加ライブラリでは既定ライブラリの表を使う (→ library.js)
    const S = library.sharedSchema();
    db.exec(`
        -- メーカー一覧ページ用のメーカー情報 (メーカー名をキーに保存)
        CREATE TABLE IF NOT EXISTS ${S}ext_makers (
            name       TEXT PRIMARY KEY COLLATE NOCASE,
            furigana   TEXT,                  -- 読み仮名
            catch_copy TEXT,                  -- キャッチコピー
            list_url   TEXT,                  -- FANZA リストページURL
            site_url   TEXT,                  -- 公式サイトURL
            image      BLOB,
            image_view TEXT,                  -- アニメーション画像の表示範囲 (JSON {x,y,w,h})。変換した画像は NULL
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        -- 出演者マスタ
        CREATE TABLE IF NOT EXISTS ${S}ext_performers (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            name       TEXT UNIQUE COLLATE NOCASE,
            furigana   TEXT,
            birthday   TEXT,                  -- YYYY-MM-DD
            height     TEXT,
            weight     TEXT,
            bust       TEXT,
            cup        TEXT,
            waist      TEXT,
            hip        TEXT,
            blood_type TEXT,
            aliases    TEXT,                  -- 別名 (改行区切り)
            rating     INTEGER DEFAULT 0,
            tags       TEXT,                  -- 出演者タグ (改行区切り)
            urls       TEXT,                  -- 関連URL (v3.13.0。改行区切り。http/https だけ)
            image      BLOB,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
    `);

    // v2.0.1 で足した列 (それより前に作られた表には無い)
    const makerCols = db.prepare(`PRAGMA ${S}table_info(ext_makers)`).all().map(c => c.name);
    ['site_url TEXT', 'image_view TEXT'].forEach(def => {
        if (!makerCols.includes(def.split(' ')[0])) db.exec(`ALTER TABLE ${S}ext_makers ADD COLUMN ${def}`);
    });

    // v3.13.0 で足した列: 作品紹介 (ライブラリごと) と出演者の関連URL (共通)
    const addCol = (schema, table, def) => {
        const cols = db.prepare(`PRAGMA ${schema}table_info(${table})`).all().map(c => c.name);
        if (!cols.includes(def.split(' ')[0])) db.exec(`ALTER TABLE ${schema}${table} ADD COLUMN ${def}`);
    };
    addCol('', 'ext_video_meta', 'summary TEXT');
    addCol(S, 'ext_performers', 'urls TEXT');
    addCol('', 'ext_video_meta', 'url TEXT');   // v3.15.0: 作品のページの URL
    // 親作品にまとめた動画 (routes/works.js): 子の品番・親での何番目か・まとめる前の値
    addCol('', 'ext_video_meta', 'child_no TEXT');
    addCol('', 'ext_video_meta', 'part_no INTEGER');
    addCol('', 'ext_video_meta', 'child_prev TEXT');
    addCol(S, 'ext_performers', 'fav INTEGER DEFAULT 0');   // v3.26.0: 出演者のお気に入り (0/1。全ライブラリ共通)

    initialized = true;
    console.log('[LadyTube] スキーマを初期化しました');
}

// --- 汎用ヘルパ ---
function splitList(text) {
    return text ? String(text).split('\n').map(s => s.trim()).filter(s => s.length > 0) : [];
}
function joinList(arr) {
    if (!Array.isArray(arr)) return null;
    const cleaned = arr.map(s => String(s).trim()).filter(s => s.length > 0);
    return cleaned.length > 0 ? cleaned.join('\n') : null;
}
function getSetting(key, def = null) {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    if (!row) return def;
    try { return JSON.parse(row.value); } catch (e) { return def; }
}
function setSetting(key, value) {
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, JSON.stringify(value));
}
function hashOfVideo(id) {
    const row = db.prepare('SELECT hash FROM files WHERE id = ?').get(id);
    return row ? row.hash : null;
}
// 動画 (hash) のタグに add を足す。あるものは足さず、外しもしない (一括のタグ追加 bulk.tags・シリーズからの自動付与 seriestags.js で共用)。
// 本家 metadata.tags の保存形式 (前後を改行で囲む)。足したタグの配列を返す (metadata の行が無いとき・全部あるときは空)
function addTags(hash, add) {
    const row = db.prepare('SELECT tags FROM metadata WHERE hash = ?').get(hash);
    if (!row) return [];
    const cur = splitList(row.tags);
    const added = [...new Set(add)].filter(t => t && !cur.includes(t));
    if (added.length) db.prepare('UPDATE metadata SET tags = ? WHERE hash = ?').run('\n' + cur.concat(added).join('\n') + '\n', hash);
    return added;
}

// 動画 (hash) のジャンルに add を足す (filemarks.js)。あるものは足さず、外しもしない (ASCII の大文字小文字は区別しない)。足したジャンルを返す。
// ジャンルは ext_video_meta.genres (改行区切り。タグと違って前後に改行は付けない)。スキャンしたばかりで行が無い動画には行を作る
function addGenres(hash, add) {
    const row = db.prepare('SELECT genres FROM ext_video_meta WHERE hash = ?').get(hash);
    const cur = splitList(row && row.genres);
    const lower = (s) => s.replace(/[A-Z]/g, c => c.toLowerCase());
    const have = new Set(cur.map(lower));
    const added = [];
    add.forEach(g => { if (g && !have.has(lower(g))) { have.add(lower(g)); added.push(g); } });
    if (added.length) {
        db.prepare(`INSERT INTO ext_video_meta (hash, genres, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(hash) DO UPDATE SET genres = excluded.genres, updated_at = CURRENT_TIMESTAMP`).run(hash, joinList(cur.concat(added)));
    }
    return added;
}

// 画像バッファ先頭のマジックバイトから Content-Type を判定 (PNG/JPEG/GIF 以外は webp とみなす)
function imageContentType(buf) {
    if (buf[0] === 0x89) return 'image/png';
    if (buf[0] === 0xFF && buf[1] === 0xD8) return 'image/jpeg';
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
    return 'image/webp';
}

// カバー/サムネとして扱う画像拡張子 (フォルダ内の同名画像探索・削除で共用)
const IMG_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.avif'];

// 検索ソートキー -> SQL ORDER BY 句 (拡張検索 search.js / 全文検索 fullsearch.js で共用)
const SORT_MAP = {
    'updated_desc': 'f.updated_at DESC',
    'updated_asc': 'f.updated_at ASC',
    'name_asc': 'ext_namekey(f.filename) ASC',
    'duration_desc': 'm.duration DESC',
    'created_desc': 'm.created_at DESC',
    'history_desc': 'm.last_played_at DESC',
    'play_count_desc': 'm.play_count DESC',
    'ext_rating_desc': 'IFNULL(e.rating,0) DESC, f.updated_at DESC',
    'ext_rating_asc': 'IFNULL(e.rating,0) ASC, f.updated_at DESC',
    'ext_screenshots_desc': '(SELECT COUNT(*) FROM screenshots s WHERE s.hash = f.hash) DESC, f.updated_at DESC',
    'ext_screenshots_asc': '(SELECT COUNT(*) FROM screenshots s WHERE s.hash = f.hash) ASC, f.updated_at DESC',
    'ext_displayname_asc': "ext_namekey(COALESCE(NULLIF(e.display_name,''), f.filename)) ASC",
    'ext_displayname_desc': "ext_namekey(COALESCE(NULLIF(e.display_name,''), f.filename)) DESC",
    // 同じ品番のパートを最後に再生した順 (ホームの「次のパート」の行。v3.8.0)。並び替えの行には出さない
    'ext_partplayed_desc': "(SELECT MAX(m2.last_played_at) FROM ext_video_meta e2 JOIN files f2 ON f2.hash = e2.hash JOIN metadata m2 ON m2.hash = f2.hash WHERE e2.model_no = NULLIF(e.model_no,'') COLLATE NOCASE) DESC, f.updated_at DESC",
};

// 画像変換用 sharp (未インストールでも動作: null のときは変換をスキップ)
let sharp = null;
try { sharp = require('sharp'); } catch (e) { /* 変換なしでも動作 */ }

module.exports = { db, initSchema, splitList, joinList, getSetting, setSetting, hashOfVideo, addTags, addGenres, imageContentType, IMG_EXTS, SORT_MAP, sharp };
