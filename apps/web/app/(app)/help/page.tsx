import type { Role } from '@opshub/shared';
import { PageHeader } from '@opshub/ui';
import { getMe } from '@/lib/api';
import { EVERYONE, ROLE_GUIDES, type Tip } from '@/lib/guide';
import { HelpContent } from './help-content';

const GLOSSARY: Array<{ term: string; meaning: string }> = [
  { term: 'Board', meaning: 'All projects of one department, in columns by stage.' },
  { term: 'Pipeline', meaning: 'The list of stages a department’s projects move through, e.g. Access → Keyword Analysis → Baseline.' },
  { term: 'Package', meaning: 'What the client bought, e.g. “SEO Standard”. Starting a project from a package creates its setup tasks; retainers also get monthly tasks.' },
  { term: 'Capacity', meaning: 'Estimated hours of open tasks against hours available after leave and holidays. Over 100% means overloaded.' },
  { term: 'Triage', meaning: 'Deciding what a client message needs: a task, a reply, or nothing. Ops Hub suggests one; a person confirms.' },
  { term: 'Hidden for your role', meaning: 'Client phone numbers, emails, passwords and amounts are only shown to people who need them. This is on purpose, not an error.' },
];

const STEPS: Tip[] = [
  { text: 'Open My tasks and set status and progress on what you are working on', href: '/my-tasks', needs: 'task.read' },
  { text: 'Check Alerts and Chat for mentions, new tasks and client messages', href: '/notifications' },
  { text: 'Before you leave, log your time in the Daily Log', href: '/daily-log', needs: 'worklog.write' },
];

const allowed = (tips: Tip[], permissions: string[]) => tips.filter((t) => !t.needs || permissions.includes(t.needs));

export default async function HelpPage() {
  const me = await getMe();
  const mine = new Set<Role>(me.roles);
  const roles = Object.keys(ROLE_GUIDES) as Role[];
  const ordered = [...roles.filter((r) => mine.has(r)), ...roles.filter((r) => !mine.has(r))];

  return (
    <>
      <PageHeader title="Help and tips" description="How Ops Hub fits your day, what each role does in it, and what the words mean." />
      <HelpContent
        // Admin has no Daily Log in the menu (PRD 1.5), so the step is left out for them too.
        steps={allowed(STEPS, me.permissions).filter((s) => !(mine.has('ADMIN') && s.href === '/daily-log'))}
        everyday={allowed(EVERYONE, me.permissions)}
        roles={ordered.map((r) => ({ role: r, summary: ROLE_GUIDES[r].summary, tips: mine.has(r) ? allowed(ROLE_GUIDES[r].tips, me.permissions) : [], mine: mine.has(r) }))}
        glossary={GLOSSARY}
      />
    </>
  );
}
