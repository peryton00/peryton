import { Link, useInRouterContext } from 'react-router-dom';
import { ArrowLeft, ArrowsClockwise, Copy, ShieldWarning, WarningCircle } from '@phosphor-icons/react';
import markUrl from '@assets/brand/peryton-mark.svg';
import { notify } from '../components/DynamicIsland';
import styles from './ErrorPage.module.scss';

interface ErrorPageProps {
  code: '404' | '403' | '500';
  correlationId?: string;
  portalUser?: boolean;
  onRetry?: () => void;
}

const COPY = {
  '404': {
    title: 'Signal Lost',
    message: 'The requested route does not exist in this Peryton workspace.',
  },
  '403': {
    title: 'Access Restricted',
    message: 'Your account scope does not permit access to this resource.',
  },
  '500': {
    title: 'System Recovery',
    message: 'An unexpected error interrupted this view. No internal details were exposed.',
  },
};

export function ErrorPage({ code, correlationId, portalUser, onRetry }: ErrorPageProps) {
  const inRouter = useInRouterContext();
  const { title, message } = COPY[code];
  const homePath = portalUser ? '/portal' : '/';
  const homeLabel = portalUser ? 'Return to Portal' : 'Return to Dashboard';

  return (
    <div className={styles.wrap}>
      <div className={`${styles.card} ${code !== '404' ? styles.cardAlert : ''}`}>
        <div className={styles.codeWatermark} aria-hidden="true">{code}</div>
        <img src={markUrl} alt="Peryton" className={styles.mark} />
        <div className={styles.badge}>
          {code === '403' ? <ShieldWarning size={15} /> : <WarningCircle size={15} />}
          <span>ERROR {code}</span>
        </div>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.message}>{message}</p>

        {correlationId && (
          <div className={styles.correlation}>
            <span>Correlation ID:</span>
            <code>{correlationId}</code>
            <button
              type="button"
              className={styles.copyBtn}
              aria-label="Copy Correlation ID"
              onClick={() => {
                void navigator.clipboard.writeText(correlationId);
                notify.info('Correlation ID copied', correlationId);
              }}
            >
              <Copy size={13} />
            </button>
          </div>
        )}

        <div className={styles.actions}>
          {onRetry && (
            <button type="button" className={styles.retryBtn} onClick={onRetry}>
              <ArrowsClockwise size={17} />
              <span>Retry</span>
            </button>
          )}
          {inRouter ? (
            <Link to={homePath} className={styles.homeBtn}>
              <ArrowLeft size={17} />
              <span>{homeLabel}</span>
            </Link>
          ) : (
            <a href={homePath} className={styles.homeBtn}>
              <ArrowLeft size={17} />
              <span>{homeLabel}</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
