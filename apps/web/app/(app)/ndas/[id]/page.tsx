import type { NdaView } from '@opshub/shared';
import { Card, Field, Label, PageHeader } from '@opshub/ui';
import Link from 'next/link';
import { api } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { NdaActions, NdaStatusChip } from '@/features/ndas/nda-parts';

export default async function NdaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = await api<NdaView>(`/ndas/${id}`);
  return (
    <>
      <PageHeader
        title={`NDA · ${n.clientName}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <NdaStatusChip status={n.status} />
            <Link href="/ndas" className="text-link">
              All NDAs
            </Link>
          </span>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <Label>Request</Label>
          <dl className="mt-3">
            <Field label="Client">
              <Link href={`/clients/${n.clientId}`} className="text-link">
                {n.clientName}
              </Link>
            </Field>
            <Field label="Send to">{n.contactLabel ?? 'Contact'}</Field>
            <Field label="Asked by">
              {n.requestedByName} on {formatDate(n.createdAt)}
            </Field>
            {n.note ? <Field label="Note">{n.note}</Field> : null}
            {n.changeNote ? <Field label="Changes asked">{n.changeNote}</Field> : null}
            {n.fileName ? (
              <Field label="NDA">
                <a href={`/api/v1/ndas/${n.id}/file`} target="_blank" rel="noreferrer" className="text-link">
                  {n.fileName}
                </a>
                {n.uploadedAt ? ` · uploaded by ${n.uploadedByName ?? 'the NDA maker'}, ${formatDateTime(n.uploadedAt)}` : ''}
              </Field>
            ) : null}
            {n.approvedAt ? (
              <Field label="Approved">
                {n.approvedByName}, {formatDateTime(n.approvedAt)}
              </Field>
            ) : null}
            {n.sentAt ? <Field label="Emailed to client">{formatDateTime(n.sentAt)}</Field> : null}
          </dl>
        </Card>
        <NdaActions nda={n} />
      </div>
    </>
  );
}
