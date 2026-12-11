import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import './index.css';
import { AdminLayout, PublicLayout } from './components/Layout';
import { getAuth } from './lib/api';
import { Catalog } from './pages/Catalog';
import { CardPage } from './pages/CardPage';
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

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Catalog />} />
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
          <Route path="share" element={<ShareKit />} />
          <Route path="setup" element={<Setup />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </React.StrictMode>,
);
