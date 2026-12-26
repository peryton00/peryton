import styles from './StatusBadge.module.scss';

type Tone = 'healthy' | 'active' | 'pending' | 'danger';

const TONE_MAP: Record<string, Tone> = {
  PAID: 'healthy',
  DELIVERED: 'healthy',
  ACTIVE: 'healthy',
  COMPLETED: 'healthy',
  SIGNED: 'healthy',
  DONE: 'healthy',

  IN_PROGRESS: 'active',
  DOING: 'active',
  SENT: 'active',
  MAINTENANCE: 'active',
  PROD: 'active',

  PENDING: 'pending',
  REVIEW: 'pending',
  DRAFT: 'pending',
  LEAD: 'pending',
  PROPOSAL: 'pending',
  TODO: 'pending',
  STAGING: 'pending',
  DEV: 'pending',

  OVERDUE: 'danger',
  DOWN: 'danger',
  VOID: 'danger',
  ARCHIVED: 'danger',
  PAUSED: 'danger',
};

interface StatusBadgeProps {
  value: string;
  tone?: Tone;
}

export function StatusBadge({ value, tone }: StatusBadgeProps) {
  const resolved = tone ?? TONE_MAP[value.toUpperCase()] ?? 'pending';
  return <span className={`${styles.badge} ${styles[resolved]}`}>{value.replace(/_/g, ' ')}</span>;
}
