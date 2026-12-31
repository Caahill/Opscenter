# SySpree Ops Hub - Product Requirements Document

Version 1.0 · 25 Oct 2026 · Owner: Caahill Murzello, Director of Operations
Live, commentable version: https://claude.ai/artifact/WDxzV6EoHG74VUeU8Smt42

## Overview and problem

SySpree Ops Hub replaces ClickUp as the one place where SySpree runs client delivery across its service departments. Client email and client WhatsApp groups are handled in the same window, and client data is locked to Project Managers.

What the ClickUp audit (25 Oct 2026) shows today:

- **Fragmented workflows.** All work sits in one Space with 7 folders and 14 lists. Each list has its own status set, and no two departments share a pipeline.
- **Manual triage of client input.** Clients send changes and data on WhatsApp groups and email. A person reads each message and copies it into the right task by hand. This is slow and changes get missed.
- **Exposed client data.** Client contact details, project value and even website and hosting logins sit in task descriptions that every member can read.
- **People baked into the process.** Staff names are part of status names (Mockup / Figma - Pranita, Implementation - Pooja, Create Baseline - Utkarsha). The workflow breaks whenever people change.
- **No client-level view.** A client buying several services appears as unlinked tasks in several lists. Hand-offs between departments happen by copying the task.
- **No capacity, leave or billing signals.** Nobody sees team load against leave, and Accounts learns about extra work or retainer renewals informally.

Cost of not solving: slower client response, missed change requests, unbilled additional work and a standing data exposure risk.

## Goals and non-goals

**Goals for v1**

1. Every client request from email or WhatsApp is logged against the right client, project and task within 4 working hours, without copy-paste.
2. Client contact details, email addresses and project value are visible only to Project Managers and Admin. Every other role sees masked data.
3. One standard pipeline per department, with a common set of status types, so dashboards compare departments like for like.
4. Project Managers and Team Leaders see team capacity, including approved leave, before they assign work.
5. Accounts is notified automatically for every billable additional task and every retainer or AMC renewal, and no billable item closes without a billing record.

**Non-goals for v1**

- **Client portal or client logins.** Clients keep using email and WhatsApp. A portal is a separate initiative.
- **Invoicing and accounting.** Accounts makes invoices in the existing accounting tool. Ops Hub triggers the billing request, takes the invoice PDF for approval and tells Accounts to send it once approved (4.4), but does not build invoices or keep the books.
- **Payroll and full HRMS.** HR records leave and availability only.
- **Time tracking for payroll.** Hours are estimates for capacity planning, not timesheets.
- **Replacing Google Workspace mailboxes.** Ops Hub connects to existing mailboxes; it does not host email.

## Current state baseline (ClickUp)

The new app must cover every department pipeline that exists in ClickUp today, then fix the gaps listed under the table. Counts are open tasks on 25 Oct 2026.

| Department (ClickUp folder / list) | Statuses today, in order | Open tasks | Fields in use |
| --- | --- | --- | --- |
| Pre-Sales: SEO Keyword Analysis, SEO Audit Requests, Web Efforts Estimate, SERP / Backlinks / GA Request, Google Ad Pitch Request | To Do, Complete | 38 | None |
| Client Onboarding (Welcome Onboard) | New Client - Sales Team, Email - Backend Team, Complete | 9 | None |
| Web Development | Open, Mockup / Figma - Pranita, In Progress / Development, In Review, Closed | 29 | Designer, Developer, Hold, Progress %, Progress Updates, Project Person, Technology |
| AMC (website maintenance) | To Do, Active AMC, Project Closed | 12 | Start Date, End Date, Progress %, Progress Updates |
| Speed / Responsiveness Audit | To Do, In Progress, Complete | 2 | None |
| SEO (standard) | Pre Sales SEO Audits, On Boarding, Consultation, Digital Strategy, Keyword Analysis, Keywords to Finalise, Create Baseline - Utkarsha, On Page, New Page Content, Pending or On Hold, Implementation - Pooja, Backlinks New, Project Stopped | 56 | Hold, Stage Changed |
| SEO (Advanced) | To Do, Welcome Onboard, Keyword Analysis, Tech Audit, Implementation - Pooja, On Page Creation, Backlinks, Stop Work, Complete | 63 | Hold, Stage Changed |
| Google Ads | To Do, Keyword Analysis Budgeting, Strategy Call, Account Setup, Landing Page / GTM, Campaign Setup, Ads Live, Project Stopped | 16 (+52 stopped) | Customer Success |
| Social Media | Active Clients, Stopped Work, Complete | 121 (102 stopped) | Designer, Stage Changed |
| Graphic Design | To Do, Complete | 8 | Designer |

**How a client moves today.** Sales closes the deal and creates a task in Welcome Onboard. The team sends a welcome email as a ClickUp comment with a questionnaire. The task is then moved or copied into the delivery list, where it stays open for the life of the engagement (one Social Media task holds 479 attachments). A website that goes live is copied into AMC; an SEO client running ads is copied into Google Ads.

**SEO delivery checklist (from the ClickUp template task).** Welcome email, GA and GSC access, sitemap, GA reporting, keyword suggestions, client-approved keywords, baseline report, on-page creation, grammar check, on-page implementation, implementation check, backlinks, blog keywords to content team 70 days after baseline.

**Gaps the new app must close**

- Status names carry people's names and must become assignees.
- Stopped work is handled three ways (an active status in Advanced SEO and Social Media, a closed status in SEO and Google Ads).
- Google Ads puts its working stages in the Done group, so they drop out of open-work reports.
- Several statuses hold no tasks (Tech Audit, Consultation, Digital Strategy, Create Baseline).
- One client appears in several lists with no link between tasks (e.g. shcw.com.au, theindusclub.com, jannatevents.com).
- Logins and client contact details live in task descriptions.
- There are no custom task types; every item is a plain task named after the client URL.

## User roles and permissions

Six roles, enforced on the server. Client contact data and project value are Project Manager and Admin only; every other role works with masked data.

| Role | Core job in Ops Hub |
| --- | --- |
| Admin (Director of Operations) | Owns setup, users, pipelines and the overview dashboard. Sees everything. |
| Project Manager (PM) | Owns client relationships. Creates projects, assigns work to teams, tracks progress, updates the client, checks capacity, raises billing requests. |
| Team Leader (TL) | Runs one department team. Plans the week, sets priority, assigns and reassigns tasks within the team. |
| Team Member | Works the tasks assigned to them. Updates status, progress and hours, replies on linked client threads (masked). |
| Accounts | Receives billing requests and renewal alerts, records invoice number and payment status. |
| HR | Records leave and availability so plans and capacity adjust automatically. |

**Access matrix**

| Data or action | Admin | PM | Team Leader | Team Member | Accounts | HR |
| --- | --- | --- | --- | --- | --- | --- |
| Client company name and website | Full | Full | Full | Full | Full | None |
| Client contact names, emails, phone numbers | Full | Full | Masked | Masked | Billing contact only | None |
| Project value, package price, retainer fee | Full | Full | None | None | Amount on billing requests only | None |
| Website / hosting / ad account credentials | Full | Full | Per-task grant from PM | Per-task grant from PM | None | None |
| Department boards (added 22 Dec 2026) | All | All | Own team | Own tasks' projects; SEO, Advanced SEO and Web: own team | None | None |
| Move a client between board stages (31 Dec 2026) | Yes | Own clients | SEO, Advanced SEO and Web: own team | SEO, Advanced SEO and Web: own team | No | No |
| Create and edit projects | Yes | Yes | No | No | No | No |
| Create and assign tasks | Yes | Any team | Own team | No (subtasks only) | No | No |
| Set priority and weekly plan | Yes | Yes | Own team | No | No | No |
| Update task status and progress | Yes | Yes | Own team | Own tasks | No | No |
| Client email and WhatsApp threads | Full | Full, unmasked | Linked projects, masked | Linked tasks, masked; SEO, Advanced SEO and Web: their team's client emails, masked, without billing, quotation and contract threads (31 Dec 2026) | Billing threads, masked | None |
| Send to client | Yes | Yes | Yes, from shared mailbox | Only if PM enables per project | Billing only | No |
| Billing requests | View | Create | Flag as billable (Pre-Sales: ask for invoices) | Flag as billable (Pre-Sales: ask for invoices) | Process | None |
| Leave records | View | View availability | View own team availability | Own only, plus who in their team is out today (names only) | Own only (22 Dec 2026) | Full |
| Capacity view | All | All | Own team | Own load | None | View |
| Recruitment: candidates, calls, interviews, MIS (added 22 Dec 2026) | Full | None | None | None | None | Full |
| Dashboard | Company overview | Own projects | Own team | Own tasks | Billing | Leave |
| Ranking dashboard (keyword positions) | All SEO and Advanced SEO clients | All SEO and Advanced SEO clients | Own department's clients, SEO and Advanced SEO teams only | Own department's clients, SEO and Advanced SEO teams only | None | None |
| Users, roles, pipelines, integrations | Yes | No | No | No | No | No |

**Teams without a Team Leader (31 Dec 2026, asked for by Vedika).** SEO, Advanced SEO and Web have no Team Leader, so everyone in them sees all the clients, projects and the board of their own team, not only those they have a task on. Contact details, project value and logins stay hidden as for any Team Member. Members of other teams still see only clients they have a task on.

A person can hold more than one role (for example PM and Team Leader), and can be in more than one team (a main team where their hours count, plus other teams; added 22 Dec 2026). Permissions are the union of the roles, but unmasked client data shows only on projects where that person is the assigned PM.

## Core data model

The client becomes the top-level record, with one project per service line, so one client buying SEO, Ads and AMC is one record with three linked projects instead of three unlinked tasks.

| Entity | What it holds | Key fields | Restricted fields (PM and Admin only) |
| --- | --- | --- | --- |
| Client | The company SySpree serves | Company name, website, country / market (IN, UAE/GCC, AU, UK, CA, US, SA, NZ), assigned PM, sales owner, status (Active, Paused, Churned), tags (reseller, monthly) | Contacts, GSTIN / tax details, total contract value |
| Contact | A person at the client | Role (decision maker, marketing, billing, technical) | Name, email, phone |
| Credential | Access to client systems | System (website admin, hosting, GA, GSC, GMB, Google Ads, Meta), label | Username, password, notes (encrypted vault) |
| Project | One service engagement for one client | Department, package (e.g. 30 keywords, 100 backlinks / month; 12 posts / month), type (one-time, retainer, AMC), start and end dates, renewal date, current stage, health (On track, At risk, Blocked), hold reason | Project value, billing cycle |
| Stage | A step in the department pipeline | Name, status type (Not started, Active, Waiting on client, On hold, Done, Stopped), default owner role, entry checklist, SLA days | None |
| Task | A unit of work inside a project | Title, type (deliverable, change request, report, fix, internal), assignee, team, priority (Urgent, High, Normal, Low), due date, estimate hours, progress %, status, billable flag, source (manual, email, WhatsApp) | None |
| Checklist item | A step inside a task or stage | Text, done, owner | None |
| Communication | One email or WhatsApp message | Channel, thread, direction, timestamp, body, attachments, linked client / project / task, triage state | Sender and recipient addresses and numbers (masked for others) |
| Billing request | A request from PM to Accounts | Client, project, reason (additional task, renewal, new package), description, linked tasks, status (Requested, Invoiced, Paid, Cancelled), invoice number | Amount (also visible to Accounts) |
| User | A SySpree team member | Roles, department team, weekly capacity hours, skills (designer, developer, SEO, ads, content) | None |
| Leave | Planned or unplanned absence | User, dates, half or full day, approved by | Reason (HR and Admin only) |
| Chat channel | Internal conversation | Type (direct, team, project), members | None |

## Department workflows

Each department gets one pipeline built from the stages it uses today, cleaned up. Every stage maps to one of six shared status types, so reports work across departments.

**Shared status types:** Not started, Active, Waiting on client, On hold, Done, Stopped. Waiting on client and On hold can be set at any stage and pause SLA timers. Stopped is the one terminal state for any project that ends early, with a required reason (client paused, client churned, non-payment, scope cancelled).

**Pipeline rules**

- Stage names never contain a person's name. The owner is the assignee.
- Admin can add, rename and reorder stages per department. Changes apply to new projects; live projects keep their history.
- Each stage can carry an entry checklist and an SLA in days. A project past its stage SLA turns At risk.
- Retainer departments (SEO, Google Ads, Social Media, AMC) run a monthly cycle after setup. Ops Hub creates each month's tasks from the package template on the cycle start date.

| Department | Setup stages (one-time) | Monthly cycle (retainers) | Exit |
| --- | --- | --- | --- |
| Pre-Sales | Requested, In progress, Internal review, Sent to sales | None | Won (creates onboarding) or Lost |
| Client Onboarding | Deal closed, Welcome email sent, Questionnaire and access received, Kickoff call done | None | Handed over (creates one project per service bought) |
| Web Development | Requirements and sitemap, Design (Figma), Client design approval, Development, Internal QA, Client review, Go live | None | Handed to AMC, or Done |
| AMC | Active | Product uploads, updates, fixes logged against monthly hours | Renewal due (auto, 30 days before end date), then Renewed or Closed |
| Speed / Responsiveness Audit | Requested, Audit, Fixes, Verification | None | Done |
| SEO and Advanced SEO (same boxes as the ClickUp board, Dec 2026) | Access (GA, GSC, GMB, sitemap), Onboarding, Consultation, Digital Strategy, Keyword Analysis, Keywords to Finalise (waiting on client), Baseline, On-page Implementation, Mapped Page Content, New Page Content | Backlinks (backlinks quota, ranking report, blog keywords to content team after 70 days, monthly report) | Pending or On Hold (on hold, reason required), Stop Work (stopped, reason required), Contract ended |
| Google Ads | Keyword analysis and budgeting, Strategy call, Account setup, Landing page / GTM, Campaign setup | Live optimisation, monthly report, budget review | Stopped or contract end |
| Social Media | Brand kit and access, Content strategy | Content calendar, creatives in production, client approval, scheduled / posted, monthly report | Stopped or contract end |
| Graphic Design | Brief, Concepts (options), Client feedback, Revisions, Final files delivered | None | Done |

**Phases (SEO and Advanced SEO, Dec 2026).** Board cards show the client's website and open the client's project page, which has a Phases card like the ClickUp client task: one tab per box, each listing the tasks and files done in that phase, opening on the current one. Every task and file carries its phase: package tasks their template's stage, anything else the stage the project was in when it was made, or the phase picked on upload. Anyone working on the project (Admin, PM, the team's Team Leader, an assigned Team Member) can add files to a phase. Moving a card into Pending or On Hold asks for a hold reason and pauses SLA timers; putting the project on hold from its status moves the card there too, and resuming moves it back. Moving into Stop Work asks for a stop reason. Existing clients and their files were moved to the new boxes by name (Keyword research to Keyword Analysis, Baseline report and Tech audit to Baseline, On-page creation and QA to Mapped Page Content, Implementation check to On-page Implementation, Monthly cycle to Backlinks; on hold and stopped clients to their boxes).

**Client timeline (added 18 Dec 2026, asked for by Vedika).** Every project can have a timeline: the client's PM (or Admin) picks how long it should take (10, 20, 30, 60 days or any number) and Ops Hub spreads the project's stages over it by each stage's usual days (Admin sets them in Pipelines), or the PM sets the days per stage (0 for a stage the client does not need). The project page shows it week by week from the start date (Week 1 SEO, Week 2 Design, Week 3 Development), each stage's dates, the current stage, and Running late when the current stage is past its last day. Everyone who can open the project sees it; only the client's PM and Admin change it. Closing, on-hold and monthly cycle stages are left out. **Order of work** (28 Dec 2026): the PM drags a stage up or down in the timeline list to set what is done first, and it saves on drop (for example On-page Implementation in week 1 before Baseline); the weeks follow that order, and stages placed before the current one show as Done.

**NDA requests (added 21 Dec 2026, asked for by Vedika).** The client's PM, or the director (Admin), presses **Request NDA** on the client page and picks the client contact it goes to (only contacts with an email), with a note. The NDA maker (John sir: Admin ticks **Makes NDAs** under Users > Extra access; Admin when nobody is ticked) is alerted, makes the NDA and uploads the PDF on the **NDAs** page. Whoever asked is alerted, opens the PDF and either **approves**, which emails it with the PDF to that contact from the shared mailbox, once, or **sends it back** with what to change. Whoever asked can cancel it before it is sent. The NDA maker hears when it is sent. Other PMs, Team Leaders, Team Members, Accounts and HR cannot ask for or see NDAs.

**Client report reminders (added 18 Dec 2026, asked for by Vedika).** On the project page the client's PM sets whether the client gets a **weekly** report (and which weekday) or a **monthly** report (and which day of the month). The PM, for every client, and the project's team (an SEO client's SEO team, an Advanced SEO client's Advanced SEO team) get a reminder the day before it is due and on the day, and once more the day after if nobody marked it sent. Anyone working on the project presses **Mark report sent**; the next due date then moves on.

Pre-Sales request types (SEO audit, keyword analysis, web estimate, SERP / backlinks / GA, Google Ads pitch) become a task type inside one Pre-Sales pipeline instead of five separate lists.

**Client lifecycle (every client follows one path, and billing fires at two points)**

```mermaid
flowchart TD
    PS["Pre-Sales request<br/>audit, estimate, pitch"] --> WON{"Deal won?"}
    WON -- no --> LOST["Closed as Lost"]
    WON -- yes --> ONB["Client Onboarding<br/>welcome email, access, kickoff"]
    ONB -- "one project per service bought" --> OT
    ONB -- "one project per service bought" --> RT
    subgraph OT["One-time projects"]
        WEB["Web Development"]
        GD["Graphic Design"]
        SA["Speed Audit"]
    end
    subgraph RT["Retainers, run as a monthly cycle"]
        SEO["SEO"]
        ADS["Google Ads"]
        SM["Social Media"]
        AMC["AMC"]
    end
    WEB -- "go-live hands over" --> AMC
    OT --> DONE["Project done"]
    OT -- "extra work flagged" --> BILL["Billing request to Accounts<br/>PM raises, Accounts invoices"]
    RT -- "extra work flagged" --> BILL
    RT -- "alert 30 days before end" --> RENEW{"Renew?"}
    RENEW -- yes --> BILL
    RENEW -- no --> CLOSED["Closed or Stopped"]
```

Retainers run monthly until the renewal alert. Work flagged outside the package and a PM decision to renew both create a billing request for Accounts.

## Functional requirements

P0 ships in v1, P1 follows soon after, P2 is designed for but not built. Each requirement lists what must be true to accept it.

### 1. Projects and tasks

1. **P0 Department boards.** One board per department showing projects by stage, with list, board and calendar views. Filters: PM, assignee, client market, health, priority, package.
    - Accept when a PM can see all 9 department pipelines from the baseline and move a project between stages, with the move logged.
    - **Edit board** (31 Dec 2026, asked for by Vedika) turns on dragging a card to another column; Done turns it off. Each card also gets a "Move to" list for the keyboard and phones. The button shows only to people who can move a card on that board. Moving a client to a stopped stage stays with the client's PM and Admin.
2. **P0 Client 360 page.** One page per client showing every linked project, open tasks, recent communications, billing requests and renewal dates. Duplicate clients (23 Dec 2026): Admin merges two records of one client after a preview of what moves; everything goes to the client that is kept and the other record is deleted.
    - Accept when a client with SEO, Google Ads and AMC shows all three projects on one page.
3. **P0 Hand-off between departments.** Onboarding hands a client to one or more departments; Web Development hands a live site to AMC. Hand-off creates the new project, carries over files and history, and notifies the receiving Team Leader.
    - Accept when no task has to be copied or moved by hand to change department.
4. **P0 Templates.** Admin defines per department the stage checklists and the monthly task set per package (e.g. SEO 30 keywords / 100 backlinks; Social 12 posts: 1 reel, 4 static, 2 email creatives).
    - Accept when starting a project from a package creates its setup tasks, and each monthly cycle creates that month's tasks on the cycle date.
5. **P0 Task management.** Tasks with type, assignee, priority, due date, estimate hours, progress %, status, checklist, subtasks, attachments, comments, dependencies and a billable flag.
    - Accept when a Team Member can update status and progress from their My Tasks view in two clicks or fewer.
    - **Task hub** (added Dec 2026, replaces the ClickUp list view): a Tasks page listing every task the viewer may see across departments, grouped by status, filtered by search, department, assignee, priority and open or closed, and sorted by priority, due date or newest. Status edits inline for everyone; owner, priority and due date edit inline for Team Leaders, PMs and Admin. Accounts and HR have no task access, as before. Team Members do not have Tasks in the menu, because My tasks already shows their work (decided by Vedika on 31 Dec 2026); search still lists their matching tasks there.
    - **My tasks and team queue** (added Dec 2026, matches SySpree's Loop task app, approved by Vedika on 10 Dec 2026): My tasks opens on a band with overdue and due-this-week counts, and tabs **To do**, **Team queue**, **I assigned** and **Done** (closed in the last 30 days), with Overdue, Due soon, In progress and Waiting filters.
        - *Rule change 1, giving tasks:* anyone with a task role (Team Member, Team Leader, PM, Admin) may give a top-level task on any open project to any active person or to a whole team (`task.assign`). A Team Member's task defaults to themselves. Only the person who gave a task may hand it to someone else or to a team (`POST /tasks/:id/reassign`); Team Members still change only status and progress on tasks they hold. People also see the tasks they gave (**I assigned**).
        - *Rule change 2, team queue:* a task given to a team waits unassigned, and every member and the leader of that team is notified. The first person in that team to press **Take it** gets it (`task.claim`, own team only); anyone after sees who took it. The giver is notified. The taker may give it back to the queue. History records each step.
    - **Daily Log and MIS** (added Dec 2026, matches SySpree's Loop app, approved by Vedika on 10 Dec 2026): everyone except Admin logs their own work, one line per piece of work: date, client and project (or "No client"), what they did, Activity and Product (SySpree's MIS lists, Admin-editable), time spent (at most 8 hours a line), number of activities, In progress or Done, and notes. Title and notes are scrubbed of contact details on save. A working day is filled at 8 hours (4 on a half-day leave); the Daily Log shows each day of the week as filled, short, not filled, leave or holiday.
        - Moving your own task to In progress or Done asks "Add this to your MIS?" with the time spent. Logging work on one of your tasks moves that task to the same status. A "To do" line goes on My tasks as your own task instead of the log.
        - *Rule change 3, marking leave:* a person may mark their own working day as leave or half day from the Daily Log when nothing is logged that day, and undo only a mark they made. It is recorded as unplanned leave, so HR sees it on Leave and the leave alerts run. Leave HR records can only be changed by HR.
        - **Team MIS** (`mis.read`): Team Leaders see their own team: entries, hours and who has not filled which days. Everyone can download their own MIS, and Team MIS can be downloaded for a team or person, as an Excel file in SySpree's MIS template (Client, Product, Staff Name, Activity, No Of Activities, Date, Time Spent, Comments, with a total). Remind (30 Dec 2026, Vedika's redesign): one click alerts everyone in the team whose Daily Log is not complete for a day, or one person; pressing it again replaces the alert instead of adding one.
    - **Weekly Plan** (added Dec 2026, matches SySpree's Loop app, approved by Vedika on 10 Dec 2026): everyone plans their own week, one priority per line, each on a working day (Monday to Friday, like Loop; changed from Monday to Saturday by Vedika on 14 Dec 2026) or "any day this week", with a client project or "No client". Only the owner changes their plan.
        - A priority on a client project is also the person's own To do task, due on its day or on the last working day of the week. Its status shows on the plan and can be changed there or on My tasks; each follows the other. Moving a priority to another day moves its due date. Removing a priority removes its To do only if nothing was done on it yet. A "No client" priority keeps its own status.
        - Tasks a person is given, takes from a team queue or is handed are added to their plan for this week, on that day; giving a task back takes it out. Daily Log work with the same client and the same work is linked to that task instead of making a second one.
        - Each priority shows Done, In progress (time in the MIS), or Not worked on (the week is over and nothing was logged). Unfinished priorities from last week can be carried over in one click.
        - **Assign to Web:** once a priority on a client project is Done, its next step can be handed to a team queue (Web by default) or a person (`task.assign`); the plan then shows who has it and its status.
        - Team Leaders see their own team's plans (`mis.read`, the same people as Team MIS).
    - **Team dashboard** (added Dec 2026, matches the Dashboard in SySpree's Loop app, approved by Vedika on 10 Dec 2026): for a chosen week, work logged in that week and where assigned tasks stand right now. Team Leaders see their own team (`mis.read`, the same people as Team MIS). Admin does not use the Daily Log, Team MIS or Team dashboard (changed 17 Dec 2026): `mis.read` is not granted to Admin, and the three pages are hidden from Admin's menu. **Whole MIS** (added 21 Dec 2026, for John sir): Admin ticks it under Users > Extra access, and that person sees Team MIS, Team dashboard and team weekly plans for every team and person, and downloads the whole MIS. Filters: team, person, client.
        - Totals: hours logged, open tasks, in progress, waiting, done this week, overdue. **By team** cards show the same per team, plus how many tasks wait in the team queue.
        - **People:** a card per person, overdue first: what they are working on (or the last thing they logged), the week's hours and entries, today's MIS against 8 hours (4 on a half day), and open, overdue and finished tasks. Opening a card shows their tasks and work log.
        - **Weekly report:** for each person their totals, the tasks given to them (open, or given, changed or finished that week, with what happened to each) and their work log; with a team picked, also the tasks that team gave to other teams.
        - **Download week:** the same data as an Excel file: a Summary sheet (by team, by person), one sheet per team and, with a team or person picked, one sheet per person.
    - **Content Tracker** (added 16 Dec 2026, matches the Content Tracker in SySpree's Loop app, asked for by Vedika): each client's blogs and pages for the month, asked for by the SEO and Advanced SEO teams and written by the Content team.
        - **Who:** Admin and the SEO and Advanced SEO teams (by role), plus people Admin ticks under Users > Extra access > Content Tracker (Tanisha, Eleta, Moses and John to start, decided by Vedika on 16 Dec 2026). Everyone with it sees and edits every row, as in Loop.
        - **Tabs:** SEO, ADV SEO, Pages and Stopped; SEO and ADV SEO each split into Package and Non-package clients. A blog asked for twice is two rows, so each is ticked on its own; pages are one row with a count and a +1 button, and no steps (Not started, In progress or Completed, decided by Vedika on 16 Dec 2026).
        - **Steps (blogs only):** Written, Images, Approval, Upload, Done (no Index step, taken out by Vedika on 16 Dec 2026). The button next to a row ticks the next step; any step can be ticked or unticked. Approval shows the days with the client since Images.
        - **Counts and filters:** To write, Images, With client (and how many over 5 days), To upload, Completed (on the Pages tab: pages to do and Completed) out of the month's target (on hold rows are not counted). My blogs or Everyone, Asked by, search, waiting on client 5+ days, on hold, past due date.
        - **Still pending from last month** at the top, and how many are pending from earlier months. **Start next month** copies the same clients and number of blogs with every step cleared (once per month). **Excel** downloads the month, one sheet per tab.
        - **Request days** (added 18 Dec 2026, Loop parity): the 5th and the 25th, or the next working day when one falls on a weekend or office holiday. That morning the SEO and Advanced SEO teams get a reminder to add what they need from the Content team before 2 pm. From 2 pm the Content team gets a card with how many requests came in today, to review them and pick a writer. Each shows once a day per browser, with the other reminders.
        - **Import from Loop** (added 18 Dec 2026, one-time move): Admin picks the monthly Excel files Loop's Content Tracker downloads (many at once). Each file's month is read from the file. A preview shows rows per month and section, clients not in Ops Hub yet (added by the import with the name only, the Admin running it as PM and the market guessed from the name; changed 18 Dec 2026 by Vedika so everything comes over at once; Loop's "All Clients" lines are skipped) and writer or Asked by names not matched (left empty); nothing is saved until Admin presses Import. Running it again adds nothing already there. Loop's Indexing column is not brought over (no Index step). The same files can also go through Admin > Import with everything else (TechSpec 7.4): staff list, ClickUp export and Loop months on one screen, one preview, one Import.
        - Not yet: the "Add this to your MIS?" prompt when a writer ticks a step.
    - **Social Media Tracker** (added 17 Dec 2026, asked for by Vedika): each client's posts for the month and where each one is in the Social Media team's flow.
        - **Who:** Admin, PMs on their own clients (to chase client approvals), the Social Media team (Team Leader and Members), and people Admin ticks under Users > Extra access > Social Media Tracker (for example a designer in another team).
        - **Steps:** Content plan, Checklist, Plan approval (client), Design, Internal review, Creative approval (client), Approved, Scheduled / Posted. A button on each post moves it one step on. Sending back needs a note saying what to change: the client asks for plan changes (back to Content plan), the reviewer sends the design back (back to Design), and the client asks for creative changes (back to Internal review, decided by Vedika on 17 Dec 2026). Every move is kept as the post's history.
        - **Each post:** client, post title, type (static, carousel, reel, story, other), designer, reviewer, due date, post date, link to the creative, comments. People are assignees, never step names.
        - **Planning window (21 Dec 2026, decided by Vedika):** a month's posts are planned in the month before, from the 15th to its last day (January posts: 15 to 31 December). By the last day every post is client-approved and scheduled. A post added without a due date gets that last day. Posts past their due date and not scheduled show Late, and the month header shows the window and how many are late.
        - **Schedule the same day:** once the client approves the creative, the post shows Schedule today, and Not scheduled yet: late from the next day.
        - **Client requests:** what the client asks for (usually on WhatsApp: a topic, a date, a change) is logged on the post as a Client request. It shows on the post, and the designer, reviewer and Social Media Team Leaders are told.
        - **Reminders each person picks:** under My reminders, each person picks the hour (7 am to 9 pm, or off) and how early (on the due date, or 1 to 3 days before). Once a day at that hour they get one list: posts waiting on them (designer in Design, reviewer in Internal review, the client's PM in client approval steps, Team Leaders in Content plan, Checklist and Approved) due within that time, and every client-approved post still to schedule. From the 15th, Team Leaders also hear which Social Media clients have no posts for next month yet. The client filter shows each client's post count for the month.
        - **Views:** All posts (one column per step), Design and review (the designer's and reviewer's queue, with Only mine), Monthly reports (posted out of total per client and a Report sent tick). Posts not posted from earlier months stay on the board, marked with their month.
    - **Design Tracker** (added 23 Dec 2026, asked for by Vedika for the Social Media designer): the designer's board over the same posts, plus design work that is not a post.
        - **Who:** the same people as the Social Media Tracker. It opens on the signed-in designer's work; a Designer filter shows anyone's.
        - **Columns (changed by Vedika on 23 Dec 2026):** Content approved (sent to the designer), Changes, and Sent to <reviewer> (the designer's part is done; it stays there through the client and after). Posts still in content plan or plan approval do not show.
        - **The flow:** the reviewer (the Social Media Team Leader) sends the approved content plan to the designer; the designer sends the design back (Send to <reviewer>); the reviewer sends it to the client. Client changes go to the reviewer first, who sends them on to the designer (Send to <designer> with changes, the client's words filled in), and the post lands in the designer's Changes column. Approved work is sent forward by the reviewer.
        - **Alerts at each handover, only between the designer and the reviewer:** new content, new design request and changes go to the designer; design ready, changes done and client asked for changes go to the reviewer; client approved goes to both. Nobody is told about their own move.
        - **Reminders for each other:** the daily Social Media reminder also lists work waiting on you, or sitting with the other one, for more than a day, whatever its due date.
        - **Files (added 23 Dec 2026):** the designer and the reviewer share files on the post itself (the brief, references, the design). Each new file alerts the other one. A file is removed by whoever added it, or by the Social Media team. Files are seen by anyone who sees the post.
        - **Design requests:** design work that is not a post (an ad creative, a banner, other) is added with Ask for a design. It needs a client, a due date and a designer, goes straight to Design, comes back to whoever asked, and is left out of monthly post counts and reports.
    - **Reminders** (added Dec 2026, matches SySpree's Loop app, approved by Vedika on 10 Dec 2026), while Ops Hub is open, each at most once a day per browser:
        - **Good morning card** the first time you open it each day: a reminder to fill today's log, to finish your last working day's MIS if it is under 8 hours, and to add your Weekly Plan if you have none, plus tasks overdue, due today and due tomorrow. It stays until closed.
        - **10 am, 2 pm and 6 pm:** a card with all your open tasks, soonest due first, counting overdue, due today and due tomorrow. With no open tasks it reminds you to keep the Daily Log up to date.
        - **6 pm on a working day:** a reminder if today's MIS is under 8 hours (4 on a half day).
        - **Tasks you gave** that are 3 or more days overdue, and **team queue** tasks nobody took for over a day (your team; Admin hears about every team).
        - Nothing shows on a day you are on leave. When the tab is in the background and desktop alerts are allowed, the browser shows them too.
6. **P0 Team Leader weekly planner.** A week view per team showing each member's assigned hours against available hours (after leave). TL drags tasks between members and days, and sets priority.
    - Accept when a TL can rebalance a member on leave without leaving the planner.
7. **P1 Recurring and dependent tasks.** Tasks that repeat (fortnightly ranking report) and tasks that unlock when a predecessor is done (blog keywords 70 days after baseline).
8. **P1 Health rules.** A project turns At risk when a stage passes its SLA, when no client reply arrives for 5 working days in Waiting on client, or when overdue tasks exceed 3.

### 2. Unified client inbox (email and WhatsApp)

1. **P0 Email connection.** Connect Google Workspace mailboxes (shared ones like support@ and development@, and each PM's mailbox) through the Gmail API. Two-way sync of threads, labels and attachments.
    - Accept when a reply sent from Gmail and one sent from Ops Hub both appear in the same thread in both places.
2. **P0 Send, receive, thread and search.** Inbox view with threads, compose, reply, reply-all, forward, attachments, templates (welcome email, approval request, monthly report) and full-text search by client, project, date, sender role, channel and keyword. Email from a task (added 14 Dec 2026, matches how the team emails from ClickUp tasks today): a task shows its email threads with a reply box and a New email form sent from the shared mailbox, recipients picked by contact; client replies in that thread land back on the task as well as in the Inbox.
    - Accept when a user can find a 2023 email by client name and one keyword in under 10 seconds.
3. **P0 Auto-linking.** Each incoming message is linked to a client by sender email domain or WhatsApp number from the contact list. Unknown senders go to an Unmatched queue for the PM.
4. **P0 Triage into tasks.** Every client message gets a suggested type (change request, content or asset shared, approval, question, complaint, billing) and a suggested action (add to existing task, create new task, log approval). PM or TL confirms with one click; attachments are filed to the project.
    - Accept when a client change request becomes a task on the right project with the original message attached, in 3 clicks or fewer and no copy-paste.
5. **P0 Masking.** For every role except PM and Admin, client email addresses and phone numbers are masked everywhere: thread headers, recipient fields, message bodies, signatures, search results, exports and notifications. The sender shows as company and contact role, e.g. "Vastrado · Marketing contact". Replies are addressed by role; the server fills in the real address.
    - Accept when a Team Member cannot see a client address or number in the UI, the API response, the page source or a downloaded file.
6. **P0 WhatsApp channel (official API).** Connect a SySpree number on the WhatsApp Business Platform Cloud API. One-to-one client chats appear in the same inbox, with the same linking, triage and masking as email. **Not for every team (31 Dec 2026, asked for by Vedika):** people in SEO, Advanced SEO and Web write to clients by email only. WhatsApp is not on New message, the Inbox or Search for them, and the server refuses to send it. A WhatsApp message a PM links to one of their tasks still shows on that task. PMs, Admin, Accounts and the other teams keep WhatsApp.
7. **P0 WhatsApp client groups (decision needed, see Open questions).** Meta's Groups API supports receiving group messages but only for Official Business Accounts, only for groups the business creates, and caps groups at 8 participants. Existing client groups made in the WhatsApp app cannot be connected. v1 therefore supports:
    - **Route A, target:** SySpree gets OBA status, Ops Hub creates one group per client (client contacts plus PM and up to 2 team members), clients join by invite link, and all messages flow into the inbox.
    - **Route B, interim:** team forwards client group messages to the SySpree business number, or uploads a WhatsApp chat export; Ops Hub parses sender, time, text and media and runs the same triage.
    - Unofficial WhatsApp Web bridges are excluded because they breach WhatsApp terms and risk the number being banned.
8. **P1 Response SLA.** Every inbound client message without a reply or a linked action within 4 working hours is flagged to the PM.
9. **P2 Other channels.** Microsoft 365 mailboxes, Slack Connect, website contact forms.

### 3. Capacity and leave

1. **P0 Leave records.** HR enters leave (full or half day, planned, unplanned or sick) for any member; a half day records whether it is the 1st or 2nd half. The kind and reason are visible to HR and Admin only.
    - Accept when leave entered by HR reduces that member's available hours on every planner and capacity view within one minute.
    - **Out today** (added after the team testing round, Nov 2026): everyone sees which people in their own team are away today, with half days marked. Names only: never the kind or reason. TLs, PMs, HR and Admin also see everyone within their existing leave scope.
    - **Leave requests** (Vedika, 22 Dec 2026): anyone can ask for leave from the Leave page with dates or a half day, the kind (Planned, Sick, Other), a reason (HR and Admin only) and who covers their work (optional). The person's Team Leader approves first, then HR. A Team Leader's, PM's, HR's or Admin's own request, and one from someone with no Team Leader, goes straight to HR. HR and Admin may decide at either step; nobody decides their own request. Each step tells the next approver, and the person hears the outcome, with an optional note on a rejection. While a request waits it does not reduce hours, appear in Out today or start the leave impact alert; the planner marks those days "Leave requested". The person may cancel a request that is waiting, or approved leave that has not started. Accounts may request and see their own leave.
2. **P0 Leave impact alert.** When leave is entered, the member's Team Leader and the PMs of affected projects get a list of tasks due during the leave, with a one-click reassign. Others are told too, with names and dates only (Vedika, 17 Dec 2026): when someone in Sales is away, only the Sales team; when anyone else is away, Admin, every PM and the SEO, Advanced SEO, Content and Web teams, never Sales.
3. **P0 Capacity view.** For PMs and TLs: per member and per team, assigned estimate hours against available hours per week, with over-capacity shown in red. Assigning a task to an over-capacity member shows a warning. Team Members do not have Capacity in the menu; Home shows their own free hours (decided by Vedika on 31 Dec 2026).
4. **P1 Holiday calendars.** Office holidays per location (India first) reduce capacity for everyone.
5. **P2 Skill-based suggestions.** Suggest an assignee by skill and free capacity.

### 4. Billing triggers

1. **P0 Billable flag.** Any user can flag a task as additional work outside the package. The PM confirms or rejects it.
2. **P0 Billing request.** PM raises a billing request (reason, description, amount, linked tasks) and Accounts is notified in app and by email.
    - Accept when a confirmed billable task cannot be closed until its billing request exists.
3. **P0 Renewal alerts.** For every retainer and AMC, the PM and Accounts get alerts 30 and 7 days before the end date. The PM marks Renew or Close; Renew raises a billing request.
4. **P0 Accounts workspace.** Accounts sees all billing requests by status (Requested, Waiting for approval, Approved, Invoiced, Paid, Cancelled), records invoice number and dates, and can message whoever asked on each request.
    - **Invoice approval** (decided by Vedika on 16 Dec 2026, as SySpree works today): the sales team (Pre-Sales) and the CS team (PMs, on their own clients) ask for an invoice with **Request invoice** on the Billing page (client, service, what to bill, amount). Accounts makes the invoice in their accounting tool and uploads the PDF with the invoice number. Whoever asks picks the type, **Proforma invoice** or **Tax invoice** (one per request, Tax unless picked; added 18 Dec 2026 by Vedika, moved to the request on 21 Dec 2026), and Accounts uploads that type. Renewals ask for a Tax invoice. The email subject says which. The **person who asked** approves it (Admin can too), or sends it back with what to change. Only on approval is it emailed, with the PDF, to the client's billing contact from the shared mailbox; it then shows as Invoiced, and Accounts marks it Paid later.
    - Pre-Sales sees only the requests they asked for, with the amount; they cannot list tasks (that stays the PM confirming extra work).
    - **Sending and invoice details** (decided by Vedika on 22 Dec 2026, replaces the automatic email above): approving no longer emails the client. The request becomes **Approved** and Accounts is notified; Accounts opens the client's email thread in Gmail from the request (**Open in Gmail**), downloads the PDF, copies the ready email (Proforma wording is Accounts' own; Tax invoice wording to match) and then clicks **Mark as sent**, which makes it Invoiced and tells whoever asked. Whoever asked sees where it stands ("Request sent to Accounts", "Waiting for approval", "Approved, Accounts is sending it") and never the upload box, Admin included when Admin asked. The approver sees the PDF on the page. The request shows everything Accounts needs to make the invoice, kept in Clients: company, owner (the billing contact's name, phone and email), billing address, GST number, total amount, package and package details, duration, payment terms, URL and sales person. Billing address, sales person and GST are on the client; package details, duration and payment terms (and the amount that pre-fills a request) are per service under **Invoice details** on the client page.
    - Accept when nothing is emailed to the client by Ops Hub on approval, only Accounts can mark an approved invoice sent, and it is marked sent once.
5. **P1 Accounting export.** CSV export of billing requests, and later a Zoho Books or Tally connector.
6. **P0 Quotations** (asked for by Vedika on 22 Dec 2026).
    - **Price list.** Admin keeps a price list under **Admin > Quotation prices**: one row per service and type with a starting price, currency, one-time or per month, and the usual timeline as phases in weeks. Starting rows: SEO - Keywords, SEO + AEO + GEO, and websites (Basic, Advanced and E-commerce, each with or without CMS; WooCommerce, Wix, Shopify, Custom). Prices start empty for Admin to fill in. Added 29 Dec 2026: SEO Plan 1 and Plan 2 (in place of SEO - Keywords), Google Ads, Meta Ads, Social, Social Pro, Social Pro Plus, AMC, Speed audit, Graphic design and Content.
    - **Templates (asked for by Vedika on 29 Dec 2026).** Each service has its own quotation template under **Admin > Quotation templates**: plans or packages, what is included in each plan, more sections (timeline, reports, support), what we need from the client, and the service's terms. **Common terms** are printed on every quotation. Each price list row points at a template and plan. SEO, Google Ads and Social Media start from SySpree's own proposal; the others are drafts for Admin to correct. Text in square brackets, like [number], marks a gap.
    - **Leads.** A client can have the status **Lead** (not a client yet). Pre-Sales, a PM (for themselves) or Admin adds a lead with one contact and an email, from the Quotations page. Winning a quotation makes the client **Active**.
    - **Making a quotation.** Pick a lead or client and the contact it goes to, then one or more services from the price list; price, timeline, scope and terms fill in and can be changed for this quotation. A service with plans needs one picked. The wording is copied, so editing a template later does not change quotations already made; common terms are fixed when the quotation is sent. Notes, a valid-until date (30 days unless changed) and GST at 18% (on by default for India). Ops Hub makes the PDF: SySpree's details, the client, the services with prices and the total, the timeline, the scope of each service, notes, common and service terms, and a signature block.
    - **Sending.** **Send** emails the PDF from the shared mailbox to the contact (by contact id), so it sits in the client's email thread. Status goes Draft, Sent, then **Client replied** on its own when an email from that client arrives after it was sent. Won and Lost (with a reason) are set by hand; a draft or sent quotation can be cancelled.
    - **Reminders.** When a sent quotation has no reply for 3 days, the people Admin ticks **Gets quotation reminders** under Users > Extra access (Caahill and Aayushi; Admin when nobody is ticked) get an alert "Quotation Q-0001 to Demo Co: 3 days, no reply yet". It repeats every 3 days until the client replies or it is marked Won, Lost or cancelled.
    - **Who.** Admin, the Pre-Sales team, and PMs on their own clients make and send quotations. Which ones each salesperson sees follows their sales level (4.8). People with quotation reminders can see every quotation. Prices on a quotation follow the project value rule: Admin, the client's PM and whoever made it. Team Leaders and Members outside Pre-Sales, Accounts and HR cannot see quotations.
    - Accept when each service prints its own scope and terms; a quotation with a gap left in square brackets cannot be sent; and only Admin edits templates.
    - Accept when a quotation is emailed only to a contact of that client, once; a reply from the client marks it replied with no click; the reminder reaches only the ticked people, at most once every 3 days per quotation; and every role outside the list above is refused.
7. **P1 Add-on requests** (asked for by Vedika on 28 Dec 2026).
    - **Asking.** When a client needs more than the package gives (the package has 4 blogs and the SEO team needs 2 more to push rankings), anyone working on the project (Admin, the client's PM, the Team Leader, a Team Member on it) presses **Ask for add-on** on the project page: what is needed, how many, and why. Packages do not count items; the team decides when to ask.
    - **Sales.** The people Admin ticks **Gets quotation reminders** (Aayushi; Admin when nobody is ticked) get an alert, and the request shows at the top of **Quotations** under Add-on requests with **Make quotation** and **Not needed**. Make quotation opens a new quotation for that client with the add-on as a line; they set the price and send it as usual.
    - **Result.** When that quotation is marked Won, the person who asked gets "Add-on approved, go ahead". When it is marked Lost, or the request is marked not needed, they are told it is not going ahead. A cancelled quotation puts the request back in the list. The project page shows each request and where it stands.
    - Accept when a request reaches only the ticked people (or Admin), a request is linked to one quotation at a time and only for its own client, and the person who asked hears the outcome without anyone telling them by hand.
8. **P0 Sales levels** (asked for by Vedika on 29 Dec 2026).
    - **Levels.** Admin > **Sales levels** gives each person in the Pre-Sales team a level: **Executive**, **Team Leader** or **Management**, and picks the Team Leader an executive reports to. Until Admin picks one, the leader of the Pre-Sales team is a Team Leader and everyone else is an executive. Every change is in the audit log.
    - **Who sees what.** An executive sees their own leads and quotations. A Team Leader also sees those of the people who report to them, those of executives in the team they lead who report to nobody yet, and leads with no sales person. Management sees all of them. Every level can still make a quotation for an existing client.
    - **Not changed.** Prices and the PDF stay with Admin, the client's PM and whoever made the quotation. Invoice requests stay with the person who raised them. People with quotation reminders still see every quotation. Admin and PM rules are as before.
    - Accept when an executive gets not found for another executive's lead or quotation, the Team Leader sees the team's only, management sees all, and nobody but Admin can change levels.
9. **P0 Contracts** (asked for by Vedika on 29 Dec 2026: quotation, then contract with signing, then invoice).
    - **Making one.** Marking a quotation won makes a draft contract (C-0001) with its services, scope, prices and terms, for the same contact. A quotation won before this has **Make contract**.
    - **Checking it.** On a draft: who it goes to, start date (or when the client signs), number of months (or no set length). The contract terms come from **Admin > Quotation templates > Contract terms** and can be changed for one contract. The first wording is a draft with gaps in square brackets that SySpree fills in; a contract with a gap cannot be sent.
    - **Sending.** **Send to client** emails the PDF from the shared mailbox to that contact, once, with a place for the client to sign. Ops Hub keeps the exact PDF that was sent. **Change and send again** puts it back to draft.
    - **Signing online** (asked for by Vedika on 30 Dec 2026). The email also has a private link. It opens a page with only that contract: the client reads the PDF, types their name (and job title if they like), uses the typed name or draws a signature, ticks that they agree and are allowed to sign, and signs. No account. This page is the one thing in Ops Hub someone outside SySpree can open. Ops Hub keeps the PDF that was sent as it was and adds one signature page with the name, signature, time and the fingerprint of the sent file. The status becomes **Signed**, the client's PM and whoever made the quotation are told, and the client can download their copy.
    - **The link.** Works for 30 days, and 30 days after signing for the copy. **Email a new signing link** replaces it; so does sending again. Changing, cancelling or uploading a signed PDF ends it. A link that does not work always says the same thing. People who see masked email see "[signing link hidden]".
    - **Signing by hand** still works: the client sends the signed PDF back by email and it is uploaded with the date it was signed. A contract signed online cannot be replaced by an upload. Only the client signs, online or by hand (decided by Vedika on 30 Dec 2026).
    - **Invoice.** **Ask for invoice** on a signed contract opens the invoice request filled in from it (client, services, amount before GST). The client needs a project first. The contract lists its invoice requests.
    - **Who.** Whoever sees the quotation sees its contract. Prices, the PDFs and every action are for Admin, the client's PM and whoever made the quotation.
    - Accept when a won quotation always has one contract; a contract is emailed only to a contact of that client, once; only a signed contract of the same client can be used for an invoice request; and every role outside the list above gets nothing.
10. **P0 Sales incentives** (asked for by Vedika on 29 Dec 2026, as part of invoice requests; Admin decides the %).
    - **Rates.** Admin sets a % per service under **Admin > Incentive rates**. A new % applies to invoice requests from then on, and to ones still without a %.
    - **Who earns it.** Asking for an invoice for a sale credits one person in the Pre-Sales team: whoever made the contract's quotation, else the client's sales person, else whoever asked. No Team Leader share. Extra work and renewals earn nothing unless Admin adds it on the request.
    - **How much.** The % of the invoice amount before GST. The request keeps the % of the day it was asked for. Admin can change the person or the % on a request until it is paid out.
    - **When.** Ready to pay out once the client has paid (the request is Paid). A cancelled request earns nothing. Accounts or Admin marks incentives paid out, and can undo it. Ops Hub only records this, it moves no money.
    - **Who sees it.** Admin and Accounts see everyone's on the **Incentives** page and on each request. A sales person sees only their own, with the invoice amount it is worked out on, also when a PM asked for the invoice. PMs, Team Leaders outside sales, other sales people and HR see none.
    - Accept when no sales person can see another's incentive, only Admin sets a %, an incentive cannot be paid out before the client pays, and it cannot be paid out twice.
11. **P0 Accounts module** (asked for by Vedika on 29 Dec 2026, after the expense sheet and the Outstanding Domestic Sales sheet). For Accounts and Admin only, under **Accounts**.
    - **Client payments.** On a sent invoice, Accounts records each payment: date, amount received, TDS the client kept, a note. Part payments are fine. When nothing is left the request becomes Paid by itself. A payment recorded by mistake can be removed; a Paid request then goes back to Invoiced, unless its sales incentive was already paid out.
    - **GST.** Entered on the invoice request (18% is suggested for clients in India). It must be entered, 0 if none, before the first payment on an invoice in India.
    - **Outstanding.** Every sent invoice not fully paid, oldest first, with the sheet's columns: client, service, Proforma or Tax number, invoice date, pending month (that of the invoice date, with the days since), taxable amount, GST, total, paid, TDS, outstanding, remark. Outstanding = total - paid - TDS. **Domestic** is clients in India, **International** all others; totals are per currency.
    - **Expenses.** The month's expense sheet: office expense, particulars, vendor or department, paid amount, how much of it is for Operations and for Sales, remarks, date of payment, payment source, and whether it was paid in cash. Monthly totals.
    - **Reconcile.** Accounts types in the debits from the bank statement and ticks the expenses each one paid. A debit is Matched when the amounts agree, otherwise the difference shows. A debit can be marked as not an expense. Expenses with no debit yet are listed, without cash ones. No automatic matching.
    - **Who sees it.** The client's PM and whoever asked for an invoice see its GST, payments and what is left on the request itself, not the remark. Nobody else sees any of it.
    - Accept when paid plus TDS can never exceed the total, an invoice leaves the tracker only when fully paid or cancelled, one expense belongs to at most one debit, and every other role is refused.

### 5. Internal chat

1. **P0 Direct and group chat.** One-to-one chat, team channels per department, and groups people make themselves (**New group**). Projects do not get a channel of their own (taken out by Vedika on 31 Dec 2026, because the list was too long); an old project channel stays only where somebody wrote in it.
2. **P0 Context links.** Mention a user, task, project or client in chat; the link opens the record with the viewer's own permissions applied.
3. **P0 Notifications.** In-app, email digest and mobile push for mentions, assignments, due dates, client messages and billing requests, with per-user settings.
4. **P1 Chat search and file sharing.** Search chat history and share files into a task.
5. Clients are never members of internal chat.

### 6. Dashboards

1. **P0 Admin overview.** Active clients and projects by department and stage; projects At risk, On hold and Stopped this month; overdue tasks by team; team utilisation this week; unanswered client messages older than 4 working hours; billing requests pending; renewals due in 30 days.
2. **P0 Role dashboards.** PM (own clients and projects, waiting on client, renewals), TL (team load, overdue, this week's plan), Team Member (my tasks today and this week), Accounts (billing pipeline), HR (who is out this week and next). Home since 30 Dec 2026 (Vedika's redesign): everyone who logs work sees their day (hours logged, overdue, to do, free hours, the week's Daily Log, what to do next, their work, their plan), and the SEO teams also keyword movement and the month's blogs. A Team Leader first sees who completed the last working day's Daily Log, with Remind, each person's logs, who has too much work, leave waiting for them, and clients to watch. Ask Ops Hub answers a few everyday questions from live data (who is free, is a pod free, what is overdue, plan my week, log time) and hands anything else to search; it does not use AI. A card whose list the person may not open is left out.
3. **P1 Trends.** Month-on-month new clients, churn, stopped projects by reason, average time per stage, billable work raised.
4. **P1 Ranking dashboard (added 15 Dec 2026 by Vedika).** Google keyword positions per SEO and Advanced SEO client, from SERP Console (the SEO team's ranking tool, which keeps doing the checks and client reports). The list shows each client's latest check: keywords tracked, top 3, top 10, not ranking, moved up and down since the check before, average position, and whether the report was sent. A client page shows every keyword now, at the check before and at the baseline, the page that ranks, and the top 10 count over the last 12 checks. Only Admin, PMs (every SEO and Advanced SEO client) and the SEO and Advanced SEO teams (their own department's clients) see it; for everyone else the menu item is hidden, the page says no access and the API refuses. A SERP Console run is matched to a client by website domain. Moving SERP Console into Ops Hub tab by tab (decided by Vedika, 15 Dec 2026): Rankings has the tabs Overview (totals over each client's latest run, keyword movement per run date, recent runs, with a client picker you can type in; since 29 Dec 2026, asked for by Vedika, the pickers on Overview, Runs and Reports list only clients with a ranking run, as in SERP Console), Runs (every run, newest first, each opening its keyword table) and Clients (each client's latest run). Reports (added 15 Dec 2026): each run gets a client email drafted from SERP Console's template (Regular or Google Analytics, where the [bracketed] numbers must be filled in before sending). The team edits subject, body and recipients (the client's contacts by label), then Approve and send emails it through the Ops Hub inbox, linked to the client's SEO or Advanced SEO project, with the keyword table attached as Excel; replies come back to Ops Hub. A report is sent once, unless it is corrected with a verified Excel; a run already sent from SERP Console gets no new draft. Attachments (added 16 Dec 2026, like SERP Console): the report lists everything that goes with the email. The team can add up to 5 PDF or Excel files (for example Google Analytics reports) and remove them before sending, and can leave the ranking Excel off so only the added files go. Every file has an eye button that shows it on the page (a PDF in the browser's viewer, an Excel as a table of its first 500 rows) and a download button. Consolidated report (added 16 Dec 2026, like SERP Console): a client setting, turned on from the report or Client management, for clients who get one Excel with every past ranking date as a column instead of the two-date report. The team uploads the last consolidated Excel the client received once; each report adds its date as a new column in front of the old ones, rows sorted by the new ranks, keeping the team's own layout. New keywords are added with no history and keywords the run no longer tracks are left out, both listed before sending. A report dated before the newest column, or a file without a Keyword header and date columns, is refused with the reason. The consolidated Excel that is sent becomes the one the next report builds on. Who may send follows the inbox rules (a Team Member only where the PM turned client email on). Run slots (added 16 Dec 2026): a team books a time for its runs (date, start time, length of 1, 2, 3, 4 or 6 hours, once, every week or every 15 days, all active clients or picked ones, and a note). Every SEO team sees every slot's time so nobody books over another team; the booking form warns about overlaps. Client names and notes show only to the own team (Admin and PMs see both). When a slot opens its team gets a reminder, and repeating slots move on after their window. Start all on an own slot runs every client of the slot again with the keywords of its last Ops Hub run (a client already in line, or with no run yet, is listed as not started). Client management (added 16 Dec 2026): lists each SEO and Advanced SEO client of the viewer's teams with its website (what runs are matched by), tracking on or paused, report email template, default To and Cc contacts, run count and notes. New report drafts start with that template and those contacts; paused clients are left out of "All active clients" in run slots. Adding, renaming and removing clients stays on the Clients page; SERP Console's ClickUp task id is not needed because reports go through the Ops Hub inbox, and Upload previous ranking (added 16 Dec 2026) takes an old ranking report in Excel (a Keyword column and one column per date): the newest date column becomes the baseline that runs started in Ops Hub are measured from, matched by keyword name, instead of the client's first run. Uploads are kept and the newest date is used; removing one falls back to the one before. PDF reports are not read yet. A Status tab (Admin only, added 16 Dec 2026) takes the place of SERP Console's Settings page: it shows whether the rank checks and the SERP Console sync are live or in test mode, when SERP Console last sent a run, the run queue with a warning when a run has waited over 30 minutes and nothing is running, the last 7 days' counts, and runs from the last 14 days with keywords that could not be checked. New run (added 16 Dec 2026): the team picks a client (those with a ranking run, or any active client of the team after ticking Show clients with no run yet) and uploads its keyword Excel (SERP Console's template: Keywords, Full URL, URL, Location, Domain, Language); rows missing a needed value are listed and left out. Runs are checked with Serper one at a time in the order added, up to three tries per keyword, with the same matching rules as SERP Console (the client's own website only, Google redirect links read by their breadcrumb, "Not in 100" only after a full crawl). The page shows each run's place in line and progress. A finished run becomes a run on the Runs tab, compared with the ranks the client last got (see Same comparison below) and its first run (the baseline), and whoever started it gets a notification. Portfolio, Compare reports and Domain Intelligence are not moved. A client's first run counts no keyword as moved. Acceptance: an SEO team member reaches a client's keyword table in two clicks from Home; Accounts, HR and other teams get 403. Rank source and history (23 Dec 2026, asked for by Vedika): runs started in Ops Hub check Google with Serper, as SERP Console has since November 2026 when DataForSEO's results stopped being reliable. A keyword that drops sharply since the last check is asked once more and the better place is kept. In production a run is refused while no rank source is connected, so invented ranks never reach a report. Overview, Runs and Clients list every SEO and Advanced SEO client, also those with no run yet. SERP Console's past runs and imported old reports are copied in, with the ranks the team verified, and matched by website, then by a company name only one client has; what a run compares with is under Same comparison below. Buttons as in SERP Console (29 Dec 2026, asked for by Vedika): the tabs are Overview, Clients (client management is part of it), Runs (New run and Run slots open from here), Reports and Status (Admin only). Download Excel is a button with words on every finished run, client and report row, also for runs from SERP Console; it gives the keyword template back with the ranks, the ranks before and the change. Upload verified Excel takes that file back with corrected ranks, all rows or none, and opens the report email; for a report already sent it asks first, and the corrected one has "(Updated)" in its subject. It is refused once a later report compares with the run. A new run is read and checked for missing values before it is saved, and nothing is checked on Google until someone presses Start run. Make urgent moves a run to the front with a reason. The run queue shows every SEO team's runs in one line; another team's run shows its team, size and reason, never the client. Cancel run stops a run. Rerun failed checks only the failed keywords again and fills them into the same run, until a report exists. Delete run removes the run and its report, also when it was sent, and the SERP Console copy does not bring it back. On a report: Compare against another earlier date, Regenerate email, Reject and Back to draft, Mark as sent manually (date and the Excel or PDF the client got; an Excel must hold at least half of the run's keywords, a PDF is not checked), and a question before a second email with the same subject to one client. On Clients: the report type (Not confirmed, Standard, Consolidated) for one or several ticked clients, and Pause or Activate. Not the same as SERP Console: there is no PDF report preview because Ops Hub sends Excel, and recipients are the client's contacts, not typed addresses. Same comparison (30 Dec 2026, asked for by Vedika): a run compares with the ranks the client last got, as in SERP Console: the newest earlier run whose report was sent, or uploaded old report, that has the same keyword list. A run nobody sent is never the comparison, and a client who got nothing yet has no ranks before. Compare against on the report can still pick any earlier run. Download Excel of a run copied from SERP Console is the same file as there: every column of the keyword Excel, in its order, with the same date and ranks before, so it can start a new run as it is. Keywords SERP Console could not check are not copied, and an imported old report only has keywords and ranks.

### 7. Admin and migration

1. **P0 Users and roles.** Invite users, assign roles and teams, deactivate leavers. Deactivating a user reassigns their open tasks to the Team Leader.
2. **P0 ClickUp import.** Import clients, tasks, statuses, comments, attachments and activity from the ClickUp workspace, mapping each list to its new pipeline and stage. Importing again (23 Dec 2026) fills due dates, priorities and assignees that are still blank and never replaces anything changed in Ops Hub; due dates from before 2026 are left blank on open tasks; Advanced SEO clients go to their own board. The preview shows every change before it is saved.
3. **P0 Credential extraction.** During import, detect usernames and passwords in task descriptions, move them into the encrypted vault and remove them from the text.
4. **P0 Audit log.** Every view of unmasked contact data, project value or credentials, and every role change, is logged with user and time.

### 8. HR Recruitment (added 22 Dec 2026, asked for by Vedika)

HR and Admin only; no other role sees anything of it. Every person with the HR role has all of it, MIS and settings included. Interviewers outside HR get no access: HR records who took the interview, by name, and enters the feedback. Design notes: `docs/08_HR_Recruitment_Plan.md`.

1. **P0 Candidate database.** One row per person, decided by mobile number however it is written. Adding a known number shows "This candidate already exists." with the name, position, source, last contacted date and stage, and offers to open them or add the position to them. Nothing is overwritten. People with the same name and different numbers are listed for review. One person can apply for several positions.
2. **P0 Import.** Excel or CSV: columns are matched by heading, the mobile column by what is in it, and HR can change the match. Counts of new, duplicate and not valid rows show before anything is saved; only new people are added; the rows left out can be downloaded with the reason.
3. **P0 Calling list.** Follow-ups that are due, then people not reached yet, with the number large, a Copy button and Log call (no dialer link). Every call is kept: outcome, notes, interest, expected CTC, notice period, next follow-up.
4. **P0 Pipeline.** 25 stages, moved by calls, interviews, task, offer and joining dates, or by hand from a dropdown. Automatic moves only go forward and never out of a closed stage or a hold. Rejected, withdrawn, offer declined and on hold need a reason.
5. **P0 Interviews.** Round, date and time, interviewer, mode, status, feedback and result, by week.
6. **P0 Reminders.** Worked out from the data: not contacted, follow-up due, interview coming up or not confirmed, feedback missing, task not submitted, offer waiting, joining date. Shown as Overdue, Today and Upcoming (14 days); each can be marked done or moved. One notification a day (Monday to Saturday, 09:30 IST), with counts only.
7. **P0 MIS.** CV MIS counts resumes received (volume, duplicates included) by day, month, source, position and department, apart from unique candidates. Recruitment MIS counts calls by call date, interviews by interview date and only from interview records (cancelled ones left out), tasks, offers and joinings by their own dates, plus conversion by source, position and consultancy, rejection reasons and agency charges. Filters and an Excel download.
8. **P1 Old Excel data.** Brought in once HR shares the full files, as a dry run with a summary first. Old candidates with no mobile number come in as history, flagged. Not built yet.

### 9. Pods (added 29 Dec 2026, asked for by Vedika)

SySpree has three office spaces used for interviews and meetings: Conference Room, Pod 1 and Pod 2. The Pods page shows which space is free and when, so nobody walks into a taken room. Every signed-in staff member can use it. Times are India time; pods can be booked 09:30 to 18:30, Monday to Friday, on quarter hours, and not on office holidays (the India office's, from Leave).

1. **P0 Spaces.** The three spaces are there from the start. Admin can rename a space, add one, or switch one off. A switched-off space keeps its bookings but takes no new ones and is left out of Find a free pod.
2. **P0 Day view.** One column per space from 09:30 to 18:30. Booked times show Interview or Meeting, the time and who booked it; free times are green. Previous day, Today, Next day and a date box move between days (weekends are skipped). An office holiday is marked and nothing can be booked that day.
3. **P0 Now.** At the top, each space now: "Free until 3:00 PM", or "Booked until 3:00 PM, next free at 3:30 PM" (the end of back-to-back bookings), or "Closed now" outside office hours.
4. **P0 Find a free pod.** Pick a date, start time and length; the spaces free for the whole time are listed, each with Book.
5. **P0 Booking.** Clicking a free time books it: Interview or Meeting, start and end. People change or cancel their own bookings; Admin can change or cancel anyone's (written to the Audit log).
6. **P0 Interviews.** In HR Recruitment, scheduling an in-office interview has a Length and a Pod choice that lists only the spaces free for that time. Moving the interview moves the pod booking; cancelling the interview, or making it a video or phone interview, gives the pod back. If the pod is taken at the new time, the change is refused and nothing moves. A pod booked for an interview changes time only with the interview.
7. **P0 No double booking.** Two bookings on one space can never overlap; the database refuses it, so two people booking the same time at once cannot both get it. A booking may start the minute another ends.
8. **P0 Live.** The page updates by itself when anyone books, changes or cancels.

9. **P1 Room cards (30 Dec 2026, Vedika's redesign).** Each space has a card: a free one is green and is booked from now in one click for 30 minutes, 1 hour or 1.5 hours (never past the next booking); a busy one shows until when and what it is. The day is a timeline from 9 am to 7 pm, one row per space, with a green line for now. "Book for later" opens Find a free pod.
10. **P1 Tell me when it is free (30 Dec 2026).** On a busy space, one click asks for an alert. The person gets one alert (in Ops Hub, and on their devices when they turned pop-ups on) when it is free: straight away when a booking is cancelled or moved, else within a minute of it ending. The request ends when they are told, when they stop it, or when the office day is over.

Who sees what: everyone sees the space, the time, Interview or Meeting, and who booked it. Only HR and Admin see which candidate an interview is for. A booking holds no free text, so no client names appear on the page.

Acceptance: a free pod is booked in two clicks from the Pods page (the green time, then Book); a booking over a taken time gets "is booked from ... Pick another time or space."; a non-HR, non-Admin viewer never receives a candidate name.

## User stories

**Project Manager**

- As a PM, I want every client email and WhatsApp message to land in one inbox already matched to the client, so I stop checking several phones and mailboxes.
- As a PM, I want to turn a client's change request into a task on the right project in one step, so nothing is lost between chat and delivery.
- As a PM, I want to see each team's free hours next week, including leave, before I commit a deadline to a client.
- As a PM, I want to raise a billing request from the tasks that triggered it, so Accounts bills the right amount without chasing me.
- As a PM, I want renewal alerts 30 days before a retainer ends, so I can renew before service lapses.
- As a PM, I want to give a developer access to one client's hosting login for one task, so credentials are not shared with the whole team.

**Team Leader**

- As a TL, I want a weekly planner of my team's tasks against their hours, so I can set priorities on Monday and rebalance midweek.
- As a TL, I want to be told when someone in my team goes on leave, with the tasks affected, so I can reassign them the same day.
- As a TL, I want to see client messages linked to my team's projects, with contact details masked, so my team has the context without the client's data.

**Team Member**

- As a team member, I want one list of my tasks for today and this week, sorted by priority and due date, so I know what to work on next.
- As a team member, I want to update status and progress % from my list, so my TL and PM see where things stand without asking.
- As a team member, I want to see the client's original message and attachments on my task, so I work from the exact request.
- As a team member, I want to flag work as outside the package, so additional effort gets billed.

**Accounts**

- As Accounts, I want a queue of billing requests with amount, reason and linked work, so I can invoice without asking the PM for details.
- As Accounts, I want renewal alerts for retainers and AMCs, so renewal invoices go out on time.

**HR**

- As HR, I want to record leave once and have every plan and capacity view update, so managers do not plan work for people who are out.

**Admin**

- As Admin, I want one dashboard of projects at risk, overdue work, unanswered client messages, utilisation and pending billing, so I can see the state of operations in one look.
- As Admin, I want an audit log of who viewed client contact data or credentials, so I can prove client data is protected.

**Edge cases**

- A message from an unknown number or email domain goes to the Unmatched queue, never to a random client.
- A client contact who emails from a personal address can be added to the client by the PM, which re-links past messages.
- A Team Member who also holds the PM role sees unmasked data only on the projects where they are the PM.

## Non-functional requirements

**Data protection**

- Masking and field restrictions are enforced in the API and database queries, not only in the UI. A restricted field is never sent to a browser that may not see it.
- Credentials are stored encrypted with a separate key, revealed one at a time, and every reveal is logged. Per-task grants expire when the task closes or after 7 days, whichever is first.
- Client data is handled in line with India's Digital Personal Data Protection Act, 2023, and with UAE, UK, Australian and Canadian client expectations; data residency is an open question.
- Exports (CSV, PDF) apply the same masking as the screen.

**Access and security**

- Google Workspace single sign-on, with two-factor authentication required for Admin, PM and Accounts.
- Sessions expire after 12 hours of inactivity. Deactivated users lose access immediately.
- Daily encrypted backups with 30-day retention; restore tested quarterly.

**Integrations**

- Gmail API for mail sync and send (OAuth per mailbox).
- WhatsApp Business Platform Cloud API through Meta directly or a Business Solution Provider that exposes the Groups API.
- ClickUp API for one-time migration.
- An AI model for message classification and suggested task text. Client data sent to it must not be used for training.

**Performance and availability**

- Inbound email and WhatsApp messages appear in the inbox within 60 seconds.
- Boards, inbox and search load in under 2 seconds for up to 1,000 clients, 50 users and 5 years of messages.
- 99.5% monthly uptime during 9:00 to 21:00 IST, Monday to Saturday.

**Usability**

- Web app first, responsive on mobile. Mobile push notifications through a PWA in v1, native apps later.
- English UI; dates in DD MMM YYYY; time zone per user (team in IST, clients across GST, AEST, GMT and North American zones).

## Success metrics

Targets are proposals to confirm against a 2-week baseline measured before launch. Review at 30 and 90 days after go-live.

| Metric | Type | How measured | Target at 90 days |
| --- | --- | --- | --- |
| Time from client message to linked task or reply | Leading | Inbox timestamps | Median under 4 working hours |
| Client messages triaged through Ops Hub (not copy-paste) | Leading | Share of inbound messages with a triage action | 90% |
| Weekly active users by role | Leading | Logins per week | 100% of PMs, TLs and team members |
| Tasks updated by the assignee at least weekly | Leading | Status or progress change per open task | 85% |
| Projects with no update in 14 days | Leading | Last activity date | Under 5% of active projects |
| Billable additional tasks with a billing request | Lagging | Confirmed billable tasks vs requests | 100% |
| Renewals invoiced before end date | Lagging | Renewal date vs invoice date | 95% |
| Overdue tasks per team | Lagging | Due date vs done date | Down 40% vs baseline |
| Unmasked client data views by non-PM roles | Guardrail | Audit log | Zero |
| ClickUp still in use for delivery | Guardrail | ClickUp activity after cutover | Zero after day 30 |

## Phasing and migration

Ship in three phases so the team moves off ClickUp as early as possible, with WhatsApp groups added once the official route is approved.

1. **Phase 1, MVP (replace ClickUp).** Roles, masking and audit log; department pipelines and templates; client 360; tasks and TL weekly planner; email inbox (Gmail); WhatsApp one-to-one and Route B forwarding; triage into tasks; leave and capacity; billing requests and renewal alerts; internal chat; admin and role dashboards; ClickUp import with credential extraction.
2. **Phase 2, automation.** WhatsApp client groups through Route A after OBA approval; response SLA; health rules; recurring and dependent tasks; trend dashboards; accounting export.
3. **Phase 3, extend.** Skill-based assignment, other mail providers, native mobile apps, client portal (separate PRD).

**Migration from ClickUp**

1. Agree the mapping of each ClickUp list and status to the new pipeline and stage (the baseline table is the starting point).
2. Import active clients and projects with comments, attachments and history. Archive stopped work (over 200 tasks) as read-only history.
3. Sweep descriptions for credentials and contact details, move them to the vault and client records, and strip them from task text.
4. Run Ops Hub and ClickUp side by side for 2 weeks, with all new client messages handled in Ops Hub.
5. Cut over, set ClickUp to read-only, and close it after 30 days.

## Open questions

| # | Question | Owner | Blocking |
| --- | --- | --- | --- |
| 1 | Will SySpree apply for WhatsApp Official Business Account status, and do most client groups fit within 8 participants? This decides Route A. | Admin | Yes |
| 2 | Build custom, or configure an existing platform and build only the inbox, masking and billing layers? | Admin, engineering | Yes |
| 3 | Target launch date and budget for Phase 1? | Admin | Yes |
| 4 | Should Accounts see the billing contact's email and the billing amount, or receive invoice details only from the PM? | Admin, Accounts | Yes |
| 5 | Does Sales need its own role to create deals and pre-sales requests, or does the PM do this? | Admin | No |
| 6 | Which mailboxes connect in Phase 1 (support@, development@, PM mailboxes), and do personal PM mailboxes need consent? | Admin, legal | No |
| 7 | Weekly capacity hours per member, and will teams estimate hours on every task? | Team Leaders | No |
| 8 | Hosting region and data residency for client data? | Engineering, legal | No |
| 9 | Which accounting tool does Accounts use (Zoho Books, Tally, other)? | Accounts | No |
| 10 | May Team Members ever email clients directly, or only TLs and PMs? Default in this PRD: off, enabled per project by the PM. | Admin | No |

## Sources

- SySpree ClickUp workspace, read-only audit of all 14 lists and their status settings, 25 Oct 2026.
- [The state of the WhatsApp Groups API in 2026](https://kapso.com/blog/whatsapp-groups-api-state-2026), Kapso, June 2026, summarising Meta's May 2026 Groups API documentation.
