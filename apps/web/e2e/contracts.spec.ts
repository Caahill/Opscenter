// Contracts (PRD 4.9): a won quotation's contract is checked, sent, signed and invoiced. Invented data only.
import { expect, test } from '@playwright/test';
import { RUN, apiAs, createProject, signIn } from './helpers';

test('the PM sends a contract, uploads the signed PDF and asks for the invoice', async ({ page }) => {
  const pm = await apiAs('pm@dev.local');
  const me = (await (await pm.get('/api/v1/me')).json()) as { id: string };
  const lead = (await (
    await pm.post('/api/v1/leads', { data: { companyName: `Contract Lead ${RUN}`, market: 'IN', pmId: me.id, contact: { name: 'Test Person', email: `contract.${RUN}@example.com` } } })
  ).json()) as { id: string; newContactId: string };
  const quote = (await (
    await pm.post('/api/v1/quotes', { data: { clientId: lead.id, contactId: lead.newContactId, currency: 'INR', items: [{ name: 'SEO Plan', unit: 'MONTHLY', price: '20000', timeline: [] }] } })
  ).json()) as { id: string };
  expect((await pm.post(`/api/v1/quotes/${quote.id}/send`)).ok()).toBe(true);

  await signIn(page, 'pm@dev.local');
  await page.goto(`/quotes/${quote.id}`);
  await page.getByRole('button', { name: 'Mark won' }).click();
  await page.getByRole('alertdialog').or(page.getByRole('dialog')).getByRole('button', { name: 'Mark won' }).click();
  await page.getByRole('link', { name: /Open contract C-/ }).click();
  await page.waitForURL(/\/contracts\/[^/]+$/);

  // The standard terms have gaps, so this contract gets its own.
  await expect(page.getByRole('button', { name: 'Send to client' })).toBeDisabled();
  await expect(page.getByText('Still to fill in:')).toBeVisible();
  await page.getByLabel('Number of months').fill('500');
  await expect(page.getByRole('button', { name: 'Save details' })).toBeDisabled();
  await page.getByLabel('Number of months').fill('12');
  await page.getByRole('button', { name: 'Change terms for this contract' }).click();
  const sections = page.getByRole('group', { name: 'More sections' });
  for (let i = 0; i < 40 && (await sections.getByRole('button', { name: 'Remove section 2' }).count()); i++) await sections.getByRole('button', { name: 'Remove section 2' }).click();
  await sections.getByLabel('Section 1 title').fill('Payment');
  await sections.getByLabel('Section 1 lines').fill('Invoices are due within 15 days.');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByTestId('contract-terms')).toContainText('1. Payment');
  await expect(page.getByText('12 months')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use standard terms' })).toBeVisible();

  await page.getByRole('button', { name: 'Send to client' }).click();
  await page.getByRole('button', { name: 'Send contract' }).click();
  await expect(page.getByText('Waiting for signature')).toBeVisible();

  await page.getByText('Got a signed PDF back by email?').click();
  await page.getByLabel('Signed PDF').setInputFiles({ name: 'signed.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  await page.getByRole('button', { name: 'Upload and mark signed' }).click();
  await expect(page.getByRole('link', { name: 'Open signed PDF' })).toBeVisible();

  // No project yet: the form says what to do. With one, it is filled in from the contract.
  await page.getByRole('link', { name: 'Ask for invoice' }).click();
  await expect(page.getByText('has no project yet')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send to Accounts' })).toBeDisabled();
  await createProject(pm, lead.id, 'SEO');
  await page.reload();
  await expect(page.getByLabel('Amount')).toHaveValue('20000.00');
  await expect(page.getByLabel('What to bill')).toHaveValue(/^Contract C-\d+: SEO Plan\. Amount is before GST \(18%\)\.$/);
  await page.getByRole('button', { name: 'Send to Accounts' }).click();
  await page.waitForURL(/\/billing\/[^/?]+$/);

  await page.goto('/contracts?status=SIGNED');
  const row = page.getByTestId('contract-row').filter({ hasText: `Contract Lead ${RUN}` });
  await expect(row).toContainText('Signed');
  await row.getByRole('link').click();
  await expect(page.getByRole('link', { name: 'Requested' })).toBeVisible();
});

test('the client signs online through the private link, with no account', async ({ page, browser }) => {
  const pm = await apiAs('pm@dev.local');
  const me = (await (await pm.get('/api/v1/me')).json()) as { id: string };
  const company = `Online Lead ${RUN}`;
  const lead = (await (
    await pm.post('/api/v1/leads', { data: { companyName: company, market: 'IN', pmId: me.id, contact: { name: 'Test Person', email: `online.${RUN}@example.com` } } })
  ).json()) as { id: string; newContactId: string };
  const quote = (await (
    await pm.post('/api/v1/quotes', { data: { clientId: lead.id, contactId: lead.newContactId, currency: 'INR', items: [{ name: 'SEO Plan', unit: 'MONTHLY', price: '20000', timeline: [] }] } })
  ).json()) as { id: string };
  expect((await pm.post(`/api/v1/quotes/${quote.id}/send`)).ok()).toBe(true);
  const { contractId } = (await (await pm.post(`/api/v1/quotes/${quote.id}/won`)).json()) as { contractId: string };
  await pm.patch(`/api/v1/contracts/${contractId}`, { data: { clauses: [{ title: 'Payment', items: ['Invoices are due within 15 days.'] }] } });
  expect((await pm.post(`/api/v1/contracts/${contractId}/send`)).ok()).toBe(true);
  // The PM sees the client's email in full, so the link is there; everyone else sees "[signing link hidden]".
  const signLink = async () => {
    const threads = await (await pm.get(`/api/v1/inbox/threads?clientId=${lead.id}`)).json();
    const keys = [...new Set([...JSON.stringify(threads).matchAll(/"threadKey":"([^"]+)"/g)].map((m) => m[1]!))];
    const texts = await Promise.all(keys.map(async (k) => (await pm.get(`/api/v1/inbox/threads/${encodeURIComponent(k)}`)).text()));
    return texts.flatMap((t) => [...t.matchAll(/\/sign#[\w-]{43}/g)].map((m) => m[0]));
  };
  const [first] = await signLink();
  expect(first).toBeTruthy();

  // The client: a fresh browser, on a phone, not signed in.
  const client = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
  await client.goto('/sign#not-a-real-link');
  await expect(client.getByText('This link does not work')).toBeVisible();
  const asked: string[] = [];
  client.on('request', (r) => asked.push(r.url()));
  await client.goto(first!);
  await client.reload();
  await expect(client.getByRole('heading', { name: 'Read and sign your contract' })).toBeVisible();
  await expect(client.getByRole('link', { name: 'Open the contract' })).toBeVisible();
  await client.getByRole('button', { name: 'Sign contract' }).click();
  await expect(client.getByRole('heading', { name: 'Read and sign your contract' })).toBeVisible();
  await client.getByLabel('Your full name').fill('Test Person');
  await client.getByLabel('Draw it').check();
  await client.getByLabel(/I have read contract/).check();
  await client.getByRole('button', { name: 'Sign contract' }).click();
  await expect(client.getByText('Draw your signature in the box')).toBeVisible();
  const pad = client.getByTestId('signature-pad');
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await client.mouse.move(box.x + 30, box.y + 70);
  await client.mouse.down();
  await client.mouse.move(box.x + 120, box.y + 25, { steps: 6 });
  await client.mouse.move(box.x + 220, box.y + 80, { steps: 6 });
  await client.mouse.up();
  expect(await client.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await client.getByRole('button', { name: 'Sign contract' }).click();
  await expect(client.getByRole('heading', { name: 'Your contract is signed' })).toBeVisible();
  await expect(client.getByRole('link', { name: 'Download signed contract' })).toBeVisible();
  // The secret never went out in a web address.
  const secret = first!.split('#')[1]!;
  expect(asked.filter((u) => u.split('#')[0]!.includes(secret))).toEqual([]);

  await signIn(page, 'pm@dev.local');
  await page.goto(`/contracts/${contractId}`);
  await expect(page.getByText('online by the client')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open signed PDF' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ask for invoice' })).toBeVisible();
  await expect(page.getByText('Replace the signed PDF')).toHaveCount(0);
});
