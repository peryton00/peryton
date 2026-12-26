import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { loadingBar } from '../lib/api';
import styles from './TopLoadingBar.module.scss';

export function TopLoadingBar() {
  const [fetching, setFetching] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const location = useLocation();

  useEffect(() => loadingBar.subscribe(setFetching), []);

  useEffect(() => {
    setNavigating(true);
    const t = window.setTimeout(() => setNavigating(false), 260);
    return () => window.clearTimeout(t);
  }, [location.pathname]);

  const active = fetching || navigating;

  return (
    <div
      className={`${styles.track} ${active ? styles.active : ''}`}
      role="progressbar"
      aria-hidden={!active}
    >
      <div className={styles.bar} />
    </div>
  );
}
