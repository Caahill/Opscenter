// Admin > Import DTOs. Field rules in packages/policy fields.ts under importPreview.* and importJob.* .
import { defineDto } from '@opshub/policy';

export const ImportPreviewDto = defineDto('ImportPreview', {
  files: 'importPreview.files',
  teams: 'importPreview.teams',
});

export const ImportJobDto = defineDto('ImportJob', {
  id: 'importJob.id',
  state: 'importJob.state',
  steps: 'importJob.steps',
});
