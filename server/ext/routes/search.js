// =============================================================
// 検索 ルート
// 本体の一覧 /api/videos と件数 /api/videos/count は、ここの videos / count で返す
// (本体 server/services/videoService.js の getVideos / getVideoCount から呼ぶ)。
// 検索語は @ で始まる項目トークンと本家互換のキーワード (fullsearch.js の keywordWhere)、
// ほかに path (フォルダ絞り込み)・sort (拡張のソートを含む)・group=1 (品番でまとめる) を扱う。
// 戻り値の形は本体と同じで、一覧は { videos }、件数は { totalCount }。
// =============================================================
const { db, splitList, SORT_MAP } = require('../db');
const { keywordWhere, orderByFor, pathWhere, sortWhere } = require('./fullsearch');

const VIDEO_FIELDS = `
    f.id, f.path, f.filename, f.size,
    m.hash, m.duration,
    (m.thumbnail IS NOT NULL) AS has_thumbnail,
    LENGTH(m.thumbnail) AS thumbnail_size,
    m.tags, m.use_transcode, m.display_name, m.last_pos,
    e.display_name AS ext_display_name,
    e.rating AS ext_rating,
    e.maker AS ext_maker, e.series AS ext_series,
    e.genres AS ext_genres, e.directors AS ext_directors, e.performers AS ext_performers
`;

// 検索画面のカードに出す項目 (client/src/components/ExtCardParts.jsx) を画面で使う形にする。
// ジャンル・監督は配列、出演者は [{id, name}] (出演者マスタに無い id は出さない)。名前はまとめて1回で引く
function withCardFields(videos) {
    const idsOf = (s) => splitList(s).map(x => parseInt(x, 10)).filter(n => !isNaN(n));
    const all = [...new Set(videos.flatMap(v => idsOf(v.ext_performers)))];
    const names = new Map();
    if (all.length) {
        db.prepare(`SELECT id, name FROM ext_performers WHERE id IN (${all.map(() => '?').join(',')})`)
            .all(...all).forEach(p => names.set(p.id, p.name));
    }
    videos.forEach(v => {
        v.ext_genres = splitList(v.ext_genres);
        v.ext_directors = splitList(v.ext_directors);
        v.ext_performers = idsOf(v.ext_performers).map(id => ({ id, name: names.get(id) || '' })).filter(p => p.name);
    });
    return videos;
}

// 検索文字列を「項目トークン」と「キーワード」に分ける。
//   '@maker:"X" rating:>=4 温泉' -> tokens=[maker,rating] keyword='温泉'
// '@' で始まらないものは本家と同じキーワード検索なので、項目トークンとしては解釈しない
// (例: "http://x" の "http:" をフィールド名と読み違えないため)。
function splitQuery(q) {
    const s = String(q == null ? '' : q).trim();
    if (!s) return { tokens: [], keyword: '' };
    if (!s.startsWith('@')) return { tokens: [], keyword: s };

    const body = s.slice(1);
    const tokens = [];
    // field:"quoted value"  または field:value。引用の中の \" と \\ は " と \ (client/src/utils/formatters.js の searchToken)
    const re = /(\w+)\s*:\s*("((?:[^"\\]|\\.)*)"|[^\s]+)/g;
    let match, last = 0, rest = '';
    while ((match = re.exec(body)) !== null) {
        rest += body.slice(last, match.index);
        last = match.index + match[0].length;
        const field = match[1].toLowerCase();
        const value = match[3] !== undefined ? match[3].replace(/\\(.)/g, '$1') : match[2];
        tokens.push({ field, value });
    }
    rest += body.slice(last);
    return { tokens, keyword: rest.trim() };
}

// 検索文字列から WHERE 条件一式を作る (項目トークン AND キーワード AND フォルダ)
// query は req.query 相当 (path / sort も見る)。文字列を渡したときは検索語だけとして扱う。
function conditionsFor(query) {
    const opts = (query && typeof query === 'object') ? query : { q: query };
    const { tokens, keyword } = splitQuery(opts.q);
    const { where, params } = buildConditions(tokens);
    if (keyword) {
        const kw = keywordWhere(keyword);   // 書式が不正なら badRequest 付きで throw
        if (kw.sql) { where.push('(' + kw.sql + ')'); params.push(...kw.params); }
    }
    const pw = pathWhere(opts.path);
    if (pw.sql) { where.push(pw.sql); params.push(...pw.params); }
    const sw = sortWhere(opts.sort);
    if (sw) where.push(sw);
    return { where, params };
}

// 値が none のとき「未設定」で引く列 (@maker:none など)。改行区切りの複数値は改行と空白だけなら未設定。
// 値が any なら逆に「設定あり」(v3.11.0。@model:any maker:none = 動画情報が未取得)。url は none と any だけ (v3.15.1。値では引かない)
const NONE_COLUMN = {
    maker: 'e.maker', series: 'e.series', label: 'e.label', model: 'e.model_no', release: 'e.release_date',
    director: 'e.directors', genre: 'e.genres', performer: 'e.performers', tag: 'm.tags', url: 'e.url',
};
const noneSql = (col) => `TRIM(IFNULL(${col},''), char(10,13,32)) = ''`;

// 視聴途中 = 60秒以上見て、終わりの1割より前で止めた動画 (@play:partial)。未再生は再生回数0 (@play:unwatched)
const partialOf = (a) => `(${a}.last_pos >= 60 AND ${a}.duration > 0 AND ${a}.last_pos < ${a}.duration * 0.9)`;
// 次のパート (@play:next。v3.8.0) = 未再生で、同じ品番のファイル名の自然順で1つ前のパートを見終えた (再生済みで視聴途中でない) 動画。
// 品番ごとの並びは1回だけ数える (相関のない副問い合わせ)。並びの区切りは「品番でまとめる」の GROUP_KEY と同じく大文字小文字を区別しない
const NEXT_PART_SQL = `f.id IN (
    SELECT id FROM (
        SELECT f2.id AS id, IFNULL(m2.play_count,0) AS pc,
               LAG(IFNULL(m2.play_count,0) > 0 AND NOT IFNULL(${partialOf('m2')}, 0)) OVER (PARTITION BY UPPER(e2.model_no) ORDER BY ext_partno(f2.filename, e2.model_no, e2.child_no, e2.part_no), ext_namekey(f2.filename), f2.id) AS prev_done
        FROM files f2 JOIN metadata m2 ON f2.hash = m2.hash JOIN ext_video_meta e2 ON e2.hash = f2.hash
        WHERE IFNULL(e2.model_no,'') <> ''
    ) WHERE pc = 0 AND prev_done = 1)`;
const PLAY_SQL = {
    unwatched: 'IFNULL(m.play_count,0) = 0',
    partial: partialOf('m'),
    next: NEXT_PART_SQL,
};

function buildConditions(tokens) {
    const where = [];
    const params = [];
    for (const { field, value } of tokens) {
        if (value === 'none' && NONE_COLUMN[field]) { where.push(noneSql(NONE_COLUMN[field])); continue; }
        if (value === 'any' && NONE_COLUMN[field]) { where.push('NOT (' + noneSql(NONE_COLUMN[field]) + ')'); continue; }
        switch (field) {
            case 'play': where.push(PLAY_SQL[value] || '1 = 0'); break;
            case 'maker': where.push('e.maker = ? COLLATE NOCASE'); params.push(value); break;
            case 'series': where.push('e.series = ? COLLATE NOCASE'); params.push(value); break;
            case 'label': where.push('e.label = ? COLLATE NOCASE'); params.push(value); break;
            case 'model': where.push('(e.model_no = ? COLLATE NOCASE OR e.child_no = ? COLLATE NOCASE)'); params.push(value, value); break;   // 親作品にまとめた動画は、親と子のどちらの品番でも
            case 'director':
                where.push("('\n' || IFNULL(e.directors,'') || '\n') LIKE ? COLLATE NOCASE");
                params.push(`%\n${value}\n%`); break;
            case 'genre':
                where.push("('\n' || IFNULL(e.genres,'') || '\n') LIKE ? COLLATE NOCASE");
                params.push(`%\n${value}\n%`); break;
            case 'performer':
                where.push("('\n' || IFNULL(e.performers,'') || '\n') LIKE ?");
                params.push(`%\n${value}\n%`); break;
            case 'tag':
                where.push("IFNULL(m.tags,'') LIKE ?");
                params.push(`%\n${value}\n%`); break;
            case 'rating': {
                const mm = /^(>=|<=|>|<|=)?\s*(\d)/.exec(value);
                if (mm) {
                    const op = mm[1] || '=';
                    where.push(`IFNULL(e.rating,0) ${op} ?`);
                    params.push(parseInt(mm[2], 10));
                }
                break;
            }
            // 再生時間 (分。v3.13.0)。絞り込みのスライダー (ExtFacets.jsx) は ">=下限" と "<=上限"。長さがわからない動画は 0 分として数える
            case 'duration': {
                const mm = /^(>=|<=|>|<|=)?\s*(\d+)/.exec(value);
                if (mm) {
                    where.push(`IFNULL(m.duration,0) ${mm[1] || '='} ?`);
                    params.push(parseInt(mm[2], 10) * 60);
                }
                break;
            }
            case 'releasemonth': // YYYY-MM
                where.push("substr(IFNULL(e.release_date,''),1,7) = ?");
                params.push(value);
                break;
            case 'releaseyear': // YYYY
                where.push("substr(IFNULL(e.release_date,''),1,4) = ?");
                params.push(value);
                break;
            case 'release': // YYYY-MM-DD (none は上で扱う)
                where.push('e.release_date = ?');
                params.push(value);
                break;
            case 'bookmark': {
                // ブックマークフォルダ名で指定する(同名のフォルダがあれば両方が対象)。
                // 名前に一致しなければ旧形式のフォルダIDとしても解釈する(古いリンクを壊さないため)。
                const ids = db.prepare('SELECT id FROM ext_bookmark_folders WHERE name = ? COLLATE NOCASE').all(value).map(r => r.id);
                if (!ids.length) { const n = parseInt(value, 10); if (Number.isInteger(n)) ids.push(n); }
                if (!ids.length) { where.push('1 = 0'); break; }   // 該当なしは0件
                where.push(`f.hash IN (SELECT hash FROM ext_bookmarks WHERE folder_id IN (${ids.map(() => '?').join(',')}))`);
                ids.forEach(i => params.push(i));
                break;
            }
            case 'fav':
                // お気に入りの出演者が出ている動画 (v3.26.0。値は any だけ)。出演者の表は全ライブラリ共通 (追加ライブラリでは shared)
                where.push(value === 'any'
                    ? "EXISTS (SELECT 1 FROM ext_performers fp WHERE fp.fav = 1 AND ('\n' || IFNULL(e.performers,'') || '\n') LIKE '%\n' || fp.id || '\n%')"
                    : '1 = 0');
                break;
            // --- 除外 (含まない) 検索 ---
            case 'notmaker': where.push("IFNULL(e.maker,'') != ? COLLATE NOCASE"); params.push(value); break;
            case 'notseries': where.push("IFNULL(e.series,'') != ? COLLATE NOCASE"); params.push(value); break;
            case 'notlabel': where.push("IFNULL(e.label,'') != ? COLLATE NOCASE"); params.push(value); break;
            case 'notdirector':
                where.push("('\n' || IFNULL(e.directors,'') || '\n') NOT LIKE ? COLLATE NOCASE");
                params.push(`%\n${value}\n%`); break;
            case 'notgenre':
                where.push("('\n' || IFNULL(e.genres,'') || '\n') NOT LIKE ? COLLATE NOCASE");
                params.push(`%\n${value}\n%`); break;
            case 'notperformer':
                where.push("('\n' || IFNULL(e.performers,'') || '\n') NOT LIKE ?");
                params.push(`%\n${value}\n%`); break;
            default: break;
        }
    }
    return { where, params };
}

// 「品番でまとめる」のまとめ単位。品番が空の動画は1本ずつ (id で別々にする)。
const GROUP_KEY = "CASE WHEN IFNULL(e.model_no,'') = '' THEN 'i' || f.id ELSE 'm' || UPPER(e.model_no) END";

// 同じ品番の中の順番 (親作品にまとめた動画は入力した番号。無ければファイル名の _N)。このあとにファイル名の自然順
const PART_NO = 'ext_partno(f.filename, e.model_no, e.child_no, e.part_no)';

const BASE = `
    FROM files f
    JOIN metadata m ON f.hash = m.hash
    LEFT JOIN ext_video_meta e ON e.hash = f.hash
`;

// 同じ品番の動画を1件にまとめた一覧。検索に合った動画だけでまとめる。
//  並び: グループ内で今のソート順の一番前に来る動画の位置 (新しい順なら一番新しい動画)
//  代表: ファイル名の自然順で先頭 (_1 など)。ext_group_ids はメンバーの id をその順に並べたもの
function groupedVideos(whereSql, params, orderBy, extraParams, limit, offset) {
    // ORDER BY の乱数シード(extraParams)は hits の SELECT 句にあるので WHERE の値より前に渡す
    return db.prepare(`
        WITH hits AS (
            SELECT f.id AS id, ${GROUP_KEY} AS gk, ${PART_NO} AS pn, ext_namekey(f.filename) AS nk,
                   ROW_NUMBER() OVER (ORDER BY ${orderBy}, f.id) AS ord
            ${BASE}${whereSql}
        ), g AS (
            SELECT id, gk, MIN(ord) OVER w AS gord, COUNT(*) OVER w AS gcount,
                   ROW_NUMBER() OVER (PARTITION BY gk ORDER BY pn, nk, id) AS rn
            FROM hits WINDOW w AS (PARTITION BY gk)
        )
        SELECT ${VIDEO_FIELDS}, g.gcount AS ext_group_count,
               CASE WHEN g.gcount > 1 THEN (SELECT GROUP_CONCAT(g2.id ORDER BY g2.rn) FROM g g2 WHERE g2.gk = g.gk) END AS ext_group_ids
        FROM g
        JOIN files f ON f.id = g.id
        JOIN metadata m ON f.hash = m.hash
        LEFT JOIN ext_video_meta e ON e.hash = f.hash
        WHERE g.rn = 1
        ORDER BY g.gord
        LIMIT ? OFFSET ?
    `).all(...extraParams, ...params, limit, offset);
}

// 本体と同じく、一覧と件数は別々に返す (一覧を先に出し、件数は後から取る作り)
function respond(req, res, countOnly) {
    try {
        const query = req.query;
        const { where, params } = conditionsFor(query);
        const whereSql = where.length ? ' WHERE ' + where.join(' AND ') : '';
        const grouped = query.group === '1';

        if (countOnly) {
            const total = db.prepare(`SELECT ${grouped ? `COUNT(DISTINCT ${GROUP_KEY})` : 'COUNT(*)'} AS total ${BASE}${whereSql}`).get(...params).total;
            return res.json({ totalCount: total });
        }

        const limit = Math.max(1, parseInt(query.perPage, 10) || 20);
        const offset = (Math.max(1, parseInt(query.page, 10) || 1) - 1) * limit;
        const { orderBy, extraParams } = orderByFor(query.sort, query.seed);
        const videos = grouped
            ? groupedVideos(whereSql, params, orderBy, extraParams, limit, offset)
            : db.prepare(`
                SELECT ${VIDEO_FIELDS}
                ${BASE}${whereSql}
                ORDER BY ${orderBy}
                LIMIT ? OFFSET ?
            `).all(...params, ...extraParams, limit, offset);
        const list = withCardFields(videos);
        // まとめたカードの名前はパート番号を外す (「…vol.5_1.mp4」→「…vol.5.mp4」、表示動画名「…_1」→「…」)。
        // v3.2.1 までは拡張のクライアント (core.js の fetch フック) が外していた
        if (grouped) list.forEach(v => {
            if (!(v.ext_group_count > 1)) return;
            v.filename = String(v.filename).replace(/_\d+(?:_(?!\d)[^\s.\\/]*)?(\.[^.\\/]+)?$/, '$1');   // パート番号の後ろの文字列 (_1_compressed) も外す
            if (v.ext_display_name) v.ext_display_name = String(v.ext_display_name).replace(/_\d+$/, '');
        });
        res.json({ videos: list });
    } catch (e) {
        if (e.badRequest) return res.status(400).json({ error: e.message });
        console.error('[ext search]', e);
        res.status(500).json({ error: countOnly ? '動画数取得に失敗しました' : '検索に失敗しました' });
    }
}
exports.videos = (req, res) => respond(req, res, false);
exports.count = (req, res) => respond(req, res, true);

// GET /ext/api/search/queue?q=...&sort=...&seed=...&path=...&group=1   連続再生 (v3.17.0) の再生順
//  一覧 (/api/videos) と同じ条件・並びで、全件の id だけを返す。entries は1件 = 1枚のカード:
//  [カードの先頭の id, ...同じ品番のほかのパートの id] (group=1 のときだけ複数。ファイル名の自然順)
exports.queue = (req, res) => {
    try {
        const query = req.query;
        const { where, params } = conditionsFor(query);
        const whereSql = where.length ? ' WHERE ' + where.join(' AND ') : '';
        const { orderBy, extraParams } = orderByFor(query.sort, query.seed);
        const LIMIT = 20000;
        const entries = query.group === '1'
            ? groupedVideos(whereSql, params, orderBy, extraParams, LIMIT, 0)
                .map(v => (v.ext_group_ids ? String(v.ext_group_ids).split(',').map(Number) : [v.id]))
            : db.prepare(`SELECT f.id AS id ${BASE}${whereSql} ORDER BY ${orderBy} LIMIT ?`)
                .all(...params, ...extraParams, LIMIT).map(r => [r.id]);
        res.json({ entries });
    } catch (e) {
        if (e.badRequest) return res.status(400).json({ error: e.message });
        console.error('[ext search queue]', e);
        res.status(500).json({ error: '連続再生の一覧の取得に失敗しました' });
    }
};

// シリーズ別に集計 (シリーズ一覧用)
//  name: シリーズ名 / count: 動画(ファイル)本数 / avgRating: 評価平均(0は除外) / thumbId: サムネ用動画id
//  makers: そのシリーズの動画のメーカー (本数の多い順。シリーズ一覧の「メーカーでまとめる」と「複数のメーカーのみ」)
exports.seriesList = (req, res) => {
    try {
        const makers = new Map();
        db.prepare(`
            SELECT e.series AS name, TRIM(e.maker) AS maker, COUNT(f.id) AS n
            FROM ext_video_meta e
            JOIN files f ON f.hash = e.hash
            JOIN metadata m ON m.hash = f.hash
            WHERE e.series IS NOT NULL AND e.series != '' AND TRIM(IFNULL(e.maker, '')) != ''
            GROUP BY e.series, TRIM(e.maker)
            ORDER BY n DESC, maker
        `).all().forEach(r => { if (!makers.has(r.name)) makers.set(r.name, []); makers.get(r.name).push(r.maker); });
        const rows = db.prepare(`
            SELECT e.series AS name,
                   COUNT(f.id) AS count,
                   AVG(CASE WHEN e.rating > 0 THEN e.rating END) AS avg_rating,
                   MAX(CASE WHEN m.thumbnail IS NOT NULL THEN f.id END) AS thumb_id
            FROM ext_video_meta e
            JOIN files f ON f.hash = e.hash
            JOIN metadata m ON m.hash = f.hash
            WHERE e.series IS NOT NULL AND e.series != ''
            GROUP BY e.series
        `).all();

        const series = rows.map(r => ({
            name: r.name,
            count: r.count,
            avgRating: r.avg_rating != null ? Math.round(r.avg_rating * 10) / 10 : null,
            thumbId: r.thumb_id || null,
            makers: makers.get(r.name) || [],
        }));
        res.json(series);
    } catch (e) {
        console.error('[ext series]', e);
        res.status(500).json({ error: e.message });
    }
};

// GET /ext/api/calendar/days?kind=updated|release   カレンダー (本体の CalendarPage.jsx) の日ごとの本数
//  days: [['YYYY-MM-DD', 本数], ...] (古い順)。none: 公開日なしの本数 (release のときだけ)
//  更新日は本体の検索 (>YYYY/MM/DD <YYYY/MM/DD) と同じく files.updated_at の文字列の日付で数える
exports.calendarDays = (req, res) => {
    try {
        const release = req.query.kind === 'release';
        const col = release ? 'e.release_date' : 'f.updated_at';
        const days = db.prepare(`
            SELECT substr(${col}, 1, 10) AS d, COUNT(*) AS n ${BASE}
            WHERE ${col} GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'
            GROUP BY d ORDER BY d
        `).all().map(r => [r.d, r.n]);
        const none = release ? db.prepare(`SELECT COUNT(*) AS c ${BASE} WHERE ${noneSql(col)}`).get().c : 0;
        res.json({ days, none });
    } catch (e) {
        console.error('[ext calendar days]', e);
        res.status(500).json({ error: e.message });
    }
};

// 検索結果の絞り込み候補 (サイドメニュー用)
//   GET /ext/api/search/facets?q=...
//   今の検索条件に合う動画すべてを対象に、ジャンル/タグ/メーカー/出演者/シリーズを数える。
//   件数の多い順に並べ、そのまま検索トークンに使える値(value)と表示名(label)を返す。
//   出演者だけは検索が id 指定なので value=id / label=氏名 と分かれる。
exports.facets = (req, res) => {
    try {
        // 一覧と同じ母集団を数えるため、検索語だけでなく path / sort も同じに扱う
        const { where, params } = conditionsFor(req.query);
        const whereSql = where.length ? ' WHERE ' + where.join(' AND ') : '';

        const rows = db.prepare(`
            SELECT m.tags AS tags, e.genres AS genres, e.maker AS maker, e.series AS series, e.performers AS performers, e.url AS url,
                   ${GROUP_KEY} AS gk, ${PLAY_SQL.unwatched} AS unwatched, ${PLAY_SQL.partial} AS partial, ${PLAY_SQL.next} AS next
            ${BASE}${whereSql}
        `).all(...params);

        // 品番でまとめているときは、一覧のカードと同じく「まとめた件数」で数える
        const grouped = req.query.group === '1';
        const counts = { genre: new Map(), tag: new Map(), maker: new Map(), performer: new Map(), series: new Map(), play: new Map(), url: new Map() };
        const seen = new Set();
        // 値 none は「未設定」(検索の @xxx:none と同じ)
        const bump = (kind, v, gk) => {
            const s = String(v == null ? '' : v).trim() || 'none';
            if (grouped) { const k = kind + '\n' + s + '\n' + gk; if (seen.has(k)) return; seen.add(k); }
            counts[kind].set(s, (counts[kind].get(s) || 0) + 1);
        };
        const bumpList = (kind, s, gk) => { const vs = splitList(s); (vs.length ? vs : ['']).forEach(v => bump(kind, v, gk)); };
        rows.forEach(r => {
            bumpList('genre', r.genres, r.gk);
            bumpList('tag', r.tags, r.gk);
            bumpList('performer', r.performers, r.gk);
            bump('maker', r.maker, r.gk);
            bump('series', r.series, r.gk);
            if (r.unwatched) bump('play', 'unwatched', r.gk);
            if (r.partial) bump('play', 'partial', r.gk);
            if (r.next) bump('play', 'next', r.gk);
            bump('url', String(r.url || '').trim() ? 'any' : '', r.gk);   // URL は値ごとに違うので、未設定 (none) と設定あり (any) だけを数える
        });

        // 出演者は id で数えているので氏名を引く
        const names = new Map();
        const pids = [...counts.performer.keys()].map(v => parseInt(v, 10)).filter(n => !isNaN(n));
        if (pids.length) {
            db.prepare(`SELECT id, name FROM ext_performers WHERE id IN (${pids.map(() => '?').join(',')})`)
                .all(...pids).forEach(p => names.set(String(p.id), p.name));
        }

        // 未設定 (none) は件数に関係なく先頭に置く (画面は上位5件だけ出すので、埋もれないように)
        const list = (kind) => [...counts[kind]]
            .map(([value, count]) => ({ value, count, label: value === 'none' ? '未設定' : kind === 'performer' ? (names.get(value) || '') : value }))
            .filter(x => x.label)      // 出演者マスタから消えた id は出さない
            .sort((a, b) => ((b.value === 'none') - (a.value === 'none')) || (b.count - a.count) || String(a.label).localeCompare(String(b.label), 'ja'));
        const PLAY_LABEL = { unwatched: '未再生', partial: '視聴途中', next: '次のパート' };

        res.json({
            total: grouped ? new Set(rows.map(r => r.gk)).size : rows.length,
            play: ['unwatched', 'partial', 'next'].filter(v => counts.play.has(v)).map(v => ({ value: v, label: PLAY_LABEL[v], count: counts.play.get(v) })),
            genre: list('genre'),
            tag: list('tag'),
            maker: list('maker'),
            performer: list('performer'),
            series: list('series'),
            url: ['none', 'any'].filter(v => counts.url.has(v)).map(v => ({ value: v, label: v === 'none' ? '未設定' : '設定あり', count: counts.url.get(v) })),
        });
    } catch (e) {
        if (e.badRequest) return res.status(400).json({ error: e.message });
        console.error('[ext search facets]', e);
        res.status(500).json({ error: e.message });
    }
};

// 一覧の小さな表示 (品番グループの中身・動画ページ右側の一覧) に使う項目
const BRIEF_FIELDS = `
    f.id, f.filename, m.duration, m.last_pos,
    (m.thumbnail IS NOT NULL) AS has_thumbnail, LENGTH(m.thumbnail) AS thumbnail_size,
    e.display_name AS ext_display_name, e.rating AS ext_rating,
    e.release_date AS ext_release_date, e.model_no AS ext_model_no
`;

// GET /ext/api/videos/brief?ids=3,1,2   指定した id の動画を、指定した順で返す
exports.brief = (req, res) => {
    try {
        const ids = String(req.query.ids || '').split(',').map(s => parseInt(s, 10)).filter(n => Number.isInteger(n)).slice(0, 500);
        if (!ids.length) return res.json({ videos: [] });
        const rows = db.prepare(`SELECT ${BRIEF_FIELDS} ${BASE} WHERE f.id IN (${ids.map(() => '?').join(',')})`).all(...ids);
        const byId = new Map(rows.map(r => [r.id, r]));
        res.json({ videos: ids.map(id => byId.get(id)).filter(Boolean) });
    } catch (e) {
        console.error('[ext videos brief]', e);
        res.status(500).json({ error: e.message });
    }
};

// GET /ext/api/video/:id/siblings   動画ページ右側の「同じシリーズの動画」
//  parts: 同じ品番の動画 (ファイル名の自然順)
//  works: 同じシリーズの動画を品番でまとめたもの (公開日の古い順・公開日なしは最後)。group_count はまとめた本数
exports.siblings = (req, res) => {
    try {
        const cur = db.prepare(`SELECT f.id, e.model_no, e.series ${BASE} WHERE f.id = ?`).get(req.params.id);
        if (!cur) return res.status(404).json({ error: '動画が見つかりません' });
        const modelNo = String(cur.model_no || '').trim(), series = String(cur.series || '').trim();

        const parts = modelNo ? db.prepare(`
            SELECT ${BRIEF_FIELDS} ${BASE}
            WHERE e.model_no = ? COLLATE NOCASE
            ORDER BY ${PART_NO}, ext_namekey(f.filename), f.id
        `).all(modelNo) : [];

        const works = series ? db.prepare(`
            WITH s AS (
                SELECT f.id AS id, ${GROUP_KEY} AS gk, ${PART_NO} AS pn, ext_namekey(f.filename) AS nk,
                       NULLIF(e.release_date, '') AS rd
                ${BASE}
                WHERE e.series = ? COLLATE NOCASE
            ), g AS (
                SELECT id, COUNT(*) OVER w AS gcount, MIN(rd) OVER w AS grd,
                       ROW_NUMBER() OVER (PARTITION BY gk ORDER BY pn, nk, id) AS rn
                FROM s WINDOW w AS (PARTITION BY gk)
            )
            SELECT ${BRIEF_FIELDS}, g.gcount AS group_count
            FROM g JOIN files f ON f.id = g.id
            JOIN metadata m ON f.hash = m.hash
            LEFT JOIN ext_video_meta e ON e.hash = f.hash
            WHERE g.rn = 1
            ORDER BY g.grd IS NULL, g.grd, ext_namekey(f.filename)
        `).all(series) : [];

        res.json({ modelNo, series, parts, works });
    } catch (e) {
        console.error('[ext video siblings]', e);
        res.status(500).json({ error: e.message });
    }
};
