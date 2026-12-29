// Add-on request DTO (PRD 4.7). Field rules in packages/policy fields.ts under addOn.* .
import { defineDto } from '@opshub/policy';

export const AddOnDto = defineDto('AddOnRequest', {
  id: 'addOn.id',
  projectId: 'addOn.projectId',
  clientId: 'addOn.clientId',
  clientName: 'addOn.clientName',
  department: 'addOn.department',
  item: 'addOn.item',
  quantity: 'addOn.quantity',
  reason: 'addOn.reason',
  status: 'addOn.status',
  requestedById: 'addOn.requestedById',
  requestedByName: 'addOn.requestedByName',
  quotationId: 'addOn.quotationId',
  quoteNumber: 'addOn.quoteNumber',
  closeNote: 'addOn.closeNote',
  closedAt: 'addOn.closedAt',
  createdAt: 'addOn.createdAt',
});
