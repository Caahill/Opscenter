// Admin > Duplicates DTOs. Field rules in packages/policy fields.ts under clientDuplicates.* and clientMerge.* .
import { defineDto } from '@opshub/policy';

export const ClientDuplicatesDto = defineDto('ClientDuplicates', { groups: 'clientDuplicates.groups' });

export const ClientMergeDto = defineDto('ClientMerge', {
  keep: 'clientMerge.keep',
  remove: 'clientMerge.remove',
  moves: 'clientMerge.moves',
  filled: 'clientMerge.filled',
  warnings: 'clientMerge.warnings',
  merged: 'clientMerge.merged',
});
