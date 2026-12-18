import { buttonVariants, Card, PageHeader } from '@opshub/ui';
import Link from 'next/link';

/** Shown when a page or record does not exist, or is outside what this person may see. */
export default function NotFound() {
  return (
    <>
      <PageHeader title="Not found" />
      <Card>
        <p className="font-semibold">This page is not here, or you do not have access to it.</p>
        <p className="mt-1 text-[15px] text-muted">It may have been removed, or it belongs to a client or project you are not on. Ask the Admin if you need it.</p>
        <Link href="/" className={`${buttonVariants({ variant: 'outline' })} mt-4`}>
          Back to Home
        </Link>
      </Card>
    </>
  );
}
