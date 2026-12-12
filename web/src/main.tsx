import React, { useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './index.css';
import { AdminLayout, PublicLayout } from './components/Layout';
import { getAuth } from './lib/api';
import { Home } from './pages/Home';
import { Catalog } from './pages/Catalog';
import { CardPage } from './pages/CardPage';
import { DownloadProbe } from './pages/admin/DownloadProbe';
import { Sold } from './pages/admin/Sold';
import { NotFound } from './pages/NotFound';
import { Login } from './pages/admin/Login';
import { Dashboard } from './pages/admin/Dashboard';
import { CardEditor } from './pages/admin/CardEditor';
import { ShareKit } from './pages/admin/ShareKit';
import { Setup } from './pages/admin/Setup';

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  if (!getAuth()) return <Navigate to={`/admin/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  return <>{children}</>;
}

/** Marks every [data-reveal] element with [data-shown] once it scrolls into view (also new ones, after filters or loads). */
function useReveal(path: string) {
  useEffect(() => {
    const showAll = () => document.querySelectorAll('[data-reveal]').forEach((el) => el.setAttribute('data-shown', ''));
    // ?still shows everything at once with no motion (screenshots, slow projector laptop)
    if (new URLSearchParams(window.location.search).has('still') || !('IntersectionObserver' in window)) {
      document.documentElement.classList.add('still');
      showAll();
      const mo = new MutationObserver(showAll);
      mo.observe(document.body, { childList: true, subtree: true });
      return () => mo.disconnect();
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            e.target.setAttribute('data-shown', '');
            io.unobserve(e.target);
          }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    );
    const scan = () => document.querySelectorAll('[data-reveal]:not([data-shown])').forEach((el) => io.observe(el));
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      io.disconnect();
      mo.disconnect();
    };
  }, [path]);
}

/** New page: start at the top, or at #section when the link has one. */
function useScrollOnNavigate() {
  const loc = useLocation();
  useEffect(() => {
    if (!loc.hash) {
      window.scrollTo(0, 0);
      return;
    }
    const t = window.setTimeout(() => document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 60);
    return () => clearTimeout(t);
  }, [loc.pathname, loc.hash]);
  return loc.pathname;
}

function App() {
  const path = useScrollOnNavigate();
  useReveal(path);
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/shop" element={<Catalog />} />
        <Route path="/c/:id" element={<CardPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
      <Route path="/admin/login" element={<Login />} />
      <Route
        path="/admin"
        element={
          <RequireAdmin>
            <AdminLayout />
          </RequireAdmin>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="cards/:id" element={<CardEditor />} />
        <Route path="sold" element={<Sold />} />
        <Route path="share" element={<ShareKit />} />
        <Route path="setup" element={<Setup />} />
        <Route path="download-probe" element={<DownloadProbe />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>,
);
