import styles from './GlassSkeleton.module.scss';

interface GlassSkeletonProps {
  variant?: 'card' | 'row' | 'kanban' | 'text';
  count?: number;
}

export function GlassSkeleton({ variant = 'card', count = 1 }: GlassSkeletonProps) {
  return (
    <>
      {Array.from({ length: count }).map((_, idx) => {
        if (variant === 'card' || variant === 'kanban') {
          return (
            <div
              key={idx}
              className={`${styles.skeleton} ${styles[variant]}`}
              aria-hidden="true"
            >
              <div className={styles.topRow}>
                <span className={`${styles.line} ${styles.w45}`} />
                <span className={`${styles.pill}`} />
              </div>
              <span className={`${styles.line} ${styles.w75}`} />
              <div className={styles.footRow}>
                <span className={`${styles.line} ${styles.w30}`} />
                <span className={`${styles.line} ${styles.w25}`} />
              </div>
            </div>
          );
        }
        return (
          <div
            key={idx}
            className={`${styles.skeleton} ${styles[variant]}`}
            aria-hidden="true"
          />
        );
      })}
    </>
  );
}
