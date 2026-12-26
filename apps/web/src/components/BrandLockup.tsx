import markUrl from '@assets/brand/peryton-mark.svg';
import styles from './BrandLockup.module.scss';

interface BrandLockupProps {
  layout?: 'vertical' | 'horizontal';
  subtitle?: string;
}

export function BrandLockup({
  layout = 'vertical',
  subtitle = 'FROM IDEA TO ALGORITHM',
}: BrandLockupProps) {
  if (layout === 'horizontal') {
    return (
      <div className={styles.horizontal}>
        <img src={markUrl} alt="Peryton" className={styles.horizontalMark} />
        <div>
          <div className={styles.horizontalWordmark}>PERYTON</div>
          <div className={styles.horizontalSub}>{subtitle}</div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.vertical}>
      <img src={markUrl} alt="Peryton" className={styles.verticalMark} />
      <div className={styles.verticalWordmark}>PERYTON</div>
      <div className={styles.verticalMantra}>{subtitle}</div>
      <div className={styles.divider} aria-hidden="true" />
    </div>
  );
}
