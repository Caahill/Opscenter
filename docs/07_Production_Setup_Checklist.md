# Ops Hub - Production Setup Checklist (Railway)

Written 21 Dec 2026. Follow it top to bottom. Tick each box as you go. Staging stays as it is: it is the test site and never holds real client data. Production is a separate set of Railway services next to it, with its own database, keys and Google project.

Why this is needed: the ClickUp import, real client emails and WhatsApp only work on a site with `APP_ENV=production`. That setting makes the API refuse to start unless every item below is real (no fakes, no test login, no local keys).

---

## WhatsApp comes later

Production starts with `WHATSAPP_MODE=off` (decided by Vedika on 21 Dec 2026). While it is off, the Inbox shows WhatsApp as not connected, sending a WhatsApp message says so, and the WhatsApp webhook refuses every call. When Meta approves the business number, do section 4 and switch it to `live`.

Production also starts with `AI_MODE=off` (decided by Vedika on 23 Dec 2026), because there is no Anthropic key yet. Messages arrive as normal and staff triage them by hand; there are no AI suggestions. When there is a key, add `ANTHROPIC_API_KEY` and switch `AI_MODE` to `live`.

## Decide first (5 minutes)

- [ ] Production web address, for example `ops.syspreedigital.com`. Used below as `<APP>`.
- [ ] Who has Google Workspace admin for syspreesolutions.com, where the client support mailbox lives (needed for sections 2 and 3).
- [ ] Sign-in: staff office email is Outlook (syspree.com), so production uses `AUTH_MODE=password`: the Admin makes a starting password for each person and they pick their own at first sign-in (decided 21 Dec 2026). Google sign-in (`AUTH_MODE=google`) stays available for a Google-only team.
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

## 2. Google Cloud (Gmail)

Use a new Google Cloud project, `opshub-prod`, created while signed in as a **syspreesolutions.com** admin so it belongs to that Workspace. Do not reuse the staging one. With `AUTH_MODE=password` it is only for the support mailbox; staff do not sign in through it.

- [ ] Enable **Gmail API** and **Pub/Sub API**.
- [ ] OAuth consent screen: **Internal** (that Workspace only). Scopes: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/gmail.modify`.
- [ ] Create an OAuth client (type: Web) with these redirect links:
  - `https://<APP>/api/v1/mailboxes/callback`
  - `https://<APP>/api/v1/auth/callback` (only needed with `AUTH_MODE=google`)
- [ ] Copy the client id and secret into the api variables (section 6).
- [ ] Pub/Sub: create topic `gmail-push`. Give `gmail-api-push@system.gserviceaccount.com` the **Pub/Sub Publisher** role on it.
- [ ] Create a service account for the push (for example `gmail-push@opshub-prod.iam.gserviceaccount.com`).
- [ ] Create a **push** subscription on `gmail-push` to `https://<APP>/api/v1/webhooks/gmail`, with authentication on, using that service account, audience `https://<APP>/api/v1/webhooks/gmail`.

## 3. Email for notifications (SMTP)

Ops Hub sends alerts, digests and reminders by email. Production refuses `MAIL_MODE=file`.

- [ ] In Google Admin > Apps > Gmail > Routing > **SMTP relay service**: allow the sender (Ops Hub's address), require SMTP authentication and TLS.
- [ ] Create or pick the sending mailbox, for example `opshub@syspreedigital.com`, with an app password.
- [ ] Note the SMTP link: `smtps://opshub%40syspreedigital.com:<app password>@smtp-relay.gmail.com:465`.

## 4. WhatsApp (Meta), later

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
| `AUTH_MODE` | `password` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | from section 2 (for the Gmail mailbox) |
| `GOOGLE_ALLOWED_DOMAINS` | leave unset with `AUTH_MODE=password` (only read by Google sign-in) |
| `GMAIL_MODE` | `live` |
| `GMAIL_PUBSUB_TOPIC` | `projects/opshub-prod/topics/gmail-push` |
| `GMAIL_PUBSUB_AUDIENCE` | `https://<APP>/api/v1/webhooks/gmail` |
| `GMAIL_PUBSUB_SERVICE_ACCOUNT` | the push service account email from section 2 |
| `WHATSAPP_MODE` | `off` for now; `live` once section 4 is done |
| `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | from section 4, later (leave unset while off) |
| `WHATSAPP_TEMPLATES` | later: the approved template names, for example `approval_request:en` |
| `AI_MODE` | `off` until there is an Anthropic key, then `live` with `ANTHROPIC_API_KEY` |
| `ANTHROPIC_API_KEY` | from section 5 |
| `MAIL_MODE` | `smtp` |
| `SMTP_URL` | from section 3 |
| `MAIL_FROM` | `Ops Hub <opshub@syspreedigital.com>` |
| `PUSH_VAPID_PUBLIC_KEY`, `PUSH_VAPID_PRIVATE_KEY` | from `keys:generate --railway` |
| `PUSH_SUBJECT` | `mailto:opshub@syspreedigital.com` |

| `FIRST_ADMIN_EMAIL` | the first Admin's work email, for example their syspree.com address |
| `FIRST_ADMIN_NAME` | that person's name as it should show in Ops Hub |
| `FIRST_ADMIN_PASSWORD` | a one-time password of at least 10 characters. It works once: Ops Hub asks for a new one at first sign-in. Delete this variable after that. |

Leave `STAGING_PASSWORD` and `SEED_DEMO` **unset** in production.

**First start:** on the first deploy the database is empty, so the api creates the 12 teams, the default pipelines and packages, office holidays and one Admin from `FIRST_ADMIN_EMAIL`, `FIRST_ADMIN_NAME` and `FIRST_ADMIN_PASSWORD`. It never adds demo data. If a setting is missing or too short, the deploy stops and the log says which (never the value). Once anyone exists it does nothing, so the settings can be removed afterwards.

### web service variables

| Variable | Value |
| --- | --- |
| `API_URL` | the api service's private address, for example `http://${{api.RAILWAY_PRIVATE_DOMAIN}}:${{api.PORT}}` |
| `APP_ENV` | `production` |
| `AUTH_MODE` | `password` (same as api) |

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

- [ ] Deploy **api** first. Open its logs: you should see the migrations apply, then `First start: 12 teams, 12 pipelines, 13 packages, 24 holidays and the first Admin created`, then the server start. If it stops with "Invalid environment", the log names the missing variable (never its value). Fix it and redeploy.
- [ ] Deploy **worker**, then **web**.
- [ ] Open `https://<APP>` and sign in as the first Admin with `FIRST_ADMIN_EMAIL` and `FIRST_ADMIN_PASSWORD`. Pick your own password when asked, then delete `FIRST_ADMIN_PASSWORD` from the api variables.

## 8. After the first sign-in

- [ ] **Admin > Users**: add every staff member (or drop the staff list .xlsx into Admin > Import). Set roles and teams. Include the 30 people the ClickUp preview listed as "No Ops Hub person yet".
- [ ] For each person: **Edit > Make starting password**, and send it to them (it shows only once). They pick their own at first sign-in. If someone forgets theirs, **New starting password** does the same and signs them out everywhere. Five wrong passwords in a row lock sign-in for 15 minutes.
- [ ] For John sir, under Extra access, tick **Content Tracker**, **Whole MIS (every team)** and **Makes NDAs**.
- [ ] **Admin > Import**: drop the ClickUp export CSV, click **Preview** (it should no longer say "not the live site"), then **Import everything**.
- [ ] Drop the Loop Content Tracker months (.xlsx) into the same import.
- [ ] **Admin > Mailboxes**: connect the shared mailbox, then each PM connects their own. The 3-year backfill runs in the background; it can take hours.
- [ ] Later, once WhatsApp is `live`: send a message to the business number from your phone and check it appears in the Inbox.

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
