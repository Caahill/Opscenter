'use client';
import { ROLE_LABELS, type Role } from '@opshub/shared';
import { Button, Card, Chip, EmptyState, Input, Label } from '@opshub/ui';
import Link from 'next/link';
import { useState } from 'react';
import type { Tip } from '@/lib/guide';

export interface HelpRole {
  role: Role;
  summary: string;
  tips: Tip[];
  mine: boolean;
}

const has = (q: string, ...texts: string[]) => !q || texts.some((t) => t.toLowerCase().includes(q));

function TipList({ tips }: { tips: Tip[] }) {
  if (tips.length === 0) return <p className="mt-3 text-[14px] text-muted">These pages are not part of your role.</p>;
  return (
    <ul className="mt-3 space-y-2">
      {tips.map((t) => (
        <li key={t.text} className="flex gap-2 text-[15px]">
          <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          <Link href={t.href} className="hover:text-link">
            {t.text}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Help cards with a search box that filters them as you type. Tips arrive already filtered to the viewer's permissions. */
export function HelpContent({ steps, everyday, roles, glossary }: { steps: Tip[]; everyday: Tip[]; roles: HelpRole[]; glossary: Array<{ term: string; meaning: string }> }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const tipMatch = (tips: Tip[]) => tips.filter((t) => has(q, t.text));
  const everydayShown = tipMatch(everyday);
  const rolesShown = roles.filter((r) => has(q, ROLE_LABELS[r.role], r.summary, ...(r.mine ? r.tips.map((t) => t.text) : [])));
  const glossaryShown = glossary.filter((g) => has(q, g.term, g.meaning));
  const problemShown = has(q, 'something wrong confusing report problem bug screenshot hidden for your role');
  const nothing = !q ? false : everydayShown.length === 0 && rolesShown.length === 0 && glossaryShown.length === 0 && !problemShown;

  return (
    <>
      <div className="mb-5">
        <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search help, e.g. leave, inbox, capacity" aria-label="Search help" className="h-11 max-w-xl text-[16px]" />
      </div>

      {!q && steps.length ? (
        <section aria-label="Your day" className="mb-5">
          <Label>Your day in {steps.length} steps</Label>
          <ol className="mt-3 grid gap-3 sm:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.href}>
                <Link href={s.href} className="flex h-full gap-3 rounded-lg border border-border bg-canvas p-4 shadow-card hover:border-muted">
                  <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-[15px] font-semibold text-on-primary">
                    {i + 1}
                  </span>
                  <span className="text-[15px]">{s.text}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {nothing ? <EmptyState title="No help matches that" hint="Try one word, like leave, inbox or billing." /> : null}

      <div className="grid gap-5 lg:grid-cols-2">
        {everydayShown.length ? (
          <Card>
            <Label>Every day</Label>
            <TipList tips={everydayShown} />
          </Card>
        ) : null}

        {problemShown ? (
          <div className="rounded-xl border border-[#fcd34d] bg-pale-orange p-5">
            <Label className="text-[#b45309]">Something wrong or confusing?</Label>
            <ul className="mt-3 space-y-2 text-[15px]">
              <li>Take a screenshot and note which page you were on and what you clicked.</li>
              <li>Send it to the Ops Hub admin in Chat, or add it to the team testing sheet.</li>
              <li>
                Seeing <span className="rounded-sm bg-surface-alt px-1.5 py-0.5 text-[13px] text-muted">Hidden for your role</span> is normal: it protects client details.
              </li>
            </ul>
            <Button asChild variant="outline" className="mt-4">
              <Link href="/chat">Report a problem</Link>
            </Button>
          </div>
        ) : null}

        {rolesShown.map((r) => (
          <Card key={r.role} className={r.mine ? 'border-2 border-body' : undefined} data-testid={r.mine ? 'help-my-role' : undefined}>
            <div className="flex items-center justify-between gap-2">
              <Label>{ROLE_LABELS[r.role]}</Label>
              {r.mine ? <Chip tone="accent">You</Chip> : null}
            </div>
            <p className="mt-2 text-[15px] text-muted">{r.summary}</p>
            {r.mine ? <TipList tips={q && tipMatch(r.tips).length ? tipMatch(r.tips) : r.tips} /> : null}
          </Card>
        ))}

        {glossaryShown.length ? (
          <Card className="lg:col-span-2">
            <Label>Words you will see</Label>
            <dl className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
              {glossaryShown.map((g) => (
                <div key={g.term}>
                  <dt className="font-semibold">{g.term}</dt>
                  <dd className="text-[14.5px] text-muted">{g.meaning}</dd>
                </div>
              ))}
            </dl>
          </Card>
        ) : null}
      </div>
    </>
  );
}
