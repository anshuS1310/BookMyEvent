import { CalendarDays, LogOut, Ticket, Shield } from 'lucide-react';
import { Navigate, NavLink, Outlet, Route, Routes } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { AuthPage } from './pages/AuthPage';
import { EventsPage } from './pages/EventsPage';
import { BookingsPage } from './pages/BookingsPage';
import { AdminPage } from './pages/AdminPage';

function LoadingScreen() {
  return <div className="loading-screen"><div className="spinner" /><p>Getting your moments ready…</p></div>;
}

function AppShell() {
  const { user, loading, logout } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;

  return <div className="app-shell">
    <header className="site-header">
      <div className="header-inner">
        <NavLink to="/events" className="brand" aria-label="EVC Event Counter home">
          <img className="brand-mark" src="/brand-mark.svg" alt="" />
          <span><strong>EVC</strong><small>event counter</small></span>
        </NavLink>
        <nav className="main-nav" aria-label="Main navigation">
          <NavLink to="/events" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}><CalendarDays size={17} /> Explore</NavLink>
          <NavLink to="/bookings" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}><Ticket size={17} /> My bookings</NavLink>
          {user.role === 'admin' && <NavLink to="/admin" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}><Shield size={17} /> Admin</NavLink>}
        </nav>
        <div className="header-actions">
          <span className="user-pill" title={user.email}>{user.name.split(' ')[0]}</span>
          <button type="button" className="icon-button signout" onClick={logout} aria-label="Sign out" title="Sign out"><LogOut size={19} /></button>
        </div>
      </div>
    </header>
    <main className="page-wrap"><Outlet /></main>
    <footer className="site-footer"><span className="footer-brand"><img src="/brand-mark.svg" alt="" /> EVC Event Counter</span></footer>
  </div>;
}

function AdminOnly() {
  const { user } = useAuth();
  return user?.role === 'admin' ? <AdminPage /> : <Navigate to="/events" replace />;
}

export function App() {
  const { user } = useAuth();
  return <Routes>
    <Route path="/login" element={user ? <Navigate to="/events" replace /> : <AuthPage mode="login" />} />
    <Route path="/register" element={user ? <Navigate to="/events" replace /> : <AuthPage mode="register" />} />
    <Route element={<AppShell />}>
      <Route path="/events" element={<EventsPage />} />
      <Route path="/bookings" element={<BookingsPage />} />
      <Route path="/admin" element={<AdminOnly />} />
    </Route>
    <Route path="*" element={<Navigate to={user ? '/events' : '/login'} replace />} />
  </Routes>;
}
