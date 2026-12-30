'use client';
// Admin: one-time import of Loop's Content Tracker. Pick one or more of the monthly Excel files Loop
// downloads; each file's month is read from the file. Preview first (nothing is saved), then Import.
// Running it again adds nothing that is already there.
import { CONTENT_SECTION_LABELS, type ContentImportView } from '@opshub/shared';
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FieldLabel, Input } from '@opshub/ui';
import { useState } from 'react';
import { upload, useAction } from '@/lib/client';
import { monthName } from './content-parts';

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

type Result = { file: string; report?: ContentImportView; error?: string };

export function LoopImport() {
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<Result[] | null>(null);
  const [imported, setImported] = useState(false);
  const { run, busy } = useAction();

  const go = async (dryRun: boolean) => {
    const out: Result[] = [];
    await run(async () => {
      for (const f of files) {
        try {
          out.push({ file: f.name, report: await upload<ContentImportView>('/content/import', f, { dryRun: String(dryRun) }) });
        } catch (e) {
          out.push({ file: f.name, error: e instanceof Error ? e.message : 'Could not read this file' });
        }
        setResults([...out]);
      }
    });
    if (!dryRun) setImported(true);
  };
  const reset = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setFiles([]);
      setResults(null);
      setImported(false);
    }
  };
  const ok = (results ?? []).flatMap((r) => (r.report ? [r.report] : []));
  const toAdd = ok.reduce((n, r) => n + (imported ? r.created : r.toAdd), 0);
  const missing = [...new Set(ok.flatMap((r) => r.unmatchedClients))].sort();
  const added = [...new Set(ok.flatMap((r) => r.newClients))].sort();
  const people = [...new Set(ok.flatMap((r) => r.unmatchedPeople))].sort();

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} data-testid="loop-import">
        Import from Loop
      </Button>
      <Dialog open={open} onOpenChange={reset}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Import from Loop</DialogTitle>
            <DialogDescription>
              Pick the Excel files Loop&apos;s Content Tracker downloads, one per month (you can pick many at once). You see a preview first; nothing is saved until you press Import.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1">
              <FieldLabel htmlFor="loop-files">Loop Excel files</FieldLabel>
              <Input
                id="loop-files"
                type="file"
                multiple
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => {
                  setFiles([...(e.target.files ?? [])]);
                  setResults(null);
                  setImported(false);
                }}
              />
              {files.length ? <p className="text-[13px] text-muted">{n(files.length, 'file')} picked</p> : null}
            </div>

            {results ? (
              <div className="grid gap-2 rounded-md border border-border bg-surface-alt p-3 text-[14px]" data-testid="loop-import-report">
                <p className="font-semibold">{imported ? `${n(toAdd, 'row')} added.` : `${n(toAdd, 'row')} will be added.`}</p>
                <ul className="grid gap-1">
                  {results.map((r) =>
                    r.report ? (
                      <li key={r.file}>
                        <span className="font-medium">{monthName(r.report.month)}</span>
                        <span className="text-muted">
                          {' '}
                          · {imported ? r.report.created : r.report.toAdd} rows
                          {r.report.skipped ? `, ${r.report.skipped} already there` : ''}
                          {r.report.bySection.length ? ` (${r.report.bySection.map((s) => `${CONTENT_SECTION_LABELS[s.section]} ${s.rows}`).join(', ')})` : ''}
                        </span>
                      </li>
                    ) : (
                      <li key={r.file} className="text-error">
                        {r.file}: {r.error}
                      </li>
                    ),
                  )}
                </ul>
                {missing.length ? (
                  <div>
                    <p className="font-semibold text-error">{n(missing.length, 'client')} not found in Ops Hub. Their rows are left out:</p>
                    <p className="text-muted">{missing.join(', ')}</p>
                    <p className="text-muted">Add or rename them in Clients, then preview again.</p>
                  </div>
                ) : null}
                {added.length ? (
                  <div>
                    <p className="font-semibold">{n(added.length, 'new client')} {imported ? 'added' : 'will be added'} (name only, you as PM):</p>
                    <p className="text-muted">{added.join(', ')}</p>
                  </div>
                ) : null}
                {people.length ? <p className="font-semibold text-warning-ink">Names not matched to a person (left empty): {people.join(', ')}</p> : null}
                {ok.some((r) => r.problems.length) ? (
                  <div>
                    <p className="font-semibold text-warning-ink">Rows that could not be read:</p>
                    <ul className="text-muted">
                      {ok.flatMap((r) => r.problems.map((p) => <li key={`${r.month}-${p}`}>{`${monthName(r.month)}: ${p}`}</li>))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}
            {busy ? <p className="text-[14px] text-muted">Working through the files…</p> : null}
          </div>
          <DialogFooter>
            {imported ? (
              <Button onClick={() => reset(false)}>Close</Button>
            ) : (
              <>
                <Button variant="outline" disabled={!files.length || busy} onClick={() => go(true)}>
                  Preview
                </Button>
                <Button disabled={!files.length || busy || !results || toAdd === 0} onClick={() => go(false)}>
                  {results ? `Import ${n(toAdd, 'row')}` : 'Import'}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
