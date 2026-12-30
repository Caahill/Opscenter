'use client';
import type { SigningView, SignContractInput } from '@opshub/shared';
import { Button, Card, Input, Label } from '@opshub/ui';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/icons';
import { send, SendError } from '@/lib/client';
import { formatDate } from '@/lib/format';
import { SignaturePad, type Strokes } from './signature-pad';

const day = (d: string) => formatDate(`${d}T12:00:00Z`);

async function loadPdf(token: string): Promise<string> {
  const res = await fetch('/api/v1/sign/pdf', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) });
  if (!res.ok) throw new Error('pdf');
  return URL.createObjectURL(await res.blob());
}

type State = 'loading' | 'no-link' | 'no-answer' | SigningView;

export function SignContract() {
  const [token, setToken] = useState('');
  const [state, setState] = useState<State>('loading');
  const [pdf, setPdf] = useState<string | null>(null);

  const open = useCallback(async () => {
    const secret = window.location.hash.slice(1);
    setState('loading');
    setPdf(null);
    // Not the shape of a link we make, for example cut in half by a mail app.
    if (!/^[\w-]{43}$/.test(secret)) return setState('no-link');
    setToken(secret);
    try {
      setState(await send<SigningView>('POST', '/sign/contract', { token: secret }));
      setPdf(await loadPdf(secret));
    } catch (e) {
      setState((s) => (typeof s === 'object' ? s : e instanceof SendError && e.status === 404 ? 'no-link' : 'no-answer'));
    }
  }, []);

  useEffect(() => {
    void open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, [open]);

  if (state === 'loading') return <p role="status">Opening your contract…</p>;
  if (state === 'no-link')
    return (
      <Message title="This link does not work">
        It may have run out, or a newer one was sent to you. Please use the link in our latest email, or reply to that email and we will send you a new one.
      </Message>
    );
  if (state === 'no-answer')
    return (
      <Message title="We could not open your contract">
        <span className="block">Please check your internet and try again.</span>
        <Button className="mt-4" onClick={() => void open()}>
          Try again
        </Button>
      </Message>
    );

  const c = state;
  return (
    <>
      <h1 className="font-display text-[30px] leading-[1.15] font-medium tracking-[-0.045em] sm:text-[42px]">{c.signed ? 'Your contract is signed' : 'Read and sign your contract'}</h1>
      <p className="mt-2 text-muted">
        {c.number} for {c.companyName}
      </p>
      <div className="mt-6 grid grid-cols-1 items-start gap-2 lg:grid-cols-[minmax(0,1fr)_400px]">
        <Card className="hidden p-2 lg:block">
          {pdf ? <iframe title={`Contract ${c.number}`} src={pdf} className="h-[calc(100vh-190px)] min-h-[520px] w-full rounded-md" /> : <p className="p-4 text-muted">Opening the PDF…</p>}
        </Card>
        <div className="grid grid-cols-1 gap-2">
          <Card>
            <Label>{c.signed ? 'Your copy' : '1. Read it'}</Label>
            <p className="mt-1.5 text-[14.5px] text-muted">{c.services.join(', ')}</p>
            {pdf ? (
              <Button asChild variant="tertiary" className="mt-4 w-full">
                <a href={pdf} target="_blank" rel="noreferrer" download={c.signed ? `Signed contract ${c.number}.pdf` : undefined}>
                  <Icon name="file" size={16} /> {c.signed ? 'Download signed contract' : 'Open the contract'}
                </a>
              </Button>
            ) : (
              <p className="mt-4 text-[14px] text-muted">Opening the PDF…</p>
            )}
          </Card>
          {c.signed ? (
            <Card className="bg-leafy text-leaf-ink" role="status">
              <Label className="text-leaf-ink">Thank you</Label>
              <p className="mt-1.5 text-[14.5px]">
                Signed{c.signedOn ? ` on ${day(c.signedOn)}` : ''}. We have been told and will contact you about the next step. Please keep a copy: this link works until {formatDate(c.linkExpiresAt)}.
              </p>
            </Card>
          ) : (
            <SignForm
              contract={c}
              token={token}
              ready={pdf !== null}
              onSigned={async (next) => {
                setState(next);
                setPdf(null);
                window.scrollTo({ top: 0 });
                setPdf(await loadPdf(token).catch(() => null));
              }}
              onGone={() => setState('no-link')}
            />
          )}
        </div>
      </div>
    </>
  );
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="max-w-[560px]" role="alert">
      <h1 className="font-display text-[24px] font-medium tracking-[-0.04em]">{title}</h1>
      <div className="mt-2 text-muted">{children}</div>
    </Card>
  );
}

function SignForm({ contract: c, token, ready, onSigned, onGone }: { contract: SigningView; token: string; ready: boolean; onSigned: (c: SigningView) => Promise<void>; onGone: () => void }) {
  const [name, setName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [draw, setDraw] = useState(false);
  const [strokes, setStrokes] = useState<Strokes>([]);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const missing = name.trim().length < 2 ? 'Type your full name' : draw && !strokes.length ? 'Draw your signature in the box' : !agree ? 'Tick the box to agree' : null;

  return (
    <Card>
      <Label>2. Sign it</Label>
      <form
        aria-label="Sign the contract"
        className="mt-4 grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (missing) return setError(missing);
          setBusy(true);
          setError(null);
          try {
            const body: SignContractInput = { token, name: name.trim(), jobTitle: jobTitle.trim() || undefined, agree: true, strokes: draw ? strokes : null };
            await onSigned(await send<SigningView>('POST', '/sign', body));
          } catch (err) {
            if (err instanceof SendError && err.status === 404) return onGone();
            setError(err instanceof SendError && err.status === 400 ? err.message.replace(/^\w+: /, '') : 'It was not signed. Please try again.');
            setBusy(false);
          }
        }}
      >
        <label className="grid gap-1 text-[14px] font-medium">
          Your full name
          <Input value={name} maxLength={100} autoComplete="name" required onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="grid gap-1 text-[14px] font-medium">
          <span>
            Your job title <span className="font-normal text-muted">(optional)</span>
          </span>
          <Input value={jobTitle} maxLength={100} autoComplete="organization-title" onChange={(e) => setJobTitle(e.target.value)} />
        </label>
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-[14px] font-medium">Your signature</legend>
          <div className="flex gap-4 text-[14.5px]">
            {[false, true].map((d) => (
              <label key={String(d)} className="flex min-h-8 items-center gap-2">
                <input type="radio" name="how" checked={draw === d} onChange={() => setDraw(d)} />
                {d ? 'Draw it' : 'Use my typed name'}
              </label>
            ))}
          </div>
          {draw ? (
            <SignaturePad value={strokes} onChange={setStrokes} />
          ) : (
            <p aria-hidden className="flex h-[120px] items-end overflow-hidden rounded-md border border-border-strong bg-canvas px-4 pb-6 font-serif text-[30px] leading-none whitespace-nowrap italic">
              {name.trim() || <span className="font-sans text-[14px] text-muted not-italic">Your name shows here as your signature</span>}
            </p>
          )}
        </fieldset>
        <label className="flex gap-2.5 text-[14.5px]">
          <input type="checkbox" className="mt-0.5 size-[18px] shrink-0" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
          <span>
            I have read contract {c.number}, I agree to it, and I am allowed to sign it for {c.companyName}.
          </span>
        </label>
        {error ? (
          <p role="alert" className="text-[14px] text-error">
            {error}
          </p>
        ) : null}
        <Button type="submit" disabled={busy || !ready}>
          {busy ? 'Signing…' : 'Sign contract'}
        </Button>
        <p className="text-[13px] text-muted">Your name, signature and the time are added to the contract as a last page. Something to change? Do not sign, just reply to our email.</p>
      </form>
    </Card>
  );
}
