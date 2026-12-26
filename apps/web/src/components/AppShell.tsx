import { useState, type ReactNode } from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  SquaresFour,
  UsersThree,
  Kanban,
  Receipt,
  GearSix,
  SignOut,
  List,
  Plus,
  Briefcase,
  FileText,
  UserPlus,
  X,
} from '@phosphor-icons/react';
import markUrl from '@assets/brand/peryton-mark.svg';
import { authApi } from '../lib/api';
import type { User } from '../lib/types';
import styles from './AppShell.module.scss';

interface AppShellProps {
  user: User;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: SquaresFour },
  { to: '/customers', label: 'Customers', icon: UsersThree },
  { to: '/workflow', label: 'Workflow', icon: Kanban },
  { to: '/invoices', label: 'Invoices', icon: Receipt },
  { to: '/settings', label: 'Settings', icon: GearSix },
];

export function AppShell({ user, onLogout, children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } catch {
      // clear local session regardless
    }
    onLogout();
    navigate('/login');
  };

  return (
    <div className={styles.layout}>
      <aside className={`${styles.sidebar} ${mobileOpen ? styles.open : ''}`}>
        <div className={styles.brandRow}>
          <Link to="/" className={styles.brandLink} onClick={() => setMobileOpen(false)}>
            <img src={markUrl} alt="Peryton" className={styles.brandMark} />
            <div>
              <div className={styles.brandName}>PERYTON</div>
              <div className={styles.brandSub}>COMMAND CRM</div>
            </div>
          </Link>
          <button
            type="button"
            className={styles.closeMobile}
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>

        <nav className={styles.nav} aria-label="Primary">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) => `${styles.navItem} ${isActive ? styles.active : ''}`}
              onClick={() => setMobileOpen(false)}
            >
              <Icon size={19} weight="regular" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className={styles.sidebarFooter}>
          <div className={styles.userCard}>
            <div className={styles.userEmail} title={user.email}>
              {user.email}
            </div>
            <button type="button" className={styles.logoutBtn} onClick={handleLogout} title="Sign out">
              <SignOut size={17} />
            </button>
          </div>

          <div className={styles.legalLinks}>
            <Link to="/terms">Terms</Link>
            <span>·</span>
            <Link to="/privacy">Privacy</Link>
          </div>
        </div>
      </aside>

      <div className={styles.mainWrap}>
        <header className={styles.mobileHeader}>
          <button
            type="button"
            className={styles.menuBtn}
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <List size={22} />
          </button>
          <img src={markUrl} alt="" style={{ width: 22, height: 22, objectFit: 'contain' }} />
          <span className={styles.mobileBrand}>PERYTON</span>
        </header>

        <main key={location.pathname} className={styles.content}>
          {children}
        </main>
      </div>

      <div className={styles.quickCreateWrap}>
        {quickOpen && (
          <div className={styles.quickMenu} role="menu" aria-label="Quick create">
            <button
              type="button"
              className={styles.quickItem}
              onClick={() => {
                setQuickOpen(false);
                navigate('/customers?create=1');
              }}
            >
              <UserPlus size={16} color="#0AFFFF" />
              <span>New Client</span>
            </button>
            <button
              type="button"
              className={styles.quickItem}
              onClick={() => {
                setQuickOpen(false);
                navigate('/workflow?create=1');
              }}
            >
              <Briefcase size={16} color="#007FFF" />
              <span>New Project</span>
            </button>
            <button
              type="button"
              className={styles.quickItem}
              onClick={() => {
                setQuickOpen(false);
                navigate('/invoices?create=1');
              }}
            >
              <Receipt size={16} color="#52E8FF" />
              <span>New Invoice</span>
            </button>
            <button
              type="button"
              className={styles.quickItem}
              onClick={() => {
                setQuickOpen(false);
                navigate('/workflow?createDoc=1');
              }}
            >
              <FileText size={16} color="#70B8FF" />
              <span>New Document</span>
            </button>
          </div>
        )}
        <button
          type="button"
          className={`${styles.quickFab} ${quickOpen ? styles.quickFabOpen : ''}`}
          onClick={() => setQuickOpen((v) => !v)}
          aria-label={quickOpen ? 'Close quick create' : 'Quick create'}
          aria-expanded={quickOpen}
        >
          <Plus size={20} weight="bold" />
        </button>
      </div>
    </div>
  );
}
