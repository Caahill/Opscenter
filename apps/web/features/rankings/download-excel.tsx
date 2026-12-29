// Download Excel for a run (PRD 6.4, as SERP Console): the keyword template with the ranks filled in.
import { buttonVariants } from '@opshub/ui';
import { Icon } from '@/components/icons';

export function DownloadExcel({ checkId, size = 'sm', variant = 'outline', name }: { checkId: string; size?: 'sm' | 'default'; variant?: 'outline' | 'primary'; name?: string }) {
  return (
    <a href={`/api/v1/rankings/runs/${checkId}/excel`} className={buttonVariants({ variant, size })} aria-label={name ? `Download Excel: ${name}` : undefined}>
      <Icon name="download" size={15} /> Download Excel
    </a>
  );
}
