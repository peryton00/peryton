import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CaretDown, Check } from '@phosphor-icons/react';
import styles from './GlassSelect.module.scss';

export interface GlassOption {
  value: string;
  label: string;
  hint?: string;
}

interface GlassSelectProps {
  value: string;
  options: GlassOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}

export function GlassSelect({
  value,
  options,
  onChange,
  placeholder = 'Select option',
  ariaLabel,
}: GlassSelectProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 200,
  });
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value),
    ),
  );
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapRef.current &&
        !wrapRef.current.contains(target) &&
        menuRef.current &&
        !menuRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onScroll = (e: Event) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const openMenu = () => {
    if (wrapRef.current) {
      const rect = wrapRef.current.getBoundingClientRect();
      const estHeight = Math.min(250, options.length * 42 + 16);
      if (rect.bottom + 8 + estHeight > window.innerHeight) {
        setPos({
          bottom: window.innerHeight - rect.top + 6,
          left: rect.left,
          width: rect.width,
        });
      } else {
        setPos({
          top: rect.bottom + 6,
          left: rect.left,
          width: rect.width,
        });
      }
    }
    setOpen(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) openMenu();
      else setActiveIndex((i) => (i + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) openMenu();
      else setActiveIndex((i) => (i - 1 + options.length) % options.length);
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (!open) {
        e.preventDefault();
        openMenu();
      } else if (options[activeIndex]) {
        e.preventDefault();
        onChange(options[activeIndex].value);
        setOpen(false);
      }
    }
  };

  return (
    <div ref={wrapRef} className={styles.wrap} onKeyDown={handleKeyDown}>
      <button
        type="button"
        className={`${styles.trigger} ${open ? styles.triggerOpen : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        onClick={() => (open ? setOpen(false) : openMenu())}
      >
        <span className={selected ? styles.valueText : styles.placeholder}>
          {selected ? selected.label : placeholder}
        </span>
        <CaretDown size={16} className={`${styles.caret} ${open ? styles.caretOpen : ''}`} />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            className={styles.menu}
            style={{ top: pos.top, bottom: pos.bottom, left: pos.left, width: pos.width }}
          >
            {options.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isFocused = idx === activeIndex;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`${styles.option} ${isSelected ? styles.optionSelected : ''} ${
                    isFocused ? styles.optionFocused : ''
                  }`}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                >
                  <div className={styles.optionMain}>
                    <span className={styles.optionLabel}>{opt.label}</span>
                    {opt.hint && <span className={styles.optionHint}>{opt.hint}</span>}
                  </div>
                  {isSelected && <Check size={15} weight="bold" className={styles.checkIcon} />}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
