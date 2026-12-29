'use client';
// Quotation templates (PRD 4.6): Admin's editor, one card per service, and the wording fields used on a
// quotation line. Lists are typed one per line; plan values are split with "|".
import {
  COMMON_TERMS_ID,
  CONTRACT_TERMS_ID,
  isServiceTemplate,
  quoteGaps,
  scopeFromTemplate,
  scopeTexts,
  type QuoteScope,
  type QuoteSection,
  type QuoteTemplateView,
} from '@opshub/shared';
import { Button, Card, Input, NativeSelect, Textarea } from '@opshub/ui';
import { useState } from 'react';
import { send, useAction } from '@/lib/client';

const lines = (t: string) =>
  t
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
const cells = (t: string) => t.split('|').map((x) => x.trim());

/** A text box holding one entry per line; keeps what is typed and passes on the entries. */
function LinesBox<T>({ label, hint, value, format, parse, onChange, rows = 4 }: { label: string; hint?: string; value: T[]; format: (v: T) => string; parse: (line: string) => T; onChange: (v: T[]) => void; rows?: number }) {
  const [raw, setRaw] = useState(() => value.map(format).join('\n'));
  return (
    <label className="grid gap-1 text-[13px] text-muted">
      {label}
      <Textarea
        aria-label={label}
        rows={rows}
        value={raw}
        onChange={(e) => {
          setRaw(e.target.value);
          onChange(lines(e.target.value).map(parse));
        }}
      />
      {hint ? <span className="text-[12px]">{hint}</span> : null}
    </label>
  );
}
const same = (x: string) => x;

export function SectionsEditor({ value, onChange }: { value: QuoteSection[]; onChange: (v: QuoteSection[]) => void }) {
  // Keys stay with their section when one above is removed.
  const [keys, setKeys] = useState(() => value.map((_, i) => i));
  const set = (i: number, patch: Partial<QuoteSection>) => onChange(value.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  return (
    <div className="grid gap-2" role="group" aria-label="More sections">
      {value.map((s, i) => (
        <div key={keys[i]} className="grid gap-2 rounded-lg border border-border p-3">
          <div className="flex gap-2">
            <Input aria-label={`Section ${i + 1} title`} placeholder="Section title, e.g. Reports" value={s.title} onChange={(e) => set(i, { title: e.target.value })} />
            <Button
              type="button"
              variant="ghost"
              aria-label={`Remove section ${i + 1}`}
              onClick={() => {
                setKeys(keys.filter((_, n) => n !== i));
                onChange(value.filter((_, n) => n !== i));
              }}
            >
              Remove
            </Button>
          </div>
          <LinesBox label={`Section ${i + 1} lines`} value={s.items} format={same} parse={same} onChange={(items) => set(i, { items })} />
        </div>
      ))}
      <div>
        <Button
          type="button"
          variant="tertiary"
          onClick={() => {
            setKeys([...keys, Math.max(-1, ...keys) + 1]);
            onChange([...value, { title: '', items: [] }]);
          }}
        >
          Add section
        </Button>
      </div>
    </div>
  );
}

export function Gaps({ texts }: { texts: string[] }) {
  const gaps = quoteGaps(texts);
  if (!gaps.length) return null;
  return <p className="text-[13px] text-warning">Still to fill in: {gaps.join(', ')}</p>;
}

/** Picks a template and plan for a price list row. */
export function TemplatePicker({ templates, templateId, plan, onChange }: { templates: QuoteTemplateView[]; templateId: string; plan: string; onChange: (templateId: string, plan: string) => void }) {
  const t = templates.find((x) => x.id === templateId);
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-[13px] text-muted">
        Template
        <NativeSelect aria-label="Template" value={templateId} onChange={(e) => onChange(e.target.value, '')}>
          <option value="">No template</option>
          {templates
            .filter((x) => isServiceTemplate(x.id))
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
        </NativeSelect>
      </label>
      {t?.plans.length ? (
        <label className="text-[13px] text-muted">
          Plan
          <NativeSelect aria-label="Plan" value={plan} onChange={(e) => onChange(templateId, e.target.value)}>
            <option value="">Pick a plan</option>
            {t.plans.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </NativeSelect>
        </label>
      ) : null}
    </div>
  );
}

/** The wording on one quotation line. Picking a template or plan fills it in again from the template. */
export function ScopeEditor({
  templates,
  templateId,
  scope,
  label,
  onChange,
}: {
  templates: QuoteTemplateView[];
  templateId: string;
  scope: QuoteScope | null;
  label: string;
  onChange: (templateId: string, scope: QuoteScope | null) => void;
}) {
  const [version, setVersion] = useState(0);
  const pick = (id: string, plan: string) => {
    const t = templates.find((x) => x.id === id);
    onChange(id, t ? scopeFromTemplate(t, plan || null) : null);
    setVersion((v) => v + 1);
  };
  const set = (patch: Partial<QuoteScope>) => scope && onChange(templateId, { ...scope, ...patch });
  const needsPlan = scopeNeedsPlan(templates, templateId, scope);
  return (
    <div className="grid gap-2" role="group" aria-label={label}>
      <TemplatePicker templates={templates} templateId={templateId} plan={scope?.plan ?? ''} onChange={pick} />
      {scope && !needsPlan ? (
        <>
          <Gaps texts={scopeTexts(scope)} />
          <details>
            <summary className="cursor-pointer text-[13px] text-muted">Scope and terms{scope.plan ? `: ${scope.plan}` : ''}</summary>
            <div key={version} className="mt-2 grid gap-3">
              <LinesBox
                label="Included"
                hint="One per line. Add a value after |, like: Keywords | 30"
                rows={8}
                value={scope.included}
                format={(r) => (r.value ? `${r.label} | ${r.value}` : r.label)}
                parse={(l) => {
                  const [first = '', ...rest] = cells(l);
                  return { label: first, value: rest.join(' | ') };
                }}
                onChange={(included) => set({ included })}
              />
              <SectionsEditor value={scope.sections} onChange={(sections) => set({ sections })} />
              <LinesBox label="What we need from the client" value={scope.clientNeeds} format={same} parse={same} onChange={(clientNeeds) => set({ clientNeeds })} />
              <LinesBox label="Service terms" value={scope.terms} format={same} parse={same} onChange={(terms) => set({ terms })} />
            </div>
          </details>
        </>
      ) : null}
      {needsPlan ? <p className="text-[13px] text-warning">Pick a plan to fill in the scope.</p> : null}
    </div>
  );
}

/** The template has plans and none is picked yet. */
export function scopeNeedsPlan(templates: QuoteTemplateView[], templateId: string, scope: QuoteScope | null): boolean {
  return Boolean(templates.find((t) => t.id === templateId)?.plans.length && !scope?.plan);
}

/** Admin > Quotation templates. */
export function TemplateList({ templates }: { templates: QuoteTemplateView[] }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="grid gap-3">
      {templates.map((t) => (
        <TemplateCard key={t.id} template={t} />
      ))}
      {adding ? (
        <TemplateCard onDone={() => setAdding(false)} />
      ) : (
        <div>
          <Button variant="tertiary" onClick={() => setAdding(true)}>
            Add a template
          </Button>
        </div>
      )}
    </div>
  );
}

type Row = QuoteTemplateView['rows'][number];

function TemplateCard({ template, onDone }: { template?: QuoteTemplateView; onDone?: () => void }) {
  const { run, busy, error } = useAction();
  const [open, setOpen] = useState(!template);
  const blank = { name: '', plans: [] as string[], rows: [] as Row[], sections: [] as QuoteSection[], clientNeeds: [] as string[], terms: [] as string[], active: true };
  const from = (t?: QuoteTemplateView) => (t ? { name: t.name, plans: t.plans, rows: t.rows, sections: t.sections, clientNeeds: t.clientNeeds, terms: t.terms, active: t.active } : blank);
  const [f, setF] = useState(() => from(template));
  const common = template?.id === COMMON_TERMS_ID;
  const contract = template?.id === CONTRACT_TERMS_ID;
  const want = Math.max(1, f.plans.length);
  const badRow = f.rows.find((r) => r.values.length !== want);
  const texts = (t: typeof f) => [...t.rows.flatMap((r) => [r.label, ...r.values]), ...t.sections.flatMap((s) => [s.title, ...s.items]), ...t.clientNeeds, ...t.terms];
  const bad = !f.name.trim() || Boolean(badRow) || f.sections.some((s) => !s.title.trim());
  return (
    <Card className={`grid gap-2 ${f.active ? '' : 'opacity-70'}`} data-testid="template-row">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[15px] font-semibold">{template ? template.name : 'New template'}</p>
          {template ? (
            <p className="text-[13px] text-muted">
              {common ? 'Printed on every quotation' : contract ? 'Printed on every contract, unless changed on that contract' : template.plans.length ? template.plans.join(', ') : 'One offer, no plans'}
              {template.active ? '' : ' · hidden'}
            </p>
          ) : null}
          {template && !open ? <Gaps texts={texts(from(template))} /> : null}
        </div>
        {template ? (
          <Button
            variant="tertiary"
            onClick={() => {
              setF(from(template));
              setOpen(!open);
            }}
          >
            {open ? 'Close' : 'Edit'}
          </Button>
        ) : null}
      </div>
      {open ? (
        <div className="grid gap-3">
          <Gaps texts={texts(f)} />
          {contract ? <SectionsEditor value={f.sections} onChange={(sections) => setF({ ...f, sections })} /> : null}
          {common || contract ? null : (
            <>
              <Input aria-label="Template name" placeholder="Service, e.g. SEO" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              <LinesBox label="Plans" hint="One per line. Leave empty when there is one offer." rows={3} value={f.plans} format={same} parse={same} onChange={(plans) => setF({ ...f, plans })} />
              <LinesBox
                label="Included"
                hint={
                  f.plans.length
                    ? `One per line with a value for each plan: Item | ${f.plans.join(' | ')}. No leaves the item out for that plan.`
                    : 'One per line with a value, like: Reports | Weekly. Use Yes when there is no figure.'
                }
                rows={12}
                value={f.rows}
                format={(r) => [r.label, ...r.values].join(' | ')}
                parse={(l) => {
                  const [label = '', ...values] = cells(l);
                  return { label, values: values.length ? values : Array.from({ length: want }, () => 'Yes') };
                }}
                onChange={(rows) => setF({ ...f, rows })}
              />
              {badRow ? (
                <p className="text-[13px] text-error">
                  &quot;{badRow.label}&quot; needs {want} value{want === 1 ? '' : 's'}, one per plan.
                </p>
              ) : null}
              <SectionsEditor value={f.sections} onChange={(sections) => setF({ ...f, sections })} />
              <LinesBox label="What we need from the client" value={f.clientNeeds} format={same} parse={same} onChange={(clientNeeds) => setF({ ...f, clientNeeds })} />
            </>
          )}
          {contract ? null : <LinesBox label={common ? 'Terms on every quotation' : 'Service terms'} rows={6} value={f.terms} format={same} parse={same} onChange={(terms) => setF({ ...f, terms })} />}
          {common || contract ? null : (
            <label className="flex items-center gap-2 text-[14px]">
              <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Show when making quotations
            </label>
          )}
          <div className="flex gap-2">
            <Button
              disabled={busy || bad}
              onClick={async () => {
                const ok = await run(() => (template ? send('PATCH', `/quote-templates/${template.id}`, f) : send('POST', '/quote-templates', f)));
                if (ok) {
                  setOpen(false);
                  onDone?.();
                }
              }}
            >
              Save
            </Button>
            {onDone ? (
              <Button variant="ghost" onClick={onDone}>
                Cancel
              </Button>
            ) : null}
          </div>
          {error ? <p className="text-[14px] text-error">{error}</p> : null}
        </div>
      ) : null}
    </Card>
  );
}
