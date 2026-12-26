import { useRef, useState } from 'react';
import { CaretDoubleRight } from '@phosphor-icons/react';
import styles from './SlideToDelete.module.scss';

interface SlideToDeleteProps {
  label?: string;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
}

export function SlideToDelete({
  label = 'Slide to Delete',
  busy = false,
  onConfirm,
}: SlideToDeleteProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const startXRef = useRef(0);
  const draggingRef = useRef(false);
  const [dx, setDx] = useState(0);
  const [snapping, setSnapping] = useState(false);

  const maxOffset = () => Math.max(120, (trackRef.current?.clientWidth ?? 260) - 44);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (busy) return;
    draggingRef.current = true;
    setSnapping(false);
    startXRef.current = e.clientX - dx;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || busy) return;
    const limit = maxOffset();
    const next = Math.max(0, Math.min(limit, e.clientX - startXRef.current));
    setDx(next);
  };

  const onPointerUp = async () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    const limit = maxOffset();
    setSnapping(true);
    if (dx >= limit * 0.88) {
      setDx(limit);
      await onConfirm();
      setDx(0);
    } else {
      setDx(0);
    }
  };

  return (
    <div ref={trackRef} className={styles.track} aria-label={label}>
      <div
        className={styles.fill}
        style={{
          width: `${dx + 40}px`,
          transition: snapping ? 'width 200ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
        }}
      />
      <span className={styles.label}>{busy ? 'Deleting…' : label}</span>
      <div
        role="slider"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((dx / maxOffset()) * 100)}
        tabIndex={0}
        className={styles.thumb}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{
          transform: `translateX(${dx}px)`,
          transition: snapping ? 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
        }}
      >
        <CaretDoubleRight size={18} weight="bold" />
      </div>
    </div>
  );
}
