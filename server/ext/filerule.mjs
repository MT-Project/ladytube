// ファイル名のルール (v3.12.0)。`{品番} {タイトル}` のような書き方から、拡張子を除いたファイル名を作る。
// サーバー (server/ext/rename.js) と画面 (client/src/utils/fileRule.js。FANZA の確認画面の「今 → 新」) で同じものを使う。
//  ・今のファイル名の末尾のパート番号 (_N) は、いつも最後に付ける (書き忘れてもパートどうしが同じ名前にならない)
//  ・タイトルは末尾の _N を外し、60文字で切る。出演者は3人まで、空白区切り。公開日は YYYY-MM-DD
//  ・使えない文字 (\ / : * ? " < > |) は全角に置き換え、全体は150文字で切る (パスが長いとほかのアプリで開けないことがある)
//  ・知らない {…} はそのまま残す (書き間違いが確認画面で見える)
//  ・{カスタムN} (N は 1〜99 の数字) は、ジャンルやタグに応じて足す文字 (表 ext_rename_marks。下の「カスタム」)。番号ごとに別の表を持つ。
//    当てはまるものが無ければ空で、そのとき隣の区切り (空白 _ - .) も消す。既定のルールには入れない
export const DEFAULT_RULE = '{品番} {タイトル}';
export const RULE_FIELDS = ['品番', 'タイトル', '出演者', 'メーカー', 'レーベル', 'シリーズ', '公開日'];

const TITLE_MAX = 60, STEM_MAX = 150, PERFORMERS_MAX = 3;
const FULL = { '\\': '＼', '/': '／', ':': '：', '*': '＊', '?': '？', '"': '＂', '<': '＜', '>': '＞', '|': '｜' };
const cut = (s, n) => Array.from(s).slice(0, n).join('');   // サロゲートペアを割らない

// ファイル名に使えない文字を全角に、制御文字を空白にし、空白をまとめ、先頭と末尾の空白と末尾の点を落とす
export function cleanStem(s) {
    return String(s == null ? '' : s)
        .replace(/[\\/:*?"<>|]/g, c => FULL[c])
        .replace(/[\u0000-\u001f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/[. ]+$/, '');
}

// 末尾のパート番号 (_N)。品番そのものが _N で終わる形 (無修正の日付形 010120_001 など) は品番の一部なので外さない。
// パート番号の後ろの文字列 (ABC-123_1_compressed の _compressed) と、パート番号の無い名前の末尾の _compressed も残す
export function partSuffix(stem, modelNo) {
    const s = String(stem || '');
    const m = /(_\d+)(_(?!\d)\S*)?$/.exec(s);
    if (!m) return (/_compressed$/i.exec(s) || [''])[0];
    const mn = String(modelNo || '').toLowerCase();
    if (!mn || !mn.endsWith(m[1].toLowerCase())) return m[0];
    // _N が品番の一部のとき、その後ろの文字列はタイトルなどかもしれないので、末尾の _compressed とその前の _N だけを残す
    const c = (/_compressed$/i.exec(s) || [''])[0];
    const p = (/_\d+$/.exec(s.slice(0, s.length - c.length)) || [''])[0];
    return (mn.endsWith(p.toLowerCase()) ? '' : p) + c;
}

// パート番号の後ろの文字列 (ABC-123_1_compressed → ABC-123_1) と、パート番号の無い名前の末尾の _compressed を外す。
// 品番を読むとき (modelno.js) と、名前を比べるときに使う
export const dropTail = (stem) => String(stem == null ? '' : stem).replace(/(_\d+)_(?!\d)\S*$/, '$1').replace(/_compressed$/i, '');

// ---- 親作品にまとめた動画 (server/ext/routes/works.js)。modelNo = 親の品番 / childNo = 子の品番 ----
// ファイル名の頭が no か (品番の後ろに英数字が続くものは別の品番)
const startsNo = (stem, no) => {
    const s = String(stem || '').trim().toLowerCase(), n = String(no || '').trim().toLowerCase();
    return !!n && s.startsWith(n) && !/^[a-z0-9]/.test(s.slice(n.length));
};
// ファイル名に使う品番。子の名前のファイルは子の品番、親の品番_N の名前のファイルは親の品番 (今の名前の形を変えない)。どちらでもなければ子の品番
export function nameNo(stem, modelNo, childNo) {
    if (!childNo) return modelNo;
    return !startsNo(stem, childNo) && startsNo(stem, modelNo) ? modelNo : childNo;
}
// 親での何番目か (並べる順)。入力した番号 → ファイル名の _N → 番号の無い子は最後 (PART_LAST)、ほかは 0 (先頭)
export const PART_LAST = 99999;
export function partNo(stem, modelNo, childNo, part) {
    if (part > 0) return Number(part);
    if (childNo && nameNo(stem, modelNo, childNo) === childNo) return PART_LAST;
    const m = /^_(\d+)/.exec(partSuffix(stem, modelNo));
    return m ? parseInt(m[1], 10) : 0;
}

// {カスタムN} の N (全角の数字も可)。それ以外の項目は null。
// {印} は、カスタムを作る前の名前で、カスタム1として読む (保存済みのルールの名前が {印} のまま残っていても、そのまま使えるように)
export function customNo(k) {
    const s = String(k).trim().normalize('NFKC');
    if (s === '印') return 1;
    const m = /^カスタム(\d+)$/.exec(s);
    return m ? parseInt(m[1], 10) : null;
}
// ルールの中で使っているカスタムの番号 (小さい順)
export const customsIn = (rule) => [...new Set([...String(rule || '').matchAll(/\{([^{}]+)\}/g)].map(m => customNo(m[1])).filter(n => n !== null))].sort((a, b) => a - b);

// rule: ルールの文字列 / v: { model_no, title, performers: [名前], maker, label, series, release_date, marks ({ カスタムの番号: 文字 }。marksOf の戻り) } / stem: 今の名前 (拡張子なし)
// markRows: カスタムの表 (今の名前の印を、パート番号の後ろの文字列と読み違えないよう外してからパート番号を取る)
// 戻りは新しい名前 (拡張子なし)。品番もタイトルも空などで何も残らなければ ''
export function ruleStem(rule, v, stem, markRows) {
    const val = (k) => {
        switch (k) {
            case '品番': return v.model_no;
            case 'タイトル': return cut(String(v.title || '').replace(/_\d+$/, '').trim(), TITLE_MAX);
            case '出演者': return (v.performers || []).slice(0, PERFORMERS_MAX).join(' ');
            case 'メーカー': return v.maker;
            case 'レーベル': return v.label;
            case 'シリーズ': return v.series;
            case '公開日': return String(v.release_date || '').slice(0, 10);
            default: { const n = customNo(k); return n === null ? null : ((v.marks || {})[n] || ''); }
        }
    };
    // 偶数番目が書いてある文字、奇数番目が {…}。値が空のカスタムは、隣の区切り (空白 _ - .) ごと消す
    // ({品番}_{カスタム2} が、空のときに ABC-123_ (パート番号が付くと ABC-123__2) にならないように。ここまでに何か出ていれば直前の、何も出ていなければ直後の区切り)
    const toks = String(rule || DEFAULT_RULE).split(/(\{[^{}]+\})/).map((p, i) => {
        if (i % 2 === 0) return { s: p };
        const k = p.slice(1, -1).trim(), x = val(k);
        return x == null ? { s: p } : { s: String(x), drop: customNo(k) !== null && !x };
    });
    toks.forEach((t, i) => {
        if (!t.drop) return;
        if (toks.slice(0, i).some(x => x.s.trim())) toks[i - 1].s = toks[i - 1].s.replace(/[\s_\-.]+$/, '');
        else toks[i + 1].s = toks[i + 1].s.replace(/^[\s_\-.]+/, '');
    });
    const body = cleanStem(cut(cleanStem(toks.map(t => t.s).join('')), STEM_MAX));
    if (!body) return '';
    // 今の名前が新しい名前で始まるときは、残りだけを見る (タイトルの中の _3_x をパート番号と読み違えて、変えるたびに名前が伸びないように)
    const plain = stripMarks(stem, markRows);
    const rest = [plain, String(stem || '')].filter(s => s.startsWith(body)).map(s => s.slice(body.length)).find(r => !r || r[0] === '_');
    return body + partSuffix(rest ?? plain, v.model_no);
}

// ---- カスタム (v3.22.0。画面の名前。内部の名前 (marks・filemarks・ext_rename_marks) は最初の「印」のまま) ----
// 表 rows = [{ no, kind: 'genre' | 'tag', value, mark }]。「ジャンル (かタグ) が value なら、名前に mark を足す」。no はカスタムの番号 (1〜99)。
//  ・順方向: ルールの {カスタムN} に、番号が N で当てはまった行の mark を表の順につなげて入れる (marksOf。同じ文字は1回)。番号ごとに別の表
//  ・逆方向: 名前に mark があれば、同じ表でジャンルやタグを足す (server/ext/filemarks.js の applyTo)。番号は見ず、全行を使う。
//    品番を読むときは mark を外す (stripMarks。modelno.js)
//  ・ジャンルとタグの照合は、検索と同じく ASCII の大文字小文字を区別しない
const MARK_MAX = 20, MARK_ROWS = 100, CUSTOM_MAX = 99;
const fold = (s) => String(s == null ? '' : s).replace(/[A-Z]/g, c => c.toLowerCase());   // ASCII だけなので文字数が変わらない (下の markAt が位置を使う)

// カスタムの文字として使えない理由 (使えれば null)。使えない形:
//  ・空白と名前に使えない文字を含む / 文字か数字で始まる (RM のような素の語は、名前の中の語に当たって逆引きを誤る) /
//  ・_数字 で終わる (次に名前を作るとき、パート番号と読み違える) / 点で終わる (cleanStem が落とす)
export function markError(mark) {
    const s = String(mark == null ? '' : mark);
    if (!s) return 'カスタムの文字が空です';
    if (Array.from(s).length > MARK_MAX) return 'カスタムの文字は' + MARK_MAX + '文字までです: ' + s;
    if (/[\\/:*?"<>|\u0000-\u001f\s]/.test(s)) return 'カスタムの文字に使えない文字（空白と \\ / : * ? " < > |）が入っています: ' + s;
    if (/^[\p{L}\p{N}]/u.test(s)) return 'カスタムの文字は記号で始めてください（_RM のように）: ' + s;
    if (/_\d+$/.test(s)) return 'カスタムの文字の末尾を _数字 にすると、パート番号と区別できません: ' + s;
    if (s.endsWith('.')) return 'カスタムの文字の末尾を点にすると、名前から落ちます: ' + s;
    return null;
}

// 行として使えない理由 (使えれば null): 番号が 1〜99 でない / 文字が使えない
export function rowError(r) {
    if (!(r.no >= 1 && r.no <= CUSTOM_MAX)) return 'カスタムの番号は 1〜' + CUSTOM_MAX + ' の数字で入れてください';
    return markError(r.mark);
}

// 表を整える: 値か文字が空の行・同じ条件 (番号と種類と値) の2行目以降を除き、MARK_ROWS 行まで。番号の小さい順 (同じ番号の中は元の順) に並べる。
// 番号が無い行 (カスタムを作る前の保存) は 1。数字でない番号は 0 にして残す (使えるかは rowError で別に見る)
export function cleanMarks(rows) {
    const seen = new Set(), out = [];
    (Array.isArray(rows) ? rows : []).forEach(r => {
        if (!r || typeof r !== 'object') return;
        const no = r.no == null ? 1 : (parseInt(r.no, 10) || 0);
        const kind = r.kind === 'tag' ? 'tag' : 'genre';
        const value = String(r.value == null ? '' : r.value).trim().slice(0, 100);
        const mark = String(r.mark == null ? '' : r.mark).trim();
        const key = no + '\n' + kind + '\n' + fold(value);
        if (!value || !mark || seen.has(key)) return;
        seen.add(key);
        out.push({ no, kind, value, mark });
    });
    return out.slice(0, MARK_ROWS).sort((a, b) => a.no - b.no);
}

// ジャンルとタグ (配列) に当てはまる行の mark を、カスタムの番号ごとに、表の順につなげる。戻りは { 番号: 文字 } (当てはまらない番号は入らない)
export function marksOf(rows, genres, tags) {
    const g = new Set((genres || []).map(fold)), t = new Set((tags || []).map(fold)), by = {};
    (rows || []).forEach(r => {
        if (!(r.kind === 'tag' ? t : g).has(fold(r.value))) return;
        (by[r.no || 1] = by[r.no || 1] || new Set()).add(r.mark);
    });
    return Object.fromEntries(Object.entries(by).map(([n, s]) => [n, [...s].join('')]));
}

// 名前 (拡張子なし) の中の mark の位置 (無ければ -1)。印は記号で始まるので、左は見ない。
// 右は、印が英数字で終わるときだけ、次が英数字なら別の語として飛ばす (_C が _CD に当たらない)
const alnum = (c) => /[A-Za-z0-9]/.test(c || '');
function markAt(stem, mark) {
    const s = fold(stem), m = fold(mark);
    for (let i = s.indexOf(m); i >= 0; i = s.indexOf(m, i + 1)) {
        if (!(alnum(m[m.length - 1]) && alnum(s[i + m.length]))) return i;
    }
    return -1;
}
export const matchMarks = (stem, rows) => (rows || []).filter(r => markAt(stem, r.mark) >= 0);

// 名前から表の mark を外す (長い mark から。1つにつき最初の1か所)。品番をファイル名から読むときに使う
export function stripMarks(stem, rows) {
    let s = String(stem == null ? '' : stem);
    [...(rows || [])].sort((a, b) => b.mark.length - a.mark.length).forEach(r => {
        const i = markAt(s, r.mark);
        if (i >= 0) s = s.slice(0, i) + s.slice(i + r.mark.length);
    });
    return s;
}
