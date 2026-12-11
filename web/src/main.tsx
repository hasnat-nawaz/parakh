import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './index.css';
import { AdminLayout } from './components/Layout';
import { getAuth } from './lib/api';
import { NotFound } from './pages/NotFound';
import { Login } from './pages/admin/Login';
import { Dashboard } from './pages/admin/Dashboard';
import { CardEditor } from './pages/admin/CardEditor';
import { ShareKit } from './pages/admin/ShareKit';
import { Setup } from './pages/admin/Setup';

/** Full page load, so the main website (web/index.html) handles every path outside /admin. */
function LeaveAdmin() {
  const loc = useLocation();
  React.useEffect(() => window.location.replace(loc.pathname.startsWith('/admin') ? '/admin' : loc.pathname + loc.search + loc.hash), [loc]);
  return null;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  if (!getAuth()) return <Navigate to={`/admin/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  return <>{children}</>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        {/* Public pages (/, /c/:id, ...) are the main website now (web/site). Leave the admin app for them. */}
        <Route path="*" element={<LeaveAdmin />} />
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
          <Route path="share" element={<ShareKit />} />
          <Route path="setup" element={<Setup />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
