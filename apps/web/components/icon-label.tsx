// Form label with a small icon, Loop style: "DATE *". `required` adds the red star; `optional` a note.
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';

export function IconLabel({ icon, htmlFor, required, optional, children }: { icon: IconName; htmlFor?: string; required?: boolean; optional?: boolean; children: ReactNode }) {
  const Tag = htmlFor ? 'label' : 'span';
  return (
    <Tag htmlFor={htmlFor} className="flex items-center gap-1.5 font-mono text-[12px] font-medium tracking-wide text-body uppercase">
      <Icon name={icon} size={15} className="text-muted" />
      {children}
      {required ? (
        <span aria-hidden className="text-error">
          *
        </span>
      ) : null}
      {optional ? <span className="font-sans text-[12px] font-normal tracking-normal text-muted normal-case">(optional)</span> : null}
    </Tag>
  );
}
