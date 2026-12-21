# Ops Hub - Production Setup Checklist (Railway)

Written 21 Dec 2026. Follow it top to bottom. Tick each box as you go. Staging stays as it is: it is the test site and never holds real client data. Production is a separate set of Railway services next to it, with its own database, keys and Google project.

Why this is needed: the ClickUp import, real client emails and WhatsApp only work on a site with `APP_ENV=production`. That setting makes the API refuse to start unless every item below is real (no fakes, no test login, no local keys).

---

## Before you start: two blockers

- [ ] **Blocker 1 - First Admin login (code, not built yet).** A new production database has no users, and Google sign-in only lets in people who already exist in Ops Hub. Production also starts without teams, pipelines, packages or holidays. Ops Hub needs a one-time "first start" step that creates these plus one Admin (Caahill). Ask Claude to build it before step 6.
- [ ] **Blocker 2 - WhatsApp must be live.** Production refuses `WHATSAPP_MODE=fake`. Getting the WhatsApp Cloud API approved by Meta can take days (business verification, phone number registration). Decide one of:
  - (a) finish the Meta setup (section 4) before go-live, or
  - (b) ask Claude to add `WHATSAPP_MODE=off` for production (WhatsApp hidden until it is ready). This changes the safety rules, so update the TechSpec in the same change.

## Decide first (5 minutes)

- [ ] Production web address, for example `ops.syspreedigital.com`. Used below as `<APP>`.
- [ ] Who has Google Workspace admin for syspreedigital.com (needed for sections 2 and 5).
- [ ] Who keeps the encryption keys (two Admins, in a shared password manager entry). Losing them makes all encrypted client data unreadable forever.

---

## 1. Railway: create the production services

In the same Railway project, create a new environment named `production` (or a new project). Add:

- [ ] **Postgres** (Railway template). Turn on backups.
- [ ] **Redis** (Railway template).
- [ ] **Bucket** (Railway storage bucket) for attachments, invoices and NDAs.
- [ ] **api** service from the GitHub repo, branch `main`, variable `RAILWAY_DOCKERFILE_PATH=apps/api/Dockerfile`. Memory at least 1 GB (the ClickUp file needs about 750 MB to read).
- [ ] **web** service from the same repo, `RAILWAY_DOCKERFILE_PATH=apps/web/Dockerfile`. Public domain `<APP>`.
- [ ] **worker** service from the same repo, `RAILWAY_DOCKERFILE_PATH=apps/worker/Dockerfile`. No public domain.
- [ ] Point DNS: a CNAME for `<APP>` to the domain Railway gives the web service.

Do not deploy yet. Set the variables in sections 2 to 6 first.

## 2. Google Cloud (sign-in and Gmail)

Use a new Google Cloud project, `opshub-prod`. Do not reuse the staging one.

- [ ] Enable **Gmail API** and **Pub/Sub API**.
- [ ] OAuth consent screen: **Internal** (SySpree Workspace only). Scopes: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/gmail.modify`.
- [ ] Create an OAuth client (type: Web) with these redirect links:
  - `https://<APP>/api/v1/auth/callback`
  - `https://<APP>/api/v1/mailboxes/callback`
- [ ] Copy the client id and secret into the api variables (section 6).
- [ ] Pub/Sub: create topic `gmail-push`. Give `gmail-api-push@system.gserviceaccount.com` the **Pub/Sub Publisher** role on it.
- [ ] Create a service account for the push (for example `gmail-push@opshub-prod.iam.gserviceaccount.com`).
- [ ] Create a **push** subscription on `gmail-push` to `https://<APP>/api/v1/webhooks/gmail`, with authentication on, using that service account, audience `https://<APP>/api/v1/webhooks/gmail`.

## 3. Email for notifications (SMTP)

Ops Hub sends alerts, digests and reminders by email. Production refuses `MAIL_MODE=file`.

- [ ] In Google Admin > Apps > Gmail > Routing > **SMTP relay service**: allow the sender (Ops Hub's address), require SMTP authentication and TLS.
- [ ] Create or pick the sending mailbox, for example `opshub@syspreedigital.com`, with an app password.
- [ ] Note the SMTP link: `smtps://opshub%40syspreedigital.com:<app password>@smtp-relay.gmail.com:465`.

## 4. WhatsApp (Meta), see Blocker 2

- [ ] Meta Business portfolio verified. Create a Meta app with the WhatsApp product.
- [ ] Register the SySpree business number on the **Cloud API** (not the WhatsApp Business phone app).
- [ ] Webhook: `https://<APP>/api/v1/webhooks/whatsapp`, a verify token you make up (16+ random characters), subscribe to `messages`.
- [ ] Copy: phone number id, permanent access token, app secret, verify token.
- [ ] Create message templates for replies after 24 hours (approval request, monthly report ready).

## 5. AI (Anthropic)

- [ ] Create a production API key in the Anthropic console (separate from staging) and set a monthly spend limit.

## 6. Keys and variables

On a trusted computer, in the Opscenter folder, run:

```powershell
npx -y pnpm@9.15.9 keys:generate --railway
```

It prints the keys on screen and writes nothing to disk. Use these lines:

- `PII_KEYRING`, `VAULT_KEYRING`, `HASH_PEPPER` (encryption)
- `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY` (browser alerts)

Ignore `LOCAL_PII_KEY`, `LOCAL_VAULT_KEY` and `STAGING_PASSWORD`; they are for local and staging only.

- [ ] Save `PII_KEYRING`, `VAULT_KEYRING` and `HASH_PEPPER` in the shared password manager entry **before** pasting them anywhere.

### api service variables

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `APP_ENV` | `production` |
| `APP_URL` | `https://<APP>` |
| `API_URL` | `https://<APP>` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `REDIS_URL` | `${{Redis.REDIS_URL}}` |
| `KMS_MODE` | `env` |
| `PII_KEYRING`, `VAULT_KEYRING`, `HASH_PEPPER` | from `keys:generate --railway` |
| `STORAGE_DRIVER` | `s3` |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | from the Railway bucket |
| `S3_REGION` | `auto` |
| `S3_FORCE_PATH_STYLE` | `false` |
| `AUTH_MODE` | `google` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from section 2 |
| `GOOGLE_ALLOWED_DOMAINS` | `syspreedigital.com,syspreesolutions.com` |
| `GMAIL_MODE` | `live` |
| `GMAIL_PUBSUB_TOPIC` | `projects/opshub-prod/topics/gmail-push` |
| `GMAIL_PUBSUB_AUDIENCE` | `https://<APP>/api/v1/webhooks/gmail` |
| `GMAIL_PUBSUB_SERVICE_ACCOUNT` | the push service account email from section 2 |
| `WHATSAPP_MODE` | `live` (see Blocker 2) |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | from section 4 |
| `WHATSAPP_TEMPLATES` | the approved template names, for example `approval_request:en` |
| `AI_MODE` | `live` |
| `ANTHROPIC_API_KEY` | from section 5 |
| `MAIL_MODE` | `smtp` |
| `SMTP_URL` | from section 3 |
| `MAIL_FROM` | `Ops Hub <opshub@syspreedigital.com>` |
| `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY` | from `keys:generate --railway` |
| `PUSH_SUBJECT` | `mailto:opshub@syspreedigital.com` |

Leave `STAGING_PASSWORD` and `SEED_DEMO` **unset** in production.

### web service variables

| Variable | Value |
| --- | --- |
| `API_URL` | the api service's private address, for example `http://${{api.RAILWAY_PRIVATE_DOMAIN}}:${{api.PORT}}` |
| `APP_ENV` | `production` |
| `AUTH_MODE` | `google` |

The web app reads these when it is built, so redeploy web after changing any of them.

### worker service variables

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `APP_URL` | `https://<APP>` |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `REDIS_URL` | `${{Redis.REDIS_URL}}` |
| `MAIL_MODE`, `SMTP_URL`, `MAIL_FROM` | same as api |
| `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY`, `PUSH_SUBJECT` | same as api |

## 7. First deploy

- [ ] Blocker 1 is built and merged into `main`.
- [ ] Deploy **api** first. Open its logs: you should see the migrations apply and the server start. If it stops with "Invalid environment", the log names the missing variable (never its value). Fix it and redeploy.
- [ ] Deploy **worker**, then **web**.
- [ ] Open `https://<APP>` and sign in with Google as Caahill.

## 8. After the first sign-in

- [ ] **Admin > Users**: add every staff member (or drop the staff list .xlsx into Admin > Import). Set roles and teams. Include the 30 people the ClickUp preview listed as "No Ops Hub person yet".
- [ ] For John sir, under Extra access, tick **Content Tracker**, **Whole MIS (every team)** and **Makes NDAs**.
- [ ] **Admin > Import**: drop the ClickUp export CSV, click **Preview** (it should no longer say "not the live site"), then **Import everything**.
- [ ] Drop the Loop Content Tracker months (.xlsx) into the same import.
- [ ] **Admin > Mailboxes**: connect the shared mailbox, then each PM connects their own. The 3-year backfill runs in the background; it can take hours.
- [ ] Send a WhatsApp message to the business number from your phone and check it appears in the Inbox.

## 9. Quick checks before telling the team

- [ ] Sign in as a non-Admin (a PM): they see only their own clients unmasked.
- [ ] Upload a test file on a project and open it again (checks the bucket).
- [ ] A notification email arrives (for example assign yourself a task).
- [ ] Request an NDA on a test client whose contact email is your own, upload a PDF, approve it, and check the email arrives.
- [ ] Railway Postgres backups are on, and the keys are in the password manager.

## If something goes wrong

- API will not start: read the api deploy log. It lists each missing or wrong variable by name.
- Sign-in says "not invited": that person is not in Admin > Users yet, or is deactivated.
- Gmail mail not arriving: check the Pub/Sub subscription's push link and audience match `https://<APP>/api/v1/webhooks/gmail` exactly, then use Re-watch in Admin > Mailboxes.
- A deploy broke something: in Railway, redeploy the previous deployment of that service. Never reset the database.
