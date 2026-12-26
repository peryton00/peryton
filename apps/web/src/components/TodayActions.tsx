import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CaretRight, Clock } from '@phosphor-icons/react';
import { dashboardApi, getCached, subscribeRealtime } from '../lib/api';
import type { ActionItem } from '../lib/types';
import { formatDate } from '../lib/format';
import styles from './TodayActions.module.scss';

const KIND_CLASS: Record<string, string> = {
  PAYMENT: styles.kindPAYMENT,
  TASK: styles.kindTASK,
  MILESTONE: styles.kindMILESTONE,
  FOLLOW_UP: styles.kindFOLLOW_UP,
};

export function TodayActions() {
  const [items, setItems] = useState<ActionItem[] | null>(
    () => getCached<ActionItem[]>('/dashboard/actions') ?? null
  );
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = () => {
      dashboardApi
        .actions()
        .then((value) => {
          if (active) setItems(value);
        })
        .catch((err) => {
          if (active) setError(err.message);
        });
    };
    load();
    const unsub = subscribeRealtime(['/dashboard', '/clients', '/projects', '/invoices'], load);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  return (
    <section className={styles.panel}>
      <div className={styles.head}>
        <div className={styles.titleGroup}>
          <h2>
            <Clock size={18} weight="duotone" color="#52E8FF" />
            Today &amp; Next 7 Days
          </h2>
          <p>Overdue work, payment deadlines, and upcoming client follow-ups</p>
        </div>
        {items && <span className={styles.countPill}>{items.length} due</span>}
      </div>

      {error && (
        <p role="alert" className={styles.empty}>
          {error}
        </p>
      )}
      {!items && !error && <p className={styles.empty}>Loading actions…</p>}
      {items?.length === 0 && (
        <p className={styles.empty}>No dated actions due in the next seven days.</p>
      )}

      {items && items.length > 0 && (
        <div className={styles.list}>
          {items.map((item) => {
            const to =
              item.kind === 'PAYMENT'
                ? `/invoices?invoice=${item.id}`
                : item.project_id
                  ? `/workflow?project=${item.project_id}&tab=${item.kind === 'TASK' ? 'tasks' : 'milestones'}`
                  : `/customers/${item.client_id}`;
            return (
              <div className={styles.row} key={`${item.kind}-${item.id}`}>
                <Link className={styles.mainLink} to={to}>
                  <span className={`${styles.kindPill} ${KIND_CLASS[item.kind] ?? styles.kindFOLLOW_UP}`}>
                    {item.kind.replaceAll('_', ' ')}
                  </span>
                  <span className={styles.itemTitle}>{item.title}</span>
                </Link>
                <div className={styles.meta}>
                  <Link className={styles.clientLink} to={`/customers/${item.client_id}`}>
                    {item.client_name}
                  </Link>
                  <span className={styles.date}>{formatDate(item.due_date)}</span>
                  <Link to={to} aria-label={`Open ${item.title}`} style={{ color: 'var(--text-muted)', display: 'inline-flex' }}>
                    <CaretRight size={14} />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
