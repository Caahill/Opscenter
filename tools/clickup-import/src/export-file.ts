// Reads a ClickUp "Export tasks" CSV (one row per task, with Folder and List columns) into the same
// task shape the API gives, so the dry run can work without an API token. Pure: no network, no DB.
import type { ClickUpTask } from './clickup';
import type { Mapping } from './mapping';

/** RFC 4180 CSV: quoted fields may hold commas, quotes ("") and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

/** "SERP ,Backlinks, GA Request" and "SERP, Backlinks, GA Request" are the same list. */
export const looseKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

export interface ExportRead {
  tasksByList: Map<string, ClickUpTask[]>;
  /** Folder / list pairs with no entry in mapping.yaml, and how many tasks each holds. */
  unmatched: Map<string, number>;
  /** Archived in ClickUp: left out, as the API dry run leaves them out. */
  archivedSkipped: number;
  /** Everyone named as an assignee, with how many tasks they hold. */
  people: Map<string, number>;
  rows: number;
}

/**
 * ClickUp export dates look like "2025-03-07 15:46:46.745000"; the API gives epoch milliseconds.
 * Read as UTC so the result never depends on the time zone of the machine running the import.
 */
function epochMs(value: string): string | undefined {
  // The 2026 export format gives epoch milliseconds already.
  if (/^\d{12,14}$/.test(value.trim())) return value.trim();
  const v = value.trim().replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1').replace(/^(\d{4}-\d\d-\d\d)$/, '$1T00:00:00');
  const t = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(v) ? v : `${v}Z`);
  return Number.isNaN(t) ? undefined : String(t);
}

/**
 * The 2026 layout gives comments as JSON, [{"text": ..., "by": "<staff email>", ...}]. Only the text
 * is kept: the author is staff, not client contact data. Anything else is returned as it is.
 */
function commentText(value: string): string {
  if (!value.startsWith('[{')) return value;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return value;
    return parsed
      .map((c: unknown) => (c && typeof c === 'object' && typeof (c as { text?: unknown }).text === 'string' ? (c as { text: string }).text.trim() : ''))
      .filter(Boolean)
      .join('\n');
  } catch {
    return value;
  }
}

export function tasksFromExport(rows: string[][], mapping: Mapping): ExportRead {
  const [header, ...data] = rows;
  if (!header) throw new Error('The export is empty');
  // ClickUp has two export layouts: the older one ("Folder", "List", "Subtask of", "Created",
  // "Description") and the 2026 one ("Folder Name/Path", "List Name", "Parent ID", "Date Created",
  // "Task Content"). Each column is looked up by any of its names.
  const col = (...names: string[]) => {
    for (const name of names) {
      const i = header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
      if (i >= 0) return i;
    }
    return -1;
  };
  const need = (...names: string[]) => {
    const i = col(...names);
    if (i < 0) throw new Error(`The export has no "${names[0]}" column. Use ClickUp's "Export tasks" CSV (all columns).`);
    return i;
  };
  const at = { folder: need('Folder', 'Folder Name/Path'), list: need('List', 'List Name'), id: need('Task ID'), name: need('Task Name'), status: need('Status') };
  const opt = {
    parent: col('Subtask of', 'Parent ID'),
    assignees: col('Assignees'),
    tags: col('Tags'),
    created: col('Created', 'Date Created'),
    due: col('Due Date'),
    priority: col('Priority'),
    description: col('Description', 'Task Content'),
    comments: col('Comments'),
    archived: col('Archived'),
  };
  // The 2026 layout wraps lists in brackets ('["PRE SALES"]', '[Asha,Ravi]') and writes "null" for none.
  const unwrap = (v: string) => {
    const t = v.trim();
    if (t === 'null' || t === '[]') return '';
    const m = /^\[(.*)\]$/s.exec(t);
    return m ? m[1]!.replace(/"/g, '').trim() : t;
  };
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
  // Only these columns are bracketed lists; task names and text are left as they are.
  const listed = (r: string[], i: number) => (i >= 0 ? unwrap(r[i] ?? '') : '');

  // A list is found by its own name, or by its folder's name when ClickUp calls the list just "List".
  const byName = new Map(mapping.lists.map((l) => [looseKey(l.name), l]));
  const out: ExportRead = { tasksByList: new Map(), unmatched: new Map(), archivedSkipped: 0, people: new Map(), rows: data.length };

  for (const r of data) {
    if (get(r, opt.archived).toLowerCase() === 'yes') {
      out.archivedSkipped++;
      continue;
    }
    const folder = listed(r, at.folder);
    const listName = get(r, at.list);
    // The folder stands in only for ClickUp's default list name; an unknown named list is a gap, not its folder.
    const generic = looseKey(listName) === '' || looseKey(listName) === 'list';
    const list = byName.get(looseKey(listName)) ?? (generic ? byName.get(looseKey(folder)) : undefined);
    if (!list) {
      const k = `${folder} / ${listName}`;
      out.unmatched.set(k, (out.unmatched.get(k) ?? 0) + 1);
      continue;
    }
    const assignees = listed(r, opt.assignees)
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
    for (const a of assignees) out.people.set(a, (out.people.get(a) ?? 0) + 1);
    const description = get(r, opt.description).replace(/\\n/g, '\n');
    // ClickUp exports each comment as "author@company.com: text". The author is staff, not client
    // contact data, so drop that prefix before scanning; client details inside the text still count.
    const comments = commentText(get(r, opt.comments)).replace(/^\s*[\w.+-]+@[\w-]+(\.[\w-]+)+:\s*/gm, '');
    const task: ClickUpTask = {
      id: get(r, at.id),
      name: get(r, at.name),
      // Comments are scanned for contact details and logins too: clients paste them there.
      text_content: [description, comments].filter(Boolean).join('\n\n'),
      status: { status: get(r, at.status) },
      date_created: epochMs(get(r, opt.created)),
      due_date: epochMs(get(r, opt.due)) ?? null,
      priority: listed(r, opt.priority) ? { id: listed(r, opt.priority) } : null,
      parent: listed(r, opt.parent) || null,
      assignees: assignees.map((username) => ({ username })),
      tags: listed(r, opt.tags)
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .map((name) => ({ name })),
      list: { id: list.id },
    };
    const bucket = out.tasksByList.get(list.id) ?? [];
    bucket.push(task);
    out.tasksByList.set(list.id, bucket);
  }
  return out;
}
