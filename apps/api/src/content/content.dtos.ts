// Content Tracker DTOs (PRD 1.5). Field rules in packages/policy fields.ts under content.* .
import { defineDto } from '@opshub/policy';

export const ContentItemDto = defineDto('ContentItem', {
  id: 'content.id',
  month: 'content.month',
  section: 'content.section',
  clientId: 'content.clientId',
  clientName: 'content.clientName',
  kind: 'content.kind',
  qty: 'content.qty',
  done: 'content.done',
  words: 'content.words',
  writerId: 'content.writerId',
  writerName: 'content.writerName',
  askedById: 'content.askedById',
  askedByName: 'content.askedByName',
  dueDate: 'content.dueDate',
  steps: 'content.steps',
  hold: 'content.hold',
  note: 'content.note',
  link: 'content.link',
  sort: 'content.sort',
});

export const ContentMonthDto = defineDto('ContentMonth', {
  month: 'contentMonth.month',
  items: 'contentMonth.items',
  carry: 'contentMonth.carry',
  earlierPending: 'contentMonth.earlierPending',
  clients: 'contentMonth.clients',
  writers: 'contentMonth.writers',
  askers: 'contentMonth.askers',
});

export const ContentCopyDto = defineDto('ContentCopy', { copied: 'contentCopy.copied', month: 'contentCopy.month' });

export const ContentImportDto = defineDto('ContentImport', {
  month: 'contentImport.month',
  dryRun: 'contentImport.dryRun',
  rows: 'contentImport.rows',
  created: 'contentImport.created',
  toAdd: 'contentImport.toAdd',
  skipped: 'contentImport.skipped',
  bySection: 'contentImport.bySection',
  unmatchedClients: 'contentImport.unmatchedClients',
  newClients: 'contentImport.newClients',
  unmatchedPeople: 'contentImport.unmatchedPeople',
  problems: 'contentImport.problems',
});
