import Link from 'next/link';
import { Icon } from '@/components/icons';

const LOOK = { plain: 'bg-surface hover:bg-surface-alt', white: 'bg-canvas hover:bg-surface', dark: 'bg-white/20 text-white hover:bg-white/30', ring: 'border border-white/35 text-white hover:bg-white/10' };

/** The round arrow in a card's corner that opens the full page. */
export function RoundLink({ href, label, look = 'plain' }: { href: string; label: string; look?: keyof typeof LOOK }) {
  return (
    <Link href={href} aria-label={label} title={label} className={`flex size-11 shrink-0 items-center justify-center rounded-full transition-colors ${LOOK[look]}`}>
      <Icon name="open" size={18} />
    </Link>
  );
}
