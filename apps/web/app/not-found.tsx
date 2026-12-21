import Link from 'next/link';

/** Any address that is not a page in Ops Hub. */
export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-surface p-6">
      <div className="max-w-md rounded-xl border border-border bg-white p-6 text-center">
        <h1 className="text-xl font-semibold">Not found</h1>
        <p className="mt-2 text-[15px] text-muted">This page is not in Ops Hub, or you do not have access to it.</p>
        <Link href="/" className="mt-4 inline-block font-medium text-link">
          Back to Home
        </Link>
      </div>
    </main>
  );
}
