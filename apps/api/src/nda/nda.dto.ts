// NDA request DTO. Every property names a row in packages/policy fields.ts ('nda.*').
import type { Client, Contact, NdaRequest } from '@opshub/db';
import { defineDto, present } from '@opshub/policy';
import type { NdaAction } from '@opshub/shared';

export const NDA_INCLUDE = {
  client: { select: { companyName: true, pmId: true } },
  contact: { select: { label: true } },
} as const;

export type NdaRow = NdaRequest & { client: Pick<Client, 'companyName' | 'pmId'>; contact: Pick<Contact, 'label'> };

export const NdaDto = defineDto('NdaRequest', {
  id: 'nda.id',
  clientId: 'nda.clientId',
  clientName: 'nda.clientName',
  contactLabel: 'nda.contactLabel',
  note: 'nda.note',
  status: 'nda.status',
  requestedById: 'nda.requestedById',
  requestedByName: 'nda.requestedByName',
  fileName: 'nda.fileName',
  uploadedAt: 'nda.uploadedAt',
  uploadedByName: 'nda.uploadedByName',
  changeNote: 'nda.changeNote',
  approvedAt: 'nda.approvedAt',
  approvedByName: 'nda.approvedByName',
  sentAt: 'nda.sentAt',
  createdAt: 'nda.createdAt',
  can: 'nda.can',
});

export function presentNda(r: NdaRow, names: Map<string, string>, can: NdaAction[]) {
  const name = (id: string | null) => (id ? (names.get(id) ?? null) : null);
  return present(
    NdaDto,
    {
      id: r.id,
      clientId: r.clientId,
      clientName: r.client.companyName,
      contactLabel: r.contact.label,
      note: r.note,
      status: r.status,
      requestedById: r.requestedById,
      requestedByName: name(r.requestedById),
      fileName: r.fileName,
      uploadedAt: r.uploadedAt,
      uploadedByName: name(r.uploadedById),
      changeNote: r.changeNote,
      approvedAt: r.approvedAt,
      approvedByName: name(r.approvedById),
      sentAt: r.sentAt,
      createdAt: r.createdAt,
      can,
    },
    { clientPmId: r.client.pmId, requestedById: r.requestedById, entityId: r.id },
  );
}
