import { useEffect, useState } from 'react';
import styles from './OpeningSplash.module.scss';

const SESSION_KEY = 'peryton_intro_seen';

export function OpeningSplash() {
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SESSION_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    if (!visible) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const holdMs = reducedMotion ? 150 : 1080;
    const fadeMs = reducedMotion ? 120 : 260;

    const dismiss = () => {
      try {
        sessionStorage.setItem(SESSION_KEY, '1');
      } catch {
        // ignore storage errors
      }
      setExiting(true);
      window.setTimeout(() => setVisible(false), fadeMs);
    };

    const timer = window.setTimeout(dismiss, holdMs);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visible]);

  if (!visible) return null;

  const handleSkip = () => {
    try {
      sessionStorage.setItem(SESSION_KEY, '1');
    } catch {
      // ignore
    }
    setExiting(true);
    window.setTimeout(() => setVisible(false), 180);
  };

  return (
    <div
      className={`${styles.overlay} ${exiting ? styles.exiting : ''}`}
      onClick={handleSkip}
      role="status"
      aria-label="Peryton loading sequence. Click or press Escape to skip."
    >
      <div className={styles.glow} aria-hidden="true" />
      <div className={styles.stage}>
        <svg
          className={styles.svg}
          viewBox="0 0 512 512"
          width="210"
          height="210"
          fill="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="splash-metal" x1="390" y1="155" x2="860" y2="820" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F2F7FF" />
              <stop offset="34%" stopColor="#99CCFF" />
              <stop offset="72%" stopColor="#0F52BA" />
              <stop offset="100%" stopColor="#000871" />
            </linearGradient>
            <linearGradient id="splash-rim" x1="380" y1="810" x2="960" y2="170" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ADFFFF" />
              <stop offset="48%" stopColor="#52E8FF" />
              <stop offset="100%" stopColor="#007FFF" />
            </linearGradient>
            <radialGradient id="splash-eye" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="45%" stopColor="#0AFFFF" />
              <stop offset="100%" stopColor="#007FFF" />
            </radialGradient>
          </defs>

          <g className={styles.reticle}>
            <circle
              className={styles.reticleCircle}
              cx="256"
              cy="256"
              r="192"
              stroke="#70B8FF"
              strokeWidth="1.2"
              strokeOpacity="0.65"
            />
            <line className={styles.crosshair} x1="256" y1="36" x2="256" y2="112" stroke="#99CCFF" strokeWidth="1" />
            <line className={styles.crosshair} x1="256" y1="400" x2="256" y2="476" stroke="#99CCFF" strokeWidth="1" />
            <line className={styles.crosshair} x1="36" y1="256" x2="112" y2="256" stroke="#99CCFF" strokeWidth="1" />
            <line className={styles.crosshair} x1="400" y1="256" x2="476" y2="256" stroke="#99CCFF" strokeWidth="1" />
            <circle className={styles.dot} cx="256" cy="40" r="3" fill="#E8F1FF" />
            <circle className={styles.dot} cx="256" cy="472" r="3" fill="#E8F1FF" />
            <circle className={styles.dot} cx="40" cy="256" r="3" fill="#E8F1FF" />
            <circle className={styles.dot} cx="472" cy="256" r="3" fill="#E8F1FF" />
          </g>

          <g className={styles.emblem}>
            <g transform="translate(12.1, 76.9) scale(0.36)">
              <g fill="url(#splash-metal)" stroke="url(#splash-rim)" strokeWidth="2.8" strokeLinejoin="round">
                <path d="M572 331 Q675 235 824 157 Q739 231 731 305 Z" />
                <path d="M568 401 Q629 346 722 325 Q839 307 976 328 Q859 350 796 397 Q746 436 748 469 Q638 444 568 401 Z" />
                <path d="M623 257 L544 350 L630 332 Q571 363 544 402 Q598 445 679 469 Q674 486 675 505 Q683 484 695 473 L851 514 Q745 537 722 600 L674 571 L687 594 L680 605 L698 602 Q728 624 760 638 L651 694 Q593 691 553 678 L586 638 L537 661 Q574 606 573 573 Q572 536 536 512 Q572 502 576 474 L588 456 L566 461 Q569 482 545 495 Q524 503 481 511 Q438 520 421 545 Q411 557 418 572 Q390 551 381 527 Q375 510 381 489 Q420 463 430 435 Q434 406 445 394 Q526 326 623 257 Z" />
                <path d="M537 692 Q575 705 623 708 Q546 762 491 838 Q498 765 537 692 Z" />
              </g>
              <path fill="#04060D" d="M445 450 L456 425 L512 398 L490 429 Q478 442 445 450 Z" />
              <path className={styles.eyeGlow} fill="url(#splash-eye)" d="M464 437 Q475 425 494 420 Q489 438 464 437 Z" />
              <path fill="#080D1A" d="M398 501 Q398 488 412 482 Q410 493 398 501 Z" />
            </g>
          </g>
        </svg>

        <div className={styles.wordmark}>
          <div className={styles.brand}>PERYTON</div>
          <div className={styles.mantra}>FROM IDEA TO ALGORITHM</div>
        </div>
        <span className={styles.skipHint}>Click or press Esc to skip</span>
      </div>
    </div>
  );
}
