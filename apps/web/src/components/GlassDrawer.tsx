import { useId, type ReactNode } from 'react';
import { useModalFocus } from './useModalFocus';
import { createPortal } from 'react-dom';
import { X } from '@phosphor-icons/react';
import styles from './GlassDrawer.module.scss';

interface GlassDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  headerExtra?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}

export function GlassDrawer({
  open,
  onClose,
  title,
  subtitle,
  badge,
  headerExtra,
  children,
  footer,
  width = 560,
}: GlassDrawerProps) {
  const ref = useModalFocus(open, onClose);
  const titleId = useId();

  if (!open) return null;

  return createPortal(
    <div
      className={styles.backdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        className={styles.drawer}
        style={{ width: `min(${width}px, 94vw)` }}
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className={styles.header}>
          <div className={styles.titleBlock}>
            {badge && <div className={styles.badgeRow}>{badge}</div>}
            <h2 id={titleId} className={styles.title}>{title}</h2>
            {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
          </div>
          <div className={styles.headerActions}>
            {headerExtra}
            <button
              type="button"
              className={styles.closeBtn}
              onClick={onClose}
              aria-label="Close detail window"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <div className={styles.body}>{children}</div>

        {footer && <footer className={styles.footer}>{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
