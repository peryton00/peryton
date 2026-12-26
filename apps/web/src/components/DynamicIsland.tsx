import { useEffect, useState } from 'react';
import {
  ArrowsClockwise,
  CheckCircle,
  Info,
  PlusCircle,
  Trash,
  WarningCircle,
  X,
  XCircle,
} from '@phosphor-icons/react';
import styles from './DynamicIsland.module.scss';

export type IslandTone =
  | 'success'
  | 'create'
  | 'update'
  | 'info'
  | 'warning'
  | 'delete'
  | 'error';

export interface IslandNotice {
  id: number;
  tone: IslandTone;
  title: string;
  detail?: string;
}

type Listener = (notice: IslandNotice) => void;

const listeners = new Set<Listener>();
let nextId = 1;

function emit(tone: IslandTone, title: string, detail?: string) {
  const notice: IslandNotice = { id: nextId++, tone, title, detail };
  listeners.forEach((fn) => fn(notice));
}

export const notify = {
  success: (title: string, detail?: string) => emit('success', title, detail),
  create: (title: string, detail?: string) => emit('create', title, detail),
  update: (title: string, detail?: string) => emit('update', title, detail),
  info: (title: string, detail?: string) => emit('info', title, detail),
  warning: (title: string, detail?: string) => emit('warning', title, detail),
  delete: (title: string, detail?: string) => emit('delete', title, detail),
  error: (title: string, detail?: string) => emit('error', title, detail),
};

const ICONS = {
  success: CheckCircle,
  create: PlusCircle,
  update: ArrowsClockwise,
  info: Info,
  warning: WarningCircle,
  delete: Trash,
  error: XCircle,
} as const;

export function DynamicIsland() {
  const [active, setActive] = useState<IslandNotice | null>(null);
  const [closing, setClosing] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const onNotice: Listener = (notice) => {
      setClosing(false);
      setActive(notice);
    };
    listeners.add(onNotice);
    return () => {
      listeners.delete(onNotice);
    };
  }, []);

  useEffect(() => {
    if (!active || paused || closing) return;
    const timer = window.setTimeout(() => setClosing(true), 3200);
    return () => window.clearTimeout(timer);
  }, [active, paused, closing]);

  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(() => {
      setActive(null);
      setClosing(false);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [closing]);

  if (!active) return null;

  const Icon = ICONS[active.tone];

  return (
    <div className={styles.stage} role="status" aria-live="polite">
      <div
        key={active.id}
        className={`${styles.island} ${styles[active.tone]} ${closing ? styles.closing : ''}`}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <span className={styles.badge}>
          <Icon size={18} weight="duotone" />
        </span>

        <div className={styles.copy}>
          <strong className={styles.title}>{active.title}</strong>
          {active.detail && <span className={styles.detail}>{active.detail}</span>}
        </div>

        <button
          type="button"
          className={styles.closeBtn}
          onClick={() => setClosing(true)}
          aria-label="Dismiss notification"
        >
          <X size={14} />
        </button>

        {!paused && <span className={styles.timerBar} />}
      </div>
    </div>
  );
}
