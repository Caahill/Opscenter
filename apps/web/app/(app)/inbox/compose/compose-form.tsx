'use client';
import { EMAIL_TEMPLATES, type ClientView, type ContactView, type MailboxView, type MeView, type ProjectView, type SendResultView } from '@opshub/shared';
import { Button, Card, Checkbox, FieldLabel, Input, NativeSelect, Textarea } from '@opshub/ui';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { getJson, sendForm, useAction } from '@/lib/client';
import { threadHref } from '@/features/inbox/thread-row';

const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date());

export function ComposeForm({ clients, mailboxes, templates, initialClientId, me }: { clients: ClientView[]; mailboxes: MailboxView[]; templates: Array<{ name: string; language: string }>; initialClientId: string; me: MeView }) {
  const router = useRouter();
  const { run, error, busy } = useAction();
  const [clientId, setClientId] = useState(initialClientId);
  const [contacts, setContacts] = useState<ContactView[]>([]);
  const [projects, setProjects] = useState<ProjectView[]>([]);
  const [form, setForm] = useState({ channel: 'EMAIL' as 'EMAIL' | 'WHATSAPP', mailboxId: mailboxes[0]?.id ?? '', to: [] as string[], cc: [] as string[], projectId: '', subject: '', body: '', template: '' });
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    setContacts([]);
    setProjects([]);
    if (!clientId) return;
    void getJson<ContactView[]>(`/clients/${clientId}/contacts`).then(setContacts).catch(() => setContacts([]));
    void getJson<ProjectView[]>(`/projects?clientId=${clientId}`).then(setProjects).catch(() => setProjects([]));
  }, [clientId]);

  const client = clients.find((c) => c.id === clientId);
  function applyTemplate(key: string) {
    const t = EMAIL_TEMPLATES.find((x) => x.key === key);
    if (!t) return;
    const project = projects.find((p) => p.id === form.projectId) ?? projects[0];
    const fill = (s: string) =>
      s
        .replaceAll('{client}', client?.companyName ?? 'there')
        .replaceAll('{project}', project ? `${project.packageName ?? project.department ?? 'your project'}` : 'your project')
        .replaceAll('{pm}', client?.pmName ?? me.name)
        .replaceAll('{month}', MONTH);
    setForm({ ...form, subject: fill(t.subject), body: fill(t.body) });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const t = templates.find((x) => `${x.name}:${x.language}` === form.template);
    const res = await run(() =>
      sendForm<SendResultView>(
        '/inbox/send',
        {
          channel: form.channel,
          mode: 'NEW',
          clientId,
          contactIds: form.to,
          ccContactIds: form.channel === 'EMAIL' ? form.cc : [],
          mailboxId: form.channel === 'EMAIL' ? form.mailboxId : undefined,
          subject: form.channel === 'EMAIL' ? form.subject : undefined,
          body: form.body,
          projectId: form.projectId || null,
          ...(t ? { template: { name: t.name, language: t.language, params: [] } } : {}),
        },
        form.channel === 'EMAIL' ? files : [],
      ),
    );
    if (res) router.push(threadHref(res.message.threadKey));
  }

  const toggle = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));
  const reachable = contacts.filter((c) => (form.channel === 'EMAIL' ? c.email !== null : c.phone !== null));

  const missing = [!clientId ? 'a client' : '', !form.to.length ? 'who it goes to' : '', !form.body.trim() && !form.template ? 'a message' : ''].filter(Boolean);
  const missingNote = missing.length ? `To send, add ${missing.length > 1 ? `${missing.slice(0, -1).join(', ')} and ${missing[missing.length - 1]}` : missing[0]}.` : '';
  const setChannel = (channel: 'EMAIL' | 'WHATSAPP') => setForm({ ...form, channel, to: [], cc: [] });

  return (
    <Card>
      <form onSubmit={submit} className="grid gap-4" aria-label="New message">
        <div className={`grid gap-3 ${me.permissions.includes('inbox.whatsapp') ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="compose-client">Client</FieldLabel>
            <NativeSelect id="compose-client" required value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Choose a client</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </NativeSelect>
          </div>
          {me.permissions.includes('inbox.whatsapp') ? (
            <div className="grid gap-1.5">
              <FieldLabel id="compose-channel-label">Send by</FieldLabel>
              <div role="radiogroup" aria-labelledby="compose-channel-label" className="inline-flex w-fit gap-0.5">
                {(['EMAIL', 'WHATSAPP'] as const).map((c) => (
                  <Button key={c} type="button" role="radio" aria-checked={form.channel === c} variant={form.channel === c ? 'default' : 'ghost'} size="sm" className="shadow-none" onClick={() => setChannel(c)}>
                    {c === 'EMAIL' ? 'Email' : 'WhatsApp'}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
          {form.channel === 'EMAIL' ? (
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="compose-from">From</FieldLabel>
              <NativeSelect id="compose-from" value={form.mailboxId} onChange={(e) => setForm({ ...form, mailboxId: e.target.value })}>
                {mailboxes.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label || m.address}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : null}
        </div>

        <fieldset>
          <legend className="text-sm font-medium text-body">To</legend>
          <div className="mt-1.5 flex flex-wrap gap-3">
            {reachable.map((c) => (
              <label key={c.id} className="flex items-center gap-1 text-[14px]">
                <Input type={form.channel === 'EMAIL' ? 'checkbox' : 'radio'} name="to" checked={form.to.includes(c.id)} onChange={(e) => setForm({ ...form, to: form.channel === 'EMAIL' ? toggle(form.to, c.id, e.target.checked) : [c.id] })} />
                {c.label}
              </label>
            ))}
            {!clientId ? <span className="text-[14px] text-muted">Choose a client first.</span> : null}
            {clientId && !reachable.length ? <span className="text-[14px] text-muted">No contacts with {form.channel === 'EMAIL' ? 'an email address' : 'a WhatsApp number'}. The PM adds them on the client page.</span> : null}
          </div>
        </fieldset>
        {form.channel === 'EMAIL' && reachable.length > 1 ? (
          <fieldset>
            <legend className="text-sm font-medium text-body">Cc</legend>
            <div className="mt-1.5 flex flex-wrap gap-3">
              {reachable
                .filter((c) => !form.to.includes(c.id))
                .map((c) => (
                  <label key={c.id} className="flex items-center gap-1 text-[14px]">
                    <Checkbox checked={form.cc.includes(c.id)} onCheckedChange={(v) => setForm({ ...form, cc: toggle(form.cc, c.id, v === true) })} />
                    {c.label}
                  </label>
                ))}
            </div>
          </fieldset>
        ) : null}

        <div className="grid gap-3 md:grid-cols-2">
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="compose-project">Project</FieldLabel>
            <NativeSelect id="compose-project" value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })}>
              <option value="">No project</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.packageName ?? p.department}
                </option>
              ))}
            </NativeSelect>
          </div>
          {form.channel === 'EMAIL' ? (
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="compose-template">Template</FieldLabel>
              <NativeSelect id="compose-template" value="" onChange={(e) => applyTemplate(e.target.value)}>
                <option value="">Start from a template</option>
                {EMAIL_TEMPLATES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : (
            <div className="grid gap-1.5">
              <FieldLabel htmlFor="compose-wa-template">WhatsApp template</FieldLabel>
              <NativeSelect id="compose-wa-template" value={form.template} onChange={(e) => setForm({ ...form, template: e.target.value })}>
                <option value="">Free text (within 24 hours of the client writing)</option>
                {templates.map((t) => (
                  <option key={`${t.name}:${t.language}`} value={`${t.name}:${t.language}`}>
                    Template: {t.name} ({t.language})
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
        </div>
        {form.channel === 'EMAIL' ? (
          <div className="grid gap-1.5">
            <FieldLabel htmlFor="compose-subject">Subject</FieldLabel>
            <Input id="compose-subject" placeholder="What is this about?" required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          </div>
        ) : null}
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="compose-message">Message</FieldLabel>
          <Textarea id="compose-message" className="min-h-48" placeholder="Write your message" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />
        </div>
        {form.channel === 'EMAIL' ? (
          <div>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                setFiles([...files, ...e.dataTransfer.files]);
              }}
              className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed px-4 py-5 text-center text-[14px] transition-colors ${dragging ? 'border-link bg-pale-blue' : 'border-border bg-surface-alt hover:border-muted'}`}
            >
              <input type="file" multiple aria-label="Attach files" className="sr-only" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
              <span className="font-medium text-body">Drop files here or click to attach</span>
              <span className="text-[13px] text-muted">Attachments go with the email</span>
            </label>
            {files.length ? (
              <ul className="mt-2 flex flex-wrap gap-2" aria-label="Attached files">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-1 rounded-full border border-border bg-canvas py-0.5 pr-1 pl-3 text-[13px]">
                    {f.name}
                    <Button type="button" variant="ghost" size="sm" className="h-6 min-h-6 px-1.5" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                      ×
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-3">
          {missingNote && !busy ? (
            <p className="text-[14px] text-muted" data-testid="send-missing">
              {missingNote}
            </p>
          ) : null}
          <Button type="submit" disabled={busy || !clientId || !form.to.length || (!form.body.trim() && !form.template)}>
            Send
          </Button>
        </div>
        {error ? <p className="text-[14px] text-error">{error}</p> : null}
      </form>
    </Card>
  );
}
