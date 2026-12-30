// The quiet middle of Chat when there is nothing to read yet, with the two signs people can type.
import type { ReactNode } from 'react';
import { Icon } from '@/components/icons';

const SIGNS: Array<[string, string]> = [
  ['@', 'Call someone'],
  ['#', 'Link a task, project or client'],
];

export function ChatHello({ title, hint, children }: { title: string; hint: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col items-center justify-center px-5 py-8 text-center">
      <span aria-hidden className="flex size-[60px] items-center justify-center rounded-lg bg-primary text-on-primary">
        <Icon name="chat" size={20} />
      </span>
      <h2 className="mt-3.5 font-display text-[28px] leading-tight font-medium tracking-[-0.05em] sm:text-[33px]">{title}</h2>
      <p className="mt-3 max-w-md text-[15.5px] text-muted">{hint}</p>
      <ul className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[15.5px]">
        {SIGNS.map(([sign, what]) => (
          <li key={sign} className="flex items-center gap-2">
            <span className="flex size-7 items-center justify-center rounded-full bg-surface-alt text-[15px] font-bold">{sign}</span>
            {what}
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}
