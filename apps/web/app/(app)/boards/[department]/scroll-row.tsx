'use client';
// A row that scrolls sideways and shows it: an arrow tile appears on each side that has more.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/icons';

export function ScrollRow({
  children,
  className = '',
  navLabel,
}: {
  children: ReactNode;
  className?: string;
  /** Renders the scroller as a <nav> with this label. */
  navLabel?: string;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const [left, setLeft] = useState(false);
  const [right, setRight] = useState(false);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setLeft(el.scrollLeft > 4);
    setRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      ro.disconnect();
    };
  }, [measure]);

  const nudge = (dir: 1 | -1) => {
    const el = ref.current;
    if (el) el.scrollBy({ left: dir * Math.max(200, el.clientWidth * 0.7), behavior: 'smooth' });
  };

  // A card being dragged over an arrow scrolls the row, so it can reach columns that are off screen.
  const dragScroll = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * 24, behavior: 'instant' });

  const scrollerClass = `relative flex overflow-x-auto scroll-smooth scroll-px-16 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`;
  // The arrow sits on a tile of its own, over whatever is cut off on that side.
  const edge = 'absolute inset-y-0 z-10 flex w-11 bg-card sm:w-[60px]';
  const tile = 'flex w-full items-center justify-center rounded-section bg-surface text-body hover:bg-surface-alt';

  return (
    <div className="relative">
      {navLabel ? (
        <nav ref={(el) => void (ref.current = el)} aria-label={navLabel} className={scrollerClass}>
          {children}
        </nav>
      ) : (
        <div ref={(el) => void (ref.current = el)} className={scrollerClass}>
          {children}
        </div>
      )}
      {left ? (
        <div className={`${edge} left-0 pr-2`} onDragOver={() => dragScroll(-1)}>
          <button type="button" aria-label="Scroll left" onClick={() => nudge(-1)} className={tile}>
            <Icon name="chevron" size={18} className="rotate-180" />
          </button>
        </div>
      ) : null}
      {right ? (
        <div className={`${edge} right-0 pl-2`} onDragOver={() => dragScroll(1)}>
          <button type="button" aria-label="Scroll right" onClick={() => nudge(1)} className={tile}>
            <Icon name="chevron" size={18} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
