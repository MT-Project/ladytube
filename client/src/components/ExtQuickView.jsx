// LadyTube: 動画のクイックビュー (v3.25.0)。タッチ端末でカードを長押し (VideoList.jsx。約 450ms) するか、カードの「⋮」の「クイックビュー」で開く、下から出るシート。
// 動画ページを開かずに、スクリーンショットの横帯・長さと評価・前回の位置・出演者・ジャンルとタグを見て、「続きから」「最初から」か、
// スクリーンショットの位置から開ける。開くのは utils/quickView.js の openQuickView (この部品は開くときに読む)。
// play(opts) は一覧の onPlay を包んだもの (opts は { t: 開始位置の秒, replace })。検索結果から開いた連続再生の列などは、一覧の onPlay が控える。
//  ・戻るボタンで閉じる: 開くとき履歴に目印 (location.state.wlextQv) を1つ積む。目印が消えたら (戻るボタン、再生や別のページへ移った) 閉じる。
//    ✕・外側・Esc・下へのスワイプで閉じるときは、目印を戻す (navigate(-1))。再生や出演者のページへは、目印を置き換えて (replace) 移るので、
//    移った先から戻ると、一覧へ1回で戻る。
//  ・下へのスワイプは、上の持ち手と題の帯だけ (中は縦にスクロールするので、指に合わせて動かすのはここだけ)。
//  ・動きは womanlive-ext.css の .wlext-qv*。動きを減らす設定 (prefers-reduced-motion) のときは、出入りで動かさない。
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Icon } from './ExtIcon';
import { ExtStars } from './ExtCardParts';
import { useUI } from '../contexts/UIContext';
import { api } from '../services/api';
import { extGet } from '../services/extApi';
import { formatDuration, videoName } from '../utils/formatters';
import { trapTab, useDialogLock } from '../utils/dialogTrap';

const MAX_BADGES = 14;
const LEAVE_MS = 170;

export default function ExtQuickView({ video, play, onClose }) {
    const { showExtension, showDisplayName } = useUI();
    const navigate = useNavigate();
    const location = useLocation();
    const marked = !!(location.state && location.state.wlextQv);
    const titleId = useId();
    const boxRef = useRef(null);   // シートの枠 (フォーカスの出し入れと、スワイプ・出入りの動き)
    const pushed = useRef(false), wasMarked = useRef(false), leaving = useRef(false), mounted = useRef(false);
    const drag = useRef(null);
    const [meta, setMeta] = useState(null);     // 拡張のメタデータ。null は読み込み中、false は読めなかった
    const [shots, setShots] = useState(null);   // スクリーンショット。null は読み込み中

    useDialogLock(boxRef);

    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

    // 開いたら、履歴に目印を積む (戻るボタンで閉じるため)
    useEffect(() => {
        if (pushed.current) return;
        pushed.current = true;
        navigate(location.pathname + location.search + location.hash, { state: { ...(location.state || {}), wlextQv: 1 } });
    }, [navigate, location]);
    // 目印が消えたら閉じる (戻るボタン、再生や別のページへ移ったとき)
    useEffect(() => {
        if (marked) wasMarked.current = true;
        else if (wasMarked.current) onClose();
    }, [marked, onClose]);

    useEffect(() => {
        let alive = true;
        extGet('/ext/api/video/' + video.id + '/meta').then(m => { if (alive) setMeta(m); }, () => { if (alive) setMeta(false); });
        api.getScreenshots(video.id).then(s => { if (alive) setShots(Array.isArray(s) ? s : []); }, () => { if (alive) setShots([]); });
        return () => { alive = false; };
    }, [video.id]);

    // 下へ出ていく動きのあと after を呼ぶ (動きを減らす設定なら動かさず、すぐ呼ぶ)
    const leave = (after) => {
        if (leaving.current) return;
        leaving.current = true;
        const el = boxRef.current;
        const move = el && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (move) { el.style.transition = 'transform ' + LEAVE_MS + 'ms ease-in'; el.style.transform = 'translateY(100%)'; }
        setTimeout(() => { if (mounted.current) after(); }, move ? LEAVE_MS : 0);
    };
    const close = () => leave(() => (marked ? navigate(-1) : onClose()));

    // 持ち手と題の帯を下へ引いて閉じる。指に合わせて動かし、離したとき一定以上か、速ければ閉じる (足りなければ戻す)
    const onDown = (e) => {
        if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button !== 0) || leaving.current) return;
        drag.current = { id: e.pointerId, y: e.clientY, dy: 0, t: performance.now() };
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 取れなくても、帯の上なら動く */ }
        boxRef.current.style.transition = 'none';
    };
    const onMove = (e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        d.dy = Math.max(0, e.clientY - d.y);
        boxRef.current.style.transform = 'translateY(' + d.dy + 'px)';
    };
    const onUp = (e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        drag.current = null;
        const el = boxRef.current;
        el.style.transition = '';
        if (d.dy > 90 || (d.dy > 30 && d.dy / (performance.now() - d.t) > 0.5)) close();
        else el.style.transform = '';
    };

    // 再生に移る。目印を積んでいれば置き換える (戻ると一覧へ1回で戻る)
    const go = (opts) => play({ ...opts, replace: marked });

    const title = videoName(video, showExtension, showDisplayName) + (video.display_name ? ' ' + video.display_name : '');
    const dur = video.duration || 0, pos = video.last_pos || 0;
    const resumable = pos >= 5 && dur > 0 && pos < dur - 5;
    const tags = (video.tags ? video.tags.split('\n') : []).map(t => t.trim()).filter(Boolean);
    const genres = meta && Array.isArray(meta.genres) ? meta.genres : [];
    const badges = [...genres.map(g => ({ g, genre: true })), ...tags.map(g => ({ g, genre: false }))];
    const performers = meta && Array.isArray(meta.performers) ? meta.performers : [];

    return createPortal(
        <div className="wlext-qv-overlay" onClick={(e) => { if (e.target === e.currentTarget) close(); }}
            onKeyDown={(e) => { if (e.key === 'Escape') close(); else trapTab(e, boxRef.current); }}>
            <div className="wlext-qv" ref={boxRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
                <div className="wlext-qv-grab" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
                    <span className="wlext-qv-handle" aria-hidden="true" />
                    <div className="wlext-qv-head">
                        <h2 className="wlext-qv-title" id={titleId}>{title}</h2>
                        <button type="button" className="wlext-close-x" title="閉じる" aria-label="閉じる" onClick={close}><Icon name="x" size={18} /></button>
                    </div>
                </div>
                <div className="wlext-qv-body">
                    {shots === null ? (
                        <div className="wlext-qv-shots" aria-hidden="true">{[0, 1, 2].map(i => <div key={i} className="wlext-skel wlext-qv-shot" />)}</div>
                    ) : shots.length > 0 ? (
                        <div className="wlext-qv-shots">
                            {shots.map(s => (
                                <button key={s.id} type="button" className="wlext-qv-shot" aria-label={formatDuration(s.timestamp) + ' の位置から再生'} onClick={() => go({ t: s.timestamp })}>
                                    <img src={'/api/screenshot/' + s.id + '/image'} alt="" loading="lazy" draggable="false" />
                                    <span>{formatDuration(s.timestamp)}</span>
                                </button>
                            ))}
                        </div>
                    ) : video.has_thumbnail ? (
                        <div className="wlext-qv-cover"><img src={'/api/video/' + video.id + '/thumbnail?s=' + (video.thumbnail_size || 0)} alt="" draggable="false" /></div>
                    ) : null}
                    {shots && shots.length === 0 && <div className="wlext-qv-note">スクリーンショットはまだありません</div>}
                    <div className="wlext-qv-meta">
                        <span className="wlext-qv-dur"><Icon name="clock" size={14} />{formatDuration(dur)}</span>
                        {meta && meta.rating > 0 && <ExtStars value={meta.rating} />}
                    </div>
                    {resumable && (
                        <div className="wlext-qv-pos">
                            <div className="wlext-qv-bar" aria-hidden="true"><div style={{ width: Math.min(100, pos / dur * 100) + '%' }} /></div>
                            <span>前回の位置 {formatDuration(pos)} / {formatDuration(dur)}</span>
                        </div>
                    )}
                    {performers.length > 0 && (
                        <div className="wlext-qv-row">
                            <Icon name="users" size={14} />
                            <span>{performers.map((p, i) => (
                                <span key={p.id}>{i > 0 && '、'}<Link to={'/performer/' + p.id} replace={marked}>{p.name}</Link></span>
                            ))}</span>
                        </div>
                    )}
                    {badges.length > 0 && (
                        <div className="wlext-qv-badges">
                            {badges.slice(0, MAX_BADGES).map((b, i) => <span key={i} className={b.genre ? 'genre' : undefined}>{b.g}</span>)}
                            {badges.length > MAX_BADGES && <span>…</span>}
                        </div>
                    )}
                </div>
                <div className="wlext-qv-foot">
                    {resumable ? (
                        <>
                            <button type="button" className="wlext-btn wlext-btn-primary" onClick={() => go({})}><Icon name="play" size={14} />続きから {formatDuration(pos)}</button>
                            <button type="button" className="wlext-btn" onClick={() => go({ t: 0 })}>最初から</button>
                        </>
                    ) : (
                        <button type="button" className="wlext-btn wlext-btn-primary" onClick={() => go({})}><Icon name="play" size={14} />再生</button>
                    )}
                </div>
            </div>
        </div>,
        document.body
    );
}
