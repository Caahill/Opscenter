// Client picker options, Loop style: the client name, with the department in grey only when the
// client has more than one open project. The API label is "Client · Department · Stage".
import type { SearchSelectOption } from '@opshub/ui';

export function clientOptions(projects: Array<{ id: string; label: string }>): SearchSelectOption[] {
  const parts = projects.map((p) => {
    const [client = p.label, department = ''] = p.label.split(' · ');
    return { id: p.id, client, department };
  });
  const count = new Map<string, number>();
  for (const p of parts) count.set(p.client, (count.get(p.client) ?? 0) + 1);
  return parts.map((p) => ({ value: p.id, label: p.client, ...(count.get(p.client)! > 1 && p.department ? { hint: p.department } : {}) }));
}
