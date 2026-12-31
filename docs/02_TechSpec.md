# SySpree Ops Hub - Technical Specification

Version 1.0 · 25 Oct 2026 · Status: Draft for engineering review
Reads with: `01_PRD.md` (what and why), `03_Hosting_Architecture_Guide.md` (where it runs), `05_AGENTS.md` (rules for coding agents), `DESIGN.md` (UI, supplied separately).

This spec covers Phase 1 (MVP) in full and marks Phase 2 items so the design leaves room for them. Where the PRD leaves a decision open, this spec states a default and flags it as **[Decision]**.

---

## 1. Stack decisions

| Layer | Choice | Why |
| --- | --- | --- |
| Language | TypeScript everywhere (strict mode) | One language for web, API, workers and shared types |
| Monorepo | pnpm workspaces + Turborepo | Shared types, one CI pipeline |
| Web app | Next.js (App Router), React, Tailwind CSS, component library per `DESIGN.md` | SSR for fast boards, PWA support |
| API | NestJS (REST, OpenAPI generated) | Guards and interceptors fit the role and masking model |
| Realtime | Socket.IO with Redis adapter | Chat, live board updates, inbox push |
| Database | PostgreSQL 17+ | Relational data, full-text search, JSONB for templates |
| ORM | Prisma | Typed queries, migrations |
| Queue and jobs | BullMQ on Redis 7 | Mail sync, WhatsApp intake, AI triage, reminders, monthly cycles |
| File storage | S3-compatible object store (AWS S3 or Cloudflare R2) | Attachments, exports, imports |
| Search | PostgreSQL full-text (`tsvector`) in v1; OpenSearch only if volume demands | Avoids a second datastore at 50 users |
| Auth | `AUTH_MODE=password` in production: email and password set in Ops Hub (scrypt hash, Admin starting passwords). Google Workspace OIDC (`AUTH_MODE=google`) kept as an option | Staff office email is Outlook (syspree.com), so Google sign-in does not cover everyone (changed 21 Dec 2026) |
| Secrets and keys | Cloud KMS for envelope encryption; secrets manager for app secrets | Vault and PII encryption |
| AI | Anthropic Claude API: `claude-haiku-5-5` for triage, `claude-sonnet-5-5` for low-confidence retries and summaries | Cheap high-volume classification, stronger fallback |
| Email | Gmail API + Google Cloud Pub/Sub push | Two-way sync with existing Workspace mailboxes |
| WhatsApp | WhatsApp Business Platform Cloud API (Meta direct or BSP) | Official, supported route |
| Observability | OpenTelemetry, Sentry, structured JSON logs | Traceable jobs and requests |

**[Decision]** PRD open question 2 (build vs configure an existing platform). This spec assumes a custom build because masking, the unified inbox and billing triggers cut across every module and are hard to retrofit onto an off-the-shelf PM tool.

---

## 2. Architecture overview

```mermaid
flowchart LR
    subgraph Clients
        B[Browser / PWA]
    end
    subgraph App["Ops Hub"]
        WEB[apps/web<br/>Next.js]
        API[apps/api<br/>NestJS REST + Socket.IO]
        WRK[apps/worker<br/>BullMQ jobs]
    end
    subgraph Data
        PG[(PostgreSQL)]
        RD[(Redis)]
        S3[(Object storage)]
        KMS[[KMS]]
    end
    subgraph External
        GMAIL[Gmail API + Pub/Sub]
        WA[WhatsApp Cloud API]
        AI[Claude API]
        CU[ClickUp API]
    end
    B --> WEB --> API
    B <-. websocket .-> API
    API --> PG
    API --> RD
    API --> S3
    API --> KMS
    WRK --> PG
    WRK --> RD
    WRK --> S3
    WRK --> KMS
    GMAIL -- push --> API
    WA -- webhook --> API
    API -- enqueue --> RD
    WRK --> GMAIL
    WRK --> WA
    WRK --> AI
    WRK --> CU
```

**Request path.** Browser calls `apps/web` (server components fetch from the API with the user's session). Every API response passes through the **Policy Serializer** (section 5) before it leaves the server.

**Webhook path.** Gmail Pub/Sub pushes and WhatsApp webhooks hit thin API endpoints that verify the signature, store the raw event, enqueue a job and return 200 within 2 seconds. Workers do the heavy work.

---

## 3. Repository layout

```
opshub/
  apps/
    web/                 Next.js app (UI only, no business rules)
    api/                 NestJS: REST, auth, policy, websockets, webhooks
    worker/              BullMQ processors and schedulers
  packages/
    db/                  Prisma schema, migrations, seed (departments, pipelines, templates)
    policy/              Roles, scopes, field policies, masking functions (single source of truth)
    shared/              Zod schemas, DTO types, enums, constants
    integrations/        gmail/, whatsapp/, claude/, clickup/ clients
    ui/                  Shared React components built to DESIGN.md
  tools/
    clickup-import/      One-time migration CLI
  infra/                 Terraform (see 03_Hosting_Architecture_Guide.md)
  docs/                  This pack (00 to 05) + DESIGN.md
  docker-compose.yml     Local Postgres, Redis, MinIO, Mailpit
  .env.example
  AGENTS.md              Copy of 05_AGENTS.md at repo root
```

Rule: business rules live in `apps/api` and `packages/policy`. `apps/web` never decides what a user may see.

---

## 4. Data model (Prisma)

Core schema. Field names are final unless review changes them. Encrypted columns hold ciphertext (`Bytes`) plus a key id.

```prisma
enum Role { ADMIN PM TEAM_LEADER TEAM_MEMBER ACCOUNTS HR }
enum Department { PRE_SALES ONBOARDING WEB_DEV AMC SPEED_AUDIT SEO GOOGLE_ADS SOCIAL_MEDIA GRAPHIC_DESIGN ADVANCED_SEO META_ADS CONTENT }
enum StatusType { NOT_STARTED ACTIVE WAITING_ON_CLIENT ON_HOLD DONE STOPPED }
enum ProjectType { ONE_TIME RETAINER AMC }
enum Health { ON_TRACK AT_RISK BLOCKED }
enum Priority { URGENT HIGH NORMAL LOW }
enum TaskType { DELIVERABLE CHANGE_REQUEST REPORT FIX INTERNAL PRESALES_REQUEST }
enum TaskSource { MANUAL EMAIL WHATSAPP TEMPLATE IMPORT }
enum Channel { EMAIL WHATSAPP }
enum Direction { INBOUND OUTBOUND }
enum TriageState { NEW SUGGESTED CONFIRMED DISMISSED UNMATCHED }
enum BillingReason { ADDITIONAL_TASK RENEWAL NEW_PACKAGE }
enum BillingStatus { REQUESTED INVOICED PAID CANCELLED }
enum ClientStatus { ACTIVE PAUSED CHURNED }
enum StopReason { CLIENT_PAUSED CLIENT_CHURNED NON_PAYMENT SCOPE_CANCELLED }

model User {
  id               String   @id @default(cuid())
  email            String   @unique            // SySpree staff email, not client PII
  name             String
  roles            Role[]
  teamId           String?
  team             Team?    @relation(fields: [teamId], references: [id])
  weeklyCapacityH  Decimal  @default(40)
  skills           String[]
  timezone         String   @default("Asia/Kolkata")
  active           Boolean  @default(true)
  createdAt        DateTime @default(now())
}

model Session {        // added in Phase 1A: server-side sessions
  id         String    @id   // sha256 of the cookie token
  userId     String
  createdAt  DateTime  @default(now())
  lastSeenAt DateTime  @default(now())
  revokedAt  DateTime?
  userAgent  String?
}

model Team {
  id           String     @id @default(cuid())
  name         String
  department   Department
  leaderId     String?
  members      User[]
}

model Client {
  id             String       @id @default(cuid())
  companyName    String
  website        String?
  market         String       // IN, AE, SA, AU, UK, CA, US, NZ ...
  status         ClientStatus @default(ACTIVE)
  pmId           String                       // assigned PM
  salesOwnerId   String?
  tags           String[]
  emailDomains   String[]                     // for auto-linking; restricted
  taxIdEnc       Bytes?                       // GSTIN etc, encrypted
  contractValue  Decimal?                     // restricted
  projects       Project[]
  contacts       Contact[]
  createdAt      DateTime     @default(now())
}

model Contact {
  id         String  @id @default(cuid())
  clientId   String
  client     Client  @relation(fields: [clientId], references: [id])
  role       String  // DECISION_MAKER, MARKETING, BILLING, TECHNICAL
  label      String  // safe display label, e.g. "Marketing contact"
  nameEnc    Bytes
  emailEnc   Bytes?
  phoneEnc   Bytes?
  emailHash  String? @unique   // HMAC-SHA256 for lookup without decrypting
  phoneHash  String? @unique
  keyId      String
}

model Credential {
  id         String   @id @default(cuid())
  clientId   String
  system     String   // WEBSITE_ADMIN, HOSTING, GA, GSC, GMB, GOOGLE_ADS, META
  label      String
  secretEnc  Bytes    // JSON {username, password, notes}, encrypted
  keyId      String
  grants     CredentialGrant[]
}

model CredentialGrant {
  id           String   @id @default(cuid())
  credentialId String
  credential   Credential @relation(fields: [credentialId], references: [id])
  userId       String
  taskId       String
  expiresAt    DateTime  // min(task close, now + 7 days)
  grantedById  String
  revokedAt    DateTime?
}

model Pipeline {
  id          String     @id @default(cuid())
  department  Department
  version     Int
  stages      Stage[]
  active      Boolean    @default(true)
  @@unique([department, version])
}

model Stage {
  id            String     @id @default(cuid())
  pipelineId    String
  pipeline      Pipeline   @relation(fields: [pipelineId], references: [id])
  name          String     // never a person's name (validated)
  order         Int
  statusType    StatusType
  phase         String     // SETUP or CYCLE
  slaDays       Int?
  checklist     Json       // [{text, ownerRole}]
}

model Package {
  id            String     @id @default(cuid())
  department    Department
  name          String     // "SEO 30 kw / 100 BL", "Social 12 posts"
  setupTasks    Json       // task templates
  cycleTasks    Json       // monthly task templates
  monthlyHours  Decimal?
}

model Project {
  id            String      @id @default(cuid())
  clientId      String
  client        Client      @relation(fields: [clientId], references: [id])
  department    Department
  pipelineId    String
  stageId       String
  packageId     String?
  type          ProjectType
  startDate     DateTime?
  endDate       DateTime?
  renewalDate   DateTime?
  cycleDay      Int?        // day of month the cycle starts
  health        Health      @default(ON_TRACK)
  holdReason    String?
  stopReason    StopReason?
  pmId          String
  teamId        String?
  value         Decimal?    // restricted
  billingCycle  String?     // restricted
  parentProjectId String?   // hand-off source (e.g. WEB_DEV -> AMC)
  tasks         Task[]
  stageEnteredAt DateTime   @default(now())
  createdAt     DateTime    @default(now())
}

model Task {
  id            String     @id @default(cuid())
  projectId     String
  project       Project    @relation(fields: [projectId], references: [id])
  parentTaskId  String?
  title         String
  type          TaskType
  description   String?    // rich text, PII-scrubbed on write
  assigneeId    String?
  teamId        String?
  priority      Priority   @default(NORMAL)
  dueDate       DateTime?
  plannedDate   DateTime?  // TL planner day
  estimateH     Decimal?
  progressPct   Int        @default(0)
  statusType    StatusType @default(NOT_STARTED)
  billable      Boolean    @default(false)
  billableConfirmed Boolean @default(false)
  source        TaskSource @default(MANUAL)
  sourceCommId  String?
  cycleMonth    String?    // "2026-11" for cycle tasks
  dependsOnId   String?
  unlockAfterDays Int?
  createdAt     DateTime   @default(now())
  completedAt   DateTime?
}

model Communication {
  id            String      @id @default(cuid())
  channel       Channel
  direction     Direction
  mailboxId     String?
  externalId    String      @unique // Gmail message id or WhatsApp wamid
  threadKey     String              // Gmail threadId or WA chat/group id
  clientId      String?
  projectId     String?
  taskId        String?
  contactId     String?
  fromEnc       Bytes                // address or number, encrypted
  toEnc         Bytes?
  subject       String?
  bodyMasked    String               // body with addresses and numbers redacted
  bodyEnc       Bytes                // original body, encrypted
  attachments   Json
  sentAt        DateTime
  triageState   TriageState @default(NEW)
  triage        Json?                // AI suggestion, see section 7.3
  searchVector  Unsupported("tsvector")?
  @@index([clientId, sentAt])
  @@index([threadKey])
}

model BillingRequest {
  id            String        @id @default(cuid())
  clientId      String
  projectId     String
  reason        BillingReason
  description   String
  amount        Decimal       // visible to PM, Admin, Accounts
  currency      String        @default("INR")
  status        BillingStatus @default(REQUESTED)
  invoiceNo     String?
  invoicedAt    DateTime?
  paidAt        DateTime?
  raisedById    String
  taskIds       String[]
  createdAt     DateTime      @default(now())
}

model Leave {
  id         String   @id @default(cuid())
  userId     String
  startDate  DateTime
  endDate    DateTime
  halfDay    Boolean  @default(false)
  kind       String   // PLANNED, SICK, OTHER
  reasonEnc  Bytes?   // HR and Admin only
  createdById String
  status     String   @default("APPROVED") // TL_PENDING, HR_PENDING, APPROVED, REJECTED, CANCELLED (requests, 22 Dec 2026)
  coverUserId String?  // who covers the work, chosen by the person asking
  tlApprovedById String?
  tlApprovedAt DateTime?
  decidedById String?  // final decision; null on leave HR or Admin recorded directly
  decidedAt  DateTime?
  decisionNote String? // optional note on a rejection, shown to the person
}

model Holiday { id String @id @default(cuid()) date DateTime location String name String }

model ChatChannel {
  id        String @id @default(cuid())
  kind      String // DIRECT, TEAM, PROJECT
  projectId String?
  teamId    String?
  members   String[]
}

model ChatMessage {
  id        String   @id @default(cuid())
  channelId String
  authorId  String
  body      String
  mentions  Json
  createdAt DateTime @default(now())
}

model Mailbox {
  id          String  @id @default(cuid())
  address     String  @unique // SySpree mailbox
  ownerUserId String?          // null = shared mailbox
  oauthEnc    Bytes            // refresh token, encrypted
  historyId   String?
  watchExpiry DateTime?
}

model AuditLog {
  id        String   @id @default(cuid())
  actorId   String
  action    String   // VIEW_UNMASKED, REVEAL_CREDENTIAL, ROLE_CHANGE, EXPORT, ...
  entity    String
  entityId  String
  meta      Json
  at        DateTime @default(now())
  @@index([entity, entityId])
}

model ActivityLog {   // stage moves, status changes, assignments (business history)
  id        String   @id @default(cuid())
  actorId   String?
  projectId String?
  taskId    String?
  kind      String
  from      Json?
  to        Json?
  at        DateTime @default(now())
}
```

**Added in Phase 1B** (migration `phase_1b_projects_tasks`, additive only; full definitions in `packages/db/prisma/schema.prisma`):

| Change | Why |
| --- | --- |
| `Project.statusType` (defaults to the stage's status type), `Project.stopNote` | PRD: Waiting on client and On hold can be set at any stage; Stopped carries a reason and an optional note |
| `ChecklistItem` (`projectId` + `stageId` for stage checklists, or `taskId`) | Stage entry checklists are instantiated per project; task checklists (PRD 1.5) |
| `TaskComment` (body scrubbed with `maskBody` on write) | PRD 1.5 comments |
| `Attachment` (`storageKey` shared by copies made on hand-off) | PRD 1.3 "carries over files"; attachments by reference |
| `ProjectCycle` with unique (`projectId`, `cycleMonth`) | Makes `cycle.generate` idempotent (section 8) |
| `Package.active`, `Task.createdById`; relations Project to Stage, Package and Team, Task to assignee, Credential to Client | Catalog admin, audit of who created a task, joins for boards |

Task descriptions are scrubbed with `maskBody` on write, as are comments, so pasted client details never spread through work items. Attachments are stored on S3 in staging and production (`STORAGE_DRIVER=s3`) and on local disk for development machines without MinIO (`STORAGE_DRIVER=fs`, refused in production). Downloads are always `Content-Disposition: attachment` with `nosniff`.

**Added in Phase 1C** (migration `phase_1c_leave_capacity`, additive only):

| Change | Why |
| --- | --- |
| `User.location` (default `IN`) | Which office holidays reduce a person's capacity (section 9.1) |
| `Leave`: relation to `User`, `createdAt`, `updatedAt`, indexes on (`userId`, `startDate`) and the date range | Leave lists and capacity queries by week |
| `Holiday`: unique (`date`, `location`), `createdAt` | One holiday per day per office |
| `Notification` (`userId`, `kind`, `title`, `body`, `link`, `data`, `dedupeKey`, `readAt`), unique (`userId`, `dedupeKey`) | In-app leave impact alerts (PRD 3.2), one per person per leave. People told only for planning (Sales for a Sales absence; otherwise Admin, PMs and the SEO, Advanced SEO, Content and Web teams) get a note with no link and no tasks. Phase 1F adds the digest, push and settings |
| Phase 1F: `Notification.category`, `emailedAt`, `pushedAt` | Category per alert kind (PRD 5.3) for the settings; the digest and push each claim a notification once |
| Phase 1F: `NotificationPreference` (`userId`, `category`, `email`, `push`) | A person's choices; missing rows use `DEFAULT_PREFERENCES` (`packages/shared/src/schemas-chat.ts`). In app is always on |
| Phase 1F: `PushSubscription` (`endpoint` unique, `p256dh`, `auth`, `lastUsedAt`) | Web push devices. A device the push service reports gone (404 or 410) is deleted |
| Phase 1F: `ChatChannel.name`, `directKey` (unique, the two user ids sorted), `projectId` and `teamId` unique; `ChatMember` (`channelId`, `userId`, `lastReadAt`); `ChatMessage` relation and index (`channelId`, `createdAt`) | One channel per project, per team and per pair of people. `ChatMember` holds DM membership and everyone's read position. `ChatChannel.members` is no longer used and goes in a later release (expand, then contract) |

Leave reasons are encrypted with the PII key (AAD `leave:<id>`). Notification text is written without client contact data, so it is safe to show and, later, to email.

**Added in Phase 1D** (migration `phase_1d_inbox`, additive only):

| Change | Why |
| --- | --- |
| `Communication`: `fromHash`, `ccEnc`, `subjectMasked`, `sentById`, `messageIdHeader`, `importId`, `linkMethod`, `category`, `triageOutcome`, `triagedById`, `triagedAt`, `createdAt`; relations to `Client` and `Mailbox`; indexes on triage state, sender hash, project, task and a GIN index on `searchVector` | Re-linking by sender without decrypting, reply threading, Accounts' billing scope, triage accuracy, search |
| `Mailbox`: `label`, `active`, `connectedById`, `lastSyncAt`, `syncError`, backfill progress, `createdAt` | Mailbox admin and resumable 3-year backfill |
| `WebhookEvent` (`payloadEnc`, `processedAt`, `attempts`) | WhatsApp payloads are stored encrypted between the verified webhook and the `wa.ingest` job |
| `WhatsAppImport` | Route B uploads: counts and audit |
| `Project.memberSendEnabled` (default false) | PRD OQ10: the PM lets Team Members email that client |

Addresses, numbers and bodies are encrypted with the PII key (AAD `communication:<id>`). Mailbox refresh tokens use the vault key (AAD `mailbox:<id>`). The search vector holds the masked subject, the masked body and the client's name, never the originals.

---

As built (HR Recruitment, PRD 8): `Candidate` (one per person; `phoneEnc`, `emailEnc` with the PII key, `phoneHash` unique so two people adding one number at the same moment still make one candidate), `JobApplication` (candidate x `RecruitOpening`, `stage`, task, decision, offer and joining fields), `RecruitCall` (added only), `RecruitInterview`, `RecruitEvent` (timeline; `toStage` is what the MIS counts), `RecruitReminder` (a reminder done or moved, by kind and anchor), `CandidateFile`, `ResumeIntake` (CV volume per day, source and position), `RecruitSource` (with `aliases` for imports), `RecruitDepartment`. Automatic stage moves are pure functions in `packages/shared/src/recruit.ts`.

As built (Pods, PRD 9, migration `20261229120000_pods`): `PodSpace` (name unique, `active`, `sortOrder`; seeded `pod_conference`, `pod_1`, `pod_2`) and `PodBooking` (`spaceId`, `startsAt`, `endsAt` in UTC, `kind` INTERVIEW or MEETING, `bookedById`, optional `interviewId`, `cancelledAt`/`cancelledById`; cancelled rows stay as history). `RecruitInterview.durationMinutes` (default 60) is new. The migration enables `btree_gist` and adds `EXCLUDE USING gist ("spaceId" WITH =, tsrange("startsAt", "endsAt", '[)') WITH &&) WHERE ("cancelledAt" IS NULL)` as `PodBooking_no_overlap`, plus a check that the end is after the start. The half-open range lets bookings sit back to back. Prisma cannot describe an exclusion constraint, so the schema only notes it: never run `prisma db push` against a real database, only migrations. Production Postgres must allow `btree_gist` (AWS RDS does). A new or moved booking first locks its `PodSpace` row (`FOR NO KEY UPDATE`), so bookings on one space go one at a time and the later one gets a 409; without the lock, several at once deadlock on the constraint.

## 5. Authorization and masking

This is the most important part of the system. Every rule below must have an automated test (section 11).

### 5.1 Two checks on every request

1. **Action check (can this user do this?).** NestJS guard reads `@Requires(action, scope)` on each route, resolves the user's roles and scope, and denies by default.
2. **Field check (what may this user see?).** A global interceptor, the **Policy Serializer**, passes every response DTO through `packages/policy` before serialization. Restricted fields are removed, masked or replaced by labels. Controllers never return Prisma entities directly.

**As built (Phase 1A).**

- Every route carries exactly one of `@Requires(action, scope?)`, `@Authenticated()` (any signed-in user, e.g. `/me`, logout) or `@Public()` (login, webhooks, `/healthz`). The app refuses to start if a route has none (`apps/api/src/policy/route-audit.ts`).
- Action grants live in `packages/policy/src/actions.ts` (`ROLE_GRANTS`); the guard passes the granted scopes to the handler for SQL filtering.
- Controllers return `present(Dto, data, ctx)` built from `defineDto()` specs whose properties name rows in `fields.ts`. The serializer emits only declared properties and rejects any other response with `UNSERIALIZABLE_RESPONSE`, so a raw Prisma entity cannot reach the browser. `alt({ full, masked })` keeps encrypted originals undecrypted for viewers who may not see them.
- Fields marked `audit` in `fields.ts` write one `VIEW_UNMASKED` row per record when served in full.
- Sessions are server-side (`Session` model below): cookie holds a random token, the table stores its SHA-256. Idle timeout 12 h; deactivation revokes all sessions at once.
- Two-factor authentication for Admin, PM and Accounts is enforced by Google Workspace 2-Step Verification policy on those users' organisational unit; Google's ID token does not report it, so Ops Hub does not re-check it.

### 5.2 Scopes

| Scope | Meaning |
| --- | --- |
| `ALL` | Every record (Admin) |
| `OWN_CLIENTS` | Clients and projects where `pmId = user.id` |
| `OWN_TEAM` | Projects and tasks where `teamId` = user's team (Team Leader) |
| `ASSIGNED` | Tasks where `assigneeId = user.id`, plus their parent project in read-only summary |
| `OPEN_TEAMS` | Projects whose own team is one the user belongs to or leads, in SEO, ADVANCED_SEO or WEB_DEV (`OPEN_TEAM_DEPARTMENTS`), and their clients (31 Dec 2026). These teams have no Team Leader, so members hold it for `client.read`, `project.read`, `board.read`, `project.move` and `inbox.read` (whole email threads on the team's projects, or unlinked in a shared mailbox; threads with a quotation, contract, invoice or billing message are left out). The access guard drops it for anyone else. `move-stage` needs `project.move`; into a STOPPED stage it also needs `project.manage`. `GET /boards/:department` lists the cards the viewer may move in `movableIds` |
| `BILLING` | Billing requests and their client company name (Accounts) |
| `PEOPLE` | Users and leave (HR) |
| `SEO_TEAMS` | Ranking checks of the departments (SEO, ADVANCED_SEO) of the teams the user belongs to or leads. A Team Leader or Member of any other team holds nothing through it: the access guard drops it, so the route returns 403 and `/me` leaves out `rankings.read` (PRD 6.4) |

Action `inbox.whatsapp` (31 Dec 2026) is needed on top of `inbox.send` to send a WhatsApp message. `scopesFor` drops it for a Team Leader or Member whose teams are all in `EMAIL_ONLY_DEPARTMENTS` (SEO, ADVANCED_SEO, WEB_DEV).

A PM sees unmasked client data only inside `OWN_CLIENTS`. On another PM's client they see masked data, matching the PRD edge case.

### 5.3 Field policy table

Implemented as a typed map in `packages/policy/fields.ts`. Values: `full`, `masked`, `label`, `amount`, `none`.

| Field | Admin | PM (own client) | PM (other client) | TL | Member | Accounts | HR |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `client.companyName`, `website` | full | full | full | full | full | full | none |
| `client.contractValue`, `project.value`, `project.billingCycle` | full | full | none | none | none | none | none |
| `client.taxId` | full | full | none | none | none | full | none |
| `client.emailDomains` | full | full | none | none | none | none | none |
| `contact.name/email/phone` | full | full | label | label | label | billing contact only | none |
| `communication.from/to` (as built: also `cc`) | full | full | label | label | label | label | none |
| `communication.subject` (as built) | full | full | masked | masked | masked | masked | none |
| `communication.body` | full | full | masked | masked | masked | masked (billing only) | none |
| `billingRequest.amount` | full | full | none | none | none | amount | none |
| `leave.reason`, `leave.kind` (as built: whether leave was sick leave is treated like the reason) | full | none | none | none | none | none | full |
| `credential.secret` | full (reveal) | full (reveal) | none | grant only | grant only | none | none |

`recruit*.*`, `candidate*.*`, `application.*` and `possibleDuplicate.*` (PRD 8) are full for Admin and HR and none for everyone else. Opening a profile writes `VIEW_UNMASKED` for the mobile, email and CTC fields; the lists HR works from all day do not.

`podSpace.*`, `podBooking.*`, `podDay.*`, `podNow.*`, `podFree.*` and `podsChanged.*` (PRD 9) are public to every signed-in viewer, except `podBooking.candidateName` and `podBooking.interviewId`, which are full for Admin and HR and none for everyone else. `recruitInterview.durationMinutes`, `.podSpaceId` and `.podName` follow the other `recruitInterview.*` fields (Admin and HR).

### 5.4 Masking functions

- `label(contact)` returns `"<Company> · <Contact label>"`, e.g. `Vastrado · Marketing contact`.
- `maskBody(text)` redacts, in order: email addresses, phone numbers (E.164 and local formats for IN, AE, SA, AU, UK, CA, US, NZ), URLs with credentials (`user:pass@`), and lines matching credential patterns (`password`, `pwd`, `pw:`, `user name`). Replacement tokens: `[email hidden]`, `[phone hidden]`, `[credential hidden]`.
- `bodyMasked` is computed at ingest and stored, so search and notifications only ever touch masked text. The encrypted original is decrypted only for `full` viewers, and each decrypt writes an `AuditLog` row (`VIEW_UNMASKED`).

### 5.5 Sending as a masked user

Non-PM users choose a recipient by **contact label**. The API resolves `contactId` to the real address server side at send time. The compose payload contains `contactIds`, never addresses. If a user types an address manually, the API rejects it unless the user has `full` on that client.

### 5.6 Where masking must also apply

Websocket events, push and email notifications, CSV and PDF exports, search results and snippets, AI prompts shown in the UI, error messages, application logs and Sentry breadcrumbs. Logging uses a redacting serializer that drops any field tagged `@Sensitive`.

As built (Phase 1F): internal chat is masked on write, like billing messages. `NotifyService` runs `maskBody` over every alert title and body as a backstop. `maskBody` hides addresses, numbers and logins, not names. A contact's name typed into free text (an email body, a chat message) stays readable to everyone who can see that text. **[Decision 10 Nov 2026]** Names in free text stay as written for now. Replacing the client's known contact names with their labels at ingest is a possible later change.

### 5.7 Credential vault

- Envelope encryption: a data key per record, wrapped by a KMS key dedicated to the vault (separate from the PII key).
- Reveal is a POST (`/credentials/:id/reveal`) that returns the secret once, never cached, and logs `REVEAL_CREDENTIAL`.
- Grants: PM grants a user access for one task. Grant expires at task completion or 7 days, whichever comes first. A nightly job and the task-close hook both revoke.

---

## 6. API design

REST, JSON, versioned under `/api/v1`. OpenAPI generated from NestJS decorators. Cursor pagination (`?cursor=&limit=`). All timestamps UTC ISO 8601; the UI converts to user time zone.

### 6.1 Resources (Phase 1)

| Area | Endpoints |
| --- | --- |
| Auth | `GET /auth/google`, `GET /auth/callback`, `POST /auth/logout`, `GET /me` |
| Teams | `GET/POST /teams`, `PATCH /teams/:id` (name, department, leader), `DELETE /teams/:id` (Admin; refused while the team has any member, project, task or team chat). Members are set on the user: `PATCH /users/:id` with `teamId` (main team, where hours count) and `extraTeamIds` (other teams the person also works in; a person can be in more than one team, decided by Vedika on 22 Dec 2026). Every team rule (TL scope, planner, capacity, team chat, leave alerts and out today, team dashboard, SEO and Sales team access) counts main and extra teams alike. Added 22 Dec 2026. |
| Clients | `GET/POST /clients`, `GET/PATCH /clients/:id`, `GET /clients/:id/overview` (client 360) |
| Contacts | `GET/POST /clients/:id/contacts`, `PATCH/DELETE /contacts/:id` |
| Credentials | `GET/POST /clients/:id/credentials`, `POST /credentials/:id/reveal`, `POST /credentials/:id/grants`, `DELETE /grants/:id` |
| Projects | `GET/POST /projects`, `GET/PATCH /projects/:id`, `POST /projects/:id/move-stage`, `POST /projects/:id/handoff`, `POST /projects/:id/stop` |
| Boards | `GET /boards/:department?view=board|list|calendar&filters=` (action `board.read`: Admin, PM, Team Leader, Team Member; not Accounts or HR, 22 Dec 2026). `GET /boards` lists open projects per department inside the viewer's scope (fields `boardCount.department`, `boardCount.open`, policy as `board.*`) for the sidebar, where boards sit in team groups: Development, SEO, Ads, Social, Sales (28 Dec 2026) |
| Tasks | `GET/POST /tasks`, `GET/PATCH /tasks/:id`, `POST /tasks/:id/comments`, `POST /tasks/:id/attachments`, `POST /tasks/:id/flag-billable`, `POST /tasks/:id/confirm-billable` |
| My work | `GET /me/tasks?range=today|week` |
| Planner | `GET /planner/:teamId?week=2026-W44`, `POST /planner/:teamId/moves` (batch reassign or reschedule) |
| Capacity | `GET /capacity?teamId=&week=` |
| Inbox | `GET /inbox/threads?filters=`, `GET /inbox/threads/:key`, `POST /inbox/send`, `POST /inbox/messages/:id/triage` (confirm, edit or dismiss), `GET /inbox/unmatched`, `POST /inbox/messages/:id/link` |
| WhatsApp import | `POST /whatsapp/imports` (Route B chat export upload) |
| Search | `GET /search?q=&type=communication|task|client` |
| Billing | `GET/POST /billing-requests`, `PATCH /billing-requests/:id` (Accounts: status, invoice fields) |
| Leave | `GET/POST /leave`, `PATCH/DELETE /leave/:id`, `POST /leave/requests`, `POST /leave/:id/approve`, `POST /leave/:id/reject`, `POST /leave/:id/cancel`, `GET /holidays` |
| Chat | `GET /chat/channels`, `GET /chat/channels/:id/messages`, `POST /chat/channels/:id/messages` |
| Dashboards | `GET /dashboards/admin`, `/dashboards/pm`, `/dashboards/tl`, `/dashboards/me`, `/dashboards/accounts`, `/dashboards/hr` |
| Admin | `GET/POST /users`, `PATCH /users/:id` (roles, team, capacity, deactivate), `GET/POST /pipelines`, `GET/POST /packages`, `GET/POST /mailboxes`, `GET /audit-log` |
| Webhooks | `POST /webhooks/gmail` (Pub/Sub push), `GET/POST /webhooks/whatsapp` (verify + events) |

**Added in Phase 1B:** `PATCH /projects/:id/checklist/:itemId` (stage checklist), `POST /projects/:id/attachments`, `POST /tasks/:id/checklist`, `PATCH|DELETE /checklist/:id`, `GET /attachments/:id` (download), `GET /pipelines`, `GET|POST /packages`, `PATCH /packages/:id`. `POST /pipelines` creates a new version and deactivates the previous one. `move-stage` answers `409 CHECKLIST_INCOMPLETE` when the current stage's checklist is open, unless `override: true` (logged). Hand-off returns the source project, closed at its first Done stage, with the new projects under `related`.

**Added in Phase 1C:** `GET /leave/:id/impact` (tasks due during a leave that the viewer can see, teammates' free hours and a suggested assignee per task), `POST /holidays` and `DELETE /holidays/:id` (HR and Admin), `GET /notifications`, `POST /notifications/:id/read`, `POST /notifications/read-all` (own alerts only). Actions: `leave.read` (Admin, PM and HR all; TL own team; Member own), `leave.manage` and `holiday.manage` (HR, Admin), `capacity.read` (Admin, PM, HR all; TL own team; Member own; Accounts none), `planner.read` and `planner.manage` (Admin, PM all; TL own team). `GET /capacity` also takes `userId`, which the UI uses for the assign warning. `POST /planner/:teamId/moves` takes up to 50 moves (`assigneeId`, `plannedDate`, `priority`), keeps tasks and assignees inside the team, logs `TASK_PLANNED`, and returns the updated week with `warnings` (`OVER_CAPACITY`, `ON_LEAVE`); it never blocks a move.

**Leave requests (22 Dec 2026):** `POST /leave/requests` (`leave.request`, own leave only; start today or later; optional `coverUserId` from the person's active colleagues) creates a `TL_PENDING` request when the person has a Team Leader and is not themselves a TL, PM, HR or Admin, otherwise `HR_PENDING`. `POST /leave/:id/approve` (`leave.approve`: TL own team for `TL_PENDING`, HR and Admin any step) moves `TL_PENDING` to `HR_PENDING` and `HR_PENDING` to `APPROVED`; `POST /leave/:id/reject` takes an optional `note` (300 characters). `POST /leave/:id/cancel` is for the person only: a waiting request, or approved leave before it starts. Each move is a guarded `updateMany` on the expected status, so a second decision gets 422. Nobody decides their own request. Only `APPROVED` leave counts in capacity, the planner, Out today, the Daily Log, dashboards and the leave impact alert; `GET /capacity` marks days with a waiting request `requested: true`. `GET /leave` shows waiting and approved leave in scope, plus the viewer's own rejected requests. New DTO fields `status`, `coverUserId`, `coverUserName`, `decidedByName`, `decisionNote`, `canDecide`, `canCancel` are public; `reason` and `kind` stay HR and Admin only. Notification kinds `LEAVE_REQUEST` and `LEAVE_DECISION` carry names and dates only. Audit actions `LEAVE_REQUESTED`, `LEAVE_TL_APPROVED`, `LEAVE_APPROVED`, `LEAVE_REJECTED`, `LEAVE_CANCELLED`. Actions: `leave.request` (everyone, own); `leave.approve` (Admin all, HR people, TL own team); Accounts gains `leave.read` own.

**Added in Phase 1D:**
- Inbox routes: `GET /inbox/threads?view=all|triage|unmatched|sent&channel=&clientId=&projectId=&before=` (threads, newest first, in scope) and `GET /inbox/threads/:key`.
- `POST /inbox/messages/:id/triage` takes `{decision: CONFIRM|DISMISS}`; confirming takes optional edits to category, action, project, task, title, priority, assignee and due date.
- `POST /inbox/messages/:id/link` takes `{clientId, saveAsContact?}`.
- `GET /inbox/messages/:id/attachments/:index` always downloads, never opens inline.
- `POST /inbox/send` takes JSON, or multipart with `payload` and `files`. Fields:
  - `channel` and `mode` (`NEW`, `REPLY`, `REPLY_ALL` or `FORWARD`);
  - `contactIds`, `ccContactIds`, and `toSender` (reply to the sender without the viewer handling the address);
  - `addresses`, accepted only from Admin and the client's PM;
  - `template`, for WhatsApp outside the 24-hour window.
- `GET /inbox/settings` returns the integration modes and the approved WhatsApp templates.
- Read state: `POST /inbox/threads/:key/read` records when the viewer opened a thread (table `ThreadRead`). Messages and threads carry `unread`: a message from someone else that arrived after that time. In a thread never opened, only its latest message counts. Each person's read state is their own.
- Mailboxes:
  - `GET /mailboxes` lists the ones the viewer may send from; `?manage=true` lists all (Admin).
  - `POST /mailboxes` adds a mailbox directly, fake mode only. `PATCH /mailboxes/:id`, `POST /mailboxes/:id/sync`, `POST /mailboxes/:id/backfill`.
  - `GET /mailboxes/connect` starts Google consent and `GET /mailboxes/oauth/callback` completes it.
- Webhooks are under `/api/v1/webhooks/`.
- Dev only: `POST /dev/inbox/simulate` delivers a client message through the same verified webhook paths.
- Actions:
  - `inbox.read`: Admin and PM all; TL own team; Member assigned; Accounts billing.
  - Visibility is by thread for email: a TL, Member or Accounts who can see one message of an email thread sees the whole thread, masked. A client's follow-up therefore shows before anyone triages it. WhatsApp one-to-one chats stay message by message, because each is one person's whole history across topics (fixed 10 Nov 2026).
  - `inbox.triage`: Admin, PM, and TL for their own team.
  - `inbox.link`: Admin and PM.
  - `inbox.send`: as `inbox.read`. A TL, Member or Accounts sends from shared mailboxes only, a Member only where `memberSendEnabled`, and Accounts only on billing threads.
  - `inbox.import`: Admin, PM, and TL for their own team.
  - `mailbox.manage`: Admin.

**Added in Phase 1F:**
- Chat (everyone signed in; what they can open is membership, below): `GET /chat/channels`, `POST /chat/direct` `{userId}`, `GET /chat/channels/:id/messages?before=&limit=`, `POST /chat/channels/:id/messages` `{body}`, `POST /chat/channels/:id/read`, `GET /chat/mention-options?q=`.
  - Membership is derived. Project channels are no longer created (31 Dec 2026, PRD 5.1); `GET /chat/channels` lists an old one only when it has a message. A project channel belongs to the project's PM, its team and team leader, and anyone assigned a task on it, while the project is open. A team channel belongs to the team and its leader. A direct message belongs to its two people. Admin has no special access to channels; nobody reads a channel they are not in. Channels outside a person's membership answer 404.
  - Mentions are tokens in the body: `@[Label](user:<id>)` or `#[Label](task|project|client:<id>)`. On every read, and in each live event, the label is replaced by what that reader may see, using their own scopes. Where they cannot open the record it reads "no access" and has no link. The typeahead offers only records the writer can open.
  - On write, the text around tokens goes through `maskBody`. A token label that `maskBody` would change is dropped. Mentioned members get a `MENTION` alert that names the channel but not the text.
- Notifications: `GET /notifications/settings`, `PUT /notifications/settings` `{preferences: [{category, email, push}]}`, `POST` and `DELETE /notifications/push-subscriptions`, `POST /notifications/test` (always pushed, whatever the settings). New alerts: `ASSIGNED` (task create or reassign, planner moves), `CLIENT_MESSAGE` (to the client's PM, one per thread, with the contact label and masked subject), `MENTION`, `DUE` (worker, 08:30 IST).
- Dashboards: `GET /dashboards/admin|pm|tl|me|accounts|hr`. Actions `dashboard.admin` (Admin), `dashboard.pm` (PM own clients), `dashboard.tl` (TL own team), `dashboard.accounts` (Accounts billing), `dashboard.hr` (HR people); `/dashboards/me` is open to everyone signed in. Every count comes from the same scoped queries as the lists behind it. "Unanswered" is an inbound client message with no reply in its thread after 4 working hours (Mon to Fri, 09:00 to 18:00 IST, `workingHoursBetween`).
- Dev only: `GET /dev/mail` (the signed-in person's own digest emails in `LOCAL_MAIL_DIR`) and `POST /dev/mail/digest` (sends the digest now).

Actions added to `packages/policy/src/actions.ts`: `client.manage`, `credential.read|manage|reveal`, `project.read|manage`, `task.read|create|update`, `pipeline.read|manage`. Records outside a role's scope answer 404, not 403, so their existence is not revealed.

**Added for HR Recruitment (PRD 8, 22 Dec 2026):** actions `recruit.read` and `recruit.manage` (Admin ALL, HR PEOPLE). All under `/recruit`:
- `GET /settings`; `POST` and `PATCH /sources`, `/departments`, `/openings`.
- `GET /applications` (`view=all|open|calling`, `q` matches name, whole mobile, last 4 digits or email), `GET /duplicates`, `POST /candidates` (answers `created: false` with the person already there), `GET` and `PATCH /candidates/:id`, `POST /candidates/:id/applications|files`, `GET /files/:id`.
- `PATCH /applications/:id`, `POST /applications/:id/stage|calls|interviews`, `GET /interviews`, `PATCH /interviews/:id`, `GET` and `POST /reminders`.
- `POST /import/preview` and `POST /import` (multipart `file` plus JSON `payload`), `POST /intakes`, `GET /mis`, `GET /mis/export`.

**Added for the redesign (PRD 1.5 and 6.2, 30 Dec 2026):** `POST /mis/remind` (`mis.read`, body `date` and optional `userId`) alerts the people in the viewer's scope whose Daily Log is missing or short that day (not on leave or a holiday, never the viewer) and answers `{ reminded: [userId] }`. A person outside the scope answers 404, a future date 400. The alert is `LOG_REMINDER` with one dedupe key per day.

**Added for Pods (PRD 9, 29 Dec 2026):** actions `pods.read` (every role, ALL), `pods.book` (every role ASSIGNED, so only their own bookings change; Admin ALL) and `pods.manage` (Admin). All under `/pods`:
- `GET /spaces`; `POST /spaces` and `PATCH /spaces/:id` (`pods.manage`, audit `POD_SPACE_CHANGED`).
- `GET /day?date=` (spaces, live bookings, holiday, `open`), `GET /now` (each active space: FREE until, BOOKED until and next free at, or CLOSED), `GET /free?date&start&minutes[&except]` (`except` is a booking or interview id, so a moved interview still sees its own pod).
- `POST /bookings`, `PATCH /bookings/:id`, `DELETE /bookings/:id` (cancels). Someone else's booking answers 403 unless the viewer is Admin, whose change or cancel is audit logged (`POD_BOOKING_CHANGED`, `POD_BOOKING_CANCELLED`). A booking made for an interview changes time only through `PATCH /recruit/interviews/:id` (422 otherwise).
- Rules in `packages/shared/src/pods.ts` (`podWindowProblem`): one India weekday, 09:30 to 18:30, quarter hours, end in the future; office holidays (`Holiday`, location `IN`) answer 400. A clash answers 409; a lost race hits `PodBooking_no_overlap` (SQLSTATE 23P01) and also answers 409.
- `POST /spaces/:id/watch` and `DELETE /spaces/:id/watch` (`pods.read`, 30 Dec 2026): "Tell me when it is free", only while the space is booked now (422 when free or closed). `GET /now` rows carry `watching` for the viewer. `PodWatch` (`spaceId`, `userId`, unique together; migration `20261230180000_pod_watch`) holds the requests. `releasePodWatches` in `packages/db` deletes the row and writes one `POD_FREE` notification in one transaction, so the API (after a booking changes) and the worker (`pods.watch`, every minute) never both tell someone. `POD_FREE` is pushed whatever the person's pop-up setting, because they asked for that one alert.
- `POST /recruit/applications/:id/interviews` and `PATCH /recruit/interviews/:id` take `durationMinutes` and `podSpaceId` (in-office only; `null` gives the pod back). The pod booking is written in the interview's transaction, so a taken pod refuses the whole change.

### 6.2 Websocket events

Namespace `/rt`, rooms per user, team, project and chat channel. Events: `task.updated`, `project.stage_changed`, `inbox.message_new`, `inbox.triage_suggested`, `chat.message_new`, `billing.request_new`, `leave.created`, `notification.new`. Payloads pass through the Policy Serializer for the receiving user, so each socket gets its own masked copy.

As built (Phase 1F):
- Path `/api/v1/rt/socket.io`, websocket transport. The handshake must carry the session cookie and come from `APP_URL` or `API_URL`; anything else is disconnected.
- One room per user (`user:<id>`), and nothing else. Each event is built and serialized for its one recipient (`RealtimeService.emitTo`), so there is no shared room that could carry someone else's view. Unmasked fields sent over a socket are audit logged with path `socket:<event>`.
- Events so far: `notification.new`, `chat.message_new` (the message with the reader's mention labels) and `inbox.message_new` (that reader's masked thread row, sent to everyone whose scope reaches the message), and `pods.changed` (PRD 9: only the India dates whose bookings changed, sent to every active user so open Pods pages reload; it carries no booking data). The rest arrive with the screens that need them.
- With Redis the API uses the Socket.IO Redis adapter, so any API instance reaches any user. Without it, one process.
- The browser connects to `REALTIME_URL`. Locally that defaults to `API_URL`, because the Next.js rewrite does not carry websockets. In production it is the app's own origin, where the load balancer routes `/api/*` to the API.
- Notifications the worker writes (renewal alerts, due reminders) get no live event: they appear on the next page load, and their push goes out within a minute (`notify.push`).
- The masking suite (`apps/api/test/masking/sockets.test.ts`) opens a socket per role, triggers every event with Demo Co's contact details, numbers and a login in the text, and checks each payload against the same needles as the GET crawl.

### 6.3 Errors

`{ "error": { "code": "FORBIDDEN_FIELD", "message": "...", "requestId": "..." } }`. Never echo restricted values in errors.

---

## 7. Integrations

### 7.1 Gmail

- **Auth.** OAuth per mailbox with scope `https://www.googleapis.com/auth/gmail.modify`. Shared mailboxes are connected by an Admin who has delegated access. Refresh tokens are stored encrypted on `Mailbox`.
- **Push.** `users.watch` to a Pub/Sub topic; Pub/Sub push subscription to `/webhooks/gmail`. Watches expire, so a daily job renews each one.
- **Sync.** On push, worker calls `users.history.list` from the stored `historyId`, fetches new messages, stores them as `Communication`, and runs linking and triage. A full backfill job imports history (default: last 3 years, **[Decision]**).
- **Send.** Build MIME in the worker, set `In-Reply-To` and `References` to keep threading, send via `users.messages.send` with `threadId`. Sent copy is stored from the API response.
- **Linking.** Sender address → `emailHash` lookup on `Contact`; else sender domain → `Client.emailDomains`; else `UNMATCHED`.

As built (Phase 1D):
- Clients live in `packages/integrations/src/gmail`. The live one calls the Gmail REST API through `google-auth-library` with each mailbox's refresh token. The fake keeps mailboxes in memory, and the inbox simulator delivers into it.
- The Pub/Sub push is checked for its OIDC token (audience `GMAIL_PUBSUB_AUDIENCE`, default the webhook URL, and the service account `GMAIL_PUBSUB_SERVICE_ACCOUNT`) before anything else.
- Linking order is contact hash, then domain, then a linked message in the same thread. Webmail domains never link by domain.
- A message Gmail lists but no longer has (deleted mail, drafts) is skipped, so it cannot stop the sync or the history import. When the stored `historyId` is too old for Gmail, the sync searches all mail since `lastSyncAt`, every page.
- Mail where every party is SySpree (allowed domains and connected mailboxes) is not stored.
- Outbound mail carries `In-Reply-To` and the Gmail `threadId`, so replies thread on both sides.

### 7.2 WhatsApp

- **Cloud API.** Webhook verification with the hub challenge on `GET /webhooks/whatsapp`; every `POST` is verified with the `X-Hub-Signature-256` HMAC using the app secret before anything is stored.
- **One-to-one (Phase 1).** Inbound messages become `Communication` with `channel = WHATSAPP`, `threadKey` = client number hash. Media is downloaded by the worker and stored in object storage. Outbound replies inside the customer service window are free-form; outside it, approved templates are required.
- **Route B import (Phase 1).** Upload of a WhatsApp chat export (`.txt` or `.zip` with media). Parser handles both 12h and 24h timestamp formats and multi-line messages, maps sender names or numbers to contacts, de-duplicates by hash of (sender, timestamp, text), then runs triage.
- **Route A groups (Phase 2, needs OBA).** Ops Hub creates the group via the Groups API, sends the invite link to client contacts 1:1, and receives group messages through the same webhook. Design constraint: max 8 participants per group, so default membership is client contacts + PM + up to 2 team members. Build behind a feature flag `wa_groups`.

As built (Phase 1D):
- One-to-one threads are keyed `wa:<number hash>`. A free-form reply is allowed for 24 hours after the client's last message; after that the API answers `422 OUTSIDE_WINDOW` unless an approved template from `WHATSAPP_TEMPLATES` is used.
- Route B threads are keyed `wa-group:<hash of client and chat name>`. Senders are matched to the client's contacts by number or saved name, and to staff by name; staff messages are outbound.
- Imported messages from the last 14 days are triaged. Older ones are history.
- The parser covers Android and iOS layouts and .zip exports with media; the fixture is `fixtures/whatsapp/sample-export.txt`.

### 7.3 AI triage (Claude)

- **Input.** `bodyMasked` (never the raw body), subject, channel, the client's open projects (id, department, stage, package) and the 10 most recent open tasks per project (id, title, type).
- **Output.** Strict JSON validated with Zod:

```json
{
  "category": "CHANGE_REQUEST | ASSET_SHARED | APPROVAL | QUESTION | COMPLAINT | BILLING | OTHER",
  "projectId": "string | null",
  "action": "ATTACH_TO_TASK | CREATE_TASK | LOG_APPROVAL | NONE",
  "taskId": "string | null",
  "suggestedTitle": "string",
  "suggestedPriority": "URGENT | HIGH | NORMAL | LOW",
  "summary": "string, max 200 chars",
  "confidence": 0.0
}
```

- **Model routing.** `claude-haiku-5-5` first. If `confidence < 0.6` or JSON fails validation, retry once with `claude-sonnet-5-5`. Still failing: `SUGGESTED` with empty fields for manual triage.
- **Human in the loop.** Suggestions never create tasks on their own. PM or TL confirms, edits or dismisses (PRD: 3 clicks or fewer). Confirmations and edits are stored to measure accuracy.
- **Data handling.** API key in the secrets manager; review the provider's commercial data-use and retention terms before go-live (PRD NFR: client data must not be used for training).

As built (Phase 1D): `packages/integrations/src/claude/triage.ts` calls `@anthropic-ai/sdk` with `messages.parse` and structured output (`zodOutputFormat`), effort `low`.
- Ids the model returns are kept only if they belong to the client's own projects and tasks; anything else is dropped and the action downgraded.
- A refusal or invalid output counts as a failed attempt.
- Below 0.6 twice, the better low-confidence suggestion is kept rather than nothing.
- `AI_MODE=fake` uses keyword rules for local runs and tests. `AI_MODE=off` makes no suggestion at all (see the AI off decision).
- `triageOutcome` records confirm or dismiss, the action, the model, and which suggested fields the person changed.

### 7.4 ClickUp import (one-time)

CLI in `tools/clickup-import`, using the ClickUp API v2 with a personal token. Dry-run mode prints the mapping report without writing.

**Admin > Import (added 18 Dec 2026).** The same tool, built as the package `@opshub/clickup-import`, also runs from the app so Admin does every one-time move on one screen. `POST /admin/import/preview` (multipart `files`, up to 40) recognises each file: `.csv` = ClickUp "Export tasks"; `.xlsx` with Loop's Content Tracker sheet names = content month; `.xlsx` with a Name and a Position (or Designation) column = staff list. It returns per file: staff rows (email filled in as firstname@ the first `GOOGLE_ALLOWED_DOMAINS` entry when missing; team and role guessed from the position, never Admin; people already in Ops Hub by name or email marked EXISTS), the ClickUp plan counts (clients, projects, tasks, subtasks, mapping gaps, sensitive finds, assignees with no person), and the content preview (clients the ClickUp file adds count as found). `POST /admin/import` (same files plus `payload` = the staff rows Admin kept and edited) returns 202 and a job; `GET /admin/import/:id` polls it. Steps run in order: staff (via `UsersService.create`, audited `USER_CREATED`; existing emails skipped), ClickUp (`writeImport`, only when `APP_ENV=production`; refuses while mapping gaps remain; Admin running it is the PM on imported clients), then content months. Jobs live in memory (last 20); every step is safe to run again. Action `data.import`, Admin only.

Workspace (team) id `3715573`, Space "SySpree's Backend Team" id `3796574`.

| ClickUp folder | Folder id | List | List id | Target department | Notes |
| --- | --- | --- | --- | --- | --- |
| PRE SALES | 3581491 | SEO - Keyword Analysis | 9708948 | PRE_SALES | task type PRESALES_REQUEST, subtype keyword analysis |
| PRE SALES | 3581491 | SEO AUDIT REQUESTS | 181273685 | PRE_SALES | subtype SEO audit |
| PRE SALES | 3581491 | WEB - Efforts Estimate | 199413361 | PRE_SALES | subtype web estimate |
| PRE SALES | 3581491 | SERP, Backlinks, GA Request | 193331004 | PRE_SALES | subtype SERP / backlinks / GA |
| PRE SALES | 3581491 | Google Ad - Pitch Request | 901606772483 | PRE_SALES | subtype ads pitch |
| Welcome Onboard | 109276020 | List | 181231740 | ONBOARDING | |
| Development | 3581492 | Web Development | 7777694 | WEB_DEV | |
| Development | 3581492 | AMC | 11936099 | AMC | Start Date / End Date fields → project dates |
| Development | 3581492 | Speed Audit Responsiveness Audit | 901606861968 | SPEED_AUDIT | |
| SEO | 109275962 | SEO | 49349407 | SEO | package tier Standard |
| SEO | 109275962 | Advanced seo | 11948175 | ADVANCED_SEO | package tier Advanced (went to SEO until 23 Dec 2026) |
| Google Ads | 5484153 | List | 9802117 | GOOGLE_ADS | |
| Social Media | 5487761 | List | 9808851 | SOCIAL_MEDIA | |
| Graphic | 121405219 | List | 205319158 | GRAPHIC_DESIGN | |

List ids taken from ClickUp view URLs on 25 Oct 2026. The import CLI must re-read the hierarchy (`GET /team/{team_id}/space`, `/space/{id}/folder`, `/folder/{id}/list`) and stop if an id no longer matches.

**Status mapping (old → new stage, status type).** Stored as `tools/clickup-import/mapping.yaml`, reviewed by Admin before the real run. Highlights:

| ClickUp status | New stage | Status type |
| --- | --- | --- |
| New Client - Sales Team | Onboarding: Deal closed | ACTIVE |
| Email - Backend Team | Onboarding: Welcome email sent | ACTIVE |
| Open | Web Dev: Requirements and sitemap | NOT_STARTED |
| Mockup / Figma - Pranita | Web Dev: Design (Figma), assignee = Pranita | ACTIVE |
| In Progress / Development | Web Dev: Development | ACTIVE |
| In Review | Web Dev: Client review | WAITING_ON_CLIENT |
| Active AMC | AMC: Active | ACTIVE |
| On Boarding / Welcome Onboard | SEO: Onboarding | ACTIVE |
| Consultation, Digital Strategy, Keyword Analysis | SEO: stage of the same name | ACTIVE |
| Keywords to Finalise | SEO: Keywords to Finalise | WAITING_ON_CLIENT |
| Create Baseline - Utkarsha / Tech Audit | SEO: Baseline (assignee = Utkarsha for the first) | ACTIVE |
| On Page / On Page Creation / Mapped Page Content | SEO: Mapped Page Content | ACTIVE |
| New Page Content | SEO: New Page Content | ACTIVE |
| Implementation - Pooja / Implementation - (Pooja) | SEO: On-page Implementation, assignee = Pooja | ACTIVE |
| Backlinks / Backlinks New | SEO: Backlinks (cycle) | ACTIVE |
| Pending or On Hold | SEO: Pending or On Hold; other departments: current stage kept | ON_HOLD |
| Stop Work / Stopped Work / Project Stopped | SEO: Stop Work; other departments: current stage kept | STOPPED (reason from tags or "Unknown") |
| Strategy Call ... Ads Live | Google Ads stage of same name | ACTIVE (not DONE) |
| Active Clients | Social Media: cycle | ACTIVE |
| Complete / Closed / Project Closed | last stage | DONE |

**Running it again (23 Dec 2026).** `apps/api/src/import/clickup-fill.ts` makes one read-only plan that both the preview and the write use. On tasks already imported it fills `dueDate` (ClickUp's moment as the day in India), `priority` (1 to 4 as URGENT to LOW) and `assigneeId` only while they are still blank (priority: still NORMAL) and the task's `ActivityLog` shows nobody changed that field; an open task whose ClickUp date is before 1 Jan 2026 keeps a blank due date (new imports too; the preview counts them), a task in a team queue is not assigned, and deactivated people get nothing. Titles, text, status and stage are never touched. Contacts are read only from tasks new since the last finished import, so one deleted in Ops Hub stays deleted. Projects from the "Advanced seo" list that an earlier run put on the SEO board are corrected in place to ADVANCED_SEO: same project, tasks, files and history, with stages matched by name and the SEO team swapped (`BOARD_CORRECTED` in the activity log). This corrects a wrong import and is not a hand-off. A project with a package, or on a stage the Advanced SEO board does not have, stays and is listed. The preview shows all counts (`ClickUpImportChanges`). Subtasks added in ClickUp to work already imported are counted but not brought in.

**Merging duplicates (23 Dec 2026).** Admin > Duplicate clients (`client.merge`, Admin only): `GET /admin/client-duplicates` suggests clients sharing a website or a name, `POST /admin/client-duplicates/preview` lists what would move and saves nothing, `POST /admin/client-duplicates/merge` moves every row with a `clientId` to the kept client in one transaction and deletes the other (audited `CLIENT_MERGED`, ids, name and counts only). For ranking settings, consolidated files and monthly social reports the kept client's row wins. Blank details on the kept client are filled from the other, with sealed values sealed again for the new id. `ImportLink` follows, so the next import does not make the duplicate again. A test compares the table list with the Prisma schema.

**Client de-duplication.** Normalise task names that are URLs (strip protocol, `www.`, trailing slash, path) and group by domain. Same domain in several lists = one `Client` with several `Project`s (e.g. `shcw.com.au` appears in AMC twice and Google Ads). Name-only tasks are matched by fuzzy company name and reviewed in the dry-run report.

**PII and credential sweep.** Before writing a description: extract emails and phones into `Contact` (encrypted), extract credential blocks (patterns: `password`, `pw`, `pwd`, `user name`, `username`, `hosting`, `login`) into `Credential` (encrypted), and replace them in text with `[moved to vault]` or `[contact saved]`. The report lists every extraction for PM review.

As built (Phase 1B, dry run only): detection reuses `findSensitive` from `packages/policy` (the same patterns as `maskBody`). The dry-run report gives each extraction as a masked preview (`p***@domain`, last two phone digits, credential length), so the report files never hold the values themselves. It also writes `projects.csv`, the per-task mapping with assignee hints taken from status names. Subtasks are counted and later imported as tasks on their parent's project. Write mode arrives in Phase 1G.

**Attachments.** Download via the attachment URL, upload to object storage, keep original filename and upload date. Large tasks (one Social Media task has 479 files) are processed in batches with resumable checkpoints.

**Archive.** Stopped and closed tasks import as read-only history (`STOPPED` / `DONE`), excluded from boards by default.

---

## 8. Background jobs

| Job | Trigger | What it does |
| --- | --- | --- |
| `gmail.sync` | Pub/Sub push, plus every 5 min safety poll | History sync, store, link, enqueue triage |
| `gmail.watch.renew` | Daily 02:00 IST | Renew Gmail watches |
| `gmail.backfill` | Admin action | Import historic mail per mailbox |
| `wa.ingest` | Webhook | Store message, fetch media, link, enqueue triage |
| `wa.import` | Upload | Parse chat export (Route B) |
| `triage.classify` | After ingest | Claude classification, store suggestion, notify PM/TL |
| `cycle.generate` | Daily 00:30 IST | Create monthly cycle tasks for projects whose `cycleDay` is today |
| `tasks.unlock` | Hourly | Release dependent tasks after `unlockAfterDays` |
| `renewal.alerts` | Daily 09:00 IST | 30-day and 7-day alerts to PM and Accounts |
| `report.reminders` | Daily 09:00 IST | Weekly and monthly client reports: the day before, on the day, and the day after if not marked sent, to the PM and the project's team |
| `health.evaluate` | Hourly | SLA breach, waiting-on-client over 5 working days, overdue count over 3 → AT_RISK |
| `sla.response` (P1) | Every 15 min | Flag inbound messages with no reply or action after 4 working hours |
| `grants.expire` | Hourly | Revoke expired credential grants |
| `leave.impact` | On leave create | Find tasks due during leave, notify TL and PMs. As built: the API runs it inline after each leave create, change or delete; the worker job reruns it (`pnpm jobs:run leave.impact <leaveId>`) |
| `digest.email` | Daily 18:30 IST | Per-user notification digest |
| `due.reminders` | Daily 08:30 IST | Tasks due today and overdue, one alert per assignee (added in Phase 1F) |
| `notify.push` | Every minute | Push for alerts not yet pushed (added in Phase 1F) |
| `search.reindex` | On write + nightly | Refresh `tsvector` columns |

All jobs are idempotent (keyed by external id or by `projectId + cycleMonth`), retried with exponential backoff, and land in a dead-letter queue visible on the Admin page.

As built (Phase 1F), in the worker:
- `digest.email` daily at 18:30 IST: one email per person listing unread, not yet emailed alerts from the last 7 days in categories they get by email. Every pending alert is then marked emailed, so a digest never repeats. `MAIL_MODE=file` writes `.eml` and `.json` files to `LOCAL_MAIL_DIR`; `smtp` sends through `SMTP_URL` (production refuses `file`).
- `due.reminders` daily at 08:30 IST: one `DUE` alert per assignee per day ("2 tasks due today, 1 overdue").
- `notify.push` every minute: catch-up push for alerts not yet pushed (the worker's own, and any the API could not send). The API pushes the alerts it writes straight away.
- Push uses VAPID (`PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`). Without the keys, and in tests, a fake sender records what it would send. Push carries the alert's title, body and link only, all written masked.

As built (ranking dashboard, PRD 6.4): `rankings.sync` every 30 minutes in the worker copies finished SERP Console runs into `RankingCheck` and `RankingKeyword`, keyed by SERP Console's run id, and matches each run to a client by website domain (unmatched runs are counted and skipped). `SERP_CONSOLE_MODE=fake` (default) returns invented runs for Demo Co; `live` calls `GET {SERP_CONSOLE_URL}/api/ops-hub/ranking-runs?since=` with `Authorization: Bearer {SERP_CONSOLE_TOKEN}`, which SERP Console serves when `OPS_HUB_FEED_TOKEN` (the same value) is set there. The feed page is validated with `SerpConsoleFeed` and each run with `SerpConsoleRun` before it is stored: a run that fails is skipped and named by id in the job result, and a rank below 100 is stored as not in the top 100. The first copy and the 3 am one read the whole history; a full copy that stops partway starts again from the beginning on the next run (`ImportLink` `serp-console` / `full-copy` marks a finished one). API: `GET /rankings`, `GET /rankings/overview`, `GET /rankings/runs`, `GET /rankings/runs/:checkId` and `GET /rankings/:clientId` (`rankings.read`; reports: `GET /rankings/reports`, `POST /rankings/runs/:checkId/report`, `GET|PATCH /rankings/reports/:id`, `GET /rankings/reports/:id/attachment` and `POST /rankings/reports/:id/send` need `rankings.report`, same people; the send goes through `SendService.deliver`, so inbox send rules apply, and a `DRAFT` to `SENDING` claim stops double sends. Table `RankingReport` keeps contact ids only. Run slots: `GET /rankings/slots` (`rankings.read`), `GET /rankings/slots/options`, `GET /rankings/slots/clashes`, `POST /rankings/slots` and `DELETE /rankings/slots/:id` (`rankings.book`, same people), table `RankingSlot`; the worker job `rankings.slots` runs every minute, sends one `RANKING_SLOT_OPEN` notification per person per occurrence and moves repeating slots on. Client management: `GET /rankings/manage` (`rankings.read`) and `PUT /rankings/manage/:clientId` (`rankings.manage`, same people), table `RankingClientSetting` (unique per client and department, contact ids only). Scopes for both actions: Admin and PM `ALL`, Team Leader and Member `SEO_TEAMS`). New run: `GET /rankings/queue` and `GET /rankings/queue/:id` (`rankings.read`), `POST /rankings/queue` (multipart `file` plus `clientId` and `department`), `DELETE /rankings/queue/:id` (runs with no results only, 409 while being checked) and `POST /rankings/slots/:id/start` (Start all) need `rankings.run` (same people and scopes). Tables `RankingRun` and `RankingRunRow`; the keyword Excel is read with fflate (`readKeywordExcel` in packages/integrations, at most 2000 keywords). The worker job `rankings.run` runs every minute: it claims the oldest queued run (one at a time across both teams), checks up to 40 keywords per tick with DataForSEO Live Regular SERP (desktop, depth 100, no `target`; matching ported from SERP Console in `packages/integrations/src/dataforseo/rank-check.ts`), gives a keyword up to three tries, and when none is left writes a `RankingCheck` (`externalId` `ops-run:<id>`) with previous and baseline positions and sends one `RANKING_RUN_DONE` notification. `DATAFORSEO_MODE=fake` (default) answers from the keyword; `live` needs `DATAFORSEO_LOGIN` and `DATAFORSEO_PASSWORD`. Stored errors are DataForSEO's status text only. Upload previous ranking: `POST /rankings/manage/:clientId/baseline` (multipart `file` plus `department`) and `DELETE /rankings/manage/:clientId/baseline/:baselineId` (`rankings.manage`); tables `RankingBaseline` and `RankingBaselineRow` (keywords stored trimmed, lower case, single spaces); `readBaselineExcel` finds the Keyword column and date headers in the first 20 rows and reads the newest date. Report attachments: `POST /rankings/reports/:id/files` (multipart `file`, PDF or `.xlsx` by first bytes, at most 5 per report), `GET /rankings/reports/:id/files/:fileId` (`?inline=1` shows a PDF inline), `GET /rankings/reports/:id/files/:fileId/preview` and `GET /rankings/reports/:id/attachment/preview` (an Excel as a table, first 500 rows and 30 columns of up to 10 sheets), `DELETE /rankings/reports/:id/files/:fileId`, all `rankings.report`; table `RankingReportFile` (files in storage under `rankings/reports/<reportId>/`); `RankingReport.attachRanking` false sends only the added files. Consolidated report: `RankingClientSetting.consolidated` (set by `PUT /rankings/manage/:clientId` or `PATCH /rankings/reports/:id` with `consolidated`), table `RankingConsolidated` (one per client and department: the last consolidated Excel in storage, its newest date, column and keyword counts, `UPLOADED` or `SENT`); `GET /rankings/reports/:id/consolidated` and `POST /rankings/reports/:id/consolidated` (multipart `file`) need `rankings.report`. The build is ported from SERP Console (`apps/api/src/rankings/consolidated-xlsx.ts`, ExcelJS 4.4.0, the same library SERP Console uses, because fflate cannot rewrite a styled workbook): the new column goes before the first date column, merges stretch over it, shared formulas become each cell's own, and conditional formats ExcelJS cannot write are dropped. After a send the built file replaces the history. Status tab: `GET /rankings/status` (`rankings.status`, Admin only) reads `DATAFORSEO_MODE` and `SERP_CONSOLE_MODE` from the API env (modes only, no logins) and counts `RankingCheck` and `RankingRun` rows; no secrets or contact data. `finishRankingRun` uses the newest uploaded baseline (by date, then upload) for `baselinePosition` and `baselineOn`, else the client's first run. Rank source (23 Dec 2026): `RANK_PROVIDER` is `serper`, `dataforseo` or `fake`, set on the api (which only shows it and refuses runs) and the worker; without it `DATAFORSEO_MODE` decides. Serper needs `SERPER_API_KEY` on the worker and is asked by country and language, up to 10 pages (one credit each), 4 keywords at a time. In production `fake` is off for runs (`422 INVALID_STATE`) and for the SERP Console feed. The feed is paged (`page`, `nextPage`), carries `clientName` for matching when no website fits, and is read in full on the first sync and at 03:00 IST each night, otherwise from two days before the last sync; runs made in Ops Hub do not count as a sync. The Status API returns `rankProvider` and `canRun` in place of `dataForSeoMode`. Run and report buttons (29 Dec 2026): `POST /rankings/queue` now saves a run as `UPLOADED`; `POST /rankings/queue/check` (multipart `file`) reads a file and saves nothing. `POST /rankings/queue/:id/start` (`urgent`, `reason`), `/urgent` (`reason`), `/cancel` and `/rerun-failed` need `rankings.run`, as does `DELETE /rankings/runs/:checkId`, which also deletes the report and writes `RankingDeletedRun` so the sync skips that run. `GET /rankings/queue/line` (`rankings.read`) is the shared line: rows of a team outside the viewer's scope carry no run id and no client name. The worker takes `urgent` runs first, then by `queuedAt`, and stops between keywords when a run is `CANCELLED`. `GET /rankings/runs/:checkId/excel` (`rankings.read`) and `POST /rankings/runs/:checkId/verified` (multipart `file`, `resend`; `rankings.report`): rows are matched by keyword and location, all or none; `RankingCheck.editedAt` keeps the sync from writing over corrected ranks. `409 ALREADY_SENT` and `409 SAME_SUBJECT` mean ask the user, then send again with `resend` or `sameSubject`. `POST /rankings/reports/:id/regenerate`, `/reject`, `/reopen` and `/sent-manually` (multipart `file`, `sentOn`), and `PATCH /rankings/reports/:id` with `compareWith`, need `rankings.report`. `POST /rankings/manage/bulk` (`rankings.manage`) sets the report type or tracking of up to 500 clients, all or none. Deletes, verified uploads and manual sends are in the audit log. Same comparison (30 Dec 2026): the feed also gives, per run, `comparedOn` (the day of the baseline SERP Console's own Download Excel uses: the report's pinned one, else `selectPreviousBaseline`), `clientReportOn` (the day the ranks became the client's baseline, null for a run nobody sent) and `sourceFilename`, and per keyword `previousListed`, `fullUrl`, `targetUrl`, `locationName`, `seDomain` and `languageName`, in the file's order. They are stored on `RankingCheck` and `RankingKeyword` (`rowNumber` keeps the order). The fields are optional, so an older SERP Console still syncs. `rankingComparison` (packages/db) picks a run's comparison from checks with `clientReportOn` or a report sent from Ops Hub, and from `RankingBaseline` rows dated before the run, newest first, taking the first that holds 60% of the run's keywords; `comparedOn` keeps its day, and the report's `periodStart` follows it. The sharp drop check still uses the client's last run, sent or not. A corrected check (`editedAt`) keeps its ranks and comparison and only gets missing file columns. The migration removes the `full-copy` marker so the next sync reads the whole history again. Deploy SERP Console first, or that copy brings no new details until 3 am.

As built (Content Tracker, PRD 1.5): table `ContentItem` (month `YYYY-MM`, section, client, kind, qty, done, words, writer, asked by, due date, `steps` JSON of tick times for written, images, approval, uploaded and completed; pages only use completed, set when done reaches qty, hold, note, link, sort). Routes, all `content.tracker`: `GET /content?month=`, `GET /content/export?month=` (Excel, same field rules as the page), `POST /content` (a blog with qty n makes n rows), `PATCH /content/:id`, `POST /content/:id/step`, `POST /content/:id/plus`, `DELETE /content/:id`, `POST /content/copy-month` (409 if the target month has rows). `POST /content/import` (`content.import`, Admin only; multipart `file` = Loop's Content Tracker xlsx, `dryRun`, optional `month` else read from the file): clients matched by company name (case and punctuation ignored, then without a trailing bracket note), people by full name or a unique first name; idempotent by counting rows already in the month per section, client and kind; clients not found are created (`companyName` only, `pmId` = the importer, `market` guessed from the name, tag `loop-import`, `PAUSED` when they only appear under Stopped) unless another file in the same Admin > Import adds them first; "All Clients" lines are skipped; returns `ContentImportView` (unmatched and new client names and problems are `CLIENT_DIRECTORY`). Scopes: Admin `ALL`; Team Leader and Member `SEO_TEAMS`; anyone with `content.tracker` in `User.extraAccess` gets `ALL`. `User.extraAccess` (Admin sets it with `PATCH /users/:id`, audit `ACCESS_CHANGE`) may only hold actions listed in `EXTRA_ACCESS` (packages/shared); `scopesFor` adds `ALL` for those. The comment is `MASKED_TEXT` below Admin and PM; client name and doc link follow the client directory.

As built (Social Media Tracker, PRD 1.5, 17 Dec 2026): table `SocialPost` (month `YYYY-MM`, client, title, kind, `step` enum `SocialStep`, `stepAt`, designer, reviewer, due date, post date, link, note, `history` JSON of moves `{from, to, at, byId, note}`) and `SocialReport` (client + month unique, sent at, sent by). Moves follow `SOCIAL_MOVES` (packages/shared): one step forward, or the one send-back allowed from that step with a required note; anything else is `422`, and a move guarded on the step it was read in answers `409` if someone else moved it first. Routes, all `social.tracker`: `GET /social?month=` (that month's posts plus earlier months' posts not yet `POSTED`, the reports, clients and people), `POST /social`, `PATCH /social/:id`, `POST /social/:id/move { to, note? }`, `DELETE /social/:id`, `POST /social/report { clientId, month, sent }`. Scopes: Admin `ALL`; PM `OWN_CLIENTS` (posts, clients and reports filtered by `client.pmId` in the query); Team Leader and Member `SOCIAL_TEAM` (every client, dropped unless one of their teams is Social Media); `social.tracker` is in `EXTRA_ACCESS`, so Admin can give it to anyone (`ALL`). Note and each history note are `MASKED_TEXT`; client name, title and link follow the client directory.

As built (Phase 1D): the inbox jobs run in the API process (`apps/api/src/jobs`), because they need the PII key and file storage: `gmail.sync`, `gmail.poll` every 5 minutes, `gmail.watch.renew`, `gmail.backfill`, `wa.ingest` and `triage.classify`. They run on BullMQ queue `opshub-inbox`, with retries and the dead-letter queue, when Redis is reachable. Without Redis (local machines, tests) they run in-process straight away, and there is no schedule; use Admin > Mailboxes > Sync now. `search.reindex` runs in the worker, nightly at 03:00 IST.

---

As built (HR Recruitment, PRD 8): `recruit.reminders` Monday to Saturday 09:30 IST in the worker tells each HR person how many reminders are overdue or due today (their own, and those nobody owns), once a day, counts only.

## 9. Core business rules

### 9.1 Capacity

```
available(user, week) = weeklyCapacityH
                        - sum(leave days in week x dailyHours)       // half day = 0.5
                        - holidays(location, week) x dailyHours
dailyHours = weeklyCapacityH / working days per week (default 5, Mon to Fri) [Decision]
assigned(user, week)  = sum(estimateH of open tasks with plannedDate or dueDate in week)
utilisation           = assigned / available
```

Over 100% shows red and triggers a warning on assign. Tasks without an estimate count as 0 and are listed as "unestimated" on the planner.

As built (Phase 1C), in `packages/shared/src/capacity.ts`:
- Weeks are ISO weeks (`2026-W46`), Monday to Sunday, in IST. The planner shows all seven days; Sunday has no hours.
- A task counts on its `plannedDate` if set, otherwise on its `dueDate`. Open statuses only.
- A day lost to both leave and a holiday counts once. Half days are single-day leave.
- Holidays apply by `User.location`.
- `utilisation` is null when no hours are available but work is assigned; that counts as over capacity.
- Over capacity, and placing work on someone's full-day leave, produce warnings, never blocks.

### 9.2 Stage moves

- A move writes `ActivityLog` and resets `stageEnteredAt`.
- Moving forward checks the stage's entry checklist; incomplete items warn but do not block (PM override is logged).
- `STOPPED` requires `stopReason`. `ON_HOLD` and `WAITING_ON_CLIENT` pause SLA timers.
- A stage can itself be on hold or stopped (SEO's "Pending or On Hold" and "Stop Work"). `move-stage` into one needs `holdReason` or `stopReason` (+ `stopNote`), else `400`. `PATCH /projects/:id { statusType: ON_HOLD }` and `POST /stop` move the card into that pipeline's hold or stop stage when it has one; resuming from the hold stage moves it back to the stage it came from (from the last `STAGE_MOVED` log), else the first stage. Each move is logged.
- **Phases (PRD 1.1, Dec 2026).** `Task.stageId` and `Attachment.stageId` (nullable, `ON DELETE SET NULL`) record the phase. Template tasks get their template's `stage` by name; any other insert without one gets the project's current stage from a database trigger (a file on a task takes the task's). `POST /projects/:id/attachments` takes an optional `stageId` form field (must be a stage of the project's pipeline) and needs `task.update` in scope, so Admin, any PM, the Team Leader of the project's team and assigned Team Members can add files. Migration `20261217100000_seo_phases` back-fills phases from `STAGE_MOVED` history, adds SEO and Advanced SEO pipeline v2 with the ClickUp boxes and moves projects, tasks, files and checklist rows to the new stages by name. DTO fields: `project.clientWebsite`, `task.stageId`, `attachment.stageId`.

### 9.3 Hand-off

`POST /projects/:id/handoff { toDepartment, packageId }` creates the new project with `parentProjectId`, copies attachments by reference, links communications, notifies the receiving TL. Onboarding hand-off can create several projects in one call.

### 9.4 Billing

```mermaid
stateDiagram-v2
    [*] --> REQUESTED: PM or Pre-Sales raises (manual, billable task, renewal)
    REQUESTED --> AWAITING_APPROVAL: Accounts uploads invoice PDF
    AWAITING_APPROVAL --> REQUESTED: whoever asked sends it back
    AWAITING_APPROVAL --> INVOICED: whoever asked approves (emailed)
    AWAITING_APPROVAL --> CANCELLED: Accounts
    REQUESTED --> INVOICED: Accounts adds invoice no. (no email)
    INVOICED --> PAID: Accounts marks paid
    REQUESTED --> CANCELLED: PM or Accounts
    INVOICED --> CANCELLED: Accounts (credit note)
```

A task with `billableConfirmed = true` cannot move to `DONE` unless a `BillingRequest` lists its id.

As built (Phase 1E):
- **Endpoints.**
  - `POST /tasks/:id/flag-billable` (anyone who can see the task) and `POST /tasks/:id/confirm-billable` (`CONFIRM` or `REJECT`, the client's PM).
  - `GET/POST /billing-requests`, `GET /billing-requests/:id` (with linked tasks, messages, the billing contact and what the viewer may do), `PATCH /billing-requests/:id`, `POST /billing-requests/:id/messages`.
  - `GET /renewals?within=30`, and `POST /projects/:id/renewal` (`RENEW` with new end date and amount, or `CLOSE`).
- **Actions.**
  - `billing.read`: Admin all; PM own clients; Accounts BILLING (every request).
  - `billing.create`: Admin; PM own clients.
  - `billing.update`: Admin; PM own clients; Accounts.
  - `renewal.read`: Admin; PM own clients; Accounts every retainer and AMC.
- **Transitions.**
  - Requested to Invoiced (invoice number required, invoice date defaults to today) to Paid; Accounts or Admin.
  - Requested to Cancelled by the PM, with a reason.
  - Requested or Invoiced to Cancelled by Accounts (a credit note once invoiced).
  - Anything else answers `422 INVALID_TRANSITION`. Closing a confirmed billable task that no live request lists answers `422 BILLING_REQUEST_REQUIRED`.
- **Schema** (migration `phase_1e_billing`):
  - `BillingRequest` gains relations to `Client` and `Project`, `cancelledAt`, `cancelReason`, `updatedAt` and indexes.
  - Its `renewalKey` (project and term end) is unique, so a term is renewed once.
  - A new `BillingMessage` table holds request messages, scrubbed with `maskBody`.
- **Field policy.** `billingRequest.*` and `billingMessage.*` are full for Admin, the client's PM and Accounts, none for others; `billingRequest.amount` keeps its 5.3 row. No billing DTO has the project value.
- **Client timeline (PRD 1.1, migration `project_timeline`).** `Project.timelineDays` and `Project.timelinePlan` (JSON `[{stageId, days}]`), set with `PATCH /projects/:id` (`project.manage`, the client's PM or Admin; plan stages must belong to the project's pipeline, and a plan sets `timelineDays` to its total; `timelinePlan: null` goes back to spreading the length). `GET /projects/:id` returns `timeline` built by `buildTimeline` in packages/shared: setup stages in order (not DONE, STOPPED, ON_HOLD or CYCLE), days from the plan or the length spread by `slaDays` (largest remainder, at least 1 day each), from `startDate` (else `createdAt`), with weeks of 7 days, the current stage and `late`. Fields `project.timeline`, `project.timelineDays`, `project.timelinePlan` are `CLIENT_DIRECTORY`. The order of `timelinePlan` is the order of work (28 Dec 2026): `buildTimeline` lays stages out in plan order, stages missing from the plan follow in pipeline order, and DONE, CURRENT and NEXT follow that same order (stages before the current one are DONE). A stage listed twice is a 400.
- **Invoice approval (PRD 4.4, migration `invoice_approval`).**
  - Status `AWAITING_APPROVAL`; columns `invoiceFileKey`, `invoiceFileName`, `invoiceUploadedById`, `invoiceUploadedAt`, `approvedById`, `approvedAt`, `sentAt`, `communicationId` (additive).
  - `GET /billing-requests/options` (`billing.create`): active clients with their projects (Pre-Sales every active client, PM their own).
  - `POST /billing-requests/:id/invoice` (`billing.update`, Accounts or Admin; multipart `file` plus `invoiceNo`, `invoicedAt`, `invoiceType` only for older requests with none; column `invoiceType` from migration `invoice_type` is set when the request is created, `POST /billing-requests` taking `invoiceType` PROFORMA or TAX, default TAX; an upload naming the other type is refused): the file must start with `%PDF-`; stored under `billing/<id>/`; the requester is notified. A corrected PDF may replace it while waiting.
  - `GET /billing-requests/:id/invoice` (`billing.read`, same row scope): the PDF.
  - `POST /billing-requests/:id/approve` and `POST /billing-requests/:id/changes` (`billing.read`; only `raisedById` or Admin): approve claims the row (`approvedAt` null to set) and moves it to `APPROVED` (new `BillingStatus`, migration `invoice_details`); nothing is emailed (22 Dec 2026, PRD 4.4 Sending); Accounts is notified. Changes moves it back to Requested and posts the note on the thread.
  - `POST /billing-requests/:id/sent` (`billing.update`; processor only): `APPROVED` to `INVOICED`, sets `sentAt`, notifies the client's PM and whoever asked. Accounts sends from Gmail: the web app links `https://mail.google.com/mail/u/0/#search/<billing email>` (the address stays after `#`, so it is not sent to Google's server in the request) and builds the email text with `invoiceEmail()` in `@opshub/shared`.
  - Processor (upload, process, send) is `ACCOUNTS`, or `ADMIN` on a request Admin did not raise (22 Dec 2026), so whoever asked always waits for Accounts.
  - `GET /billing-requests/:id/invoice?inline=1` serves the PDF for the on-page preview (`Content-Disposition: inline` on S3).
  - `invoiceDetails` on `GET /billing-requests/:id` (`InvoiceDetailsDto`): company, `billingAddress` and `taxId` (rule as `client.taxId`: Admin, own PM or requester, Accounts), market, website, sales person, package, `packageDetails`, `duration`, `paymentTerms` (`Project.billingCycle`, now readable by Accounts here because it is printed on the invoice; `project.billingCycle` itself stays PM only). New columns: `Client.billingAddressEnc` (pii key, AAD `client:<id>`, in the rewrap list), `Project.packageDetails`, `Project.duration` (MONTHLY, THREE_MONTHS, SIX_MONTHS, TWELVE_MONTHS). `GET /billing-requests/options` adds each service's `value` and `currency` only for Admin and the client's own PM, to pre-fill the amount.
  - Scope `SALES_TEAM`: Team Leader and Member on the Pre-Sales team get `billing.read` and `billing.create`, dropped on any other team. `billingWhere` gives them rows they raised; PMs also see rows they raised.
  - Field policy: `RecordContext.requestedById`; whoever raised a request is treated as the client's PM for that request only, so they see its amount and invoice fields.
- **WhatsApp off (21 Dec 2026).** `WHATSAPP_MODE=off` is allowed in production so the site can go live before Meta approves the number (`fake` still is not). While off, `POST /webhooks/whatsapp` refuses every call before verifying (there is no app secret, and an empty-key HMAC is forgeable), the verify challenge fails, `requireConnected` refuses WhatsApp sends everywhere, and `GET /inbox/settings` reports `whatsappMode: off`.
- **AI off (23 Dec 2026).** `AI_MODE=off` is allowed in production so the site can go live before there is an Anthropic key (`fake` still is not). While off, `triage.classify` skips every message, so nothing is sent to Anthropic; messages stay `NEW` and a person triages them by hand (PRD 2.4 still applies: a human confirms every task). `GET /inbox/settings` reports `aiMode: off`, and the triage card asks the person to choose instead of waiting for a suggestion. To turn it on, set `ANTHROPIC_API_KEY` and `AI_MODE=live`; messages that arrived while off are not classified afterwards.
- **Password sign-in (21 Dec 2026).** `AUTH_MODE=password`: `POST /auth/password/login` (public) and `POST /auth/password/change` (any signed-in user; signs out the person's other sessions). Passwords are stored only as scrypt hashes (`User.passwordHash`, node:crypto, N=16384). Wrong email, wrong password and no password yet get one reply (`BAD_LOGIN`), with the same hashing time. Five wrong passwords in a row lock sign-in for 15 minutes (`failedLogins`, `lockedUntil`); `LOGIN_FAILED` is audit logged. The Admin makes a starting password with `POST /users/:id/password` (`user.manage` ALL, not for themself or a deactivated person): shown once, audit `PASSWORD_RESET` without the value, signs the person out everywhere and sets `mustChangePassword`. Until it is changed the access guard refuses every `@Requires` route with 403 `PASSWORD_CHANGE_REQUIRED` and the web app opens `/change-password`. `user.passwordState` (none, starting, set) is in the user DTO; the hash never is. Minimum length 10. Production allows `password` and `google`, never `dev`.
- **Production first start (21 Dec 2026).** `apps/api/scripts/start.sh` runs `dist/seed/first-start.js` when `APP_ENV=production`. On an empty database (no users) it calls `seedFirstStart` in `@opshub/db`: teams (`seedTeams`), default pipelines and packages (`seedCatalog`), holidays (`seedHolidays`) and one ADMIN from `FIRST_ADMIN_EMAIL` and `FIRST_ADMIN_NAME`; with `AUTH_MODE=google` the email must be on `GOOGLE_ALLOWED_DOMAINS`, with `AUTH_MODE=password` `FIRST_ADMIN_PASSWORD` (10+ characters) becomes a starting password that must be changed at first sign-in. A missing or wrong setting stops the deploy with the variable named, never its value. With any user present it does nothing. No demo data. Setup steps: `docs/07_Production_Setup_Checklist.md`.
- **Social Media planning (migration `social_planning`).** `SocialPost.clientRequest` (masked with `maskBody`), `clientRequestAt`, `clientRequestById`; `User.socialRemindHour` (IST hour, null = off, default 10) and `socialRemindDays` (0 to 3, default 1). `socialWindow(month)` and `socialFlags(post, today)` in `@opshub/shared` give the 15th-to-month-end window, Late, Schedule today and Not scheduled yet: late. `POST /social` defaults `dueDate` to the window's last day. `GET/PUT /social/reminder` `{ hour, days }` (`social.tracker`). Worker job `social.reminders` hourly (`sendSocialReminders` in `@opshub/db`), one `SOCIAL_DUE` notification per person per day (dedupe `social:<user>:<day>`). Client requests notify kind `SOCIAL_CLIENT_REQUEST`. Fields `social.clientRequest` MASKED_TEXT, `social.clientRequestAt` and `socialReminder.*` PUBLIC.
- **Design Tracker (migration `design_requests`, 23 Dec 2026).** `SocialPost.designRequest` (boolean, default false) and `SocialKind` values `AD_CREATIVE` and `BANNER`. `POST /social { designRequest: true }` needs `dueDate` (`400` without) and starts at `DESIGN`. `designColumn(post)` in `@opshub/shared` maps a post to the designer's board: Content approved (in Design, not sent back), Changes (sent back to Design), Sent to the reviewer (Internal review and later); `null` before Design, so those posts are not shown. Page `/design` reads `GET /social?month=` (same `social.tracker` access and scopes, no new route). `POST /social/:id/move` now notifies kind `SOCIAL_HANDOVER` (category ASSIGNMENT) to the post's designer or reviewer only, never the mover: to Design (new content, or changes with the note), to Internal review (design ready, changes done, or client asked for changes), to Creative approval (designer), to Approved (both). A new design request notifies the designer. Notes go through `maskBody` in `notify()`. `social.reminders` also lists, for the designer and the reviewer, posts in Design or Internal review sitting there since before yesterday whatever the due date (waiting on you, or with the other one). Monthly reports, client post counts and the unplanned-clients reminder skip design requests. Field `social.designRequest` PUBLIC.
- **Social post files (migration `social_attachments`, 23 Dec 2026).** Table `SocialAttachment` (post, storage key, file name, content type, size, uploader; deleted with its post). `POST /social/:id/files` (multipart `file`, `MAX_UPLOAD_MB`), `GET /social/files/:fileId` (download, presigned on S3), `DELETE /social/files/:fileId` (the uploader, or scope ALL or SOCIAL_TEAM), all `social.tracker` with the post's client scope in the query. A new file notifies kind `SOCIAL_HANDOVER`: the reviewer when the designer adds it, the designer when the reviewer does, both when anyone else does (dedupe `social-file:<id>`). Post field `files` (`social.files`, CLIENT_DIRECTORY): id, name, size, uploader, time.
- **NDA requests (migration `nda_requests`).** Table `NdaRequest` (client, contact, masked note, status REQUESTED, AWAITING_APPROVAL, SENT or CANCELLED, PDF key and name, uploader, change note, approver, sentAt, communicationId). Actions `nda.read` (Admin ALL, PM OWN_CLIENTS: their clients or their own requests; NDA makers ALL), `nda.request` (Admin ALL, PM OWN_CLIENTS), `nda.make` (Admin ALL, or Extra access `nda.make`, which also brings `nda.read` through `EXTRA_IMPLIES`). Routes: `GET /ndas` (`clientId`, `status`), `GET /ndas/:id`, `POST /clients/:id/ndas` `{ contactId, note? }` (contact of that client with an email), `POST /ndas/:id/file` (multipart PDF, checked by `%PDF-`), `GET /ndas/:id/file`, `POST /ndas/:id/approve` (whoever asked or Admin; claims first, emails through SendService to the contact id, rolls back on failure), `POST /ndas/:id/changes` `{ note }`, `POST /ndas/:id/cancel`. Notifications kind `NDA`, category ASSIGNMENT. Fields `nda.*` are `CLIENT_DIRECTORY`. Extra access `mis.read` gives `mis.read` at ALL (Whole MIS).
- **Quotations (migration `quotations`, PRD 4.6 Quotations).** `ClientStatus` gains `LEAD` (expand only). Tables `QuotePrice` (group, name, description, unit ONE_TIME or MONTHLY, `price` Decimal null until set, currency, `timeline` Json `[{ phase, weeks }]`, active, sortOrder; seeded by the migration with empty prices), `Quotation` (`number` serial, printed Q-0001; client, contact, status DRAFT, SENT, REPLIED, WON, LOST or CANCELLED, currency, masked notes, validUntil, gstPercent, subtotal, tax and total as Decimal, createdById, sentAt, sentById, communicationId, repliedAt, lastReminderAt, closedAt, lostReason) and `QuotationItem` (name, description, unit, price, timeline, priceId it started from). Actions `quote.read` and `quote.create` (Admin ALL, PM OWN_CLIENTS, TL and Member SALES_TEAM), `quote.prices` (Admin), `quote.followup` (Admin, or Extra access `quote.followup` "Gets quotation reminders", which also brings `quote.read` at ALL). Routes: `GET /quote-prices` (quote.read; makers see active rows), `POST /quote-prices`, `PATCH /quote-prices/:id` (quote.prices); `POST /leads` `{ companyName, website?, market, pmId, contact }` (quote.create; a PM only for themselves) makes a LEAD client and its contact; `GET /quotes` (`clientId`, `status`), `GET /quotes/:id`, `POST /quotes`, `PATCH /quotes/:id` (drafts), `GET /quotes/:id/pdf` (`?inline=1`), `POST /quotes/:id/send` (claims DRAFT to SENT first, emails the PDF through SendService to the contact id, rolls back on failure), `POST /quotes/:id/won` (client LEAD becomes ACTIVE), `POST /quotes/:id/lost` `{ reason }`, `POST /quotes/:id/cancel`. Totals are worked out on the server: subtotal of item prices, tax at gstPercent, rounded to 2 places. The PDF is made with `pdf-lib` (new dependency: pure JavaScript, no headless browser or native build, so it runs in the existing api image) and stored nowhere: it is rebuilt from the row each time. Scope in SQL: OWN_CLIENTS is `client.pmId` or `createdById`; SALES_TEAM sees every quotation (the sales team shares leads) but prices only on their own (fields `quote.subtotal`, `quote.tax`, `quote.total` and `quoteItem.price` are `PM_ONLY_VALUE`, with `requestedById` set to the maker). Replies: `storeCommunication` marks SENT quotations of the client REPLIED when an INBOUND message linked to that client arrives after sentAt; job `quote.followup` (daily 10:00 IST) does the same as a backstop for mail linked later, then notifies (kind `QUOTE`, category DUE, dedupe `quote:<id>:<day>`) the `quote.followup` holders, or Admins when nobody holds it, for SENT quotations whose last send or reminder is 3 or more days old, and sets lastReminderAt.
- **Accounts module (migration `accounts`, PRD 4.11, 29 Dec 2026).** Expand only. `BillingRequest.gst` and `accountsRemark`; tables `Payment` (billingRequestId, receivedOn, amount, tds, note, recordedById), `Expense` and `BankDebit` (`Expense.bankDebitId`, so one debit each). Requests already PAID get one payment of their amount in the migration. Sums are worked out, never stored (`apps/api/src/accounts/ledger.ts`): total = amount + gst, outstanding = total - paid - tds. Payment writes lock the request row (`FOR UPDATE`); reaching 0 sets PAID and `paidAt`; `PATCH /billing-requests/:id` with status PAID records the rest as one payment. Action `accounts.manage` (Admin ALL, Accounts BILLING); Admin cannot record on a request Admin raised, as for the rest of invoicing. Routes: `POST /billing-requests/:id/payments` `{ receivedOn, amount, tds, note, gst? }`, `DELETE /billing-requests/:id/payments/:paymentId`, `PATCH /billing-requests/:id/ledger` `{ gst, remark }`, `GET /accounts/outstanding` (`region`), `GET, POST /accounts/expenses` (`month`), `PUT, DELETE /accounts/expenses/:id`, `GET /accounts/reconcile` (`month`), `POST /accounts/debits`, `DELETE /accounts/debits/:id`, `PUT /accounts/debits/:id/match` `{ expenseIds, notExpense }`. Audit `PAYMENT_DELETED`, `EXPENSE_DELETED`, `BANK_DEBIT_DELETED`. `GET /billing-requests/:id` gains `ledger` (`BILLING_VIEW`; its remark, and all `outstanding.*`, `expense.*`, `bankDebit.*` fields, `ACCOUNTS_ONLY`) and `can` LEDGER.
- **Sales incentives (migration `incentives`, PRD 4.10, 29 Dec 2026).** Expand only. Tables `IncentiveRate` (department as key, percent) and `Incentive` (`billingRequestId` unique, user, percent copied when the request is made and null while no rate is set, paidOutAt, paidOutById). The amount is always worked out from the request (`amount * percent`, Decimal, 2 places); the state too: PAID_OUT, else READY when the request is PAID, else EXPECTED; cancelled requests are left out. `POST /billing-requests` with reason NEW_PACKAGE credits, in its transaction, the first of these in the Pre-Sales team: the contract's quotation maker, `client.salesOwnerId`, the raiser. Actions `incentive.read` (Admin ALL, Accounts BILLING, TL and Member SALES_TEAM: own rows only, in SQL), `incentive.manage` (Admin), `incentive.pay` (Admin, Accounts). Routes: `GET /incentive-rates`, `PUT /incentive-rates/:department` `{ percent }` (null removes; fills requests without a %), `PUT /billing-requests/:id/incentive` `{ userId, percent }` (null userId removes; 422 once paid out) (incentive.manage); `GET /incentives` (`state`, `userId`) with totals per person and currency; `POST /incentives/pay-out` `{ ids, paidOut }` (all or none). Audit `INCENTIVE_RATE_CHANGE`, `INCENTIVE_CHANGE`, `INCENTIVE_PAID_OUT`, `INCENTIVE_PAY_OUT_UNDONE`. `GET /billing-requests/:id` gains `incentive`, null unless the viewer is Admin, Accounts or that sales person. Fields `incentive.base`, `percent`, `amount`, `expected` and `ready` are `BILLING_VIEW` with the sales person as `requestedById` and no client PM passed; the rest `CLIENT_DIRECTORY`; `incentiveRate.*` PUBLIC (Admin only by route).
- **Contracts (migration `contracts`, PRD 4.9, 29 Dec 2026).** Expand only. Table `Contract` (`number` serial, printed C-0001; `quotationId` unique, client, contact, status DRAFT, SENT, SIGNED or CANCELLED, `startsOn`, `months`, `clauses` Json `[{ title, items }]` through maskBody, null while a draft follows the standard terms and fixed when sent; sentAt, sentById, `sentFileKey` with the exact PDF emailed, communicationId, signedOn, signedAt, `signedFileKey`, signedUploadedById, cancelledAt, masked cancelReason). Prices and scope stay on the won quotation, which cannot change. `BillingRequest.contractId` (nullable). `QuoteTemplate` row `qt_contract` holds the standard terms in `sections`. `POST /quotes/:id/won` makes the draft in the same transaction; `POST /quotes/:id/contract` makes it for older won quotations. Routes, all with the quotation's row scope in SQL (404 out of reach): `GET /contracts` (`clientId`, `status`), `GET /contracts/:id`, `GET /contracts/:id/pdf`, `GET /contracts/:id/signed` (quote.read); `PATCH /contracts/:id` (drafts), `POST /contracts/:id/send` (400 while a gap is left; claims DRAFT to SENT first, emails through SendService by contact id, rolls back on failure), `POST /contracts/:id/signed` (multipart PDF checked by `%PDF-`, and `signedOn`), `POST /contracts/:id/reopen`, `POST /contracts/:id/cancel` `{ reason }` (quote.create). Prices, PDFs and actions: Admin, the client's PM, whoever made the quotation. `POST /billing-requests` takes `contractId`: a signed contract of the same client, by one of those people. Notification kind `CONTRACT`, category ASSIGNMENT. Fields `contract.*` are `CLIENT_DIRECTORY`; subtotal, tax and total `PM_ONLY_VALUE`.
- **Signing a contract online (migration `contract_signing`, PRD 4.9, 30 Dec 2026).** The approved exception to "clients never log in": three `@Public()` routes and one page, for one contract, with no session. Expand only: `Contract.signTokenHash` (unique), `signLinkExpiresAt`, `signedOnline`. `POST /contracts/:id/send` also makes a random 32-byte secret, stores only its SHA-256 and emails `APP_URL/sign#<secret>`; the part after `#` never reaches a server log or a referrer, and the page sends it in the body. `POST /contracts/:id/link` (quote.create, sent contracts) emails a new one; a failed email puts the old hash back. Reopen, cancel and upload clear it. Public routes: `POST /sign/contract` `{ token }`, `POST /sign/pdf` `{ token }` (sent file, or the signed copy once signed), `POST /sign` `{ token, name, jobTitle?, agree: true, strokes }` (points in a 600 x 200 box, or null for the typed name). Wrong, expired, replaced and cancelled secrets all get the same 404. Signing claims SENT to SIGNED with the hash and sent file in the `WHERE`, so it happens once; later calls return the signed contract. The signed file is the sent PDF plus one page, made by `signContractPdf`, with the SHA-256 of the sent file. The signer's name is only in that PDF. `maskBody` replaces signing links with `[signing link hidden]`, and a forwarded email drops them. Fields `signing.*` are `PUBLIC` and hold number, company, services, signed, signedOn and linkExpiresAt only. No IP address is kept.
- **Sales levels (migration `sales_levels`, PRD 4.8, 29 Dec 2026).** Expand only: enum `SalesLevel` (EXECUTIVE, TEAM_LEAD, MANAGEMENT), `User.salesLevel` and `User.salesLeadId` (self relation), both nullable; null level means TEAM_LEAD for the leader of a Pre-Sales team, else EXECUTIVE. Narrows `SALES_TEAM` for `quote.read` and `quote.create` only: `SalesTeamService.reachOf` answers all, or the user ids whose rows are in reach, and QuotesService puts them in the SQL (`createdById` or `client.salesOwnerId`; leads with no sales owner go to TEAM_LEAD and MANAGEMENT; out of reach is 404). This replaces "SALES_TEAM sees every quotation" above. Routes: `GET /sales-team`, `PATCH /sales-team/:id` `{ level, leadId? }` (user.manage ALL; audit `SALES_LEVEL_CHANGE`; people who report to someone who stops being a Team Leader report to nobody). Fields `salesPerson.*` are PUBLIC staff data.
- **Quotation templates (migration `quote_templates`, PRD 4.6, 29 Dec 2026).** Expand only. Table `QuoteTemplate` (name, and Json `plans` string[], `rows` `[{ label, values }]` with one value per plan, `sections` `[{ title, items }]`, `clientNeeds`, `terms`, active, sortOrder), seeded by the migration; row `qt_common` holds the terms on every quotation. `QuotePrice` gains `templateId` and `plan`; `QuotationItem.scope` Json is the wording copied from the template for that plan (`scopeFromTemplate` in shared: No rows left out, Yes prints the label alone), then edited on its own and stored through maskBody; `Quotation.terms` Json keeps the common terms as sent (drafts read the current ones, quotations sent before this keep the old wording). Routes: `GET /quote-templates` (quote.read; makers see active rows), `POST /quote-templates`, `PATCH /quote-templates/:id` (quote.prices, whole template). A plan used by the price list cannot be removed. `POST /quotes/:id/send` answers 400 while any square-bracket gap is left. Fields `quoteTemplate.*`, `quotePrice.templateId` and `quotePrice.plan` are PUBLIC (own wording, routes limited); `quoteItem.scope` is `CLIENT_DIRECTORY` and carries no prices.
- **Add-on requests (migration `add_on_requests`, PRD 4.7, 28 Dec 2026).** Table `AddOnRequest` (projectId, item, quantity, masked reason, status OPEN, QUOTED, WON or DECLINED, requestedById, quotationId unique and nullable, masked closeNote, closedById, closedAt). New table only. Actions `addon.request` (Admin ALL, PM OWN_CLIENTS, TL OWN_TEAM, Member ASSIGNED; scoped through `projectWhere`) and `addon.handle` (Admin, and Extra access `quote.followup`, which now also brings `addon.handle` at ALL). Routes: `GET` and `POST /projects/:id/add-ons` `{ item, quantity, reason }` (addon.request; 404 outside scope); `GET /add-ons` (`status`, default open and quoted), `GET /add-ons/:id`, `POST /add-ons/:id/decline` `{ note? }` (addon.handle). `POST /quotes` takes `addOnRequestId`: checked (open, same client) and linked to QUOTED in the same transaction. `won` sets the request WON, `lost` sets DECLINED with the masked reason, `cancel` puts it back to OPEN without a quotation. Notifications kind `ADD_ON` (category BILLING): to the `quote.followup` holders (or Admins) on a new request, dedupe `add-on:<id>`; to the person who asked on decline, won or lost, dedupe `add-on-result:<id>`. Fields `addOn.*` are `CLIENT_DIRECTORY`.
- **Client report reminders (migration `report_reminders`).** `Project.reportFrequency` (WEEKLY or MONTHLY), `reportDay` (1-7 Monday first, or 1-31; short months use their last day) and `reportSentFor` (due date last marked sent), set with `PATCH /projects/:id` (`project.manage`). `POST /projects/:id/report-sent` (`task.update` in scope, body `{ due }`) marks a report sent (activity `REPORT_SENT`). `GET /projects/:id` returns `report` = `reportStatus()` from packages/shared (next unsent due date, days left, a missed one). `report.reminders` (packages/db, 09:00 IST) notifies the client's PM plus the project's team (its leader and members; with no team, every team of the department, so an SEO client reaches the SEO team and an Advanced SEO client the Advanced SEO team): kind `REPORT_DUE`, category DUE, keyed per person, project, due date and step (before, today, missed).
- **`renewal.alerts`** lives in `packages/db` and runs in the worker at 09:00 IST. It works on the term end (renewal date, else end date), alerts at 30 and 7 days with catch-up, and keys each alert per person, project, term and stage.

---

## 10. Search

- `tsvector` on `Communication(subject, bodyMasked)`, `Task(title, description)`, `Client(companyName, website)`.
- Filters: client, project, department, channel, date range, sender role, triage state.
- Results are scoped by the same scopes as section 5.2 in the SQL `WHERE`, not filtered after the fact.
- PRD target: find a 2023 email by client + keyword in under 10 s; engineering target p95 under 800 ms.

As built (Phase 1D):
- `GET /search` runs one SQL statement per result type. Date filters compare in UTC (`AT TIME ZONE 'UTC'`), because timestamp columns hold UTC without a zone and the database session may run in any time zone.
- For messages, the viewer's scope is rendered into the SQL (`communicationScopeSql`) next to `websearch_to_tsquery('english', q)`, and the hits are loaded again through the Prisma scope.
- Tasks match on title or description; clients on name or website. Each type is limited by the viewer's own scope for it.
- HR gets no result groups at all.

---

## 11. Testing

| Layer | Tool | Must cover |
| --- | --- | --- |
| Unit | Vitest | Policy functions, maskBody patterns per country, capacity maths, import parsers |
| API | Vitest + Supertest against a test Postgres | Every route x every role: allowed, denied, and field visibility |
| Masking contract | Snapshot suite | For each role, crawl every GET endpoint and websocket event in a seeded dataset; fail if any seeded client email, phone, credential or value string appears where policy says it should not |
| E2E | Playwright | PRD acceptance criteria (triage in 3 clicks, status update in 2 clicks, leave reflects in 1 minute) |
| Load | k6 | Boards, inbox, search under 2 s at 1,000 clients, 50 users, 5 years of mail |

The masking contract suite is a required CI check. A PR that fails it cannot merge.

---

## 12. Observability and logging

- Every request and job carries a `requestId` / `jobId` traced with OpenTelemetry.
- Logs are JSON; PII-tagged fields are dropped by the logger, not redacted later.
- Alerts: job failure rate, dead-letter growth, Gmail watch expiry under 24 h, WhatsApp webhook signature failures, API p95 over 2 s, 5xx rate.

---

## 13. Non-functional targets (from PRD)

| Target | Value |
| --- | --- |
| Inbound message to inbox | under 60 s |
| Page load (boards, inbox, search) | under 2 s at stated scale |
| Uptime | 99.5% monthly, 9:00 to 21:00 IST, Mon to Sat |
| Session timeout | 12 h inactivity |
| Backups | daily, 30-day retention, quarterly restore test |
| Credential grant expiry | task close or 7 days |

---

## 14. Phase 1 build order

1. Foundations: monorepo, CI, auth (Google OIDC), users, roles, teams, audit log.
2. `packages/policy` + Policy Serializer + masking contract test harness (before any feature that returns client data).
3. Clients, contacts, credentials vault, projects, pipelines, packages, seed of the 9 department pipelines.
4. Tasks, boards, client 360, my tasks, hand-off, monthly cycle generator.
5. Leave, holidays, capacity, TL planner.
6. Gmail integration, inbox UI, send, search.
7. WhatsApp 1:1, Route B import, AI triage.
8. Billing requests, renewal alerts, Accounts workspace.
9. Internal chat, notifications, PWA push.
10. Dashboards.
11. ClickUp import (dry runs from step 3 onward; real run before parallel-run period).

---

## 15. Decisions flagged in this spec

| # | Decision | Default here |
| --- | --- | --- |
| 1 | Build vs configure | Custom build |
| 2 | Gmail backfill depth | Last 3 years |
| 3 | Working week for capacity | Mon to Fri, 5 days (changed from Mon to Sat by Vedika on 14 Dec 2026, to match Loop) |
| 4 | Billing currency | INR default, per-request currency field for AED, AUD, GBP, CAD, USD, SAR, NZD clients |
| 5 | AI provider and models | Claude, Haiku first with Sonnet fallback |
| 6 | WhatsApp provider | Meta direct unless a BSP is needed for Groups API access |
| 7 | Staff sign-in | Email and password set in Ops Hub (`AUTH_MODE=password`), because staff office email is Outlook; Admin gives starting passwords (Vedika, 21 Dec 2026) |
| 8 | Pod double bookings | Refused by a Postgres exclusion constraint (`btree_gist`), not only by the API (Vedika, 29 Dec 2026) |
