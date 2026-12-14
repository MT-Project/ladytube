import { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom';
import { css } from '@linaria/core';
import Player from '../components/Player';
import Navbar from '../components/Navbar';
import VideoList from '../components/VideoList';
import VideoInfoEditDialog from '../components/VideoInfoEditDialog';
import ExtStandard, { ExtLayoutButton } from '../components/ExtStandard';
import { CoverCard, MobileActions, ScreenshotSizeSlider, ExtWatchExtras, ExtQueueButton } from '../components/ExtWatchParts';
import { ExtRating, ExtMetaBlock, ExtFileInfo, ExtSummary, ExtWatchFabs, ExtTitleUrl, ExtPerformerPills } from '../components/ExtWatchMeta';
import { ExtPickWord } from '../components/ExtSearchWords';
import LoadingDots from '../components/LoadingDots';
import { useUI } from '../contexts/UIContext';
import { ChevronLeft, Play, Image, Trash2, X, LayoutGrid, Tag } from 'lucide-react';
import { editShotTags } from '../utils/screenshotTags';
import { openAutoShots } from '../utils/autoShots';

// LadyTube: 長さ・サイズ・日時・場所は ExtFileInfo (ExtWatchMeta.jsx) が出す (v3.13.0)
import { formatDuration, formatDate, videoName, formatYmd, formatYmAgo, watchPath } from '../utils/formatters';
import { api } from '../services/api';
// LadyTube: 拡張メタデータの読み込み
import { loadMeta } from '../utils/videoMeta';
import { theme } from '../theme';

const isLocalhost = typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
// LadyTube: タッチ端末では、サーバー機で開く「フォルダーを開く」「アプリで再生」の代わりに MobileActions を出す
const isTouch = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

// Linaria styles
// Linaria styles
const styles = {
    page: css`
        background-color: ${theme.colors.bg.primary};
        min-height: 100vh;
        color: ${theme.colors.text.primary};
        padding-top: 3.5rem;
        padding-bottom: 4rem;
    `,
    errorPage: css`
        background-color: #121212;
        min-height: 100vh;
        color: #e5e7eb;
        padding-top: 3.5rem;
    `,
    errorBox: css`
        max-width: 600px;
        margin: 4rem auto;
        padding: 2rem;
        text-align: center;
        background-color: #1e1e1e;
        border-radius: 0.5rem;
        border: 1px solid rgba(255,255,255,0.1);
    `,
    loadingPage: css`
        background-color: #121212;
        min-height: 100vh;
        color: #e5e7eb;
        padding-top: 3.5rem;
    `,
    loadingContainer: css`
        display: flex;
        align-items: center;
        justify-content: center;
        height: calc(100vh - 3.5rem);
    `,
    overlay: css`
        position: fixed;
        inset: 0;
        z-index: 50;
        display: flex;
        align-items: center;
        justify-content: center;
        background-color: rgba(0,0,0,0.5);
    `,
    menuDialog: css`
        background-color: ${theme.colors.bg.modal};
        padding: 1.1rem;
        border-radius: 0.3rem;
        border: 1px solid ${theme.colors.border.primary};
        box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
        max-width: 24rem;
        width: 100%;
        margin: 0 1rem;
    `,
    menuButton: css`
        width: 100%;
        padding: 0.75rem 1rem;
        background-color: ${theme.colors.bg.tertiary};
        border-radius: 0.5rem;
        text-align: left;
        display: flex;
        align-items: center;
        gap: 0.75rem;
        color: ${theme.colors.text.primary};
        border: 1px solid ${theme.colors.border.primary};
        cursor: pointer;
        &:hover {
            background-color: ${theme.colors.bg.hover};
        }
    `,
    deleteButton: css`
        width: 100%;
        padding: 0.75rem 1rem;
        background-color: rgba(239, 68, 68, 0.1);
        color: ${theme.colors.status.error};
        border-radius: 0.5rem;
        text-align: left;
        display: flex;
        align-items: center;
        gap: 0.75rem;
        border: none;
        cursor: pointer;
        &:hover {
            background-color: rgba(239, 68, 68, 0.2);
        }
    `,
    probeDialog: css`
        background-color: ${theme.colors.bg.modal};
        border-radius: 0.5rem;
        border: 1px solid ${theme.colors.border.primary};
        box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
        max-width: 500px;
        width: 80%;
        max-height: 80vh;
        display: flex;
        flex-direction: column;
    `,
    probeHeader: css`
        padding: 1rem;
        display: flex;
        align-items: center;
        justify-content: space-between;
        border-bottom: 1px solid ${theme.colors.border.primary};
        flex-shrink: 0;
    `,
    tagLink: css`
        font-size: 0.75rem;
        padding: 0.25rem 0.75rem;
        color: ${theme.colors.text.secondary};
        border-radius: 0.25rem;
        text-decoration: none;
        border: 1px solid ${theme.colors.border.primary};
        cursor: pointer;
        &:hover {
            color: ${theme.colors.accent.text};
            border-color: ${theme.colors.accent.primary};
        }
    `,
    fab: css`
        position: fixed;
        bottom: 2rem;
        right: 2rem;
        width: 2.7rem;
        height: 2.7rem;
        border-radius: 50%;
        background-color: ${theme.colors.accent.solid};
        opacity: 0.7;
        color: white;
        border: none;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
        z-index: 100;
        &:hover {
            opacity: 1;
        }
    `,
    infoBox: css`
        margin-top: 0.5rem;
        padding: 1rem;
        background-color: ${theme.colors.bg.tertiary};
        border-radius: 4px;
        font-size: 0.875rem;
        color: ${theme.colors.text.secondary};
    `,
    screenshotCard: css`
        flex-shrink: 0;
        width: 160px;
        border-radius: 0.25rem;
        overflow: hidden;
        cursor: pointer;
        border: 1px solid ${theme.colors.border.primary};
        position: relative;
        background-color: ${theme.colors.bg.tertiary};
        &:hover {
            border-color: ${theme.colors.accent.primary};
        }
    `,
    probeTitle: css`
        font-size: 1.1rem;
        font-weight: bold;
        margin: 0;
        color: ${theme.colors.text.primary};
    `,
    probeCloseButton: css`
        background: transparent;
        border: none;
        color: ${theme.colors.text.secondary};
        cursor: pointer;
        padding: 0;
        display: flex;
    `,
    probeContent: css`
        padding: 0 1rem;
        overflow-y: auto;
    `,
    probeLoading: css`
        color: ${theme.colors.text.secondary};
        display: flex;
        align-items: center;
        gap: 0.5rem;
    `,
    probeInfoWrapper: css`
        font-size: 0.875rem;
        color: ${theme.colors.text.secondary};
    `,
    probeSection: css`
        margin-bottom: 1.5rem;
    `,
    probeSectionTitle: css`
        color: ${theme.colors.text.primary};
        font-weight: bold;
        margin-bottom: 0.5rem;
        border-bottom: 1px solid ${theme.colors.border.primary};
        padding-bottom: 0.25rem;
    `,
    probeGrid: css`
        display: grid;
        grid-template-columns: minmax(120px, auto) 1fr;
        gap: 0.25rem 1rem;
    `,
    toastThumbnail: css`
        width: auto;
        height: 80px;
        border-radius: 0.25rem;
        border: 1px solid ${theme.colors.border.primary};
        object-fit: contain;
    `,
    setThumbnailToast: css`
        width: auto;
        height: 50px;
        border-radius: 0.25rem;
        border: 1px solid ${theme.colors.border.primary};
        object-fit: contain;
    `,
    errorTitle: css`
        font-size: 1.25rem;
        margin-bottom: 1rem;
        color: ${theme.colors.status.error};
    `,
    errorDescription: css`
        color: ${theme.colors.text.secondary};
        line-height: 1.6;
    `,
    loadingOverlayWrapper: css`
        text-align: center;
    `,
    loadingText: css`
        color: #9ca3af;
        font-size: 0.875rem;
        margin-top: 0.5rem;
    `,
    screenshotMenuPreviewContainer: css`
        margin-bottom: 1.5rem;
        display: flex;
        justify-content: center;
    `,
    screenshotMenuPreviewBox: css`
        width: 210px;
        aspect-ratio: 16/9;
        border-radius: 0.25rem;
        overflow: hidden;
        border: 1px solid ${theme.colors.border.primary};
        display: flex;
        align-items: center;
        justify-content: center;
        background-color: ${theme.colors.bg.tertiary};
    `,
    screenshotMenuPreviewImage: css`
        width: 100%;
        height: 100%;
        object-fit: contain;
    `,
    screenshotMenuActions: css`
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
    `,
    screenshotMenuCancelButton: css`
        width: 100%;
        margin-top: 1.5rem;
        padding: 0.5rem;
        color: #6b7280;
        background-color: transparent;
        border: none;
        cursor: pointer;
    `,
    playerSection: css`
        width: 100%;
        margin-bottom: 1rem;
        background-color: black;
    `,
    playerWrapper: css`
        width: 100%;
        aspect-ratio: var(--aspect-ratio, 16/9);
        max-height: 75vh;
        background-color: black;
        margin: 0 auto;
    `,
    pageContentContainer: css`
        margin: 0 auto;
        padding: 0 1rem;
    `,
    infoLayoutContainer: css`
        display: flex;
        gap: 1.3rem;
        align-items: flex-start;
        margin-bottom: 3rem;
    `,
    infoLeftColumn: css`
        flex: 1;
        min-width: 0;
    `,

    screenshotsSection: css`
        margin-bottom: 1rem;
    `,
    screenshotsGrid: css`
        display: flex;
        flex-wrap: wrap;
        gap: 0.75rem;
    `,
    screenshotImageWrapper: css`
        aspect-ratio: 16/9;
        display: flex;
        align-items: center;
        justify-content: center;
    `,
    screenshotImage: css`
        width: 100%;
        height: 100%;
        object-fit: contain;
    `,
    screenshotTimestamp: css`
        position: absolute;
        bottom: 4px;
        right: 4px;
        background: rgba(0,0,0,0.8);
        color: white;
        font-size: 10px;
        padding: 0 4px;
        border-radius: 2px;
    `,
    noScreenshots: css`
        color: #6b7280;
        font-size: 0.875rem;
    `,
    videoInfoTitle: css`
        font-size: 1.15rem;
        font-weight: bold;
        margin-bottom: 0.5rem;
        color: ${theme.colors.text.primary};
    `,
    videoInfoFolder: css`
        font-size: 0.875rem;
        color: ${theme.colors.text.primary};
        margin-bottom: 0.3rem;
    `,
    videoInfoMeta: css`
        font-size: 0.875rem;
        color: ${theme.colors.text.secondary};
        margin-bottom: 1rem;
    `,
    tagList: css`
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.5rem;
        margin-bottom: 1.3rem;
    `,
    detailGrid: css`
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 0.5rem 1rem;
    `,
    pathText: css`
        word-break: break-all;
    `,
    loadingDotsLarge: css`
        font-size: 2rem;
        margin-bottom: 1rem;
        justify-content: center;
    `,
    imageListContainer: css`
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        padding: 0.5rem;
        background-color: ${theme.colors.bg.secondary};
        border-bottom: 1px solid ${theme.colors.border.primary};
        margin-bottom: 10px;
    `,
    imageListItemWrapper: css`
        position: relative;
        cursor: pointer;
        overflow: hidden;
        height: 60px;
    `,
    imageListItem: css`
        width: 100%;
        height: 100%;
        object-fit: contain;
    `,
    imageListLoading: css`
        display: flex;
        align-items: center;
        justify-content: center;
        flex-direction: column;
        gap: 0.5rem;
        padding: 1rem;
        color: ${theme.colors.text.secondary};
        font-size: 0.875rem;
        background-color: ${theme.colors.bg.secondary};
        border-bottom: 1px solid ${theme.colors.border.primary};
        margin-bottom: 10px;
    `,
    imageListLoadingRow: css`
        display: flex;
        align-items: center;
        gap: 0.75rem;
    `,
    normalButton: css`
        padding: 0.25rem 0.5rem;
        background-color: ${theme.colors.bg.secondary};
        border: 1px solid ${theme.colors.border.primary};
        border-radius: 0.25rem;
        color: ${theme.colors.text.secondary};
        font-size: 0.75rem;
        cursor: pointer;
    `,
    imageListFab: css`
        position: fixed;
        bottom: 2.2rem;
        right: 5.5rem;
        width: 2.2rem;
        height: 2.2rem;
        border-radius: 50%;
        background-color: ${theme.colors.accent.solid};
        opacity: 0.7;
        color: white;
        border: none;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
        z-index: 100;
        &:hover {
            opacity: 1;
        }
    `,
    imageListControls: css`
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 1rem;
        background-color: ${theme.colors.bg.secondary};
        border-bottom: 1px solid ${theme.colors.border.primary};
        margin-bottom: 10px;
    `,
};

export default function WatchPage() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    // LadyTube (v3.25.0): ?t=0 は先頭から (v3.24.0 までは 0 を「指定なし」と読み、前回の続きから始めていた)
    const tParam = parseFloat(searchParams.get('t'));
    const startTime = Number.isFinite(tParam) && tParam >= 0 ? tParam : undefined;
    const { showToast, confirm, showExtension, showThumbnailButton, showDisplayName } = useUI();
    const [video, setVideo] = useState(null);
    // LadyTube: 標準モード (動画の右に情報欄。ExtStandard.jsx)。端末に保存し、既定はシアターモード
    const [stdMode, setStdMode] = useState(() => { try { return localStorage.getItem('wlext_watch_layout') === 'standard'; } catch { return false; } });
    const toggleStdMode = () => {
        try { localStorage.setItem('wlext_watch_layout', stdMode ? 'theater' : 'standard'); } catch { /* 覚えられなくても切り替えはする */ }
        setStdMode(!stdMode);
    };
    // LadyTube: 拡張メタデータ (評価・ジャンル・出演者・品番・公開日など。表示は ExtWatchMeta.jsx)。
    // 読み書きは utils/videoMeta.js。動画を開くたびに loadMeta で読み直し、保存したら wlext-meta-updated で知らせる
    // (拡張に残した FANZA の確認画面で反映したときも同じ)
    const [extMeta, setExtMeta] = useState(null);   // { id, meta }
    const extMetaVideoId = video ? String(video.id) : null;
    useEffect(() => {
        if (!extMetaVideoId) return;
        let alive = true;
        loadMeta(extMetaVideoId).then(meta => { if (alive) setExtMeta({ id: extMetaVideoId, meta }); }, () => { });
        return () => { alive = false; };
    }, [extMetaVideoId]);
    useEffect(() => {
        const onMeta = (e) => {
            const d = e.detail || {};
            if (!d.meta) return;
            setExtMeta({ id: String(d.id), meta: d.meta });
            // タイトルの表示動画名 (以前は拡張が h1 の文字を直に書き換えていた)。ファイル名を変えたときは filename も (v3.12.0)
            // タグも (シリーズが変わると、そのシリーズのルールのタグが付く。meta.tags は本体の保存形式 metadata.tags と同じ前後を改行で囲む形に戻す)
            setVideo(v => (v && String(v.id) === String(d.id)
                ? { ...v, ext_display_name: d.meta.display_name || null, filename: d.meta.file_name || v.filename,
                    ...(Array.isArray(d.meta.tags) ? { tags: d.meta.tags.length ? '\n' + d.meta.tags.join('\n') + '\n' : null } : null) }
                : v));
        };
        window.addEventListener('wlext-meta-updated', onMeta);
        return () => window.removeEventListener('wlext-meta-updated', onMeta);
    }, []);
    const [knownTags, setKnownTags] = useState([]);
    const [selectedTag, setSelectedTag] = useState('');
    const [screenshots, setScreenshots] = useState([]);
    // LadyTube: 「その他」のメニュー (ExtVideoMenu。v3.27.0) の品番・ジャンル・タグの設定やスクリーンショットの自動作成のあとは library-updated が来るので、
    // 詳細情報 (wlext-meta-updated で表示へ) とスクリーンショットを読み直す
    useEffect(() => {
        if (!extMetaVideoId) return;
        const reload = () => {
            loadMeta(extMetaVideoId).then(meta => window.dispatchEvent(new CustomEvent('wlext-meta-updated', { detail: { id: extMetaVideoId, meta } })), () => { });
            api.getScreenshots(extMetaVideoId).then(setScreenshots, () => { /* 読み直せなければ、再読み込みで出る */ });
        };
        window.addEventListener('library-updated', reload);
        return () => window.removeEventListener('library-updated', reload);
    }, [extMetaVideoId]);
    // LadyTube: 「その他」のメニューで動画を削除したら、前のページへ戻る (履歴が無ければホーム)
    const leaveDeleted = () => { if (window.history.state?.idx > 0) navigate(-1); else navigate('/', { replace: true }); };
    const playerRef = useRef(null);
    const [showImageList, setShowImageList] = useState(false);
    const [imageList, setImageList] = useState([]);
    const [isLoadingImageList, setIsLoadingImageList] = useState(false);
    const isLoadingImageListRef = useRef(false);
    const currentIdRef = useRef(id);
    const setIsLoadingImageListSynced = (value) => {
        isLoadingImageListRef.current = value;
        setIsLoadingImageList(value);
    };
    const [imageListProgress, setImageListProgress] = useState(0);
    const pollingIntervalRef = useRef(null);
    const [maxCount, setMaxCount] = useState(() => {
        if (typeof window !== 'undefined') {
            const stored = localStorage.getItem('image_list_max_count');
            return stored ? parseInt(stored, 10) : 30;
        }
        return 30;
    });
    const [isLargeImageList, setIsLargeImageList] = useState(() => {
        if (typeof window !== 'undefined') {
            return localStorage.getItem('image_list_large') === 'true';
        }
        return false;
    });

    const handleLargeImageListChange = (checked) => {
        setIsLargeImageList(checked);
        localStorage.setItem('image_list_large', checked.toString());
    };

    const [relatedVideos, setRelatedVideos] = useState([]);
    const [nextVideoId, setNextVideoId] = useState(null);
    const [isError, setIsError] = useState(false);
    const [isCapturing, setIsCapturing] = useState(false);
    const [playerAspectRatio, setPlayerAspectRatio] = useState('16/9');

    const [showPreviewControls] = useState(() => {
        if (typeof window !== 'undefined') {
            const stored = localStorage.getItem('showPreviewControls');
            return stored === null ? true : stored === 'true';
        }
        return true;
    });

    const [showEditButton] = useState(() => {
        if (typeof window !== 'undefined') {
            const stored = localStorage.getItem('showEditButton');
            return stored === null ? true : stored === 'true';
        }
        return true;
    });

    // アンマウント時（ページ離脱・動画切り替え）に生成中のイメージリストをキャンセルする
    useEffect(() => {
        currentIdRef.current = id;
        return () => {
            if (isLoadingImageListRef.current) {
                const cancelId = currentIdRef.current;
                api.cancelVideoImageList(cancelId).catch(() => { });
            }
        };
    }, [id]);

    useEffect(() => {
        window.scrollTo(0, 0);
        setVideo(null);
        setNextVideoId(null);
        setIsError(false);
        setShowImageList(false);
        setImageList([]);
        setIsLoadingImageListSynced(false);
        setImageListProgress(0);
        if (pollingIntervalRef.current) {
            clearInterval(pollingIntervalRef.current);
            pollingIntervalRef.current = null;
        }
    }, [id]);

    const startProgressPolling = (videoId) => {
        setImageListProgress(0);
        pollingIntervalRef.current = setInterval(async () => {
            try {
                const result = await api.getVideoImageListProgress(videoId);
                setImageListProgress(result.progress || 0);
            } catch (e) {
                // エラーは無視して続行
            }
        }, 500);
    };

    const stopProgressPolling = () => {
        if (pollingIntervalRef.current) {
            clearInterval(pollingIntervalRef.current);
            pollingIntervalRef.current = null;
        }
        setImageListProgress(0);
    };

    const toggleImageList = async () => {
        if (isLoadingImageList) {
            return;
        }

        if (showImageList) {
            setShowImageList(false);
            return;
        }

        if (!video.duration || isNaN(video.duration) || video.duration <= 10) {
            showToast('10秒以下の動画、または長さが不明な動画はイメージリストを作成できません。', 'error');
            return;
        }

        setShowImageList(true);

        if (imageList.length > 0) {
            return;
        }

        setIsLoadingImageListSynced(true);
        startProgressPolling(id);
        try {
            const list = await api.getVideoImageList(id, maxCount);
            setImageList(list);
        } catch (err) {
            console.error('[WatchPage] getVideoImageList failed:', err);
            if (err.status === 499) {
                // キャンセルはトーストなし
            } else if (err.status === 504) {
                showToast(err.message || '画像生成がタイムアウトしました', 'error');
            } else {
                showToast(err.message || 'イメージリストの取得に失敗しました', 'error');
            }
            setShowImageList(false);
        } finally {
            stopProgressPolling();
            setIsLoadingImageListSynced(false);
        }
    };

    const handleImageClick = (position) => {
        if (playerRef.current && playerRef.current.seekTo) {
            playerRef.current.seekTo(position);
        }
        window.scrollTo({ top: 0, behavior: 'auto' });
    };

    const handleMaxCountChange = (value) => {
        setMaxCount(value);
        localStorage.setItem('image_list_max_count', value.toString());
    };

    const handleCancelImageList = async () => {
        try {
            await api.cancelVideoImageList(id);
        } catch (e) {
            // キャンセル要求のエラーは無視
        }
    };

    const handleRecreateImageList = async () => {
        if (isLoadingImageList) {
            return;
        }
        setIsLoadingImageListSynced(true);
        startProgressPolling(id);
        try {
            const list = await api.getVideoImageList(id, maxCount, true);
            setImageList(list);
            showToast('イメージリストを再作成しました', 'success');
        } catch (err) {
            console.error('[WatchPage] recreate image list failed:', err);
            if (err.status === 499) {
                showToast('画像生成をキャンセルしました', 'info');
                // キャンセル時はイメージリストを閉じて初期化する
                setImageList([]);
                setShowImageList(false);
            } else if (err.status === 504) {
                showToast(err.message || '画像生成がタイムアウトしました', 'error');
            } else {
                showToast(err.message || 'イメージリストの再作成に失敗しました', 'error');
            }
        } finally {
            stopProgressPolling();
            setIsLoadingImageListSynced(false);
        }
    };

    useEffect(() => {
        if (video && video.filename) {
            const filenameToDisplay = videoName(video, showExtension, showDisplayName);
            document.title = `${filenameToDisplay} - LadyTube`;
        }
    }, [video, showExtension, showDisplayName]);

    useEffect(() => {
        api.getVideo(id)
            .then(data => {
                setVideo(data.video);
                setRelatedVideos(data.relatedVideos || []);
                setNextVideoId(data.nextVideoId || null);
            })
            .catch(e => {
                console.error('[WatchPage] getVideo failed:', e);
                setIsError(true);
            });

        api.getTags()
            .then(setKnownTags)
            .catch(err => console.error('[WatchPage] getTags failed:', err));

        api.getScreenshots(id)
            .then(setScreenshots)
            .catch(err => console.error('[WatchPage] getScreenshots failed:', err));
    }, [id, navigate]);

    const [selectedScreenshot, setSelectedScreenshot] = useState(null);
    const [isEditingTags, setIsEditingTags] = useState(false);

    const [isProbeDialogOpen, setIsProbeDialogOpen] = useState(false);

    const VideoProbeDialog = ({ isOpen, onClose, videoId }) => {
        const [info, setInfo] = useState(null);
        const [loading, setLoading] = useState(true);
        const [error, setError] = useState(null);
        const NO_DATA = '?';

        useEffect(() => {
            if (isOpen && videoId) {
                setLoading(true);
                setError(null);
                api.getVideoProbeInfo(videoId)
                    .then(data => setInfo(data))
                    .catch(err => setError(err.message))
                    .finally(() => setLoading(false));
            } else {
                setInfo(null);
            }
        }, [isOpen, videoId]);

        if (!isOpen) return null;

        const calcFps = (expression) => {
            const parts = expression.split('/');
            return (Number(parts[0]) / Number(parts[1])).toFixed(3);
        };

        return (
            <div className={styles.overlay} onClick={onClose}>
                <div className={styles.probeDialog} onClick={e => e.stopPropagation()}>
                    <div className={styles.probeHeader}>
                        <h3 className={styles.probeTitle}>コーデック情報</h3>
                        <button onClick={onClose} className={styles.probeCloseButton}>
                            <X size={20} />
                        </button>
                    </div>

                    <div className={styles.probeContent}>
                        {loading && (
                            <div className={styles.probeLoading}>
                                読み込み中<LoadingDots />
                            </div>
                        )}
                        {error && <div style={{ color: theme.colors.status.error }}>エラー: {error}</div>}

                        {info && (
                            <div className={styles.probeInfoWrapper}>
                                <div className={styles.probeSection}>
                                    <h4 className={styles.probeSectionTitle}>コンテナ</h4>
                                    <div className={styles.probeGrid}>
                                        <div>形式</div>
                                        <div>{info.format.format_name || NO_DATA}</div>
                                        <div>説明</div>
                                        <div>{info.format.format_long_name || NO_DATA}</div>
                                        <div>総ビットレート</div>
                                        <div>{info.format.bit_rate ? Math.round(info.format.bit_rate / 1000).toLocaleString() : NO_DATA} Kbps</div>
                                    </div>
                                </div>

                                {info.streams.filter(s => s.codec_type === 'video').map((stream, i) => (
                                    <div key={`video-${i}`} className={styles.probeSection}>
                                        <h4 className={styles.probeSectionTitle}>映像 #{i + 1}</h4>
                                        <div className={styles.probeGrid}>
                                            <div>コーデック</div>
                                            <div>{stream.codec_name || NO_DATA}</div>
                                            <div>説明</div>
                                            <div>{stream.codec_long_name || NO_DATA}</div>
                                            <div>解像度</div>
                                            <div>{stream.width || NO_DATA} x {stream.height || NO_DATA}</div>
                                            <div>アスペクト比</div>
                                            <div>{stream.display_aspect_ratio || NO_DATA}</div>
                                            <div>フレームレート</div>
                                            <div>{stream.avg_frame_rate ? `${stream.avg_frame_rate} (${calcFps(stream.avg_frame_rate)} fps)` : NO_DATA}</div>
                                            <div>ビットレート</div>
                                            <div>{stream.bit_rate ? `${Math.round(stream.bit_rate / 1000).toLocaleString()} Kbps` : NO_DATA}</div>
                                        </div>
                                    </div>
                                ))}

                                {info.streams.filter(s => s.codec_type === 'audio').map((stream, i) => (
                                    <div key={`audio-${i}`} className={styles.probeSection}>
                                        <h4 className={styles.probeSectionTitle}>音声 #{i + 1}</h4>
                                        <div className={styles.probeGrid}>
                                            <div>コーデック</div>
                                            <div>{stream.codec_name || NO_DATA}</div>
                                            <div>説明</div>
                                            <div>{stream.codec_long_name || NO_DATA}</div>
                                            <div>チャンネル</div>
                                            <div>{stream.channels || NO_DATA} ch ({stream.channel_layout || NO_DATA})</div>
                                            <div>サンプルレート</div>
                                            <div>{stream.sample_rate || NO_DATA} Hz</div>
                                            <div>ビットレート</div>
                                            <div>{stream.bit_rate ? `${Math.round(stream.bit_rate / 1000).toLocaleString()} Kbps` : NO_DATA}</div>
                                            <div>言語</div>
                                            <div>{stream.tags && stream.tags.language ? stream.tags.language : NO_DATA}</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    };

    const handleCaptureScreenshot = async () => {
        console.log('[WatchPage] handleCaptureScreenshot triggered');
        if (!playerRef.current) {
            console.error('[WatchPage] playerRef.current is null!');
            return;
        }
        if (isCapturing) {
            console.log('[WatchPage] Capture already in progress, skipping');
            return;
        }

        let time = 0;
        try {
            time = playerRef.current.getCurrentTime();
            console.log('[WatchPage] Current time from player:', time);
        } catch (err) {
            console.error('[WatchPage] Failed to get current time from player:', err);
            showToast('プレイヤー情報の取得に失敗しました: ' + err.message, 'error');
            return;
        }

        setIsCapturing(true);
        console.log('[WatchPage] Capturing screenshot at:', time);
        try {
            const res = await api.captureScreenshot(id, time);
            if (res.success) {
                const updatedScreenshots = await api.getScreenshots(id);
                setScreenshots(updatedScreenshots);

                const newlyCreatedScreenshot = updatedScreenshots.find(s => s.id === res.screenshot_id);
                if (newlyCreatedScreenshot) {
                    const thumbnailElement = (
                        <img
                            src={`/api/screenshot/${newlyCreatedScreenshot.id}/image`}
                            alt="Screenshot"
                            className={styles.toastThumbnail}
                        />
                    );
                    const isFullscreen = document.fullscreenElement !== null;
                    if (isFullscreen) {
                        if (playerRef.current.showToast) {
                            playerRef.current.showToast('スクリーンショットを取得しました', thumbnailElement);
                        }
                    } else {
                        showToast('スクリーンショットを取得しました', 'success', thumbnailElement);
                    }
                }
            } else {
                throw new Error('Screenshot failed');
            }
        } catch (e) {
            console.error('[WatchPage] Screenshot capture failed:', e);
            showToast('スクリーンショットの取得に失敗しました: ' + e.message, 'error');
        } finally {
            setIsCapturing(false);
        }
    };

    const handleVideoLoadedMetadata = (e) => {
        const video = e.target;
        if (video && video.videoWidth && video.videoHeight) {
            setPlayerAspectRatio(`${video.videoWidth}/${video.videoHeight}`);
        }
    };

    const handleScreenshotClick = (shot) => {
        setSelectedScreenshot(shot);
    };

    const handleMenuAction = (action) => {
        if (!selectedScreenshot) return;

        switch (action) {
            case 'play':
                if (playerRef.current && playerRef.current.seekTo) {
                    playerRef.current.seekTo(selectedScreenshot.timestamp);
                }
                break;
            case 'thumbnail':
                handleSetThumbnail(selectedScreenshot);
                break;
            case 'tags':
                // LadyTube: スクリーンショットのタグ (v3.18.0)。その動画のタグを先に出す
                editShotTags(selectedScreenshot, {
                    videoTags: video && video.tags ? video.tags.split('\n').filter(t => t.trim()) : [],
                    onSaved: (shotId, tags) => setScreenshots(prev => prev.map(s => (s.id === shotId ? { ...s, tags } : s))),
                });
                break;
            case 'delete':
                handleDeleteScreenshot(selectedScreenshot);
                break;
        }
        setSelectedScreenshot(null);
    };

    const handleSetThumbnail = async (shot) => {
        try {
            await api.setThumbnail(id, shot.id);
            showToast('サムネイルを設定しました', 'success', (
                <img
                    src={`/api/screenshot/${shot.id}/image`}
                    alt="Thumbnail"
                    className={styles.setThumbnailToast}
                />
            ));
        } catch (e) {
            showToast('サムネイルの設定に失敗しました: ' + e.message, 'error');
        }
    };

    const handleDeleteScreenshot = async (shot) => {
        const isConfirmed = await confirm('このスクリーンショットを削除しますか？', { title: '削除確認', confirmLabel: '削除' });
        if (!isConfirmed) return;

        try {
            await api.deleteScreenshot(shot.id);
            setScreenshots(prev => prev.filter(s => s.id !== shot.id));
            showToast('削除しました', 'success');
        } catch (e) {
            showToast('削除に失敗しました: ' + e.message, 'error');
        }
    };

    if (isError) {
        return (
            <div className={styles.errorPage}>
                <Navbar />
                <div className={styles.errorBox}>
                    <div className={styles.errorTitle}>
                        ファイルが見つかりません
                    </div>
                    <div className={styles.errorDescription}>
                        移動または削除されています。
                    </div>
                </div>
            </div>
        );
    }

    if (!video) {
        return (
            <div className={styles.loadingPage}>
                <Navbar />
                <div className={styles.loadingContainer}>
                    <div className={styles.loadingOverlayWrapper}>
                        <LoadingDots className={styles.loadingDotsLarge} />
                        <div className={styles.loadingText}>読み込み中...</div>
                    </div>
                </div>
            </div>
        );
    }

    const currentTags = video.tags ? video.tags.split('\n').filter(t => t.trim()) : [];
    const meta = extMeta && extMeta.id === String(video.id) ? extMeta.meta : null;
    const releaseDate = meta ? meta.release_date : video.ext_release_date;

    return (
        <div className={styles.page} data-wlext-std="page">
            <Navbar />

            {/* Screenshot Menu Overlay */}
            {selectedScreenshot && (
                <div className={styles.overlay} onClick={() => setSelectedScreenshot(null)}>
                    <div className={styles.menuDialog} onClick={e => e.stopPropagation()}>
                        <div className={styles.screenshotMenuPreviewContainer}>
                            <div className={styles.screenshotMenuPreviewBox}>
                                <img
                                    src={`/api/screenshot/${selectedScreenshot.id}/image`}
                                    alt="Selected screenshot"
                                    className={styles.screenshotMenuPreviewImage}
                                />
                            </div>
                        </div>

                        <div className={styles.screenshotMenuActions}>
                            <button onClick={() => handleMenuAction('play')} className={styles.menuButton}>
                                <Play size={20} fill="currentColor" /> ここから再生
                            </button>
                            <button onClick={() => handleMenuAction('thumbnail')} className={styles.menuButton}>
                                <Image size={20} /> この画像をサムネイルにする
                            </button>
                            <button onClick={() => handleMenuAction('tags')} className={styles.menuButton}>
                                <Tag size={20} /> タグ{selectedScreenshot.tags && selectedScreenshot.tags.length > 0 ? '（' + selectedScreenshot.tags.join('、') + '）' : ''}
                            </button>
                            <button onClick={() => handleMenuAction('delete')} className={styles.deleteButton}>
                                <Trash2 size={20} /> 削除
                            </button>
                        </div>

                        <button
                            onClick={() => setSelectedScreenshot(null)}
                            className={styles.screenshotMenuCancelButton}
                        >
                            キャンセル
                        </button>
                    </div>
                </div>
            )}

            {/* Combined Edit Dialog */}
            {isEditingTags && (
                <VideoInfoEditDialog
                    video={video}
                    isOpen={isEditingTags}
                    onClose={() => setIsEditingTags(false)}
                    onUpdate={(updatedVideo) => setVideo(updatedVideo)}
                />
            )}

            {/* Video Probe Dialog */}
            {isProbeDialogOpen && (
                <VideoProbeDialog
                    isOpen={isProbeDialogOpen}
                    onClose={() => setIsProbeDialogOpen(false)}
                    videoId={video.id}
                />
            )}

            {/* Video Player Section */}
            <div className={styles.playerSection} data-wlext-std="player">
                <div
                    className={styles.playerWrapper}
                    data-wlext-std="player-wrapper"
                    style={{ '--aspect-ratio': playerAspectRatio }}
                >
                    <Player
                        ref={playerRef}
                        video={video}
                        initialTime={startTime}
                        onClose={() => navigate('/')}
                        isEmbedded={true}
                        onCapture={handleCaptureScreenshot}
                        isCapturing={isCapturing}
                        onLoadedMetadata={handleVideoLoadedMetadata}
                        onVideoUpdate={(updatedVideo) => setVideo(updatedVideo)}
                        onVideoSelect={(selectedVideo) => navigate(`/watch/${selectedVideo.id}`)}
                        screenshots={screenshots}
                        renderExtraControls={(className) => (
                            <>
                                <ExtQueueButton key={'queue-' + video.id} className={className} videoId={video.id} />
                                <ExtLayoutButton className={className} standard={stdMode} onToggle={toggleStdMode} />
                            </>
                        )}
                    />
                </div>
            </div>

            {showImageList && (
                isLoadingImageList ? (
                    <div className={styles.imageListLoading} data-wlext-std="imagelist-loading">
                        <div className={styles.imageListLoadingRow}>
                            <span>画像を生成中... {imageListProgress}%</span>
                            <button
                                onClick={handleCancelImageList}
                                className={styles.normalButton}
                            >
                                キャンセル
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        <div className={styles.imageListContainer} data-wlext-std="imagelist" style={{ marginBottom: 0 }}>
                            {imageList.map((img, i) => (
                                <div
                                    key={i}
                                    className={styles.imageListItemWrapper}
                                    style={{ height: isLargeImageList ? '100px' : '60px' }}
                                    onClick={() => handleImageClick(img.position)}
                                    title={`${formatDuration(img.position)}`}
                                >
                                    <img
                                        src={img.url}
                                        alt={`Image at ${img.position}`}
                                        className={styles.imageListItem}
                                        loading="lazy"
                                    />
                                </div>
                            ))}
                        </div>
                        <div className={styles.imageListControls} data-wlext-std="imagelist-controls">
                            <label style={{ marginRight: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', userSelect: 'none', fontSize: '0.8rem', color: theme.colors.text.secondary }}>
                                <span>大きく表示</span>
                                <div style={{ position: 'relative', width: '36px', height: '20px' }}>
                                    <input
                                        type="checkbox"
                                        checked={isLargeImageList}
                                        onChange={(e) => handleLargeImageListChange(e.target.checked)}
                                        style={{ opacity: 0, width: 0, height: 0, position: 'absolute' }}
                                    />
                                    <div style={{
                                        position: 'absolute',
                                        top: 0,
                                        left: 0,
                                        right: 0,
                                        bottom: 0,
                                        backgroundColor: isLargeImageList ? '#3b82f6' : '#4b5563',
                                        borderRadius: '20px',
                                    }}>
                                        <div style={{
                                            position: 'absolute',
                                            top: '2px',
                                            left: isLargeImageList ? '18px' : '2px',
                                            width: '16px',
                                            height: '16px',
                                            backgroundColor: 'white',
                                            borderRadius: '50%',
                                            transition: 'left 0.2s',
                                            boxShadow: '0 1px 3px rgba(0,0,0,0.4)'
                                        }} />
                                    </div>
                                </div>
                            </label>
                            <div>
                                <select
                                    value={maxCount}
                                    onChange={(e) => handleMaxCountChange(Number(e.target.value))}
                                    style={{
                                        backgroundColor: theme.colors.bg.input,
                                        color: theme.colors.text.primary,
                                        border: `1px solid ${theme.colors.border.primary}`,
                                        borderRadius: '4px',
                                        padding: '2px 8px',
                                        fontSize: '0.8rem',
                                        outline: 'none',
                                        cursor: 'pointer'
                                    }}
                                >
                                    {[30, 40, 50, 60].map(val => (
                                        <option key={val} value={val}>{val}枚</option>
                                    ))}
                                </select>
                                <button
                                    onClick={handleRecreateImageList}
                                    className={styles.normalButton}
                                >
                                    再作成
                                </button>
                            </div>
                        </div>
                    </>
                )
            )}

            <div className={styles.pageContentContainer} data-wlext-std="content">

                {/* Screenshots Section (Full width) */}
                <div className={styles.screenshotsSection} data-wlext-std="screenshots">
                    <div className={styles.screenshotsGrid} data-wlext-std="screenshots-grid">
                        {/* LadyTube: カバー画像 (URL の id ではなく読み込んだ動画の id。切り替えの最初の描画で前の動画の欄に出さない) */}
                        <CoverCard key={video.id} videoId={video.id} />
                        {screenshots.length > 0 ? screenshots.map((shot, i) => (
                            <div
                                key={i}
                                onClick={() => handleScreenshotClick(shot)}
                                onMouseDown={(e) => {
                                    if (e.button === 1) {
                                        e.preventDefault();
                                        if (playerRef.current?.seekTo) {
                                            playerRef.current.seekTo(shot.timestamp);
                                        }
                                    }
                                }}
                                className={styles.screenshotCard}
                                data-wlext-std="screenshot-card"
                            >
                                <div className={styles.screenshotImageWrapper} data-wlext-std="screenshot-wrapper">
                                    <img
                                        src={`/api/screenshot/${shot.id}/image`}
                                        alt={`Screenshot at ${shot.timestamp}`}
                                        className={styles.screenshotImage}
                                        data-wlext-std="screenshot-image"
                                    />
                                    <div className={styles.screenshotTimestamp}>
                                        {formatDuration(shot.timestamp)}
                                    </div>
                                    {/* LadyTube: 自動作成の印 (v3.19.0。右上) */}
                                    {shot.auto && <div className="wlext-shot-auto" title="自動で作成したスクリーンショット">自動</div>}
                                    {/* LadyTube: スクリーンショットのタグ (v3.18.0)。先頭のタグ +残りの数。全部は title */}
                                    {shot.tags && shot.tags.length > 0 && (
                                        <div className="wlext-shot-tags" title={shot.tags.join('、')}>
                                            {shot.tags[0] + (shot.tags.length > 1 ? ' +' + (shot.tags.length - 1) : '')}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )) : (
                            <div className={styles.noScreenshots} data-wlext-std="no-screenshots">
                                スクリーンショットはありません
                                {/* LadyTube: スクリーンショットの自動作成 (v3.19.0)。10秒以下の動画には作らない (サーバーと同じ) */}
                                {video.duration > 10 && <button className="wlext-btn wlext-autoshot-btn" title="先頭と末尾を除いた区間から、等間隔に自動で撮ります"
                                    onClick={() => openAutoShots([video.id], () => api.getScreenshots(video.id).then(setScreenshots, () => { /* 読み直せなければ、再読み込みで出る */ }))}>自動で作成</button>}
                            </div>
                        )}
                    </div>
                    {screenshots.length > 0 && <ScreenshotSizeSlider /> /* LadyTube: 表示サイズ */}
                </div>

                {/* Title & Tags (Full width) */}
                <div style={{ marginBottom: '1.5rem' }} data-wlext-std="title">
                    {/* LadyTube: 文字を選ぶと「検索ワード」のボタン (data-wlext-pick。ExtSearchWords.jsx の ExtPickWord。v3.14.0) */}
                    <h1 className={styles.videoInfoTitle} data-wlext-pick="">
                        {videoName(video, showExtension, showDisplayName)}{video.display_name ? ` ${video.display_name}` : ''}
                        {/* LadyTube: 作品のページへのリンク (詳細情報の URL。v3.15.0) */}
                        {meta?.url && <ExtTitleUrl url={meta.url} />}
                    </h1>
                    {/* LadyTube: 再生回数・公開日・評価 (★) を1行に (v3.13.0)。公開日は「N年Mヶ月前」だけで、年月日はマウスを載せると出る。
                        ファイルの更新日時とフォルダ名は詳細欄のファイル情報 (ExtFileInfo)。評価は保存し直したら作り直す */}
                    <div className={styles.videoInfoMeta + ' wlext-watch-subrow'}>
                        <span>
                            {(video.play_count || 0) + ' 回再生'}
                            {releaseDate && <span title={'公開日 ' + formatYmd(releaseDate)}>{'・' + formatYmAgo(releaseDate)}</span>}
                        </span>
                        {meta && <ExtRating key={video.id + ':' + (meta.rating || 0)} videoId={video.id} value={meta.rating} />}
                    </div>

                    {/* LadyTube: 丸ボタン。PC は右下に浮かせ、640px 以下は評価の行の下の操作の列 (v3.24.0。位置は womanlive-ext.css の .wlext-actionrow)。
                        本体のタグ編集ボタン (FAB) の代わりに、動画情報を検索 / タグを編集 (グループ対応) / 詳細情報を編集。本体のイメージリストのボタンは列の左端 */}
                    <ExtWatchFabs videoId={video.id} onDeleted={leaveDeleted}>
                        <button onClick={toggleImageList} className={styles.imageListFab + ' wlext-actionbtn'} data-wlext-std="imagelist-fab" title="イメージリスト">
                            <LayoutGrid size={16} />
                            <span className="wlext-fab-label">イメージ</span>
                        </button>
                    </ExtWatchFabs>

                    {/* LadyTube: 出演者 (タグの上に、タグと同じ高さの枠で。v3.15.0) */}
                    {meta && <ExtPerformerPills meta={meta} />}

                    {/* Tags */}
                    <div className={styles.tagList}>
                        {currentTags.map((tag, i) => (
                            <Link key={i} to={`/search?q=${encodeURIComponent(tag)}`} className={styles.tagLink}>
                                {tag}
                            </Link>
                        ))}
                    </div>

                    {/* LadyTube: タイトル・動画ファイル名・作品紹介の文字を選んだときの「検索ワード」のボタン (v3.14.0) */}
                    <ExtPickWord />
                </div>

                {/* LadyTube: 標準モードの作品紹介 (v3.13.0)。右欄 (詳細欄の中) ではなくタイトルの下に出す。詳細欄の中のものとは CSS (body.wlext-std) で出し分ける */}
                {meta?.summary && <ExtSummary key={video.id + ':' + meta.summary} text={meta.summary} className="wlext-summary-std" />}

                {/* Information, Transcode, Folder & Next Video Row */}
                <div className={styles.infoLayoutContainer} data-wlext-std="info">
                    {/* Left: Info details */}
                    <div className={styles.infoLeftColumn}>
                        {/* LadyTube: ジャンルと作品情報 (品番など) の拡張メタデータ (出演者は v3.15.0 からタイトルの下) */}
                        {meta && <ExtMetaBlock meta={meta} />}
                        {/* LadyTube: 本体の詳細 (長さ・サイズ・日時・場所) の代わりに、ファイル情報の欄 (動画ファイル名・フォルダ名も。v3.13.0) */}
                        <ExtFileInfo video={video} />

                        {/* Transcode Section */}
                        <div className={styles.infoBox}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.75rem', cursor: 'pointer', userSelect: 'none' }}>
                                    <span>トランスコード再生</span>
                                    <div style={{ position: 'relative', width: '36px', height: '20px' }}>
                                        <input
                                            type="checkbox"
                                            checked={video.use_transcode === 1}
                                            onChange={async (e) => {
                                                const newVal = e.target.checked ? 1 : 0;
                                                try {
                                                    await api.updateTranscodeSettings(id, newVal);
                                                    setVideo(prev => ({ ...prev, use_transcode: newVal }));
                                                    showToast(newVal ? 'トランスコードを有効にしました' : 'トランスコードを無効にしました', 'success');
                                                } catch (err) {
                                                    showToast('設定の保存に失敗しました: ' + err.message, 'error');
                                                }
                                            }}
                                            style={{ opacity: 0, width: 0, height: 0, position: 'absolute' }}
                                        />
                                        <div style={{
                                            position: 'absolute',
                                            top: 0,
                                            left: 0,
                                            right: 0,
                                            bottom: 0,
                                            backgroundColor: video.use_transcode === 1 ? theme.colors.accent.solid : '#4b5563',
                                            borderRadius: '20px',
                                            transition: 'background-color 0.2s',
                                        }}>
                                            <div style={{
                                                position: 'absolute',
                                                top: '2px',
                                                left: video.use_transcode === 1 ? '18px' : '2px',
                                                width: '16px',
                                                height: '16px',
                                                backgroundColor: 'white',
                                                borderRadius: '50%',
                                                transition: 'left 0.2s',
                                                boxShadow: '0 1px 3px rgba(0,0,0,0.4)'
                                            }} />
                                        </div>
                                    </div>
                                </label>

                                <button
                                    onClick={() => setIsProbeDialogOpen(true)}
                                    className={styles.normalButton}
                                >
                                    コーデック情報
                                </button>
                            </div>
                        </div>

                        {/* LadyTube: 端末に保存 / アプリで開く (タッチ端末のみ) */}
                        {isTouch && <MobileActions videoId={video.id} boxClassName={styles.infoBox} buttonClassName={styles.normalButton} />}
                        {/* LadyTube: 個人用モジュールなどの欄 (メタデータチェックなど) */}
                        <ExtWatchExtras videoId={video.id} boxClassName={styles.infoBox} buttonClassName={styles.normalButton} />

                        {/* Local execution commands (localhost only) */}
                        {isLocalhost && !isTouch && (
                            <div className={styles.infoBox}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    <button
                                        onClick={async () => {
                                            try {
                                                await api.openVideoFolder(id);
                                            } catch (err) {
                                                showToast('フォルダーを開くのに失敗しました: ' + err.message, 'error');
                                            }
                                        }}
                                        className={styles.normalButton}
                                    >
                                        フォルダーを開く
                                    </button>
                                    <button
                                        onClick={async () => {
                                            try {
                                                await api.openVideoApp(id);
                                            } catch (err) {
                                                showToast('アプリの実行に失敗しました: ' + err.message, 'error');
                                            }
                                        }}
                                        className={styles.normalButton}
                                    >
                                        アプリで再生
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>

                {/* Related Videos Section (Full width) */}
                <div style={{ marginTop: '1rem' }} data-wlext-std="related">
                    <h3 style={{ fontSize: '1rem', fontWeight: 'bold', marginBottom: '1rem', color: theme.colors.text.secondary }}>関連動画</h3>
                    <VideoList
                        videos={relatedVideos}
                        onPlay={(v, o) => navigate(watchPath(v.id, o && o.t), { replace: !!(o && o.replace) })}
                        viewMode="grid-sm"
                        highlightedId={nextVideoId}
                        onVideoUpdate={(updatedVideo) => {
                            setRelatedVideos(prev => prev.map(v => v.id === updatedVideo.id ? updatedVideo : v));
                        }}
                        showPreviewControls={showPreviewControls}
                        showThumbnailButton={showThumbnailButton}
                        showEditButton={showEditButton}
                    />
                </div>

            </div>
            {/* LadyTube: 標準モードの右欄の見出しと一覧 (表示は body の末尾)。動画 id は読み込めた動画のもの */}
            <ExtStandard vid={String(video.id)} standard={stdMode} imageListOpen={showImageList}
                relatedIds={relatedVideos.map(v => v.id)} nextVideoId={nextVideoId} />
        </div>
    );
}
