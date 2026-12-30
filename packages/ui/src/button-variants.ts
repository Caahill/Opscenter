// Button styles, shared by Button and by dialogs that style Radix parts as buttons (docs/DESIGN.md).
import { cva } from 'class-variance-authority';

const outline = 'border border-border-strong bg-canvas text-body hover:bg-surface';
const danger = 'border border-border-strong bg-canvas text-error hover:border-error hover:bg-error-soft/50';
const solid = 'bg-primary text-on-primary hover:bg-deep-panel';

export const buttonVariants = cva(
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-full text-[15px] font-semibold tracking-[-0.01em] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: solid,
        secondary: 'bg-surface-alt text-body hover:bg-track',
        outline,
        ghost: 'text-body hover:bg-surface-alt',
        destructive: danger,
        link: 'text-link underline underline-offset-4',
        leaf: 'bg-leaf text-leaf-ink hover:bg-leaf-soft',
        // Ops Hub's original names, mapped onto the same looks.
        primary: solid,
        tertiary: outline,
        danger,
      },
      size: {
        default: 'min-h-11 px-[18px] py-2',
        sm: 'min-h-9 gap-1.5 px-4 text-[14px]',
        lg: 'min-h-12 px-7',
        icon: 'size-11',
        // Text-style actions inside rows (Remove, Change dates): no box, no padding.
        inline: 'h-auto min-h-0 gap-1 rounded-md p-0',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);
