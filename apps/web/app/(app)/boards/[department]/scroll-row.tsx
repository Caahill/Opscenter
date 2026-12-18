'use client';
// A row that scrolls sideways and shows it: soft fades and arrow buttons appear on the side that
// has more, and an optional note ("More steps to the right") while anything is hidden on the right.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

export function ScrollRow({
  children,
  className = '',
  navLabel,
  note,
  fade = 'from-canvas',
}: {
  children: ReactNode;
  className?: string;
  /** Renders the scroller as a <nav> with this label. */
  navLabel?: string;
  /** Shown above the row while part of it is off to the right. */
  note?: string;
  /** Tailwind "from-" colour for the fades, to match the background behind the row. */
  fade?: string;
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

  const scrollerClass = `flex overflow-x-auto scroll-smooth ${className}`;
  const arrow =
    'absolute top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-canvas text-[18px] leading-none text-body shadow-card hover:bg-surface-alt';

  return (
    <div>
      {note && right ? <p className="mb-1 text-right text-[12px] text-muted">{note} ›</p> : null}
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
          <>
            <span aria-hidden className={`pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r ${fade} to-transparent`} />
            <button type="button" aria-label="Scroll left" onClick={() => nudge(-1)} className={`${arrow} left-0`}>
              ‹
            </button>
          </>
        ) : null}
        {right ? (
          <>
            <span aria-hidden className={`pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l ${fade} to-transparent`} />
            <button type="button" aria-label="Scroll right" onClick={() => nudge(1)} className={`${arrow} right-0`}>
              ›
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
