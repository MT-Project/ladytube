export function formatDuration(seconds) {
    if (!seconds) return "---";
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    if (h > 0) {
        return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m}:${s.toString().padStart(2, '0')}`;
}

export function formatDate(dateStr) {
    if (!dateStr) return '';
    try {
        const dateToFormat = dateStr.includes('Z') || dateStr.includes('+') ? dateStr : dateStr + 'Z';
        return new Date(dateToFormat).toLocaleDateString('ja-JP', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });
    } catch (e) { return ''; }
}

export function formatDateTime(dateStr) {
    if (!dateStr) return '';
    try {
        const dateToFormat = dateStr.includes('Z') || dateStr.includes('+') ? dateStr : dateStr + 'Z';
        return new Date(dateToFormat).toLocaleString('ja-JP', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch (e) { return ''; }
}

export function formatFileSize(bytes) {
    if (!bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}

export function getFolderPath(fullPath) {
    if (!fullPath) return '';
    const lastSlash = Math.max(fullPath.lastIndexOf('/'), fullPath.lastIndexOf('\\'));
    return lastSlash > 0 ? fullPath.substring(0, lastSlash) : fullPath;
}

export function getFolderName(path) {
    if (!path) return '';
    const lastSepIndex = Math.max(path.lastIndexOf('\\'), path.lastIndexOf('/'));
    if (lastSepIndex === -1) return '';
    const dir = path.substring(0, lastSepIndex);
    const dirLastSep = Math.max(dir.lastIndexOf('\\'), dir.lastIndexOf('/'));
    return dirLastSep === -1 ? dir : dir.substring(dirLastSep + 1);
}

export function removeExtension(filename) {
    if (!filename) return '';
    const lastDot = filename.lastIndexOf('.');
    if (lastDot === -1) return filename;
    return filename.substring(0, lastDot);
}

// LadyTube: 画面に出す動画名。表示動画名 (ext_display_name) があり、表示設定で使うときはファイル名の代わりに出す。
// 拡張子を表示する設定なら、表示動画名にも元のファイルの拡張子を付ける。
// (本家の表示名 display_name は、これまでどおり呼び出し側で後ろに足す)
export function videoName(video, showExtension, showDisplayName) {
    const filename = (video && video.filename) || '';
    const disp = showDisplayName && video && video.ext_display_name;
    if (!disp) return showExtension ? filename : removeExtension(filename);
    return showExtension ? disp + filename.slice(removeExtension(filename).length) : disp;
}

// LadyTube: 品番でまとめたカードの中の動画の id (サーバーが group=1 のときだけ ext_group_ids を返す)。まとめていなければその動画だけ
export function groupMemberIds(video) {
    return video.ext_group_ids ? String(video.ext_group_ids).split(',').map(Number).filter(n => n > 0) : [video.id];
}

// LadyTube: 検索の項目トークン field:"value" (前に '@' を付けて検索語にする)。値の " と \ は \ を前に付ける
// (server/ext/routes/search.js の splitQuery と ExtFacets.jsx の parseQuery が戻す)
// 動画ページの URL。t は開始位置の秒 (0 なら先頭から。付けなければ前回の続き。v3.25.0 のクイックビューの「最初から」と、スクリーンショットの位置)
export const watchPath = (id, t) => '/watch/' + id + (t === undefined || t === null ? '' : '?t=' + t);

export const searchToken = (field, value) => field + ':"' + String(value).replace(/[\\"]/g, '\\$&') + '"';

// LadyTube: 公開日 (拡張メタデータの release_date。'YYYY-MM-DD' を端末の日付として読む) を「2024/03/15」に
export function parseYmd(s) {
    const m = String(s || '').trim().replace(/[./]/g, '-').match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m) return null;
    const d = new Date(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10));
    return isNaN(d.getTime()) ? null : d;
}
export function formatYmd(s) {
    const d = parseYmd(s);
    if (!d) return s || '';
    return d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0');
}
// LadyTube: 公開日から今日までを「2年7ヶ月前」「今月」「発売前」の形に
export function formatYmAgo(s) {
    const d = parseYmd(s);
    if (!d) return '';
    const now = new Date();
    let y = now.getFullYear() - d.getFullYear();
    let m = now.getMonth() - d.getMonth();
    if (now.getDate() < d.getDate()) m--;
    if (m < 0) { y--; m += 12; }
    if (y < 0) return '発売前';
    if (y === 0) return (m <= 0 ? '今月' : m + 'ヶ月前');
    return y + '年' + (m > 0 ? m + 'ヶ月' : '') + '前';
}
// LadyTube: 誕生日から基準日 (公開日。無ければ今日) までの年齢を「24歳3ヶ月」の形に
export function formatAgeYm(birthday, ref) {
    const b = parseYmd(birthday);
    if (!b) return '';
    const r = parseYmd(ref) || new Date();
    let years = r.getFullYear() - b.getFullYear();
    let months = r.getMonth() - b.getMonth();
    if (r.getDate() < b.getDate()) months--;
    if (months < 0) { years--; months += 12; }
    if (years < 0) return '';
    return years + '歳' + months + 'ヶ月';
}
// LadyTube: 一覧のページの並び替えを localStorage から戻す (拡張の WL.sortRow と同じキー・同じ形 { sort, dir })。
// defs は [キー, 表示名, 既定の向き] の並び。保存が無いか、今は無いキーなら initial
export function storedSort(storeKey, defs, initial) {
    try {
        const saved = JSON.parse(localStorage.getItem(storeKey) || 'null');
        if (saved && defs.some(d => d[0] === saved.sort)) return { sort: saved.sort, dir: saved.dir === 'desc' ? 'desc' : 'asc' };
    } catch { /* 戻せなければ既定のまま */ }
    return initial;
}

// LadyTube: 一覧のページの表示 ('thumb' = サムネイル / 'names' = 名前のみ) を localStorage から戻す (保存は ExtListParts.jsx の ExtViewToggle)
export function storedView(storeKey) {
    try { return localStorage.getItem(storeKey) === 'names' ? 'names' : 'thumb'; } catch { return 'thumb'; }
}

// LadyTube: 検索画面と公開カレンダーの表示形式 (localStorage の viewMode。'grid-lg' がグリッド。キーと値は前のまま) と、サムネイルの大きさ。
// 小さいグリッド ('grid-sm') はグリッドにまとめたので、保存されていたらグリッドに直し、大きさを前と同じ 190px にする。
// 大きさは表示形式ごと・端末ごとに wlext_thumb_size_<grid|poster|list> に覚える (px。グリッドとポスターは1枚の最小の幅、リストはサムネイルの幅)
export const THUMB_SIZES = { grid: { min: 160, max: 480, def: 270 }, poster: { min: 140, max: 480, def: 190 }, list: { min: 120, max: 360, def: 180 } };
export const thumbKind = (viewMode) => (viewMode === 'grid-poster' ? 'poster' : viewMode === 'list' ? 'list' : 'grid');
export function storedViewMode() {
    try {
        const m = localStorage.getItem('viewMode') || 'grid-lg';
        if (m !== 'grid-sm') return m;
        localStorage.setItem('viewMode', 'grid-lg');
        if (localStorage.getItem('wlext_thumb_size_grid') === null) localStorage.setItem('wlext_thumb_size_grid', '190');
    } catch { /* 覚えられなくても既定で動く */ }
    return 'grid-lg';
}
export function storedThumbSize(kind) {
    const r = THUMB_SIZES[kind];
    try { const n = parseInt(localStorage.getItem('wlext_thumb_size_' + kind), 10); if (n >= r.min && n <= r.max) return n; } catch { /* 既定 */ }
    return r.def;
}
export function saveThumbSize(kind, n) {
    try { localStorage.setItem('wlext_thumb_size_' + kind, String(n)); } catch { /* 覚えられなくても動く */ }
}

// LadyTube: 画像が無いカード (タグ・メーカー) の既定の背景。名前から決めるので毎回同じ色 (v3.2.1 までは拡張の WL.colorFor)
export function colorFor(s) {
    let n = 0;
    s = String(s || '');
    for (let i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) >>> 0;
    return 'hsl(' + (n % 360) + ', 42%, 40%)';
}
