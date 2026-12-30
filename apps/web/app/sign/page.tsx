// The client's signing page (PRD 4.9): the only page in Ops Hub for someone without an account. The
// secret sits after the # in the link, so no server log ever holds it; the browser sends it in the body.
import type { Metadata } from 'next';
import { SignContract } from './sign-contract';

export const metadata: Metadata = {
  title: 'Sign your contract - SySpree Digital',
  description: 'Read and sign your contract with SySpree Digital.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  manifest: null,
};

export default function SignPage() {
  return (
    <main className="mx-auto min-h-screen w-full max-w-[1240px] px-4 py-6 sm:px-6">
      <p className="mb-5 font-display text-[17px] font-semibold">SySpree Digital</p>
      <noscript>Please turn on JavaScript in your browser to sign, or sign the PDF from our email by hand and send it back.</noscript>
      <SignContract />
    </main>
  );
}
