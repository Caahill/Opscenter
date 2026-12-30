// Ops Hub's shared components, built on shadcn/ui (neutral theme). The component names and props
// that pages already use (Button variant="primary", Chip tone="accent", Card, Label...) are kept,
// so every page picks up the shadcn look without changing its own code.
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { buttonVariants } from './button-variants';
import type {
  ButtonHTMLAttributes,
  ComponentProps,
  HTMLAttributes,
  ReactNode,
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from 'react';
import { inputClass } from './input-class';
import { cn } from './utils';

export { buttonVariants } from './button-variants';
export { cn } from './utils';
export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
  Checkbox,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  ConfirmButton,
  useConfirm,
} from './controls';
export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Tooltip,
  TooltipProvider,
} from './menu';
export { SearchSelect, type SearchSelectOption } from './search-select';
export { Progress } from './progress';
export { Avatar, BigNumber, Ring, Ticks, type TickGroup } from './figures';
export { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from './dialog';

// ---- Button (shadcn button) --------------------------------------------------------------

type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>['variant']>;

export function Button({
  variant = 'primary',
  size,
  asChild = false,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: VariantProps<typeof buttonVariants>['size']; asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button';
  // Outline-style buttons were the compact ones before; keep them small by default.
  const s = size ?? (variant === 'tertiary' || variant === 'danger' ? 'sm' : 'default');
  return <Comp className={cn(buttonVariants({ variant, size: s }), className)} {...props} />;
}

// ---- Card (shadcn card) ------------------------------------------------------------------

/** Large rounded panel, no border or shadow. Padding is on the card; pass p-0 for flush lists. */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('rounded-section bg-card p-[22px] text-body', className)} {...props} />;
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('font-display leading-none font-semibold', className)} {...props} />;
}

export function CardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('text-sm text-muted', className)} {...props} />;
}

// ---- Badge (shadcn badge), still called Chip in pages ------------------------------------

export type ChipTone = 'neutral' | 'accent' | 'success' | 'warning' | 'muted' | 'danger';

export const badgeVariants = cva(
  'inline-flex min-h-[26px] w-fit shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[13.5px] font-semibold tracking-[-0.01em] transition-colors [&_svg]:size-3.5 [&_svg]:shrink-0',
  {
    variants: {
      tone: {
        neutral: 'border-border bg-canvas text-body',
        accent: 'border-transparent bg-primary text-on-primary',
        success: 'border-transparent bg-leaf text-leaf-ink',
        warning: 'border-transparent bg-warning-soft text-warning-ink',
        muted: 'border-transparent bg-surface text-body',
        danger: 'border-transparent bg-primary text-on-primary',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

// A sign in front of the words, so the meaning never rests on colour alone.
const CHIP_SIGN: Partial<Record<ChipTone, ReactNode>> = {
  danger: <path d="M12 4 3.5 19.5h17L12 4ZM12 10v4.5M12 17v.3" />,
  warning: <path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM12 7.5V12l3 2" />,
  success: <path d="m5 12.5 4.5 4.5L19 7.5" />,
};

/** Short label for statuses, roles, departments and tags. `sign={false}` leaves the small icon out. */
export function Chip({ tone = 'neutral', sign = true, className, children, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: ChipTone; sign?: boolean }) {
  const mark = sign ? CHIP_SIGN[tone] : null;
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {mark ? (
        <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          {mark}
        </svg>
      ) : null}
      {children}
    </span>
  );
}
export const Badge = Chip;

// ---- Text and layout ---------------------------------------------------------------------

/** Card / section title. */
export function Label({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('font-display text-[17px] font-semibold tracking-[-0.02em] text-body', className)} {...props} />;
}

/** Page title. `count` is the grey half after it, like "Tasks 16 open". */
export function PageHeader({ title, count, description, actions }: { title: string; count?: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mt-1 mb-[22px] flex flex-wrap items-end justify-between gap-4 px-1">
      <div className="min-w-0">
        <h1 className="font-display text-[34px] leading-[1.15] font-medium tracking-[-0.055em] text-body [overflow-wrap:anywhere] sm:text-[46px]">
          {title}
          {count !== undefined && count !== null ? <span className="text-subtle"> {count}</span> : null}
        </h1>
        {description ? <div className="mt-1.5 max-w-[640px] text-[15.5px] leading-[1.4] text-muted">{description}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

const MASK_SPLIT = /(\[(?:email|phone|credential) hidden\])/;
const MASK_TOKEN = /^\[(?:email|phone|credential) hidden\]$/;

/**
 * Renders a value as the API sent it. Masked tokens and labels are styled so they read as
 * deliberate, and a field the API omitted shows "Hidden for your role" instead of a blank.
 */
export function Masked({ value, multiline = false }: { value: unknown; multiline?: boolean }) {
  if (value === undefined) {
    return <span className="rounded-md bg-surface-alt px-1.5 py-0.5 text-xs font-medium text-muted">Hidden for your role</span>;
  }
  if (value === null || value === '') return <span className="text-muted">None</span>;
  const text = String(value);
  const parts = text.split(MASK_SPLIT);
  return (
    <span className={multiline ? 'whitespace-pre-wrap' : undefined}>
      {parts.map((part, i) =>
        MASK_TOKEN.test(part) ? (
          <span key={i} className="rounded-md bg-surface-alt px-1 text-xs font-medium text-muted">
            {part}
          </span>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </span>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(96px,140px)_minmax(0,1fr)] gap-3 border-b border-border/60 py-2 last:border-0">
      <dt className="text-sm text-muted">{label}</dt>
      {/* minmax(0,1fr) + anywhere-wrapping keep long emails and URLs inside the card. */}
      <dd className="min-w-0 text-sm text-body [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

// ---- Form controls (shadcn input) --------------------------------------------------------

export { inputClass } from './input-class';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(inputClass, className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(inputClass, 'min-h-20 py-3', className)} {...props} />;
}

/**
 * shadcn NativeSelect: the browser's own dropdown (so phones show their native picker and forms
 * and tests behave as before), styled like a shadcn select with a chevron.
 */
export function NativeSelect({ className, wrapperClassName, ...props }: ComponentProps<'select'> & { wrapperClassName?: string }) {
  return (
    <div className={cn('relative w-full min-w-0', wrapperClassName)}>
      <select className={cn(inputClass, 'cursor-pointer appearance-none pr-10 font-medium', className)} {...props} />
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
    </div>
  );
}

// ---- Table (shadcn table) ----------------------------------------------------------------

export function Table({ className, ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="relative w-full overflow-x-auto first:rounded-t-section last:rounded-b-section">
      <table className={cn('w-full caption-bottom text-[15px]', className)} {...props} />
    </div>
  );
}
export function TableHeader({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn('[&_tr]:border-b', className)} {...props} />;
}
export function TableBody({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn('[&_tr:last-child]:border-0', className)} {...props} />;
}
export function TableRow({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn('border-b border-border transition-colors hover:bg-surface/50', className)} {...props} />;
}
export function TableHead({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th className={cn('h-[37px] bg-canvas px-4 text-left align-middle text-[13px] font-medium whitespace-nowrap text-muted first:pl-[22px] last:pr-[22px]', className)} {...props} />;
}
export function TableCell({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('px-4 py-3 align-middle first:pl-[22px] last:pr-[22px]', className)} {...props} />;
}

/** Visible form label (shadcn label). */
export function FieldLabel({ className, ...props }: HTMLAttributes<HTMLLabelElement> & { htmlFor?: string }) {
  return <label className={cn('text-[14px] leading-none font-semibold text-body', className)} {...props} />;
}

// ---- Empty state -------------------------------------------------------------------------

/**
 * A friendly "nothing here yet" block: what the list is for, and what to do next.
 * Use inside a Card or list; `action` is usually a Link or Button.
 */
export function EmptyState({ title, hint, action, className }: { title: string; hint?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center px-6 py-10 text-center', className)}>
      <span aria-hidden className="mb-3 flex size-12 items-center justify-center rounded-2xl bg-track text-body">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 13h4l2 3h4l2-3h4" />
          <path d="M5.5 6.5 4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5l-1.5-6.5A2 2 0 0 0 16.6 5H7.4a2 2 0 0 0-1.9 1.5Z" />
        </svg>
      </span>
      <p className="text-[16px] font-semibold text-body">{title}</p>
      {hint ? <p className="mt-1 max-w-md text-[15px] text-muted">{hint}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
