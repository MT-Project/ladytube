// filerule.mjs の自己チェック: node server/ext/filerule.check.mjs (v3.22.0)。
// 画面にも入る filerule.mjs の中には置かない (最初に読む JS が増えるため)。
import { cleanMarks, markError, rowError, marksOf, matchMarks, stripMarks, ruleStem, nameNo, partNo, PART_LAST, customNo, customsIn, partSuffix, dropTail } from './filerule.mjs';

const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((m || '') + ' ' + JSON.stringify(a) + ' !== ' + JSON.stringify(b)); };
// 番号 (カスタムN) ごとの表。1: _RM と _UC / 2: _C
const rows = cleanMarks([
    { no: 1, kind: 'genre', value: 'ジャンルA', mark: '_RM' }, { no: 2, kind: 'tag', value: 'タグA', mark: '_C' }, { no: 1, kind: 'genre', value: 'ジャンルB', mark: '_UC' }]);
eq(rows.length, 3);
eq(rows.map(r => r.no), [1, 1, 2], '番号の小さい順 (同じ番号の中は元の順)');
// 表を整える
eq(cleanMarks([{ kind: 'genre', value: ' ', mark: '_RM' }, { kind: 'genre', value: 'a', mark: '' }, null, 5]), [], '空の行は落とす');
eq(cleanMarks([{ kind: 'genre', value: 'ABC', mark: '_A' }, { kind: 'genre', value: 'abc', mark: '_B' }]).length, 1, '同じ番号の同じ条件は1行目だけ');
eq(cleanMarks([{ kind: 'tag', value: 'abc', mark: '_A' }, { kind: 'genre', value: 'abc', mark: '_B' }]).length, 2, '種類が違えば別の条件');
eq(cleanMarks([{ no: 1, kind: 'genre', value: 'abc', mark: '_A' }, { no: 2, kind: 'genre', value: 'abc', mark: '_B' }]).length, 2, '番号が違えば別の条件');
eq(cleanMarks([{ kind: 'genre', value: 'a', mark: '_A' }])[0].no, 1, '番号の無い行 (カスタムを作る前の保存) は 1');
eq(cleanMarks([{ no: '2', kind: 'genre', value: 'a', mark: '_A' }])[0].no, 2, '文字の番号も数字に');
// 使えない番号と文字
eq(rowError({ no: 1, mark: '_RM' }), null); eq(rowError({ no: 99, mark: '_RM' }), null);
[0, 100, -1, NaN].forEach(n => eq(typeof rowError({ no: n, mark: '_RM' }), 'string', '番号 ' + n));
eq(cleanMarks([{ no: 'x', kind: 'genre', value: 'a', mark: '_A' }])[0].no, 0, '数字でない番号は 0 で残す');
eq(typeof rowError(cleanMarks([{ no: 'x', kind: 'genre', value: 'a', mark: '_A' }])[0]), 'string', '0 は使えない');
eq(markError('_RM'), null); eq(markError('-UC'), null); eq(markError('[RM]'), null); eq(markError('_無'), null);
['', 'RM', '無', '_R M', '_R/M', '_RM_1', '_RM.', '_' + 'x'.repeat(20)].forEach(m => eq(typeof markError(m), 'string', 'markError ' + m));
// カスタムの文字を作る (番号ごと。表の順。同じ文字は1回。ジャンルとタグは別)
eq(marksOf(rows, ['ジャンルA', 'ジャンルB'], ['タグA']), { 1: '_RM_UC', 2: '_C' });
eq(marksOf(rows, ['ジャンルB'], []), { 1: '_UC' });
eq(marksOf(rows, [], ['ジャンルA']), {}, 'タグとジャンルは別');
eq(marksOf(rows, [], []), {});
eq(marksOf(cleanMarks([{ kind: 'genre', value: 'A', mark: '_X' }, { kind: 'tag', value: 'B', mark: '_X' }]), ['a'], ['b']), { 1: '_X' }, '同じ番号で同じ文字は1回');
eq(marksOf(cleanMarks([{ no: 1, kind: 'genre', value: 'A', mark: '_X' }, { no: 2, kind: 'genre', value: 'A', mark: '_X' }]), ['a'], []), { 1: '_X', 2: '_X' }, '番号が違えば別');
// 項目の名前
eq(customNo('カスタム1'), 1); eq(customNo(' カスタム12 '), 12); eq(customNo('カスタム１'), 1, '全角の数字'); eq(customNo('印'), 1, '{印} はカスタム1');
['カスタム', 'カスタム 1', 'カスタムA', '品番', 'Custom1'].forEach(k => eq(customNo(k), null, k));
eq(customsIn('{カスタム2} {品番}_{カスタム1} {カスタム2} {印}'), [1, 2]);
eq(customsIn('{品番} {タイトル}'), []);
// ルールの {カスタムN}
const v = { model_no: 'AARM-004', title: 'タイトル', marks: { 1: '_RM', 2: '-C' } };
eq(ruleStem('{品番}{カスタム1}', v, 'AARM-004_1'), 'AARM-004_RM_1');
eq(ruleStem('{品番}{カスタム1}{カスタム2}', v, 'AARM-004'), 'AARM-004_RM-C', '複数');
eq(ruleStem('{品番}{カスタム2}', v, 'AARM-004'), 'AARM-004-C', '番号ごとに別の文字');
eq(ruleStem('{品番}{カスタム１}', v, 'AARM-004'), 'AARM-004_RM', '全角の数字');
eq(ruleStem('{品番}{印}', v, 'AARM-004'), 'AARM-004_RM', '{印} は {カスタム1} と同じ (保存済みのルール)');
eq(ruleStem('{品番}{カスタム1}', { ...v, marks: {} }, 'AARM-004_1'), 'AARM-004_1');
eq(ruleStem('{品番}{カスタム3}', v, 'AARM-004'), 'AARM-004', '表の無い番号は空');
eq(ruleStem('{品番}{カスタム1}', { model_no: 'AARM-004' }, 'AARM-004'), 'AARM-004', 'marks が無くても {カスタムN} は残らない');
eq(ruleStem('{品番}{カスタム1} {タイトル}', v, 'AARM-004_2'), 'AARM-004_RM タイトル_2');
eq(ruleStem('{品番} {タイトル}', v, 'AARM-004'), 'AARM-004 タイトル', '{カスタムN} が無いルールは今まで通り');
eq(ruleStem('{品番}{カスタム}', v, 'AARM-004'), 'AARM-004{カスタム}', '番号の無い {カスタム} は知らない項目 (そのまま残す)');
// 空のカスタムは、隣の区切りごと消す
const none = { ...v, marks: {} }, only1 = { ...v, marks: { 1: '[UC]' } }, only2 = { ...v, marks: { 2: 'x' } };
const R = '{カスタム1} {品番}_{カスタム2}';
eq(ruleStem(R, none, 'AARM-004_2'), 'AARM-004_2', 'どちらも空: ABC-123_ にならず、パート番号が __ にならない');
eq(ruleStem(R, only1, 'AARM-004_2'), '[UC] AARM-004_2', '前だけ');
eq(ruleStem(R, only2, 'AARM-004_2'), 'AARM-004_x_2', '後ろだけ');
eq(ruleStem(R, { ...v, marks: { 1: '[UC]', 2: 'x' } }, 'AARM-004'), '[UC] AARM-004_x', '両方');
eq(ruleStem('{品番}_{カスタム1}_{タイトル}', none, 'AARM-004'), 'AARM-004_タイトル', '途中が空');
eq(ruleStem('{品番}_{カスタム1}_{タイトル}', only1, 'AARM-004'), 'AARM-004_[UC]_タイトル', '途中がある');
eq(ruleStem('{カスタム1}_{カスタム2}_{品番}', none, 'AARM-004'), 'AARM-004', '先頭が続けて空');
eq(ruleStem('{品番} {カスタム1} {カスタム2}', none, 'AARM-004'), 'AARM-004', '末尾が続けて空');
eq(ruleStem('{品番}-{カスタム1}', none, 'AARM-004'), 'AARM-004', 'ハイフンも');
eq(ruleStem('{タイトル}{カスタム1}', { ...none, title: 'A-' }, 'AARM-004'), 'A-', '消すのは書いてある区切りだけ。値の末尾は消さない');
eq(ruleStem('{品番}_{カスタム1}', { ...none, model_no: '' }, 'x'), '', '品番も空なら名前を作れない');
// 名前の中のカスタムの文字
eq(matchMarks('ABC-175_RM_13', rows).map(r => r.mark), ['_RM']);
eq(matchMarks('abc-175_rm_13', rows).map(r => r.mark), ['_RM'], '大文字小文字は区別しない');
eq(matchMarks('AARM-004_RM タイトル_1', rows).map(r => r.mark), ['_RM'], '名前の途中');
eq(matchMarks('AARM-004_RMタイトル', rows).map(r => r.mark), ['_RM'], '日本語が続いても');
eq(matchMarks('ABC-123_RM_C_UC', rows).map(r => r.mark), ['_RM', '_UC', '_C'], '番号は見ず、全行を使う (表の並びは番号順)');
eq(matchMarks('ABC-123_CD1', rows).map(r => r.mark), [], '_C は _CD に当たらない');
eq(matchMarks('ABC-123_RMX', rows).map(r => r.mark), [], '英数字が続けば別の語');
eq(matchMarks('ABC-123', rows).map(r => r.mark), []);
eq(matchMarks('ABC-123_CD1_C', rows).map(r => r.mark), ['_C'], '2つ目以降も探す');
// 名前からカスタムの文字を外す
eq(stripMarks('ABC-175_RM_13', rows), 'ABC-175_13');
eq(stripMarks('ABC-123_RM_UC_2', rows), 'ABC-123_2');
eq(stripMarks('AARM-004_RM タイトル_1', rows), 'AARM-004 タイトル_1');
eq(stripMarks('ABC-123', rows), 'ABC-123');
eq(stripMarks('ABC-123_RMX', rows), 'ABC-123_RMX');
// 長さが変わらない折りたたみ (位置がずれない)
eq(stripMarks('İ_RM', cleanMarks([{ kind: 'genre', value: 'x', mark: '_RM' }])), 'İ');
// パート番号の後ろの文字列と、末尾の _compressed (名前を変えても残す。品番を読むときと比べるときは外す)
eq(ruleStem('{品番} {タイトル}', v, 'AARM-004_1_compressed'), 'AARM-004 タイトル_1_compressed');
eq(ruleStem('{品番} {タイトル}', v, 'AARM-004_compressed'), 'AARM-004 タイトル_compressed');
eq(partSuffix('051926_01_compressed', '051926_01'), '_compressed', '品番の一部の _01 は外し、後ろは残す');
eq(partSuffix('ABC-123_RM_2', 'ABC-123'), '_2');
eq(partSuffix('ABC-123_1_2', 'ABC-123'), '_2', '数字が続く形は今まで通り最後の _N');
eq(partSuffix('ABC-123_xyz', 'ABC-123'), '');
eq(ruleStem('{品番}{カスタム1}', { ...v, model_no: '051926_01' }, '051926_01_RM', rows), '051926_01_RM', '今の名前の印をパート番号の後ろの文字列と読み違えない');
eq(ruleStem('{品番}{カスタム1}', { ...v, model_no: '051926_01' }, '051926_01_RM_2', rows), '051926_01_RM_2');
eq(ruleStem('{品番}{カスタム1}', v, 'AARM-004_1_RM', rows), 'AARM-004_RM_1');
eq(ruleStem('{品番}{カスタム1}', v, 'AARM-004_RM_1_compressed', rows), 'AARM-004_RM_1_compressed');
// もう一度ルールで変えても名前が伸びない
for (const model_no of ['051926_01', 'ABC-123']) for (const title of ['タイトル', 'A_3_B']) for (const tail of ['', '_2', '_12', '_compressed', '_2_compressed']) {
    const w = { ...v, model_no, title }, s = model_no + '_' + title + tail;
    eq(ruleStem('{品番}_{タイトル}', w, s, rows), s, '伸びない');
    eq(ruleStem('{品番}_{タイトル}{カスタム1}', w, model_no + '_' + title + '_RM' + tail, rows), model_no + '_' + title + '_RM' + tail, '伸びない (カスタム)');
}
eq(ruleStem('{品番}_{タイトル}', { ...v, model_no: '051926_01', title: '新' }, '051926_01_旧_2_compressed', rows), '051926_01_新_2_compressed');
eq(ruleStem('{品番}_{タイトル}', { ...v, model_no: '051926_01', title: '新' }, '051926_01_旧', rows), '051926_01_新');
eq(dropTail('ABC-123_1_compressed'), 'ABC-123_1');
eq(dropTail('ABC-123_COMPRESSED'), 'ABC-123');
eq(dropTail('ABC-123_1_2'), 'ABC-123_1_2');
eq(dropTail('ABC-123_1 タイトル_x'), 'ABC-123_1 タイトル_x', '空白をまたがない');
eq(dropTail('ABC-123_xyz'), 'ABC-123_xyz');
// 親作品にまとめた動画: ファイル名に使う品番と、並べる順
eq(nameNo('TOTTE-013', 'SVDVD-840', 'TOTTE-013'), 'TOTTE-013');
eq(nameNo('SVSHA-027_1', 'SVSHA-027', 'ZOZO-185'), 'SVSHA-027', '親の品番_N の名前は親の品番のまま');
eq(nameNo('DANDYA-042C', 'DANDYA-042', 'DANDYA-042C'), 'DANDYA-042C', '親の品番で始まる子の品番');
eq(nameNo('NHDTB-301-C', 'NHDTB-301', 'NHDTB-301-C'), 'NHDTB-301-C');
eq(nameNo('題名だけ', 'SVDVD-840', 'TOTTE-013'), 'TOTTE-013');
eq(nameNo('ABC-123_1', 'ABC-123', ''), 'ABC-123');
eq(partNo('ABC-123_12', 'ABC-123'), 12);
eq(partNo('ABC-123_1_compressed', 'ABC-123'), 1);
eq(partNo('ABC-123', 'ABC-123'), 0);
eq(partNo('051926_01', '051926_01'), 0, '_01 は品番の一部');
eq(partNo('TOTTE-013', 'SVDVD-840', 'TOTTE-013'), PART_LAST, '番号の無い子は最後');
eq(partNo('TOTTE-013', 'SVDVD-840', 'TOTTE-013', 2), 2);
eq(partNo('SVSHA-027_2', 'SVSHA-027', 'ZOZO-215'), 2);
eq(ruleStem('{品番}{カスタム1}', { ...v, model_no: nameNo('TOTTE-013', 'SVDVD-840', 'TOTTE-013'), marks: {} }, 'TOTTE-013', rows), 'TOTTE-013');
console.log('filerule: ok');
