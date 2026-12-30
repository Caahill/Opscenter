'use client';
// SearchSelect: one field that is both the search box and the dropdown (ARIA combobox with a
// listbox). Closed, it shows the chosen option; type to narrow the list, arrows to move, Enter to
// pick, Escape to close. Long lists show the first `limit` matches.
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { inputClass } from './input-class';
import { cn } from './utils';

export interface SearchSelectOption {
  value: string;
  label: string;
  /** Small grey text after the label, e.g. the department when a client has two projects. */
  hint?: string;
}

export function SearchSelect({
  id,
  options,
  value,
  onChange,
  placeholder = 'Choose...',
  emptyText = 'No matches',
  limit = 100,
  className,
  'aria-label': ariaLabel,
}: {
  id?: string;
  options: SearchSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  limit?: number;
  className?: string;
  'aria-label'?: string;
}) {
  const auto = useId();
  const inputId = id ?? `${auto}-input`;
  const listId = `${auto}-list`;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const chosen = options.find((o) => o.value === value);
  const chosenText = chosen ? (chosen.hint ? `${chosen.label} · ${chosen.hint}` : chosen.label) : undefined;
  const matches = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const all = words.length ? options.filter((o) => words.every((w) => `${o.label} ${o.hint ?? ''}`.toLowerCase().includes(w))) : options;
    return all.slice(0, limit);
  }, [options, query, limit]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const show = () => {
    setQuery('');
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (o: SearchSelectOption) => {
    onChange(o.value);
    setQuery('');
    setOpen(false);
  };

  return (
    <div ref={root} className={cn('relative w-full min-w-0', className)}>
      <input
        id={inputId}
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
        autoComplete="off"
        className={cn(inputClass, 'pr-10 font-medium', !open && chosen ? 'placeholder:text-body' : '')}
        placeholder={open ? 'Type to search' : (chosenText ?? placeholder)}
        value={open ? query : (chosenText ?? '')}
        onFocus={show}
        onClick={() => (open ? null : show())}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (!open) show();
            else setActive((i) => Math.min(i + 1, matches.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((i) => Math.max(i - 1, 0));
          } else if (e.key === 'Enter' && open) {
            e.preventDefault();
            const o = matches[active];
            if (o) pick(o);
          } else if (e.key === 'Escape') {
            setOpen(false);
          } else if (e.key === 'Tab') {
            setOpen(false);
          }
        }}
      />
      <svg
        aria-hidden
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-body"
      >
        <path d="m6 9 6 6 6-6" />
      </svg>
      {open ? (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          className="absolute z-50 mt-1 max-h-72 w-max max-w-[min(36rem,90vw)] min-w-full overflow-x-hidden overflow-y-auto rounded-xl border border-border bg-canvas p-1.5 text-[15px] shadow-panel"
        >
          {matches.length === 0 ? (
            <li className="px-3 py-2 text-muted">{emptyText}</li>
          ) : (
            matches.map((o, i) => (
              <li
                key={o.value || '__none'}
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={o.value === value}
                className={cn(
                  'cursor-pointer rounded-lg px-3 py-2 break-words',
                  i === active ? 'bg-surface-alt' : '',
                  o.value === value ? 'font-medium' : '',
                )}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
              >
                {o.label}
                {o.hint ? <span className="ml-2 text-[12px] text-muted">{o.hint}</span> : null}
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
