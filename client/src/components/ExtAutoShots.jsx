// LadyTube: スクリーンショットの自動作成のダイアログ (v3.19.0)。utils/autoShots.js が import() で開く (最初の JS に入れない)。
// 動画ページの「自動で作成」と、検索結果の一括操作の「スクリーンショットを自動作成」から開く。API は server/ext/routes/autoshots.js。
// 作成はサーバーが1つのジョブで進める。画面を閉じても続くので、開いたときにジョブが動いていれば、ids に関わらずその進み具合を出す。
//   ready   : 枚数を決めて「作成する」
//   running : 進み具合と「中止」。閉じても続く
//   done    : 結果 (作成した枚数・失敗・飛ばした本数)
//   empty   : 始めたが、作る動画が無かった (すべて飛ばした)
import { useEffect, useRef, useState } from 'react';
import { ExtDialog } from './ExtDialog';
import { extApi } from '../services/extApi';
import { toast } from '../utils/toast';

const COUNT_KEY = 'wlext_autoshot_count';
const MIN_COUNT = 4, MAX_COUNT = 30, DEFAULT_COUNT = 12;   // server/ext/shottimes.js と同じ
const clamp = (n) => Math.min(MAX_COUNT, Math.max(MIN_COUNT, n));
const storedCount = () => { try { const n = parseInt(localStorage.getItem(COUNT_KEY), 10); return Number.isFinite(n) ? clamp(n) : DEFAULT_COUNT; } catch { return DEFAULT_COUNT; } };

// 飛ばした本数の説明 (0 の項目は出さない)
function skipText(sk) {
    if (!sk) return '';
    const parts = [];
    if (sk.has) parts.push('スクリーンショットがある ' + sk.has + '本');
    if (sk.short) parts.push('10秒以下 ' + sk.short + '本');
    if (sk.noDuration) parts.push('長さが分からない ' + sk.noDuration + '本');
    if (sk.missing) parts.push('見つからない ' + sk.missing + '本');
    return parts.join('・');
}

export function AutoShotsDialog({ ids, onDone, onClose }) {
    const [phase, setPhase] = useState('loading');
    const [st, setSt] = useState(null);
    const [count, setCount] = useState(storedCount);
    const [attached, setAttached] = useState(false);   // 開いたときに、別の操作で始めたジョブが動いていた
    const finished = useRef(false);

    useEffect(() => {
        let alive = true;
        extApi.autoShotStatus().then(s => {
            if (!alive) return;
            if (s.running) { setSt(s); setAttached(true); setPhase('running'); } else setPhase('ready');
        }, () => { if (alive) setPhase('ready'); });
        return () => { alive = false; };
    }, []);

    useEffect(() => {
        if (phase !== 'running') return undefined;
        const t = setInterval(() => {
            extApi.autoShotStatus().then(s => {
                setSt(s);
                if (!s.running) {
                    setPhase('done');
                    if (!finished.current) { finished.current = true; if (onDone) onDone(s); }
                }
            }, () => { /* 一時的に読めなくても、次の回に読む */ });
        }, 1000);
        return () => clearInterval(t);
    }, [phase, onDone]);

    const start = async () => {
        const n = clamp(Math.round(Number(count)) || DEFAULT_COUNT);
        setCount(n);
        try { localStorage.setItem(COUNT_KEY, String(n)); } catch { /* 覚えられなくても動く */ }
        try {
            const r = await extApi.startAutoShots(ids, n);
            if (!r.started) { setSt({ total: 0, skipped: r.skipped }); setPhase('empty'); return; }
            setSt(r); setPhase('running');
        } catch (e) {
            // 別の作成が動いているときは、その進み具合を出す
            try {
                const s = await extApi.autoShotStatus();
                if (s.running) { setSt(s); setAttached(true); setPhase('running'); return; }
            } catch { /* 読めなければ下の通知 */ }
            toast('始められませんでした: ' + e.message, 'error');
        }
    };
    const stop = async () => {
        try { await extApi.cancelAutoShots(); } catch (e) { toast('中止できませんでした: ' + e.message, 'error'); }
    };
    const close = () => {
        if (phase === 'running') toast('作成はサーバーで続けています。もう一度開くと、進み具合を見られます', 'success');
        onClose();
    };

    const pct = st && st.total ? Math.round(st.done / st.total * 100) : 0;
    const p = { fontSize: '0.85rem', lineHeight: 1.7 };

    if (phase === 'loading') return <ExtDialog title="スクリーンショットを自動作成" onClose={onClose}><div style={p}>読み込み中...</div></ExtDialog>;

    if (phase === 'ready') {
        return (
            <ExtDialog title={'スクリーンショットを自動作成（' + ids.length + '本）'} onClose={onClose} onSave={start} saveLabel="作成する">
                <div style={p}>
                    <div>選んだ動画のうち、スクリーンショットが1枚も無い動画に、自動でスクリーンショットを作ります。先頭と末尾の 5% を除いた区間から、等間隔に撮ります。10秒以下の動画と、長さの分からない動画は飛ばします。</div>
                    <div style={{ margin: '0.7rem 0' }}>
                        <label>1本あたり <input type="number" min={MIN_COUNT} max={MAX_COUNT} value={count} style={{ width: '4.5em' }} className="wlext-input"
                            onChange={(e) => setCount(e.target.value)} /> 枚（{MIN_COUNT}〜{MAX_COUNT}）</label>
                    </div>
                    <div>1本あたり数秒かかります。本数が多いと長くかかりますが、この画面を閉じても、サーバーで続けます。作ったスクリーンショットには「自動」の印が付き、スクリーンショット一覧で手動のものと分けて見られます。画像の分だけ、データベースのファイルが大きくなります（1枚が約 16KB）。</div>
                </div>
            </ExtDialog>
        );
    }

    if (phase === 'running') {
        return (
            <ExtDialog title="スクリーンショットを自動作成" onClose={close} cancelLabel="閉じる（続ける）" onSave={stop} saveLabel="中止" danger>
                <div style={p}>
                    {attached && <div style={{ marginBottom: '0.4rem' }}>すでに始めている作成の進み具合です。</div>}
                    <div className="wlext-bulkfetch-bar"><div style={{ width: pct + '%' }} /></div>
                    <div>{st.done + ' / ' + st.total + ' 本（' + st.created + '枚を作成）' + (st.cancelled ? '　中止しています…' : '')}</div>
                    {st.current && <div style={{ color: 'var(--text-secondary,#888)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={st.current}>{st.current}</div>}
                    <div style={{ marginTop: '0.6rem', color: 'var(--text-secondary,#888)' }}>この画面を閉じても、サーバーで続けます。中止すると、撮っている途中の動画の分は作りません。</div>
                </div>
            </ExtDialog>
        );
    }

    if (phase === 'empty') {
        return (
            <ExtDialog title="スクリーンショットを自動作成" onClose={onClose} cancelLabel="閉じる">
                <div style={p}>
                    <div>作成できる動画がありませんでした。</div>
                    {skipText(st.skipped) && <div style={{ color: 'var(--text-secondary,#888)' }}>{'飛ばした動画: ' + skipText(st.skipped)}</div>}
                </div>
            </ExtDialog>
        );
    }

    // done
    return (
        <ExtDialog title="スクリーンショットを自動作成" onClose={onClose} cancelLabel="閉じる">
            <div style={p}>
                <div className="wlext-bulkfetch-bar"><div style={{ width: pct + '%' }} /></div>
                <div><b>{st.created + '枚'}</b>を作りました{st.cancelled ? '（中止しました。' + st.done + ' / ' + st.total + ' 本で止まりました）' : '（' + st.total + '本が対象）'}。{st.failed ? ' 撮れなかった動画が ' + st.failed + '本あります。' : ''}</div>
                {skipText(st.skipped) && <div style={{ color: 'var(--text-secondary,#888)' }}>{'飛ばした動画: ' + skipText(st.skipped)}</div>}
            </div>
        </ExtDialog>
    );
}
