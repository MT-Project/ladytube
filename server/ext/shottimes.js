// スクリーンショットの自動作成 (v3.19.0) で撮る位置 (秒) を決める。ルート routes/autoshots.js が使う。
// 先頭と末尾の 5% を除いた区間を count 個に等分し、それぞれの真ん中を撮る (イントロとエンドロールを避ける)。
// 自己チェック: node server/ext/shottimes.js (DB は開かない)
const MIN_COUNT = 4;
const MAX_COUNT = 30;
const DEFAULT_COUNT = 12;
const MIN_DURATION = 10;   // この秒数以下の動画には作らない
const MARGIN = 0.05;

// 枚数は 4〜30 に収める (数でなければ 12)
function clampCount(v) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(MAX_COUNT, Math.max(MIN_COUNT, n)) : DEFAULT_COUNT;
}

function shotTimes(duration, count) {
    const n = clampCount(count);
    const from = duration * MARGIN;
    const span = duration * (1 - 2 * MARGIN);
    return Array.from({ length: n }, (_, i) => Math.round((from + span * (i + 0.5) / n) * 100) / 100);
}

module.exports = { shotTimes, clampCount, MIN_COUNT, MAX_COUNT, DEFAULT_COUNT, MIN_DURATION };

if (require.main === module) {
    const assert = require('assert');
    const t = shotTimes(1000, 12);
    assert.strictEqual(t.length, 12);
    assert.ok(t[0] > 50 && t[11] < 950, '先頭と末尾の 5% は撮らない');
    assert.ok(t.every((x, i) => i === 0 || x > t[i - 1]), '昇順');
    assert.ok(Math.abs((t[1] - t[0]) - (t[2] - t[1])) < 0.02, '等間隔');
    assert.deepStrictEqual(shotTimes(100, 4), [16.25, 38.75, 61.25, 83.75]);
    assert.strictEqual(shotTimes(100, 2).length, MIN_COUNT, '4 未満は 4');
    assert.strictEqual(shotTimes(100, 99).length, MAX_COUNT, '30 超は 30');
    assert.strictEqual(shotTimes(100, 'x').length, DEFAULT_COUNT, '数でなければ 12');
    assert.ok(shotTimes(11, 30).every(x => x > 0 && x < 11), '短い動画でも動画の中');
    console.log('shottimes OK');
}
