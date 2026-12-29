// Billing triggers (PRD 4.1, 4.2, 4.4; TechSpec 9.4): billable flags on tasks, billing requests
// raised by the client's PM or Pre-Sales, processed by Accounts through Requested, Waiting for
// approval (invoice PDF uploaded), Approved (by whoever asked), Invoiced (Accounts sent it to the
// client and marked it sent), Paid or Cancelled, with a message thread per request.
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { BillingRequest, BillingStatus, Prisma } from '@opshub/db';
import { alt, maskBody, present, scopesFor, type Scope } from '@opshub/policy';
import {
  BILLING_REASON_LABELS,
  BILLING_STATUS_LABELS,
  DEPARTMENT_LABELS,
  MARKET_CURRENCY,
  type ConfirmBillableInput,
  type CreateBillingRequestInput,
  type FlagBillableInput,
  type ListBillingQuery,
  type UpdateBillingRequestInput,
  INVOICE_TYPE_LABELS,
  type UploadInvoiceInput,
} from '@opshub/shared';
import { payRest } from '../accounts/ledger';
import { ActivityService } from '../common/activity.service';
import { DirectoryService } from '../common/directory.service';
import { AppError, Errors } from '../common/errors';
import type { AuthedViewer } from '../common/request';
import { CryptoService } from '../crypto/crypto.service';
import { IncentivesService } from '../incentives/incentives.service';
import { NotifyService } from '../notifications/notify.service';
import { AckDto } from '../policy/dtos';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../policy/scopes';
import type { IncomingFile } from '../projects/projects.service';
import { StorageService } from '../storage/storage.service';
import { presentContact } from '../work/dtos';
import { BILLING_INCLUDE, BillingOptionsDto, InvoiceDetailsDto, presentBillingDetail, presentBillingRequest, type BillingRow } from './dtos';

const ACTIVE: Prisma.BillingRequestWhereInput = { status: { not: 'CANCELLED' } };
const day = (s: string | undefined) => (s ? new Date(`${s}T00:00:00.000Z`) : new Date());

/** TechSpec 9.4 state machine. */
const TRANSITIONS: Record<BillingStatus, BillingStatus[]> = {
  REQUESTED: ['INVOICED', 'CANCELLED'],
  // Out of Waiting for approval only through approve or changes (back to Requested).
  AWAITING_APPROVAL: ['CANCELLED'],
  // Out of Approved only through sent (Accounts emailed it to the client).
  APPROVED: ['CANCELLED'],
  INVOICED: ['PAID', 'CANCELLED'],
  PAID: [],
  CANCELLED: [],
};

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scopes: ScopeService,
    private readonly directory: DirectoryService,
    private readonly activity: ActivityService,
    private readonly notify: NotifyService,
    private readonly crypto: CryptoService,
    private readonly storage: StorageService,
    private readonly incentives: IncentivesService,
  ) {}

  private names(rows: BillingRow[], extra: string[] = []) {
    return this.directory.names([
      ...rows.flatMap((r) => [r.raisedById, r.client.pmId, ...(r.invoiceUploadedById ? [r.invoiceUploadedById] : []), ...(r.approvedById ? [r.approvedById] : [])]),
      ...extra,
    ]);
  }

  async list(v: AuthedViewer, scopes: Scope[], q: ListBillingQuery) {
    const rows = await this.prisma.billingRequest.findMany({
      where: { AND: [this.scopes.billingWhere(v, scopes), q.status ? { status: q.status } : {}, q.clientId ? { clientId: q.clientId } : {}, q.projectId ? { projectId: q.projectId } : {}] },
      include: BILLING_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    const names = await this.names(rows);
    return rows.map((r) => presentBillingRequest(r, names));
  }

  /** Client 360: the viewer's billing requests for one client, or none without billing access. */
  async forClient(v: AuthedViewer, clientId: string) {
    const scopes = scopesFor(v.roles, 'billing.read');
    return scopes.length ? this.list(v, scopes, { clientId }) : [];
  }

  private async require(v: AuthedViewer, scopes: Scope[], id: string): Promise<BillingRow> {
    const r = await this.prisma.billingRequest.findFirst({ where: { AND: [{ id }, this.scopes.billingWhere(v, scopes)] }, include: BILLING_INCLUDE });
    if (!r) throw Errors.notFound('Billing request');
    return r;
  }

  /**
   * Accounts processes, uploads and sends the invoice; so does Admin, except on a request Admin raised
   * (then Admin is the one asking and waits for Accounts like anyone else, 22 Dec 2026). Whoever asked
   * (Pre-Sales or a PM), the client's PM and Admin edit or cancel while it is Requested. Whoever asked,
   * or Admin, approves the invoice.
   */
  private roles(v: AuthedViewer, r: Pick<BillingRow, 'client' | 'raisedById'>) {
    const admin = v.roles.includes('ADMIN');
    const asker = r.raisedById === v.userId;
    const processor = v.roles.includes('ACCOUNTS') || (admin && !asker);
    const owner = admin || asker || (v.roles.includes('PM') && r.client.pmId === v.userId);
    return { processor, owner, approver: admin || asker };
  }

  async detail(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.require(v, scopes, id);
    const [tasks, messages, contact, client, project, incentive, payments] = await Promise.all([
      this.prisma.task.findMany({ where: { id: { in: r.taskIds } }, orderBy: { createdAt: 'asc' } }),
      this.prisma.billingMessage.findMany({ where: { requestId: id }, orderBy: { createdAt: 'asc' }, take: 200 }),
      this.prisma.contact.findFirst({ where: { clientId: r.clientId, role: 'BILLING' }, orderBy: { id: 'asc' } }),
      this.prisma.client.findUniqueOrThrow({ where: { id: r.clientId } }),
      this.prisma.project.findUniqueOrThrow({ where: { id: r.projectId }, select: { packageDetails: true, duration: true, billingCycle: true } }),
      this.incentives.forRequest(v, r.id),
      this.prisma.payment.findMany({ where: { billingRequestId: id }, orderBy: [{ receivedOn: 'asc' }, { createdAt: 'asc' }] }),
    ]);
    const names = await this.names([r], [...messages.map((m) => m.authorId), ...payments.flatMap((p) => (p.recordedById ? [p.recordedById] : [])), ...(client.salesOwnerId ? [client.salesOwnerId] : [])]);
    const ctx = { clientPmId: r.client.pmId, requestedById: r.raisedById, entityId: r.id };
    const invoiceDetails = present(
      InvoiceDetailsDto,
      {
        companyName: client.companyName,
        billingAddress: client.billingAddressEnc ? alt({ full: () => this.crypto.decryptWith('pii', client.billingAddressEnc!, `client:${client.id}`) }) : null,
        taxId: client.taxIdEnc ? alt({ full: () => this.crypto.decryptWith('pii', client.taxIdEnc!, `client:${client.id}`) }) : null,
        market: client.market,
        website: client.website,
        salesPersonName: client.salesOwnerId ? (names.get(client.salesOwnerId) ?? null) : null,
        packageName: r.project.package?.name ?? null,
        packageDetails: project.packageDetails,
        duration: project.duration,
        paymentTerms: project.billingCycle,
      },
      ctx,
    );
    const { processor, owner, approver } = this.roles(v, r);
    const can = [
      ...(processor && r.status !== 'PAID' && r.status !== 'CANCELLED' ? ['PROCESS'] : []),
      ...(processor && (r.status === 'REQUESTED' || r.status === 'AWAITING_APPROVAL') ? ['UPLOAD'] : []),
      ...(approver && r.status === 'AWAITING_APPROVAL' ? ['APPROVE'] : []),
      ...(processor && r.status === 'APPROVED' ? ['SEND'] : []),
      ...(owner && r.status === 'REQUESTED' ? ['EDIT', 'CANCEL'] : []),
      // Payments and GST (PRD 4.11).
      ...(processor && r.status !== 'CANCELLED' ? ['LEDGER'] : []),
    ];
    return presentBillingDetail(r, names, { tasks, messages, billingContact: contact ? presentContact(contact, client, this.crypto) : null, invoiceDetails, incentive, payments, can });
  }

  /** Where the viewer may raise a request: their own clients (PM), every active client (Pre-Sales, Admin). */
  async options(v: AuthedViewer, scopes: Scope[]) {
    const where: Prisma.ClientWhereInput =
      scopes.includes('ALL') || scopes.includes('SALES_TEAM') ? { status: 'ACTIVE' } : scopes.includes('OWN_CLIENTS') ? { status: 'ACTIVE', pmId: v.userId } : { id: { in: [] } };
    const clients = await this.prisma.client.findMany({
      where,
      orderBy: { companyName: 'asc' },
      select: {
        id: true,
        companyName: true,
        market: true,
        pmId: true,
        projects: { orderBy: { createdAt: 'asc' }, select: { id: true, department: true, value: true, package: { select: { name: true } } } },
      },
      take: 2000,
    });
    // The project value pre-fills the amount only for those who may see it (Admin, the client's own PM).
    const seesValue = (pmId: string) => v.roles.includes('ADMIN') || (v.roles.includes('PM') && pmId === v.userId);
    return present(BillingOptionsDto, {
      clients: clients
        .filter((c) => c.projects.length)
        .map((c) => ({
          id: c.id,
          name: c.companyName,
          projects: c.projects.map((p) => ({
            id: p.id,
            department: p.department,
            packageName: p.package?.name ?? null,
            ...(seesValue(c.pmId) ? { value: p.value?.toString() ?? null, currency: MARKET_CURRENCY[c.market] ?? 'INR' } : {}),
          })),
        })),
    });
  }

  /** Pre-Sales raises on any active client's project; a PM only inside their own scope. */
  private async projectFor(v: AuthedViewer, scopes: Scope[], projectId: string) {
    if (!scopes.includes('ALL') && !scopes.includes('OWN_CLIENTS') && scopes.includes('SALES_TEAM')) {
      const p = await this.prisma.project.findFirst({ where: { id: projectId, client: { status: 'ACTIVE' } } });
      if (!p) throw Errors.notFound('Project');
      return p;
    }
    return this.scopes.requireProject(v, scopes, projectId);
  }

  async create(v: AuthedViewer, scopes: Scope[], input: CreateBillingRequestInput) {
    const project = await this.projectFor(v, scopes, input.projectId);
    if (input.taskIds.length && !scopes.includes('ALL') && !scopes.includes('OWN_CLIENTS')) throw Errors.forbidden("Only the client's PM lists tasks on a request");
    const client = await this.prisma.client.findUniqueOrThrow({ where: { id: project.clientId } });
    let quotedById: string | null = null;
    if (input.contractId) {
      // Only a signed contract of this client, asked for by someone who sees its prices (PRD 4.9).
      const contract = await this.prisma.contract.findFirst({
        where: { id: input.contractId, clientId: client.id, status: 'SIGNED', ...(v.roles.includes('ADMIN') || client.pmId === v.userId ? {} : { quotation: { createdById: v.userId } }) },
        select: { quotation: { select: { createdById: true } } },
      });
      if (!contract) throw Errors.validation('contractId: pick a signed contract of this client');
      quotedById = contract.quotation.createdById;
    }
    const taskIds = [...new Set(input.taskIds)];
    if (taskIds.length) {
      const tasks = await this.prisma.task.findMany({ where: { id: { in: taskIds }, projectId: project.id }, select: { id: true } });
      if (tasks.length !== taskIds.length) throw Errors.validation('taskIds: must be tasks on this project');
      const taken = await this.prisma.billingRequest.findFirst({ where: { ...ACTIVE, taskIds: { hasSome: taskIds } } });
      if (taken) throw Errors.conflict('Some of these tasks are already on another billing request');
    }
    const request = await this.prisma.$transaction(async (tx) => {
      const r = await tx.billingRequest.create({
        data: {
          clientId: client.id,
          projectId: project.id,
          reason: input.reason,
          description: maskBody(input.description),
          amount: input.amount,
          currency: input.currency ?? MARKET_CURRENCY[client.market] ?? 'INR',
          invoiceType: input.invoiceType,
          raisedById: v.userId,
          taskIds,
          contractId: input.contractId ?? null,
        },
      });
      // A sale earns its sales person an incentive (PRD 4.10); extra work and renewals do not, unless Admin adds one.
      if (r.reason === 'NEW_PACKAGE') await this.incentives.credit(tx, { id: r.id, department: project.department, raisedById: v.userId }, client, quotedById);
      // Listing a task on a request is the PM confirming it as billable (PRD 4.1).
      if (taskIds.length) await tx.task.updateMany({ where: { id: { in: taskIds } }, data: { billable: true, billableConfirmed: true } });
      await this.activity.log({ kind: 'BILLING_REQUESTED', actorId: v.userId, projectId: project.id, to: { billingRequestId: r.id, reason: r.reason, tasks: taskIds.length } }, tx);
      return r;
    });
    const who = v.roles.includes('PM') && client.pmId === v.userId ? 'the PM' : (await this.directory.names([v.userId])).get(v.userId) ?? 'the team';
    await this.tellAccounts(request, `Billing request: ${client.companyName} · ${DEPARTMENT_LABELS[project.department]}`, `${BILLING_REASON_LABELS[request.reason]}, ${INVOICE_TYPE_LABELS[request.invoiceType ?? 'TAX'].toLowerCase()} asked for by ${who}.`, v.userId);
    return this.detail(v, scopes, request.id);
  }

  private async tellAccounts(r: BillingRequest, title: string, body: string, actorId: string) {
    await this.notify.notify(await this.notify.accountsUserIds(), { kind: 'BILLING', title, body, link: `/billing/${r.id}`, data: { billingRequestId: r.id } }, actorId);
  }

  async update(v: AuthedViewer, scopes: Scope[], id: string, input: UpdateBillingRequestInput) {
    const r = await this.require(v, scopes, id);
    const { processor, owner } = this.roles(v, r);
    const editing = input.description !== undefined || input.amount !== undefined || input.currency !== undefined;
    const invoiceFields = input.invoiceNo !== undefined || input.invoicedAt !== undefined || input.paidAt !== undefined;
    if (editing && !owner) throw Errors.forbidden("Only whoever asked or the client's PM changes a request's details");
    if (editing && r.status !== 'REQUESTED') throw Errors.invalidState('Only a request that is not yet invoiced can be changed');
    if (invoiceFields && !processor) throw Errors.forbidden('Only Accounts records invoices and payments');

    const data: Prisma.BillingRequestUpdateInput = {
      description: input.description === undefined ? undefined : maskBody(input.description),
      amount: input.amount,
      currency: input.currency,
      invoiceNo: input.invoiceNo,
      invoicedAt: input.invoicedAt ? day(input.invoicedAt) : undefined,
      paidAt: input.paidAt ? day(input.paidAt) : undefined,
    };
    if (input.status && input.status !== r.status) {
      if (!TRANSITIONS[r.status].includes(input.status)) {
        throw new AppError(422, 'INVALID_TRANSITION', `A ${BILLING_STATUS_LABELS[r.status].toLowerCase()} request cannot become ${BILLING_STATUS_LABELS[input.status].toLowerCase()}`);
      }
      const pmCancel = input.status === 'CANCELLED' && owner && r.status === 'REQUESTED';
      if (!processor && !pmCancel) throw Errors.forbidden('Only Accounts moves a request on; the PM can cancel it until it is invoiced');
      data.status = input.status;
      if (input.status === 'INVOICED') data.invoicedAt = day(input.invoicedAt);
      if (input.status === 'PAID') data.paidAt = day(input.paidAt);
      if (input.status === 'CANCELLED') {
        data.cancelledAt = new Date();
        data.cancelReason = input.cancelReason;
      }
    } else if (invoiceFields && r.status === 'REQUESTED') {
      throw Errors.invalidState('Mark the request invoiced to record invoice details');
    }

    await this.prisma.$transaction(async (tx) => {
      // Marked paid as a whole: what is left becomes one payment (PRD 4.11).
      if (input.status === 'PAID' && r.status !== 'PAID' && !(await payRest(tx, id, day(input.paidAt), v.userId))) throw Errors.invalidState('This request changed a moment ago. Refresh and try again.');
      await tx.billingRequest.update({ where: { id }, data });
      if (input.status && input.status !== r.status) {
        await this.activity.log({ kind: 'BILLING_STATUS', actorId: v.userId, projectId: r.projectId, from: { status: r.status }, to: { status: input.status, billingRequestId: id } }, tx);
      }
    });
    if (input.status && input.status !== r.status) {
      const title = `${r.client.companyName} billing request ${BILLING_STATUS_LABELS[input.status].toLowerCase()}`;
      if (processor && !owner) await this.notify.notify([...new Set([r.client.pmId, r.raisedById])], { kind: 'BILLING', title, link: `/billing/${id}` }, v.userId);
      else await this.tellAccounts(r, title, input.cancelReason ? `Reason: ${maskBody(input.cancelReason)}` : '', v.userId);
    }
    return this.detail(v, scopes, id);
  }

  /** PRD 4.4: Accounts and the PM talk on the request. The other side is notified. */
  async message(v: AuthedViewer, scopes: Scope[], id: string, body: string) {
    const r = await this.require(v, scopes, id);
    await this.prisma.billingMessage.create({ data: { requestId: id, authorId: v.userId, body: maskBody(body) } });
    const recipients = v.userId === r.client.pmId || !v.roles.includes('ACCOUNTS') ? await this.notify.accountsUserIds() : [...new Set([r.client.pmId, r.raisedById])];
    await this.notify.notify(recipients, { kind: 'BILLING', title: `New message on ${r.client.companyName} billing`, link: `/billing/${id}`, dedupeKey: `billing-message:${id}` }, v.userId);
    return this.detail(v, scopes, id);
  }

  // ---- Invoice approval (PRD 4.4) ----

  /** Accounts uploads the invoice PDF (or a corrected one); whoever asked is asked to approve it. */
  async uploadInvoice(v: AuthedViewer, scopes: Scope[], id: string, input: UploadInvoiceInput, file: IncomingFile | undefined) {
    const r = await this.require(v, scopes, id);
    if (!this.roles(v, r).processor) throw Errors.forbidden('Only Accounts uploads invoices');
    if (r.status !== 'REQUESTED' && r.status !== 'AWAITING_APPROVAL') throw Errors.invalidState('This request is already invoiced');
    // The requester asked for a Proforma or a Tax invoice; Accounts uploads that one.
    if (r.invoiceType && input.invoiceType && input.invoiceType !== r.invoiceType) {
      throw Errors.validation(`invoiceType: this request asks for a ${INVOICE_TYPE_LABELS[r.invoiceType]}`);
    }
    const invoiceType = r.invoiceType ?? input.invoiceType ?? 'TAX';
    if (!file?.buffer?.length) throw Errors.validation('file: attach the invoice PDF');
    // Checked by content, not by name or type the browser claims.
    if (file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') throw Errors.validation('file: the invoice must be a PDF');
    const key = `billing/${id}/${randomUUID()}.pdf`;
    await this.storage.put(key, file.buffer, 'application/pdf');
    const fileName = `${input.invoiceNo.replace(/[^\w.-]+/g, '_')}.pdf`;
    const claimed = await this.prisma.billingRequest.updateMany({
      where: { id, status: { in: ['REQUESTED', 'AWAITING_APPROVAL'] } },
      data: {
        status: 'AWAITING_APPROVAL',
        invoiceNo: input.invoiceNo,
        invoiceType,
        invoicedAt: day(input.invoicedAt),
        invoiceFileKey: key,
        invoiceFileName: fileName,
        invoiceUploadedById: v.userId,
        invoiceUploadedAt: new Date(),
      },
    });
    if (!claimed.count) throw Errors.invalidState('This request is already invoiced');
    if (r.status !== 'AWAITING_APPROVAL') {
      await this.activity.log({ kind: 'BILLING_STATUS', actorId: v.userId, projectId: r.projectId, from: { status: r.status }, to: { status: 'AWAITING_APPROVAL', billingRequestId: id } });
    }
    await this.notify.notify(
      [r.raisedById],
      { kind: 'BILLING', title: `Invoice ready for your approval: ${r.client.companyName}`, body: `${INVOICE_TYPE_LABELS[invoiceType]} ${input.invoiceNo}. Check it and approve; Accounts then sends it to the client.`, link: `/billing/${id}` },
      v.userId,
    );
    return this.detail(v, scopes, id);
  }

  /** The invoice PDF, for Accounts and whoever asked to check before it goes out. */
  async invoiceFile(v: AuthedViewer, scopes: Scope[], id: string, inline = false) {
    const r = await this.require(v, scopes, id);
    if (!r.invoiceFileKey) throw Errors.notFound('Invoice');
    return this.storage.download(r.invoiceFileKey, r.invoiceFileName ?? 'invoice.pdf', inline ? 'inline' : 'attachment');
  }

  /** Whoever asked approves. Nothing goes to the client yet: Accounts is told to send it (22 Dec 2026). */
  async approveInvoice(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.require(v, scopes, id);
    if (!this.roles(v, r).approver) throw Errors.forbidden('Only the person who asked for this invoice approves it');
    if (r.status !== 'AWAITING_APPROVAL' || !r.invoiceFileKey) throw Errors.invalidState('There is no invoice waiting for approval');
    const claimed = await this.prisma.billingRequest.updateMany({
      where: { id, status: 'AWAITING_APPROVAL', approvedAt: null },
      data: { status: 'APPROVED', approvedAt: new Date(), approvedById: v.userId },
    });
    if (!claimed.count) throw Errors.invalidState('This invoice was already approved');
    await this.activity.log({ kind: 'BILLING_STATUS', actorId: v.userId, projectId: r.projectId, from: { status: 'AWAITING_APPROVAL' }, to: { status: 'APPROVED', billingRequestId: id } });
    const who = (await this.directory.names([v.userId])).get(v.userId) ?? 'The requester';
    await this.tellAccounts(r, `Invoice approved: ${r.client.companyName}`, `${who} approved invoice ${r.invoiceNo}. Send it to the client, then mark it sent.`, v.userId);
    return this.detail(v, scopes, id);
  }

  /** Accounts emailed the approved invoice to the client (from Gmail) and marks it sent. */
  async markSent(v: AuthedViewer, scopes: Scope[], id: string) {
    const r = await this.require(v, scopes, id);
    if (!this.roles(v, r).processor) throw Errors.forbidden('Only Accounts marks an invoice sent');
    const moved = await this.prisma.billingRequest.updateMany({ where: { id, status: 'APPROVED' }, data: { status: 'INVOICED', sentAt: new Date() } });
    if (!moved.count) throw Errors.invalidState('Only an approved invoice can be marked sent');
    await this.activity.log({ kind: 'BILLING_STATUS', actorId: v.userId, projectId: r.projectId, from: { status: 'APPROVED' }, to: { status: 'INVOICED', billingRequestId: id } });
    await this.notify.notify(
      [...new Set([r.client.pmId, r.raisedById])].filter((u) => u !== v.userId),
      { kind: 'BILLING', title: `Invoice sent to the client: ${r.client.companyName}`, body: `${r.invoiceType ? INVOICE_TYPE_LABELS[r.invoiceType] : 'Invoice'} ${r.invoiceNo ?? ''}`.trim(), link: `/billing/${id}` },
      v.userId,
    );
    return this.detail(v, scopes, id);
  }

  /** Whoever asked sends it back to Accounts with what to change; the note goes on the thread. */
  async invoiceChanges(v: AuthedViewer, scopes: Scope[], id: string, note: string) {
    const r = await this.require(v, scopes, id);
    if (!this.roles(v, r).approver) throw Errors.forbidden('Only the person who asked for this invoice sends it back');
    const moved = await this.prisma.billingRequest.updateMany({ where: { id, status: 'AWAITING_APPROVAL' }, data: { status: 'REQUESTED' } });
    if (!moved.count) throw Errors.invalidState('There is no invoice waiting for approval');
    await this.prisma.$transaction(async (tx) => {
      await tx.billingMessage.create({ data: { requestId: id, authorId: v.userId, body: maskBody(`Changes needed on the invoice: ${note}`) } });
      await this.activity.log({ kind: 'BILLING_STATUS', actorId: v.userId, projectId: r.projectId, from: { status: 'AWAITING_APPROVAL' }, to: { status: 'REQUESTED', billingRequestId: id } }, tx);
    });
    await this.tellAccounts(r, `Invoice needs changes: ${r.client.companyName}`, maskBody(note), v.userId);
    return this.detail(v, scopes, id);
  }

  // ---- Billable flags (PRD 4.1) ----

  /** Anyone who can see a task can flag it as work outside the package. */
  async flag(v: AuthedViewer, taskId: string, input: FlagBillableInput) {
    const task = await this.scopes.requireTask(v, scopesFor(v.roles, 'task.read'), taskId);
    if (task.billable) return present(AckDto, { ok: true });
    await this.prisma.$transaction(async (tx) => {
      await tx.task.update({ where: { id: taskId }, data: { billable: true } });
      await this.activity.log({ kind: 'BILLABLE_FLAGGED', actorId: v.userId, projectId: task.projectId, taskId, to: { note: input.note ? maskBody(input.note) : null } }, tx);
    });
    await this.notify.notify([task.project.pmId], { kind: 'BILLABLE', title: `"${task.title}" flagged as extra work`, body: 'Confirm or reject it on the task.', link: `/tasks/${taskId}` }, v.userId);
    return present(AckDto, { ok: true });
  }

  /** The client's PM decides. A rejected task can be flagged again later. */
  async confirm(v: AuthedViewer, taskId: string, input: ConfirmBillableInput) {
    const task = await this.scopes.requireTask(v, scopesFor(v.roles, 'task.read'), taskId);
    await this.scopes.requireProject(v, scopesFor(v.roles, 'project.manage'), task.projectId);
    if (input.decision === 'CONFIRM' && !task.billable) throw Errors.invalidState('Flag the task as extra work first');
    if (input.decision === 'REJECT' && (await this.prisma.billingRequest.findFirst({ where: { ...ACTIVE, taskIds: { has: taskId } } }))) {
      throw Errors.conflict('This task is on a billing request; cancel the request first');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.task.update({ where: { id: taskId }, data: input.decision === 'CONFIRM' ? { billableConfirmed: true } : { billable: false, billableConfirmed: false } });
      await this.activity.log({ kind: input.decision === 'CONFIRM' ? 'BILLABLE_CONFIRMED' : 'BILLABLE_REJECTED', actorId: v.userId, projectId: task.projectId, taskId }, tx);
    });
    return present(AckDto, { ok: true });
  }

  /** TechSpec 9.4: a confirmed billable task cannot be Done until a request lists it. */
  static async assertBilled(tx: Pick<PrismaService, 'billingRequest'>, task: { id: string; billableConfirmed: boolean }) {
    if (!task.billableConfirmed) return;
    const listed = await tx.billingRequest.findFirst({ where: { ...ACTIVE, taskIds: { has: task.id } }, select: { id: true } });
    if (!listed) throw new AppError(422, 'BILLING_REQUEST_REQUIRED', 'This task is confirmed as billable: the PM raises a billing request for it before it can be closed');
  }

  /** The request that bills a task, for the task page (field policy limits who sees it). */
  async forTask(taskId: string) {
    const r = await this.prisma.billingRequest.findFirst({ where: { ...ACTIVE, taskIds: { has: taskId } }, orderBy: { createdAt: 'desc' } });
    return r ? { requestId: r.id, status: r.status } : null;
  }
}
