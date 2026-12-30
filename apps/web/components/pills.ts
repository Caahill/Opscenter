// Pill styles from the redesign (docs/DESIGN.md): white tabs with a black one for where you are, and
// outlined filter pills.
const base = 'inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-2.5 whitespace-nowrap rounded-full text-[15px] tracking-[-0.01em] transition-colors';

export const pillTab = (on: boolean) => `${base} px-4 ${on ? 'bg-primary font-semibold text-on-primary' : 'bg-canvas font-medium text-body hover:bg-surface-alt'}`;

export const pillFilter = (on: boolean) => `${base} border px-[13px] font-medium ${on ? 'border-primary bg-primary text-on-primary' : 'border-border-strong bg-canvas text-body hover:bg-surface'}`;
