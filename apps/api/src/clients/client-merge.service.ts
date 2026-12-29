// Merge duplicate clients (PRD 1.2, TechSpec 7.4). Everything on one client moves to the other, then the
// empty record is deleted. One transaction: a failure changes nothing. The database refuses to delete a
// client that still owns something, so a table missed here stops the merge instead of losing data.
import { Injectable } from '@nestjs/common';
import type { Client, Prisma } from '@opshub/db';
import { present } from '@opshub/policy';
import { DEPARTMENT_LABELS, bareDomain, duplicateGroups, type ClientMergeView, type Department, type MergeClientView, type MergeClientsInput } from '@opshub/shared';
import { AuditService } from '../audit/audit.service';
import { DirectoryService } from '../common/directory.service';
import { Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { CryptoService } from '../crypto/crypto.service';
import { PrismaService } from '../prisma/prisma.service';
import { ClientDuplicatesDto, ClientMergeDto } from './client-merge.dtos';

type Tx = Prisma.TransactionClient;
type Where = { clientId: string };
interface Movable {
  count(args: { where: Where }): Promise<number>;
  updateMany(args: { where: Where; data: Where }): Promise<{ count: number }>;
}

/** Every table with a clientId that moves as it is. A test checks this and KEPT_ONCE against the schema. */
export const MOVED: Array<{ model: string; what: string; table: (tx: Tx) => Movable }> = [
  { model: 'Project', what: 'Projects', table: (tx) => tx.project as unknown as Movable },
  { model: 'Contact', what: 'Contacts', table: (tx) => tx.contact as unknown as Movable },
  { model: 'Credential', what: 'Saved logins', table: (tx) => tx.credential as unknown as Movable },
  { model: 'Communication', what: 'Emails and messages', table: (tx) => tx.communication as unknown as Movable },
  { model: 'WorkLog', what: 'Daily log entries', table: (tx) => tx.workLog as unknown as Movable },
  { model: 'BillingRequest', what: 'Billing requests', table: (tx) => tx.billingRequest as unknown as Movable },
  { model: 'NdaRequest', what: 'NDAs', table: (tx) => tx.ndaRequest as unknown as Movable },
  { model: 'Quotation', what: 'Quotations', table: (tx) => tx.quotation as unknown as Movable },
  { model: 'Contract', what: 'Contracts', table: (tx) => tx.contract as unknown as Movable },
  { model: 'ContentItem', what: 'Content Tracker rows', table: (tx) => tx.contentItem as unknown as Movable },
  { model: 'SocialPost', what: 'Social posts', table: (tx) => tx.socialPost as unknown as Movable },
  { model: 'RankingCheck', what: 'Ranking checks', table: (tx) => tx.rankingCheck as unknown as Movable },
  { model: 'RankingRun', what: 'Ranking runs', table: (tx) => tx.rankingRun as unknown as Movable },
  { model: 'RankingBaseline', what: 'Previous rankings', table: (tx) => tx.rankingBaseline as unknown as Movable },
  { model: 'WhatsAppImport', what: 'WhatsApp uploads', table: (tx) => tx.whatsAppImport as unknown as Movable },
];

/** Tables with one row per client and department or month: the kept client's row wins. */
export const KEPT_ONCE = ['RankingClientSetting', 'RankingConsolidated', 'SocialReport'] as const;

@Injectable()
export class ClientMergeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly directory: DirectoryService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  /** Clients that look like the same business, the one with the most on it first. */
  async duplicates() {
    const clients = await this.prisma.client.findMany({ select: { id: true, companyName: true, website: true }, orderBy: { companyName: 'asc' } });
    const groups = duplicateGroups(clients);
    const views = new Map((await this.views(this.prisma, groups.flat().map((c) => c.id))).map((v) => [v.id, v]));
    const weight = (v: MergeClientView) => (v.status === 'ACTIVE' ? 1_000_000 : 0) + v.projects * 1000 + v.contacts * 10 + v.messages;
    return present(ClientDuplicatesDto, {
      groups: groups.map((g) => ({ clients: g.map((c) => views.get(c.id)!).sort((a, b) => weight(b) - weight(a)) })),
    });
  }

  /** What merging would do. Saves nothing. */
  async preview(input: MergeClientsInput) {
    const { keep, remove } = await this.pair(this.prisma, input);
    return present(ClientMergeDto, await this.describe(this.prisma, keep, remove));
  }

  async merge(v: AuthedViewer, input: MergeClientsInput) {
    const result = await this.prisma.$transaction(
      async (tx) => {
        // Nothing can be added to either client while they are being merged.
        await tx.$queryRaw`SELECT id FROM "Client" WHERE id IN (${input.keepId}, ${input.removeId}) ORDER BY id FOR UPDATE`;
        const { keep, remove } = await this.pair(tx, input);
        const view = await this.describe(tx, keep, remove);
        await this.move(tx, keep, remove);
        await this.audit.record(v.userId, 'CLIENT_MERGED', 'Client', keep.id, { removedId: remove.id, removedName: remove.companyName, moved: Object.fromEntries(view.moves.map((m) => [m.what, m.count])) }, tx);
        return { ...view, merged: true };
      },
      { timeout: 60_000 },
    );
    return present(ClientMergeDto, result);
  }

  private async pair(tx: Tx, input: MergeClientsInput) {
    const rows = await tx.client.findMany({ where: { id: { in: [input.keepId, input.removeId] } } });
    const keep = rows.find((c) => c.id === input.keepId);
    const remove = rows.find((c) => c.id === input.removeId);
    if (!keep || !remove) throw Errors.notFound('Client');
    return { keep, remove };
  }

  private async views(tx: Tx, ids: string[]): Promise<MergeClientView[]> {
    const rows = await tx.client.findMany({
      where: { id: { in: ids } },
      select: { id: true, companyName: true, website: true, status: true, pmId: true, _count: { select: { projects: true, contacts: true, communications: true } } },
    });
    const names = await this.directory.names(rows.map((c) => c.pmId));
    return rows.map((c) => ({
      id: c.id,
      companyName: c.companyName,
      website: c.website,
      status: c.status,
      pmName: names.get(c.pmId) ?? 'Someone',
      projects: c._count.projects,
      contacts: c._count.contacts,
      messages: c._count.communications,
    }));
  }

  private async describe(tx: Tx, keep: Client, remove: Client): Promise<ClientMergeView> {
    const views = await this.views(tx, [keep.id, remove.id]);
    const moves: ClientMergeView['moves'] = [];
    for (const m of MOVED) {
      const count = await m.table(tx).count({ where: { clientId: remove.id } });
      if (count) moves.push({ what: m.what, count });
    }
    const filled = [
      !keep.website && remove.website ? 'Website' : null,
      !keep.taxIdEnc && remove.taxIdEnc ? 'Tax id' : null,
      !keep.billingAddressEnc && remove.billingAddressEnc ? 'Billing address' : null,
      !keep.contractValue && remove.contractValue ? 'Contract value' : null,
      !keep.salesOwnerId && remove.salesOwnerId ? 'Sales owner' : null,
    ].filter((f): f is string => f !== null);

    const warnings: string[] = [];
    if (keep.website && remove.website && bareDomain(keep.website) !== bareDomain(remove.website)) {
      warnings.push(`They have different websites. ${keep.website} is kept and ${remove.website} is dropped, so check they are the same business.`);
    }
    if (keep.pmId !== remove.pmId) warnings.push('They have different PMs. The PM of the client you keep will see everything that moves.');
    const open = await tx.project.findMany({ where: { clientId: { in: [keep.id, remove.id] }, statusType: { notIn: ['DONE', 'STOPPED'] } }, select: { clientId: true, department: true } });
    const keepDepartments = new Set(open.filter((p) => p.clientId === keep.id).map((p) => p.department));
    const both = [...new Set(open.filter((p) => p.clientId === remove.id && keepDepartments.has(p.department)).map((p) => p.department))];
    if (both.length) warnings.push(`Both have open work in ${both.map((d) => DEPARTMENT_LABELS[d as Department]).join(', ')}. Both projects are kept; stop the extra one after merging.`);
    if (await this.clashes(tx, keep.id, remove.id)) warnings.push('Both have ranking settings or a monthly report for the same team or month. The ones on the client you keep are used.');
    return { keep: views.find((c) => c.id === keep.id)!, remove: views.find((c) => c.id === remove.id)!, moves, filled, warnings, merged: false };
  }

  private async clashes(tx: Tx, keepId: string, removeId: string) {
    const [settings, files, reports] = await this.once(tx, keepId);
    const counts = await Promise.all([
      settings.length ? tx.rankingClientSetting.count({ where: { clientId: removeId, department: { in: settings } } }) : 0,
      files.length ? tx.rankingConsolidated.count({ where: { clientId: removeId, department: { in: files } } }) : 0,
      reports.length ? tx.socialReport.count({ where: { clientId: removeId, month: { in: reports } } }) : 0,
    ]);
    return counts.some((n) => n > 0);
  }

  /** The teams and months the kept client already has a row for, per KEPT_ONCE table. */
  private async once(tx: Tx, keepId: string) {
    const where = { clientId: keepId };
    const settings = await tx.rankingClientSetting.findMany({ where, select: { department: true } });
    const files = await tx.rankingConsolidated.findMany({ where, select: { department: true } });
    const reports = await tx.socialReport.findMany({ where, select: { month: true } });
    return [settings.map((r) => r.department), files.map((r) => r.department), reports.map((r) => r.month)] as const;
  }

  private async move(tx: Tx, keep: Client, remove: Client) {
    const from = { clientId: remove.id };
    const to = { clientId: keep.id };
    for (const m of MOVED) await m.table(tx).updateMany({ where: from, data: to });

    const [settings, files, reports] = await this.once(tx, keep.id);
    await tx.rankingClientSetting.deleteMany({ where: { ...from, department: { in: settings } } });
    await tx.rankingClientSetting.updateMany({ where: from, data: to });
    await tx.rankingConsolidated.deleteMany({ where: { ...from, department: { in: files } } });
    await tx.rankingConsolidated.updateMany({ where: from, data: to });
    await tx.socialReport.deleteMany({ where: { ...from, month: { in: reports } } });
    await tx.socialReport.updateMany({ where: from, data: to });

    for (const slot of await tx.rankingSlot.findMany({ where: { clientIds: { has: remove.id } }, select: { id: true, clientIds: true } })) {
      await tx.rankingSlot.update({ where: { id: slot.id }, data: { clientIds: [...new Set(slot.clientIds.map((id) => (id === remove.id ? keep.id : id)))] } });
    }
    // The next ClickUp import finds the kept client, so it does not make the duplicate again.
    await tx.importLink.updateMany({ where: { entity: 'Client', entityId: remove.id }, data: { entityId: keep.id } });
    await tx.notification.updateMany({ where: { link: `/clients/${remove.id}` }, data: { link: `/clients/${keep.id}` } });

    // Sealed values are bound to their client's id, so they are opened and sealed again for the kept one.
    const reseal = async (value: Uint8Array) => (await this.crypto.encrypt(await this.crypto.decryptWith('pii', value, `client:${remove.id}`), 'pii', `client:${keep.id}`)).ciphertext;
    const tags = [...new Set([...keep.tags, ...remove.tags])].filter((t) => t !== 'prospect' || (keep.tags.includes(t) && remove.tags.includes(t)));
    await tx.client.update({
      where: { id: keep.id },
      data: {
        website: keep.website ?? remove.website,
        taxIdEnc: keep.taxIdEnc || !remove.taxIdEnc ? undefined : await reseal(remove.taxIdEnc),
        billingAddressEnc: keep.billingAddressEnc || !remove.billingAddressEnc ? undefined : await reseal(remove.billingAddressEnc),
        contractValue: keep.contractValue ?? remove.contractValue,
        salesOwnerId: keep.salesOwnerId ?? remove.salesOwnerId,
        emailDomains: [...new Set([...keep.emailDomains, ...remove.emailDomains])],
        tags,
        status: remove.status === 'ACTIVE' ? 'ACTIVE' : undefined,
      },
    });
    await tx.client.delete({ where: { id: remove.id } });
  }
}
