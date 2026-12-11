import { Fragment, useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { css } from '@linaria/core';
import Navbar from '../components/Navbar';
import { theme } from '../theme';
import { api } from '../services/api';
import { extApi } from '../services/extApi';
import ExtSelectionFabs from '../components/ExtSelection';
import { openShotBulkMenu } from '../utils/screenshotTags';
import { openExtDialog } from '../utils/extDialog';
import { pressable } from '../utils/pressable';
import { ExtConfirm } from '../components/ExtDialog';
import { isLocalPC } from '../utils/library';
import { toast } from '../utils/toast';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Linaria styles
const styles = {
    page: css`
        min-height: 100vh;
        padding-top: 4rem;
        padding-bottom: 4rem;
        box-sizing: border-box;
        background-color: ${theme.colors.bg.primary};
    `,
    content: css`
        max-width: 1280px;
        margin: 0 auto;
        padding: 1rem;
    `,
    header: css`
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 0.75rem;
        margin-bottom: 1.5rem;
    `,
    title: css`
        color: ${theme.colors.text.secondary};
        font-size: 0.9rem;
        font-weight: 500;
        margin: 0;
        display: flex;
        align-items: center;
        white-space: nowrap;
    `,
    countNumber: css`
        color: ${theme.colors.text.primary};
        font-size: 1.25rem;
        font-weight: bold;
        margin-right: 0.25rem;
    `,
    headerControls: css`
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 0.75rem;
    `,
    tagSelect: css`
        background-color: ${theme.colors.bg.tertiary};
        color: ${theme.colors.text.primary};
        border: 1px solid ${theme.colors.border.primary};
        border-radius: 0.25rem;
        padding: 0.4rem 0.5rem;
        font-size: 0.875rem;
        max-width: 14rem;
    `,
    perPageGroup: css`
        display: flex;
        align-items: center;
        gap: 0.25rem;
        background-color: ${theme.colors.bg.tertiary};
        padding: 0.25rem;
        border-radius: 0.25rem;
        border: 1px solid ${theme.colors.border.primary};
        font-size: 0.875rem;
        font-family: monospace;
    `,
    perPageButton: css`
        padding: 0.375rem 0.6rem;
        border-radius: 0.25rem;
        cursor: pointer;
        user-select: none;
        color: ${theme.colors.text.secondary};
        font-size: 0.875rem;
        font-weight: 500;
        &:hover {
            background-color: ${theme.colors.bg.hover};
            color: ${theme.colors.text.primary};
        }
        &.active {
            background-color: ${theme.colors.accent.solid};
            color: ${theme.colors.text.inverse};
            font-weight: bold;
        }
    `,
    sortContainer: css`
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        font-size: 0.875rem;
    `,
    sortButtonBase: css`
        cursor: pointer;
        padding: 0.375rem 0.75rem;
        border-radius: 0.25rem;
        user-select: none;
    `,
    sortButtonActive: css`
        background-color: ${theme.colors.accent.solid};
        color: white;
        font-weight: bold;
    `,
    sortButtonInactive: css`
        color: ${theme.colors.text.secondary};
        background-color: transparent;
        &:hover {
            color: ${theme.colors.text.primary};
        }
    `,
    grid: css`
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
        gap: 14px;
    `,
    // LadyTube: 並びの値 (メーカー・シリーズ・動画名・公開日) が変わるところの見出し (v3.20.0)
    groupHead: css`
        grid-column: 1 / -1;
        margin-top: 0.75rem;
        padding: 0 0.1rem 0.3rem;
        border-bottom: 1px solid ${theme.colors.border.primary};
        color: ${theme.colors.text.primary};
        font-size: 0.9rem;
        font-weight: 600;
        overflow-wrap: anywhere;
        &:first-child {
            margin-top: 0;
        }
    `,
    card: css`
        aspect-ratio: 16/9;
        background-color: black;
        cursor: pointer;
        overflow: hidden;
        position: relative;
        border-radius: 4px;
        display: block;
        text-decoration: none;
        color: inherit;
    `,
    empty: css`
        text-align: center;
        color: ${theme.colors.text.secondary};
        margin-top: 5rem;
    `,
    paginationContainer: css`
        display: flex;
        justify-content: flex-start;
        align-items: center;
        gap: 0.5rem;
        margin-top: 2.5rem;
        flex-wrap: wrap;
        font-family: monospace;
        font-size: 1rem;
    `,
    pageButton: css`
        display: flex;
        align-items: center;
        justify-content: center;
        min-width: 2.5rem;
        height: 2.5rem;
        padding: 0 0.5rem;
        border-radius: 0.25rem;
        user-select: none;
        cursor: pointer;
        color: ${theme.colors.text.primary};
        &:hover:not(.active):not(.disabled) {
            background-color: ${theme.colors.bg.hover};
        }
        &.active {
            background-color: ${theme.colors.accent.solid};
            color: ${theme.colors.text.inverse};
            font-weight: bold;
            transform: scale(1.05);
            box-shadow: 0 4px 6px rgba(0,0,0,0.1);
        }
        &.disabled {
            color: ${theme.colors.text.secondary};
            cursor: default;
            opacity: 0.4;
        }
    `,
};

// LadyTube: 並びのボタン (v3.20.0)。keys は [最初の向き, 押し直したときの向き]。サーバーは server/ext/routes/screenshottags.js の galleryOrder
const SORT_OPTIONS = [
    { keys: ['recent', 'recent_asc'], label: '最近' },
    { keys: ['name_asc', 'name_desc'], label: 'ファイル名' },
    { keys: ['displayname_asc', 'displayname_desc'], label: '表示名' },
    { keys: ['maker_asc', 'maker_desc'], label: 'メーカー' },
    { keys: ['series_asc', 'series_desc'], label: 'シリーズ' },
    { keys: ['release_desc', 'release_asc'], label: '公開日' },
    { keys: ['random'], label: 'ランダム' },
];

// 並びの値が変わるところに出す見出し。名前・メーカー・シリーズ・公開日の並びのときだけ (最近・ランダムは null)。
// 動画名の並びは、同じ名前の別の動画を分けるため動画の id で区切る
const headOf = (sort, shot) => {
    const t = (v) => String(v == null ? '' : v).trim();
    switch (sort.replace(/_(asc|desc)$/, '')) {
        case 'name': return { key: 'v' + shot.video_id, text: shot.filename || '' };
        case 'displayname': return { key: 'v' + shot.video_id, text: shot.ext_display_name || shot.filename || '' };
        case 'maker': return { key: 'm' + t(shot.ext_maker), text: t(shot.ext_maker) || 'メーカー未設定' };
        case 'series': return { key: 's' + t(shot.ext_series), text: t(shot.ext_series) || 'シリーズなし' };
        case 'release': return { key: 'r' + t(shot.ext_release_date), text: t(shot.ext_release_date) || '公開日なし' };
        default: return null;
    }
};

export default function ScreenshotGalleryPage() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const pageParam = parseInt(searchParams.get('page'), 10);
    const currentPage = !isNaN(pageParam) && pageParam > 0 ? pageParam : 1;
    const sort = searchParams.get('sort') || 'recent';
    const seed = searchParams.get('seed') || '';
    // LadyTube: スクリーンショットのタグ (v3.18.0)。tag = タグ名での絞り込み、'#none' = タグの無いスクリーンショット (# 始まりはタグ名にならない)
    const tagParam = searchParams.get('tag') || '';
    // LadyTube: 自動作成か手動か (v3.19.0)。'1' = 自動作成のスクリーンショットだけ、'0' = 手動で撮ったものだけ
    const autoParam = searchParams.get('auto') === '1' ? '1' : searchParams.get('auto') === '0' ? '0' : '';

    // LadyTube: 200・400 を足した (v3.20.0。本体は 40・60・100)
    const allowedPerPages = [40, 60, 100, 200, 400];
    const perPageParam = parseInt(searchParams.get('perPage'), 10);
    const defaultPerPage = parseInt(localStorage.getItem('screenshot_perPage'), 10) || 40;
    const itemsPerPage = allowedPerPages.includes(perPageParam)
        ? perPageParam
        : (allowedPerPages.includes(defaultPerPage) ? defaultPerPage : 40);

    const [screenshots, setScreenshots] = useState([]);
    const [shotsSort, setShotsSort] = useState('recent');   // 今の一覧を取ったときの並び (見出しはこれで決める。並びを替えた直後に前の一覧へ見出しを付けない)
    const [totalCount, setTotalCount] = useState(0);
    const [loading, setLoading] = useState(false);
    const [tagCounts, setTagCounts] = useState(null);   // { tags: [{ tag, count }], total, untagged } (絞り込みの選択肢)
    const [autoCounts, setAutoCounts] = useState(null);   // { auto, manual, running } (自動／手動の絞り込みの選択肢。v3.19.0)
    const [selMode, setSelMode] = useState(false);
    const [selected, setSelected] = useState(() => new Map());   // 選んだスクリーンショット (id -> 行)

    // URLの初期パラメータ同期
    useEffect(() => {
        let changed = false;
        const newParams = new URLSearchParams(searchParams);

        if (!newParams.get('page')) {
            newParams.set('page', '1');
            changed = true;
        }
        if (!newParams.get('sort')) {
            newParams.set('sort', 'recent');
            changed = true;
        }
        if (newParams.get('sort') === 'random' && !newParams.get('seed')) {
            newParams.set('seed', Math.floor(Math.random() * 1000000).toString());
            changed = true;
        }
        const currentParamPerPage = parseInt(newParams.get('perPage'), 10);
        if (!allowedPerPages.includes(currentParamPerPage)) {
            newParams.set('perPage', itemsPerPage.toString());
            changed = true;
        }

        if (changed) {
            setSearchParams(newParams, { replace: true });
        }
    }, [searchParams, setSearchParams, itemsPerPage]);

    // perPageがURLパラメータとして有効な場合はlocalStorageにも同期保存
    useEffect(() => {
        if (allowedPerPages.includes(perPageParam)) {
            localStorage.setItem('screenshot_perPage', perPageParam.toString());
        }
    }, [perPageParam]);

    useEffect(() => {
        document.title = 'スクリーンショット - LadyTube';
    }, []);

    const fetchScreenshots = async () => {
        setLoading(true);
        try {
            const params = {
                sort,
                page: currentPage.toString(),
                perPage: itemsPerPage.toString()
            };
            if (sort === 'random' && seed) {
                params.seed = seed;
            }
            if (tagParam === '#none') params.untagged = '1';
            else if (tagParam) params.tag = tagParam;
            if (autoParam) params.auto = autoParam;

            const data = await api.getScreenshotGallery(params);
            const items = data.screenshots || (Array.isArray(data) ? data : []);
            const total = typeof data.total === 'number' ? data.total : items.length;

            setScreenshots(items);
            setShotsSort(sort);
            setTotalCount(total);

            // スクロール位置の復元
            const savedScroll = sessionStorage.getItem('screenshotGalleryScroll');
            if (savedScroll) {
                setTimeout(() => {
                    window.scrollTo(0, parseInt(savedScroll, 10));
                    sessionStorage.removeItem('screenshotGalleryScroll');
                }, 50);
            }
        } catch (err) {
            console.error('Failed to fetch screenshots', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchScreenshots();
    }, [currentPage, sort, seed, itemsPerPage, tagParam, autoParam]);

    const loadTagCounts = () => {
        extApi.screenshotTagCounts().then(setTagCounts, () => { /* 読めなければ絞り込みの選択肢が出ないだけ */ });
        extApi.autoShotCounts().then(setAutoCounts, () => { /* 同上 */ });
    };
    useEffect(() => { loadTagCounts(); }, []);

    const updateParams = (updates, scrollToTop = false) => {
        setSelected(new Map());   // LadyTube: ページ・並び・絞り込みが変わるときは選択を解除する (見えない所の一括操作を避ける。v3.18.0)
        const next = new URLSearchParams(searchParams);
        for (const [key, val] of Object.entries(updates)) {
            if (val === null || val === undefined) {
                next.delete(key);
            } else {
                next.set(key, val.toString());
            }
        }
        setSearchParams(next);
        if (scrollToTop) {
            window.scrollTo(0, 0);
        }
    };

    const handlePerPageChange = (newPerPage) => {
        localStorage.setItem('screenshot_perPage', newPerPage.toString());
        updateParams({ perPage: newPerPage.toString(), page: '1' }, true);
    };

    const handleSortChange = (newSort) => {
        if (newSort === 'random') {
            const newSeed = Math.floor(Math.random() * 1000000).toString();
            updateParams({ sort: 'random', seed: newSeed, page: '1' }, true);
        } else {
            updateParams({ sort: newSort, seed: null, page: '1' }, true);
        }
    };

    const totalPages = Math.ceil(totalCount / itemsPerPage);

    const handlePageChange = (newPage) => {
        if (newPage < 1 || newPage > totalPages || newPage === currentPage) return;
        updateParams({ page: newPage.toString() }, true);
    };

    const handleTagChange = (v) => updateParams({ tag: v || null, page: '1' }, true);
    const handleAutoChange = (v) => updateParams({ auto: v || null, page: '1' }, true);

    // 自動作成したスクリーンショットをすべて消す (サーバーを動かしている PC からだけ。手動で撮ったものは消えない)
    const removeAuto = () => openExtDialog(ExtConfirm, {
        title: '自動作成したスクリーンショットの削除',
        body: <div style={{ fontSize: '0.85rem', lineHeight: 1.7 }}>自動で作成したスクリーンショット {autoCounts ? autoCounts.auto + '枚' : ''}をすべて削除します（付けたタグも消えます）。手動で撮ったスクリーンショットは消えません。元に戻せません。</div>,
        saveLabel: '削除する', danger: true,
        onSave: async (close) => {
            try {
                const r = await extApi.removeAutoShots();
                toast(r.deleted + '枚を削除しました', 'success');
                close();
                if (autoParam === '1') updateParams({ auto: null, page: '1' }); else afterBulk();
            } catch (e) { toast('削除に失敗: ' + e.message, 'error'); }
        },
    });

    // 一括操作のあと: 選択を解除して、一覧と絞り込みの枚数を読み直す
    const afterBulk = () => { setSelected(new Map()); fetchScreenshots(); loadTagCounts(); };

    const handleCardClick = (e, shot) => {
        if (selMode) {
            e.preventDefault();
            setSelected(prev => { const m = new Map(prev); if (m.has(shot.id)) m.delete(shot.id); else m.set(shot.id, shot); return m; });
            return;
        }
        sessionStorage.setItem('screenshotGalleryScroll', window.scrollY.toString());
        if (e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
            e.preventDefault();
            navigate(`/watch/${shot.video_id}?t=${shot.timestamp}`);
        }
    };

    return (
        <div className={styles.page}>
            <Navbar />

            <div className={styles.content}>
                <div className={styles.header}>
                    <h1 className={styles.title}>
                        <span className={styles.countNumber}>{totalCount}</span>
                        <span>のスクリーンショット</span>
                    </h1>
                    <div className={styles.headerControls}>
                        {/* LadyTube: 自動作成か手動か (自動作成が1枚も無いライブラリでは出さない。v3.19.0) */}
                        {autoCounts && (autoCounts.auto > 0 || autoParam) && (
                            <select className={styles.tagSelect} value={autoParam} onChange={(e) => handleAutoChange(e.target.value)} title="自動作成か手動かで絞り込み">
                                <option value="">種類: すべて</option>
                                <option value="0">{'手動 (' + autoCounts.manual + ')'}</option>
                                <option value="1">{'自動作成 (' + autoCounts.auto + ')'}</option>
                            </select>
                        )}
                        <select className={styles.tagSelect} value={tagParam} onChange={(e) => handleTagChange(e.target.value)} title="タグで絞り込み">
                            <option value="">タグ: すべて</option>
                            {tagCounts && <option value="#none">{'タグなし (' + tagCounts.untagged + ')'}</option>}
                            {tagCounts && tagCounts.tags.map(t => <option key={t.tag} value={t.tag}>{t.tag + ' (' + t.count + ')'}</option>)}
                            {tagParam && tagParam !== '#none' && !(tagCounts && tagCounts.tags.some(t => t.tag.toLowerCase() === tagParam.toLowerCase())) && <option value={tagParam}>{tagParam + ' (0)'}</option>}
                        </select>
                        <div className={styles.perPageGroup} title="1ページあたりの表示件数" role="group" aria-label="1ページあたりの表示件数">
                            {allowedPerPages.map(cnt => (
                                <div
                                    key={cnt}
                                    onClick={() => handlePerPageChange(cnt)} {...pressable(itemsPerPage === cnt)}
                                    className={`${styles.perPageButton} ${itemsPerPage === cnt ? 'active' : ''}`}
                                >
                                    {cnt}
                                </div>
                            ))}
                        </div>
                        <div className={styles.sortContainer} role="group" aria-label="並び替え">
                            {SORT_OPTIONS.map(opt => {
                                const active = opt.keys.includes(sort);
                                const arrow = opt.keys.length > 1 && active ? (sort.endsWith('_asc') ? ' ↑' : ' ↓') : '';
                                return (
                                    <div
                                        key={opt.keys[0]}
                                        onClick={() => handleSortChange(sort === opt.keys[0] && opt.keys[1] ? opt.keys[1] : opt.keys[0])} {...pressable(active)}
                                        className={`${styles.sortButtonBase} ${active ? styles.sortButtonActive : styles.sortButtonInactive}`}
                                    >
                                        {opt.label}{arrow}
                                    </div>
                                );
                            })}
                        </div>
                        {/* LadyTube: 自動作成したスクリーンショットをすべて削除 (この PC からだけ。v3.19.0) */}
                        {isLocalPC && autoCounts && autoCounts.auto > 0 && (
                            <div className={`${styles.sortButtonBase} ${styles.sortButtonInactive}`} onClick={removeAuto} {...pressable()}
                                title="自動作成したスクリーンショットをすべて削除します（手動で撮ったものは消えません）">自動作成分を削除</div>
                        )}
                    </div>
                </div>

                <div className={styles.grid}>
                    {screenshots.map((shot, idx) => {
                        const head = headOf(shotsSort, shot);
                        const prevHead = idx > 0 ? headOf(shotsSort, screenshots[idx - 1]) : null;
                        return (
                        <Fragment key={`${shot.id}-${idx}`}>
                        {head && (!prevHead || prevHead.key !== head.key) && <div className={styles.groupHead}>{head.text}</div>}
                        <Link
                            to={`/watch/${shot.video_id}?t=${shot.timestamp}`}
                            draggable="false"
                            onDragStart={(e) => e.preventDefault()}
                            onClick={(e) => handleCardClick(e, shot)}
                            title={`${shot.path || ''}${(shot.ext_display_name || shot.display_name) ? ' ' + (shot.ext_display_name || shot.display_name) : ''}`}
                            className={styles.card + (selMode && selected.has(shot.id) ? ' wlext-sel-on' : '')}
                        >
                            {selMode && <div className={'wlext-sel-badge' + (selected.has(shot.id) ? ' on' : '')}>{selected.has(shot.id) ? '✓' : ''}</div>}
                            {shot.id ? (
                                <img
                                    src={`/api/screenshot/${shot.id}/image`}
                                    alt=""
                                    style={{
                                        width: '100%',
                                        height: '100%',
                                        objectFit: 'contain'
                                    }}
                                    loading="lazy"
                                />
                            ) : (
                                <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#4b5563', fontSize: '0.75rem' }}>
                                    No Image
                                </div>
                            )}
                            {shot.auto && <div className="wlext-shot-auto" title="自動で作成したスクリーンショット">自動</div>}
                            {shot.tags && shot.tags.length > 0 && (
                                <div className="wlext-shot-tags" title={shot.tags.join('、')}>
                                    {shot.tags[0] + (shot.tags.length > 1 ? ' +' + (shot.tags.length - 1) : '')}
                                </div>
                            )}
                        </Link>
                        </Fragment>
                        );
                    })}
                </div>

                {!loading && totalCount === 0 && (
                    <div className={styles.empty}>
                        <p style={{ fontSize: '1.25rem' }}>{tagParam ? '該当するスクリーンショットはありません' : 'スクリーンショットはありません'}</p>
                    </div>
                )}

                {totalPages > 1 && (
                    <div className={styles.paginationContainer}>
                        <div
                            onClick={() => handlePageChange(currentPage - 1)} {...pressable()}
                            aria-disabled={currentPage === 1}
                            className={`${styles.pageButton} ${currentPage === 1 ? 'disabled' : ''}`}
                            title="前のページ"
                            aria-label="前のページ"
                        >
                            <ChevronLeft size={20} />
                        </div>

                        {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
                            <div
                                key={p}
                                onClick={() => handlePageChange(p)} {...pressable()}
                                aria-current={p === currentPage ? 'page' : undefined}
                                className={`${styles.pageButton} ${p === currentPage ? 'active' : ''}`}
                            >
                                {p}
                            </div>
                        ))}

                        <div
                            onClick={() => handlePageChange(currentPage + 1)} {...pressable()}
                            aria-disabled={currentPage >= totalPages}
                            className={`${styles.pageButton} ${currentPage >= totalPages ? 'disabled' : ''}`}
                            title="次のページ"
                            aria-label="次のページ"
                        >
                            <ChevronRight size={20} />
                        </div>
                    </div>
                )}
            </div>

            {/* LadyTube: 選択モードの一括操作 (タグを付ける・外す。v3.18.0) */}
            <ExtSelectionFabs selectionMode={selMode} selectedIds={selected}
                onToggleMode={() => { setSelMode(m => !m); setSelected(new Map()); }}
                onSelectAll={() => setSelected(prev => new Map([...prev, ...screenshots.map(x => [x.id, x])]))}
                onDeselectAll={() => setSelected(new Map())}
                onMenu={() => openShotBulkMenu({ shots: new Map(selected), done: afterBulk })} />
        </div>
    );
}
