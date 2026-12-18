// What the API's one-screen import (Admin > Import) uses from the ClickUp import tool: read the
// "Export tasks" CSV, map it with mapping.yaml, plan it, and turn it into records to write.
import { resolve } from 'node:path';

export { parseCsv, tasksFromExport, type ExportRead } from './export-file';
export { loadMapping, type Mapping } from './mapping';
export { buildPlan, type ImportPlan } from './plan';
export { importRecords, type ImportRecords } from './source';

/** mapping.yaml, next to this package's dist/ (or src/ under tsx). */
export const MAPPING_PATH = resolve(__dirname, '../mapping.yaml');
