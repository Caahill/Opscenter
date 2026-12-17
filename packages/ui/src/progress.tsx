// Progress bar, shadcn style. A plain element (no Radix): value is 0 to 100.
import type { HTMLAttributes } from 'react';
import { cn } from './utils';

export function Progress({ value, className, barClassName, ...props }: HTMLAttributes<HTMLDivElement> & { value: number; barClassName?: string }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} className={cn('relative h-1.5 w-full overflow-hidden rounded-full bg-surface-alt', className)} {...props}>
      <div className={cn('h-full rounded-full bg-primary transition-all', barClassName)} style={{ width: `${v}%` }} />
    </div>
  );
}
