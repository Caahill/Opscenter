import { Chip } from '@opshub/ui';
import type { ReactNode } from 'react';

/**
 * Test-site-only helpers (simulated client messages, the local outbox), closed by default so nobody
 * uses them by mistake. Callers render this only when dev sign-in is on, never in production.
 */
export function DevTools({ children, className = 'mt-6' }: { children: ReactNode; className?: string }) {
  return (
    <details className={`${className} rounded-xl border border-dashed border-border p-4`} data-testid="dev-tools">
      <summary className="flex cursor-pointer items-center gap-2 text-[14px] font-semibold text-muted">
        Developer tools <Chip tone="muted" className="px-2 py-0 text-[11px]">Test site only</Chip>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
