// LadyTube: 動画ページに足す拡張の部品。
// カバー画像 (v3.1.10 までの server/ext/public/cover.js): スクリーンショットの欄の先頭に置き、押すと拡大する。
// 画像は /ext/api/video/:id/cover (フォルダの同名画像 → DB の順)。無ければカードごと消す。
// DMM の情報を反映したあとは videometa.js が window に wlext-cover-refresh ({ id }) を投げるので、取り直す。
// スクリーンショットの表示サイズ (v3.1.9 までの server/ext/public/ssresize.js): 見た目の幅だけを変え、画像は変えない。
// スクリーンショットの欄の末尾に置くと、欄 (親) に --wlext-ss-w / --wlext-ss-h を付け、womanlive-ext.css がカード・カバーに当てる。
// 標準モードでは右欄の列幅の最小値になる。スクリーンショットが無い動画では出さない (欄の幅も既定に戻る)。
// モバイルの操作 (v3.1.11 までの server/ext/public/mobileact.js): 本体の「フォルダーを開く」「アプリで再生」はサーバー機で
// 開くものなので、タッチ端末では代わりに「端末に保存」(ブラウザのダウンロード) と「アプリで開く」(Android は intent:、
// ほかは別タブ) を出す。置くかどうかは WatchPage が決める。
// 個人用モジュールなどの欄 (ExtWatchExtras): WLExt.watchExtras に足された「欄を作る関数 ({ id, boxClass, buttonClass }) => 要素」を、
// 足した順に「コーデック情報」の箱 (タッチ端末では MobileActions) の後ろへ置く。クラスは本体の箱とボタンのもの。
// 動画が変わると作り直す (v3.1.15 までは private の metacheck.js が「コーデック情報」のボタンを探して足していた)。
// コマ送り (v3.1.12 までの server/ext/public/framestep.js): Player がプレイヤーの枠の最後に置く。
//  ・「,」で1コマ戻し / 「.」で1コマ送り (本体は Space と矢印しか使っていない)
//  ・プレイヤー上の Shift+ホイールでも同じ。本体のホイール (5秒送り) は修飾キーを見ないので、document のキャプチャ段階で先に取る
//  ・タッチ端末では一時停止中に「左端=コマ戻し / 中央=再生 / 右端=コマ送り」を重ねる。本体のスワイプシークは枠の
//    touchstart (addEventListener) で始まるので、ボタンの touchstart を同じく addEventListener で止めて競合させない
//  ・フレームレートは /ext/api/video/:id/frameinfo (ffprobe)。変換再生の動画はコマ送りできないので、操作されたら一度だけ知らせる
//  ・時刻とフレーム番号の表示は body に出す。全画面の間はプレイヤーの枠の中 (v3.1.12 までは全画面で枠の後ろに隠れていた)
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { Icon } from './ExtIcon';
import { queueGo, setQueueOn, useQueue } from '../utils/playQueue';
import ExtSlot from './ExtSlot';
import { toast } from '../utils/toast';
import { lightbox } from '../utils/imageDialogs';
import { pressable } from '../utils/pressable';
import { videoName } from '../utils/formatters';
import { ExtStarsEdit } from './ExtCardParts';
import { cachedMeta, saveRating } from '../utils/videoMeta';
import { useUI } from '../contexts/UIContext';

const SS_KEY = 'wlext_ss_size';
const SS_MIN = 80, SS_MAX = 640, SS_DEFAULT = 160;   // 160px(本体の既定) の半分から横 640px まで

function readSsWidth() {
    try {
        const v = parseInt(localStorage.getItem(SS_KEY), 10);
        return v >= SS_MIN && v <= SS_MAX ? v : SS_DEFAULT;
    } catch { return SS_DEFAULT; }
}

export function ScreenshotSizeSlider() {
    const [width, setWidth] = useState(readSsWidth);
    const ref = useRef(null);
    useLayoutEffect(() => {
        const sec = ref.current.parentElement;   // 欄は本体の要素で style を持たないので、ここで直に付けても React とぶつからない
        sec.style.position = 'relative';         // スライダーを右上に重ねる基準
        sec.style.setProperty('--wlext-ss-w', width + 'px');
        sec.style.setProperty('--wlext-ss-h', Math.round(width * 9 / 16) + 'px');   // 16:9 を保つ
        return () => { ['position', '--wlext-ss-w', '--wlext-ss-h'].forEach(p => sec.style.removeProperty(p)); };
    }, [width]);
    const change = (e) => {
        const w = parseInt(e.target.value, 10);
        setWidth(w);
        try { localStorage.setItem(SS_KEY, String(w)); } catch { /* 保存できなくても表示は変わる */ }
    };
    return (
        <div ref={ref} className="wlext-ss-resize" title="スクリーンショットの表示サイズ">
            <Icon name="image" size={14} />
            <input type="range" min={SS_MIN} max={SS_MAX} step="10" value={width} className="wlext-ss-resize-input" onChange={change} />
            <span className="wlext-ss-resize-val">{width}px</span>
        </div>
    );
}

const noCover = new Set();   // カバーの無かった動画。開き直しても取りに行かない (取り直しの知らせで消す)

export function CoverCard({ videoId }) {
    const id = String(videoId);
    const [missing, setMissing] = useState(() => noCover.has(id));
    const [gen, setGen] = useState(0);   // 取り直すたびに増やして img を作り直す
    useEffect(() => {
        const onRefresh = (e) => {
            if (String(e.detail && e.detail.id) !== id) return;
            noCover.delete(id);
            setMissing(false);
            setGen(g => g + 1);
        };
        window.addEventListener('wlext-cover-refresh', onRefresh);
        return () => window.removeEventListener('wlext-cover-refresh', onRefresh);
    }, [id]);
    if (missing) return null;
    const url = '/ext/api/video/' + id + '/cover';
    return (
        <div key={gen} className="wlext-cover-card" title="カバー画像 (クリックで拡大)" aria-label="カバー画像を拡大" onClick={() => lightbox(url)} {...pressable()}>
            <img alt="カバー画像" src={url} onError={() => { noCover.add(id); setMissing(true); }} />
            <div className="wlext-cover-badge">カバー</div>
        </div>
    );
}

// Android は intent: でアプリ選択に渡せる。開けなければ元の URL へ戻る (browser_fallback_url)。
// iOS などは別タブで開く (標準プレイヤーで再生し、共有メニューから他アプリへ渡せる)。
function openInApp(url) {
    if (/Android/i.test(navigator.userAgent)) {
        const scheme = location.protocol.replace(':', '');
        location.href = 'intent://' + url.replace(/^https?:\/\//, '') +
            '#Intent;scheme=' + scheme +
            ';action=android.intent.action.VIEW;type=video/*' +
            ';S.browser_fallback_url=' + encodeURIComponent(url) + ';end';
        return;
    }
    window.open(url, '_blank', 'noopener');
}

export function MobileActions({ videoId, boxClassName, buttonClassName }) {
    const url = location.origin + '/ext/api/video/' + videoId + '/file';   // 常に元ファイル (routes/file.js)
    return (
        <div className={boxClassName + ' wlext-mobileact'}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <a className={buttonClassName} href={url + '?dl=1'} download="" style={{ textDecoration: 'none', display: 'inline-block' }}>端末に保存</a>
                <button className={buttonClassName} onClick={() => openInApp(url)}>アプリで開く</button>
            </div>
        </div>
    );
}

export function ExtWatchExtras({ videoId, boxClassName, buttonClassName }) {
    return <ExtSlot from="watchExtras" args={{ id: String(videoId), boxClass: boxClassName, buttonClass: buttonClassName }} />;
}

function fmtFrameTime(t) {
    const s = Math.max(0, t);
    const m = Math.floor(s / 60);
    return m + ':' + String(Math.floor(s % 60)).padStart(2, '0') + '.' + String(Math.floor((s % 1) * 1000)).padStart(3, '0');
}
// 入力欄にいるときと、拡張のダイアログが開いているときはキーを取らない
function typing() {
    const a = document.activeElement;
    if (a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName)) return true;
    if (a && a.isContentEditable) return true;
    return !!document.querySelector('.wlext-overlay');
}

// React の onClick では、本体が枠に addEventListener した touchstart (スワイプ) を止められないので直に付ける
function FrameZone({ cls, icon, onTap }) {
    return (
        <div className={'wlext-frame-z ' + cls} ref={(el) => {
            if (!el) return;
            const stop = (e) => e.stopPropagation();
            const click = (e) => { e.stopPropagation(); e.preventDefault(); onTap(); };
            el.addEventListener('touchstart', stop, { passive: true });
            el.addEventListener('click', click);
            return () => { el.removeEventListener('touchstart', stop); el.removeEventListener('click', click); };
        }}>
            <Icon name={icon} size={30} />
        </div>
    );
}

// videoRef / containerRef は Player の video 要素と枠。動画が変わると Player が key で作り直す
export function FrameStep({ videoId, videoRef, containerRef }) {
    const [info, setInfo] = useState(null);       // { native, fps }
    const [paused, setPaused] = useState(true);
    const [ind, setInd] = useState(null);         // コマ送りの表示 { text, host, on }
    const notified = useRef(false);
    const indTimer = useRef(null);

    useEffect(() => {
        fetch('/ext/api/video/' + videoId + '/frameinfo')
            .then(r => r.ok ? r.json() : Promise.reject(new Error(String(r.status))))
            .then(setInfo, () => setInfo({ native: false, fps: null }));
    }, [videoId]);

    // 本体と同じく video の play / pause を見る
    useEffect(() => {
        const v = videoRef.current; if (!v) return;
        const sync = () => setPaused(v.paused);
        const types = ['play', 'pause', 'emptied'];
        types.forEach(t => v.addEventListener(t, sync));
        return () => types.forEach(t => v.removeEventListener(t, sync));
    }, [videoRef]);

    const step = useCallback((dir) => {
        const v = videoRef.current;
        if (!v || !info) return;
        if (!info.native || !info.fps) {
            if (!notified.current && window.WLExt) {
                notified.current = true;
                toast(info.native ? 'フレームレートを取得できないためコマ送りできません' : 'この動画は変換再生のためコマ送りできません', 'error');
            }
            return;
        }
        v.pause();
        const dt = 1 / info.fps;
        const dur = isFinite(v.duration) ? v.duration : 0;
        // 端で止める。最終フレームを踏み越えて ended にしないよう 1コマ手前までにする
        const next = Math.min(dur > 0 ? dur - dt : Infinity, Math.max(0, v.currentTime + dir * dt));
        v.currentTime = next;
        const frame = Math.round(next * info.fps) + 1;
        // 全画面では、本体がページ (html) を全画面にしてプレイヤーの枠を z-index: 9999 で前に出すので、
        // body や html に置くと枠の後ろに隠れる。全画面の間は枠の中に出す
        const host = document.fullscreenElement ? (containerRef.current || document.body) : document.body;
        setInd({ text: (dir < 0 ? '◀ ' : '▶ ') + fmtFrameTime(next) + '  (' + frame + 'F / ' + info.fps.toFixed(2) + 'fps)', host, on: true });
        clearTimeout(indTimer.current);
        indTimer.current = setTimeout(() => setInd(s => s && { ...s, on: false }), 900);
    }, [info, videoRef, containerRef]);

    useEffect(() => {
        const onKey = (e) => {
            if (e.key !== ',' && e.key !== '.') return;
            if (e.ctrlKey || e.altKey || e.metaKey) return;
            if (typing() || !videoRef.current) return;
            e.preventDefault();
            step(e.key === ',' ? -1 : 1);
        };
        const onWheel = (e) => {
            if (!e.shiftKey || !e.deltaY) return;
            const box = containerRef.current;
            if (!box || !box.contains(e.target)) return;
            e.preventDefault();
            e.stopPropagation();
            step(e.deltaY < 0 ? -1 : 1);
        };
        document.addEventListener('keydown', onKey);
        document.addEventListener('wheel', onWheel, { capture: true, passive: false });
        return () => {
            document.removeEventListener('keydown', onKey);
            document.removeEventListener('wheel', onWheel, { capture: true });
        };
    }, [step, videoRef, containerRef]);

    const canStep = !!(info && info.native && info.fps);
    return (
        <>
            {/* 表示はタッチ端末だけ (womanlive-ext.css の @media (pointer: coarse)) */}
            <div className={'wlext-frame-ov' + (paused ? ' on' : '') + (canStep ? '' : ' nostep')}>
                <FrameZone cls="back" icon="step-back" onTap={() => step(-1)} />
                <FrameZone cls="play" icon="play" onTap={() => { const v = videoRef.current; if (v) v.play().catch(() => { }); }} />
                <FrameZone cls="fwd" icon="step-forward" onTap={() => step(1)} />
            </div>
            {ind && createPortal(<div className={'wlext-frame-ind' + (ind.on ? ' on' : '')}>{ind.text}</div>, ind.host)}
        </>
    );
}

// 終わりの画面の評価 (v3.23.0): 動画の終わりで本体が「次の動画」の候補を出すとき、Player が一緒に置く。押すとすぐ保存する
//  (自動再生の秒読みは止めない。保存すると wlext-meta-updated で動画ページのタイトルの下の★も変わる)。
//  動画ページが読んだ情報 (cachedMeta) が無いときは出さない (saveRating が保存できないため)
export function ExtEndRating({ videoId }) {
    const meta = cachedMeta(videoId);
    if (!meta) return null;
    return (
        <div className="wlext-endrate" onClick={(e) => e.stopPropagation()}>
            <span>評価</span>
            <ExtStarsEdit value={meta.rating} onChange={(n) => saveRating(videoId, n)} />
        </div>
    );
}

// 次のパートの自動再生 (v3.6.0): 動画の終わりで本体が「次の動画」の候補を出すとき、Player が一緒に置く。
//  同じ品番の動画 (/ext/api/video/:id/siblings の parts。ファイル名の自然順) に次があれば、秒読みのあと onGo で移る。
//  プレイヤーの設定「次のパートを自動再生」(localStorage の wlext_autonext。SettingsDialog.jsx) がオフなら出さない
const AUTONEXT_SEC = 5;
// 同じ品番の前と次のパート ({ prev, next }。無ければ null)。ExtAutoNext と ExtMediaSession が使う
function partsAround(videoId) {
    return fetch('/ext/api/video/' + videoId + '/siblings').then(r => (r.ok ? r.json() : null)).then(j => {
        const parts = (j && j.parts) || [];
        const i = parts.findIndex(p => String(p.id) === String(videoId));
        return { prev: (i > 0 && parts[i - 1]) || null, next: (i >= 0 && parts[i + 1]) || null };
    }, () => ({ prev: null, next: null }));
}
//  連続再生 (v3.17.0。utils/playQueue.js) がオンで、検索から開いた動画のときは、次を列の順だけで決める
//   (同じカードの次のパート → 次のカードの先頭)。パートの続きは「次のパートを自動再生」に従い、オフならパートの途中で止まる。
//   オフ (または検索から開いていない) のときは、これまでどおり同じ品番の次のパート
function briefOf(id) {
    return fetch('/ext/api/videos/brief?ids=' + id).then(r => (r.ok ? r.json() : null)).then(j => (j && j.videos && j.videos[0]) || { id }, () => ({ id }));
}
export function ExtAutoNext({ videoId, onGo }) {
    const [next, setNext] = useState(null);   // { video: 次の動画, label: 秒読みの文 }
    const [left, setLeft] = useState(AUTONEXT_SEC);
    const navigate = useNavigate();
    const q = useQueue(videoId);
    // 移る関数は描くたびに作り直されるので、秒読みの effect の deps に入れない。列の中にいるときは印を付けて移る (列が続く)
    const goRef = useRef(null);
    useEffect(() => { goRef.current = (v) => (q ? queueGo(navigate, v.id) : onGo(v)); });
    useEffect(() => {
        let stale = false;
        const partsOn = localStorage.getItem('wlext_autonext') !== '0';
        const queued = !!(q && q.on);
        let id = null, label = '次のパートを再生';
        if (queued) {
            if (q.nextMember) { if (partsOn) id = q.nextMember; }
            else if (q.nextEntry) { id = q.nextEntry; label = '次の動画を再生（連続再生 ' + (q.index + 1) + ' / ' + q.total + '）'; }
        }
        // 次が無いときも null で上書きする (秒読み中に連続再生をオフにしたら、残っている秒読みを止める)
        const found = queued ? (id ? briefOf(id) : Promise.resolve(null)) : (partsOn ? partsAround(videoId).then(p => p.next) : Promise.resolve(null));
        found.then(v => { if (!stale) setNext(v ? { video: v, label } : null); });
        return () => { stale = true; };
    }, [videoId, q]);
    useEffect(() => {
        if (!next) return;
        if (left <= 0) { goRef.current(next.video); return; }
        const t = setTimeout(() => setLeft(left - 1), 1000);
        return () => clearTimeout(t);
    }, [next, left]);
    if (!next) return null;
    return (
        <div className="wlext-autonext" onClick={(e) => e.stopPropagation()}>
            <div className="wlext-autonext-head">{left + ' 秒後に' + next.label}</div>
            <div className="wlext-autonext-name">{next.video.ext_display_name || next.video.filename}</div>
            <div className="wlext-autonext-btns">
                <span className="wlext-btn wlext-btn-primary" onClick={() => goRef.current(next.video)}>今すぐ再生</span>
                <span className="wlext-btn" onClick={() => setNext(null)}>キャンセル</span>
            </div>
        </div>
    );
}

// 操作バーの連続再生 (v3.17.0。WatchPage の renderExtraControls)。検索から開いた動画のときだけ出る。
//  列のボタン = オン・オフ (オンのとき「3 / 120」)。オンのときだけ前へ・次へ (幅 640px 以下では前へ・次へと数を隠す。womanlive-ext.css)
//  前へ・次へは自動で進むときと同じ順 (同じカードのパート → ほかのカードの先頭)
export function ExtQueueButton({ className, videoId }) {
    const q = useQueue(videoId);
    const navigate = useNavigate();
    if (!q) return null;
    const prevId = q.prevMember || q.prevEntry, nextId = q.nextMember || q.nextEntry;
    const go = (e, id) => { e.stopPropagation(); if (id) queueGo(navigate, id); };
    return (
        <>
            {q.on && (
                <button className={className + ' wlext-queue-nav'} title="前の動画" disabled={!prevId} onClick={(e) => go(e, prevId)}>
                    <Icon name="step-back" size={20} />
                </button>
            )}
            <button className={className + ' wlext-queue-btn' + (q.on ? ' on' : '')} aria-pressed={q.on}
                title={q.on ? '連続再生: オン（動画が終わると検索結果の次の動画へ進みます）' : '連続再生: オフ（押すと、動画が終わったあと検索結果の次の動画へ進みます）'}
                onClick={(e) => { e.stopPropagation(); setQueueOn(!q.on); }}>
                <Icon name="list-video" size={20} />
                {q.on && <span className="wlext-queue-count">{q.index + ' / ' + q.total}</span>}
            </button>
            {q.on && (
                <button className={className + ' wlext-queue-nav'} title="次の動画" disabled={!nextId} onClick={(e) => go(e, nextId)}>
                    <Icon name="step-forward" size={20} />
                </button>
            )}
        </>
    );
}

// OS のメディアの表示とメディアキー (v3.9.0。Media Session): Player が枠の最後に置く。動画が変わると key で作り直す。
//  ・名前は題 (document.title) と同じ videoName、画像はカバー (/ext/api/video/:id/cover)。カバーが無ければサムネイル
//  ・「次へ」「前へ」(キーボードのメディアキー・小窓のボタン・スマホの通知) で同じ品番の次・前のパートへ。無ければその操作を出さない
//  ・シーク (±10秒・位置の指定) は本体の handleSeek に渡す (変換再生では video の currentTime を直に変えても移れないため)
//  ・再生と一時停止はブラウザの既定 (video をそのまま操作する) に任せる
//  ・小窓 (ピクチャーインピクチャー) のまま別の動画へ移ると、本体がプレイヤーを作り直し、前の video が黒いまま小窓に残る。
//    新しい video が読み込めたら小窓をこちらへ移す (小窓が開いている間は、押す操作が無くても移せる)。移せなければ閉じる。
//    動画ページ (/watch/) を離れたときは閉じる
const MS_ACTIONS = ['seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack'];
export function ExtMediaSession({ video, videoRef, seek, timeRef, durationRef, onGo }) {
    const { showExtension, showDisplayName } = useUI();
    const title = videoName(video, showExtension, showDisplayName);
    const [art, setArt] = useState(null);
    const [parts, setParts] = useState({ prev: null, next: null });
    const seekRef = useRef(seek), goRef = useRef(onGo);   // 描くたびに作り直されるので deps に入れない
    useEffect(() => { seekRef.current = seek; goRef.current = onGo; });
    // 連続再生 (v3.17.0) がオンなら、前へ・次へは列の順 (同じカードのパート → ほかのカードの先頭)。そうでなければ同じ品番の前後のパート。
    // 列の中にいるときは印を付けて移る (列が続く)
    const navigate = useNavigate();
    const q = useQueue(video.id), inQueue = !!q;
    const prevId = q && q.on ? (q.prevMember || q.prevEntry) : (parts.prev && parts.prev.id);
    const nextId = q && q.on ? (q.nextMember || q.nextEntry) : (parts.next && parts.next.id);
    const id = video.id, thumb = video.has_thumbnail ? '/api/video/' + id + '/thumbnail?s=' + (video.thumbnail_size || 0) : null;

    useEffect(() => {
        let stale = false;
        const img = new Image();
        img.onload = () => { if (!stale) setArt(img.src); };
        img.onerror = () => { if (!stale) setArt(thumb); };
        img.src = '/ext/api/video/' + id + '/cover';
        partsAround(id).then(p => { if (!stale) setParts(p); });
        return () => { stale = true; };
    }, [id, thumb]);

    useEffect(() => {
        const ms = navigator.mediaSession;
        if (!ms || typeof MediaMetadata === 'undefined') return;
        ms.metadata = new MediaMetadata({ title, artwork: art ? [{ src: new URL(art, location.href).href }] : [] });
        return () => { ms.metadata = null; };
    }, [title, art]);

    useEffect(() => {
        const ms = navigator.mediaSession;
        if (!ms) return;
        const set = (a, f) => { try { ms.setActionHandler(a, f); } catch { /* その操作に対応しないブラウザ */ } };
        const by = (d, dir) => {
            const t = timeRef.current + dir * ((d && d.seekOffset) || 10), dur = durationRef.current;
            seekRef.current(Math.max(0, dur > 0 ? Math.min(dur, t) : t));
        };
        set('seekbackward', (d) => by(d, -1));
        set('seekforward', (d) => by(d, 1));
        set('seekto', (d) => seekRef.current(d.seekTime));
        const go = (pid) => () => (inQueue ? queueGo(navigate, pid) : goRef.current({ id: pid }));
        set('previoustrack', prevId && (inQueue || goRef.current) ? go(prevId) : null);
        set('nexttrack', nextId && (inQueue || goRef.current) ? go(nextId) : null);
        return () => MS_ACTIONS.forEach(a => set(a, null));
    }, [prevId, nextId, inQueue, navigate, timeRef, durationRef]);

    useEffect(() => {
        const v = videoRef.current;
        const p = document.pictureInPictureElement;
        const exit = () => document.exitPictureInPicture().catch(() => { });
        const carry = () => v.requestPictureInPicture().catch(exit);
        const stale = v && p && p !== v && !p.isConnected;
        if (stale && v.readyState >= 1) carry();
        else if (stale) v.addEventListener('loadedmetadata', carry, { once: true });
        return () => {
            if (v) v.removeEventListener('loadedmetadata', carry);
            // 外すときは location がもう移り先になっている。動画ページへ移るなら次の動画が引き継ぐ
            setTimeout(() => {
                const q = document.pictureInPictureElement;
                if (q && !q.isConnected && !location.pathname.startsWith('/watch/')) exit();
            });
        };
    }, [videoRef]);
    return null;
}
