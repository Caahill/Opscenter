'use client';
// Attachments on a ranking report email (PRD 6.4), like SERP Console's: the ranking Excel (or the
// consolidated one) plus PDF or Excel files the team adds, e.g. Google Analytics reports. Each has an
// eye button to view it here and a download button. All of them go with the email together.
import type { ConsolidatedInfoView, FilePreviewView, RankingReportView } from '@opshub/shared';
import { MAX_REPORT_FILES } from '@opshub/shared';
import {
  Button,
  Card,
  CardTitle,
  Checkbox,
  Chip,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@opshub/ui';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/icons';
import { getJson, send, upload, useAction } from '@/lib/client';

const PDF = 'application/pdf';
const ACCEPT =
  '.pdf,.xlsx,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

type Viewed = { name: string; download: string; pdf?: string; table?: string };
type Ask = { title: string; text: string; yes: string; act: () => Promise<unknown> };

const size = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

function IconButton({
  label,
  icon,
  onClick,
  href,
}: {
  label: string;
  icon: 'eye' | 'download' | 'trash';
  onClick?: () => void;
  href?: string;
}) {
  const cls =
    'inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-alt hover:text-body';
  if (href) {
    return (
      <a href={href} title={label} aria-label={label} className={cls}>
        <Icon name={icon} size={16} />
      </a>
    );
  }
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick} className={cls}>
      <Icon name={icon} size={16} />
    </button>
  );
}

export function ReportAttachments({ report }: { report: RankingReportView }) {
  const editable = report.status === 'DRAFT';
  const base = `/api/v1/rankings/reports/${report.id}`;
  const [viewing, setViewing] = useState<Viewed | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [info, setInfo] = useState<ConsolidatedInfoView | null>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const historyRef = useRef<HTMLInputElement>(null);
  const { run, busy, error } = useAction();

  // What the consolidated Excel will hold, again whenever the report changes.
  const stamp = `${report.consolidated}-${report.attachRanking}-${report.files.length}`;
  useEffect(() => {
    if (!report.consolidated || !editable) return setInfo(null);
    let live = true;
    getJson<ConsolidatedInfoView>(`/rankings/reports/${report.id}/consolidated`)
      .then((i) => live && setInfo(i))
      .catch(() => live && setInfo(null));
    return () => {
      live = false;
    };
  }, [report.id, stamp, editable, report.consolidated]);

  const addFiles = async (list: FileList | null) => {
    const files = Array.from(list ?? []).slice(0, MAX_REPORT_FILES - report.files.length);
    if (filesRef.current) filesRef.current.value = '';
    if (!files.length) return;
    await run(async () => {
      for (const f of files) await upload(`/rankings/reports/${report.id}/files`, f);
    });
  };

  const uploadHistory = async (list: FileList | null) => {
    const file = list?.[0];
    if (historyRef.current) historyRef.current.value = '';
    if (!file) return;
    const i = await run(() =>
      upload<ConsolidatedInfoView>(`/rankings/reports/${report.id}/consolidated`, file),
    );
    if (i) setInfo(i);
  };

  const confirmed = async () => {
    if (!ask) return;
    const ok = await run(ask.act);
    if (ok !== undefined) setAsk(null);
  };

  const rankingOff = !report.attachRanking;
  const mainLabel = report.consolidated ? 'Consolidated ranking Excel' : 'Ranking report Excel';

  return (
    <Card className="grid min-w-0 grid-cols-1 gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle>Attachments</CardTitle>
          <p className="text-[13px] text-muted">All of these go with the email together.</p>
        </div>
        {editable ? (
          <>
            <input
              ref={filesRef}
              type="file"
              accept={ACCEPT}
              multiple
              className="hidden"
              onChange={(e) => addFiles(e.target.files)}
              aria-label="Add PDF or Excel files"
            />
            <Button
              variant="outline"
              size="sm"
              disabled={busy || report.files.length >= MAX_REPORT_FILES}
              onClick={() => filesRef.current?.click()}
            >
              <Icon name="upload" size={15} /> Add PDF or Excel
            </Button>
          </>
        ) : null}
      </div>

      <ul className="grid grid-cols-1 gap-2">
        <li
          className={`flex flex-wrap items-center gap-3 rounded-xl border border-border px-3 py-2 text-[14px] sm:flex-nowrap ${rankingOff ? 'opacity-60' : ''}`}
        >
          <Icon name="file" size={16} className="shrink-0 text-accent" />
          <span className="min-w-[200px] flex-1 sm:min-w-0">
            <span
              className={`block truncate ${rankingOff ? 'line-through' : ''}`}
              title={report.attachmentName}
            >
              {report.attachmentName}
            </span>
            <span className="block text-[12px] text-muted">{mainLabel}, made by Ops Hub</span>
          </span>
          <Chip tone={rankingOff ? 'muted' : 'success'}>
            {rankingOff ? 'Not attached' : 'Attached'}
          </Chip>
          <IconButton
            label={`View ${report.attachmentName}`}
            icon="eye"
            onClick={() =>
              setViewing({
                name: report.attachmentName,
                download: `${base}/attachment`,
                table: `/rankings/reports/${report.id}/attachment/preview`,
              })
            }
          />
          <IconButton
            label={`Download ${report.attachmentName}`}
            icon="download"
            href={`${base}/attachment`}
          />
          {editable ? (
            rankingOff ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() =>
                  run(() =>
                    send('PATCH', `/rankings/reports/${report.id}`, { attachRanking: true }),
                  )
                }
              >
                Attach again
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() =>
                  setAsk({
                    title: 'Leave the ranking Excel off?',
                    text: 'Only the files you added go with the email. You can attach it again before sending.',
                    yes: 'Leave it off',
                    act: () =>
                      send('PATCH', `/rankings/reports/${report.id}`, { attachRanking: false }),
                  })
                }
              >
                Leave off
              </Button>
            )
          ) : null}
        </li>
        {report.files.map((f) => {
          const url = `${base}/files/${f.id}`;
          const pdf = f.contentType === PDF;
          return (
            <li
              key={f.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-border px-3 py-2 text-[14px] sm:flex-nowrap"
            >
              <Icon name="file" size={16} className="shrink-0 text-muted" />
              <span className="min-w-[200px] flex-1 sm:min-w-0">
                <span className="block truncate" title={f.fileName}>
                  {f.fileName}
                </span>
                <span className="block text-[12px] text-muted">
                  {pdf ? 'PDF' : 'Excel'} · {size(f.size)}
                </span>
              </span>
              <Chip tone="success">Attached</Chip>
              <IconButton
                label={`View ${f.fileName}`}
                icon="eye"
                onClick={() =>
                  setViewing(
                    pdf
                      ? { name: f.fileName, download: url, pdf: `${url}?inline=1` }
                      : {
                          name: f.fileName,
                          download: url,
                          table: `/rankings/reports/${report.id}/files/${f.id}/preview`,
                        },
                  )
                }
              />
              <IconButton label={`Download ${f.fileName}`} icon="download" href={url} />
              {editable ? (
                <IconButton
                  label={`Remove ${f.fileName}`}
                  icon="trash"
                  onClick={() =>
                    setAsk({
                      title: 'Remove this file?',
                      text: `${f.fileName} will not go with the email.`,
                      yes: 'Remove',
                      act: () => send('DELETE', `/rankings/reports/${report.id}/files/${f.id}`),
                    })
                  }
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {editable && report.files.length >= MAX_REPORT_FILES ? (
        <p className="text-[12px] text-muted">At most {MAX_REPORT_FILES} files can be added.</p>
      ) : null}

      {editable ? (
        <div className="grid gap-2 border-t border-border pt-3">
          <label className="flex items-start gap-2 text-[14px]">
            <Checkbox
              checked={report.consolidated}
              disabled={busy}
              aria-label="Consolidated report"
              className="mt-0.5"
              onCheckedChange={(v) =>
                setAsk(
                  v === true
                    ? {
                        title: 'Send the consolidated Excel?',
                        text: `${report.clientName} gets one Excel with every past date as a column, in place of the two-date report. This report and every later one. You then upload the last consolidated Excel they received.`,
                        yes: 'Turn on',
                        act: () =>
                          send('PATCH', `/rankings/reports/${report.id}`, { consolidated: true }),
                      }
                    : {
                        title: 'Go back to the two-date report?',
                        text: `For ${report.clientName}, this report and every later one.`,
                        yes: 'Turn off',
                        act: () =>
                          send('PATCH', `/rankings/reports/${report.id}`, { consolidated: false }),
                      },
                )
              }
            />
            <span>
              Consolidated report
              <span className="block text-[12px] text-muted">
                One Excel with every past date as a column. A client setting.
              </span>
            </span>
          </label>
          {report.consolidated && info ? (
            <div
              className={`grid gap-1.5 rounded-md p-3 text-[13px] ${info.ready ? 'bg-surface-alt' : 'bg-warning-soft'}`}
            >
              {info.ready ? (
                <p>
                  New column <strong>{info.newColumnLabel}</strong> in front of{' '}
                  {info.dateColumns - 1} older date{info.dateColumns - 1 === 1 ? '' : 's'},{' '}
                  {info.keywordCount} keywords.
                </p>
              ) : (
                <p className="text-warning-ink">{info.error}</p>
              )}
              {info.history ? (
                <p className="text-muted">
                  Built from {info.history.fileName} (
                  {info.history.source === 'SENT' ? 'sent from Ops Hub' : 'uploaded'}, up to{' '}
                  {info.history.newestOn}).
                </p>
              ) : null}
              {info.added.length ? (
                <p className="text-muted">New keywords, no history yet: {info.added.join(', ')}</p>
              ) : null}
              {info.dropped.length ? (
                <p className="text-warning-ink">
                  Not in this run, so left out: {info.dropped.join(', ')}
                </p>
              ) : null}
              <input
                ref={historyRef}
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={(e) => uploadHistory(e.target.files)}
                aria-label="Upload consolidated Excel"
              />
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => historyRef.current?.click()}
                >
                  <Icon name="upload" size={15} />{' '}
                  {info.history
                    ? 'Use a different consolidated Excel'
                    : 'Upload consolidated Excel'}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      {error && !ask ? <p className="text-[13px] text-error">{error}</p> : null}

      <Dialog open={!!ask} onOpenChange={(o) => !o && setAsk(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{ask?.title}</DialogTitle>
            <DialogDescription>{ask?.text}</DialogDescription>
          </DialogHeader>
          {error ? <p className="text-[13px] text-error">{error}</p> : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAsk(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={confirmed} disabled={busy}>
              {ask?.yes}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <FileViewer viewing={viewing} onClose={() => setViewing(null)} />
    </Card>
  );
}

/** The eye button's viewer: a PDF in the browser's own viewer, an Excel as a table. */
function FileViewer({ viewing, onClose }: { viewing: Viewed | null; onClose: () => void }) {
  const [preview, setPreview] = useState<FilePreviewView | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [sheet, setSheet] = useState(0);

  useEffect(() => {
    setPreview(null);
    setFailed(null);
    setSheet(0);
    if (!viewing?.table) return;
    let live = true;
    getJson<FilePreviewView>(viewing.table)
      .then((p) => live && setPreview(p))
      .catch(
        (e: unknown) =>
          live && setFailed(e instanceof Error ? e.message : 'Could not open this file'),
      );
    return () => {
      live = false;
    };
  }, [viewing]);

  const current = preview?.sheets[sheet];
  return (
    <Dialog open={!!viewing} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl">
        <DialogHeader>
          <DialogTitle className="truncate pr-6">{viewing?.name}</DialogTitle>
          <DialogDescription>{viewing?.pdf ? 'PDF' : 'Excel, first 500 rows'}</DialogDescription>
        </DialogHeader>
        {viewing?.pdf ? (
          <iframe
            src={viewing.pdf}
            title={viewing.name}
            className="h-[70vh] w-full rounded-md border border-border"
          />
        ) : null}
        {viewing?.table ? (
          failed ? (
            <p className="text-[13px] text-error">{failed}</p>
          ) : !preview ? (
            <p className="text-[13px] text-muted">Opening…</p>
          ) : (
            <div className="grid gap-2">
              {preview.sheets.length > 1 ? (
                <div role="tablist" aria-label="Sheets" className="flex flex-wrap gap-1">
                  {preview.sheets.map((s, i) => (
                    <button
                      key={s.name}
                      type="button"
                      role="tab"
                      aria-selected={i === sheet}
                      onClick={() => setSheet(i)}
                      className={`rounded px-2.5 py-1 text-[13px] ${i === sheet ? 'bg-primary text-on-primary' : 'text-muted hover:text-body'}`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="max-h-[65vh] overflow-auto rounded-md border border-border">
                {current && current.rows.length ? (
                  <table className="w-full border-collapse text-[13px]">
                    <tbody>
                      {current.rows.map((row, r) => (
                        <tr key={r} className="border-b border-border last:border-0">
                          {row.map((cell, c) => (
                            <td key={c} className="whitespace-nowrap px-2 py-1">
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="p-3 text-[13px] text-muted">This sheet is empty.</p>
                )}
              </div>
              {current?.truncated ? (
                <p className="text-[12px] text-muted">
                  Only the first 500 rows and 30 columns are shown. Download the file to see all of
                  it.
                </p>
              ) : null}
            </div>
          )
        ) : null}
        <DialogFooter>
          {viewing ? (
            <a
              href={viewing.download}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-[14px] font-medium hover:bg-surface-alt"
            >
              <Icon name="download" size={15} /> Download
            </a>
          ) : null}
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
