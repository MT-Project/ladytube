import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import HomePage from './pages/HomePage';
import SearchPage from './pages/SearchPage';
import WatchPage from './pages/WatchPage';
import ExtPage from './components/ExtPage';
import Navbar from './components/Navbar';
import { UIProvider } from './contexts/UIContext';
import { ExtDialogHost } from './components/ExtDialog';

// LadyTube: 拡張から移したページは、開いたときに読む (最初に読む JS を軽くする。vite が別のファイルに分ける)
const SeriesPage = lazy(() => import('./pages/SeriesPage'));
const TagsPage = lazy(() => import('./pages/TagsPage'));
const PerformersPage = lazy(() => import('./pages/PerformersPage'));
const MakersPage = lazy(() => import('./pages/MakersPage'));
const BookmarksPage = lazy(() => import('./pages/BookmarksPage'));
const PerformerPage = lazy(() => import('./pages/PerformerPage'));
// LadyTube: 管理画面も開いたときに読む (拡張機能の項目を足して大きくなったため)
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
// LadyTube: カレンダーも開いたときに読む (v3.6.0 で書き直して大きくなったため)
const CalendarPage = lazy(() => import('./pages/CalendarPage'));
// LadyTube: 本体のスクリーンショットのギャラリーも開いたときに読む (v3.13.0。最初に読む JS が 500KB を超えたため)
const ScreenshotGalleryPage = lazy(() => import('./pages/ScreenshotGalleryPage'));

// LadyTube (v3.25.0): 開くときに読むページを待つあいだ、ヘッダーを残して灰色の形を出す (v3.24.0 までは何も出さず、再読み込みや直接開いたとき、読み終わるまで真っ白だった)。
//  アプリの中の移動は、本体の router が読み終わるまで今のページを出したままにするので、この画面が出るのは最初に開いたときだけ。
//  管理画面 (/settings) は自分のヘッダーを持つので、何も出さない
function RouteFallback() {
  const { pathname } = useLocation();
  if (pathname === '/settings') return null;
  return (
    <div className="wlext-routefb">
      <Navbar />
      <div className="wlext-routefb-body" role="status" aria-label="読み込み中">
        <div className="wlext-skel wlext-skel-line title" />
        <div className="wlext-skel wlext-skel-line" />
        <div className="wlext-skel wlext-skel-line" />
        <div className="wlext-skel wlext-skel-line short" />
      </div>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <UIProvider>
        <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/watch/:id" element={<WatchPage />} />
          <Route path="/screenshots" element={<ScreenshotGalleryPage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          {/* LadyTube: 公開カレンダーは v3.6.0 でカレンダーの「公開日」側になった。古い URL はそこへ移す */}
          <Route path="/release-calendar" element={<Navigate to="/calendar?kind=release" replace />} />
          {/* LadyTube: シリーズ一覧・タグ一覧・出演者一覧・メーカー一覧・ブックマーク・出演者 (v3.2.1 までは拡張のページ) */}
          <Route path="/series" element={<SeriesPage />} />
          <Route path="/tags" element={<TagsPage />} />
          <Route path="/performers" element={<PerformersPage />} />
          <Route path="/makers" element={<MakersPage />} />
          <Route path="/bookmarks" element={<BookmarksPage />} />
          <Route path="/performer/:id" element={<PerformerPage />} />
          {/* LadyTube: 拡張・個人用モジュールのページ (WLExt.extPages。中身は拡張・個人用モジュールの各ファイル) */}
          <Route path="*" element={<ExtPage />} />
        </Routes>
        </Suspense>
        {/* LadyTube: 本体の画面のどこからでも開けるダイアログ (utils/extDialog.js の openExtDialog) */}
        <ExtDialogHost />
      </UIProvider>
    </BrowserRouter>
  );
}

export default App;
