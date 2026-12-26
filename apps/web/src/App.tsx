import { Suspense, lazy, useEffect, useState, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { authApi, connectRealtimeEvents } from './lib/api';
import type { User } from './lib/types';
import { AppShell } from './components/AppShell';
import { DynamicIsland } from './components/DynamicIsland';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GlassSkeleton } from './components/GlassSkeleton';
import { OpeningSplash } from './components/OpeningSplash';
import { TopLoadingBar } from './components/TopLoadingBar';

const CustomersPage = lazy(() => import('./pages/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const CustomerWorkspacePage = lazy(() =>
  import('./pages/CustomerWorkspacePage').then((m) => ({ default: m.CustomerWorkspacePage })),
);
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const ErrorPage = lazy(() => import('./pages/ErrorPage').then((m) => ({ default: m.ErrorPage })));
const InvoicesPage = lazy(() => import('./pages/InvoicesPage').then((m) => ({ default: m.InvoicesPage })));
const LegalPage = lazy(() => import('./pages/LegalPage').then((m) => ({ default: m.LegalPage })));
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const PortalPage = lazy(() => import('./pages/PortalPage').then((m) => ({ default: m.PortalPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const WorkflowPage = lazy(() => import('./pages/WorkflowPage').then((m) => ({ default: m.WorkflowPage })));

function AdminGuard({
  user,
  onLogout,
  children,
}: {
  user: User | null;
  onLogout: () => void;
  children: ReactNode;
}) {
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'CLIENT') return <ErrorPage code="403" portalUser />;
  return (
    <AppShell user={user} onLogout={onLogout}>
      {children}
    </AppShell>
  );
}

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    const listener = (event: Event) => setOffline((event as CustomEvent<boolean>).detail);
    window.addEventListener('peryton:offline', listener);
    return () => window.removeEventListener('peryton:offline', listener);
  }, []);

  useEffect(() => {
    if (user?.role !== 'ADMIN') return;
    return connectRealtimeEvents();
  }, [user?.role]);

  useEffect(() => {
    authApi
      .me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  if (checkingAuth) {
    return (
      <>
        <div className="peryton-ambient" aria-hidden="true" />
        <OpeningSplash />
      </>
    );
  }

  return (
    <BrowserRouter>
      <ErrorBoundary>
        <div className="peryton-ambient" aria-hidden="true" />
        <TopLoadingBar />
        <DynamicIsland />
        {offline && <div role="status" className="offline-banner">API unavailable. Previously loaded desktop lists may be out of date. Changes require a connection.</div>}
        <OpeningSplash />

        <Suspense fallback={<div style={{ padding: 24 }}><GlassSkeleton variant="card" count={3} /></div>}>
        <Routes>
          <Route
            path="/login"
            element={
              user ? (
                <Navigate to={user.role === 'CLIENT' ? '/portal' : '/'} replace />
              ) : (
                <LoginPage onSuccess={setUser} />
              )
            }
          />
          <Route
            path="/portal/login"
            element={
              user?.role === 'CLIENT' ? (
                <Navigate to="/portal" replace />
              ) : (
                <LoginPage portalOnly onSuccess={setUser} />
              )
            }
          />
          <Route path="/terms" element={<LegalPage mode="terms" />} />
          <Route path="/privacy" element={<LegalPage mode="privacy" />} />

          <Route
            path="/portal"
            element={
              user?.role === 'CLIENT' ? (
                <PortalPage user={user} onLogout={() => setUser(null)} />
              ) : user ? (
                <ErrorPage code="403" />
              ) : (
                <Navigate to="/portal/login" replace />
              )
            }
          />

          <Route
            path="/"
            element={
              <AdminGuard user={user} onLogout={() => setUser(null)}>
                <DashboardPage />
              </AdminGuard>
            }
          />
          <Route
            path="/customers"
            element={
              <AdminGuard user={user} onLogout={() => setUser(null)}>
                <CustomersPage />
              </AdminGuard>
            }
          />
          <Route path="/customers/:id" element={<AdminGuard user={user} onLogout={() => setUser(null)}><CustomerWorkspacePage /></AdminGuard>} />
          <Route
            path="/workflow"
            element={
              <AdminGuard user={user} onLogout={() => setUser(null)}>
                <WorkflowPage />
              </AdminGuard>
            }
          />
          <Route
            path="/invoices"
            element={
              <AdminGuard user={user} onLogout={() => setUser(null)}>
                <InvoicesPage />
              </AdminGuard>
            }
          />
          <Route
            path="/settings"
            element={
              <AdminGuard user={user} onLogout={() => setUser(null)}>
                <SettingsPage />
              </AdminGuard>
            }
          />

          <Route path="/403" element={<ErrorPage code="403" portalUser={user?.role === 'CLIENT'} />} />
          <Route path="/500" element={<ErrorPage code="500" portalUser={user?.role === 'CLIENT'} />} />
          <Route path="*" element={<ErrorPage code="404" portalUser={user?.role === 'CLIENT'} />} />
        </Routes>
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
